import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { calculateStock, createLowStockNotificationsIfCrossed } from "@/lib/stock";
import { movementClientUuid, nextGoodsReceiptNumber } from "@/lib/goodsReceipts";
import { nextRequestNumber } from "@/lib/requests";
import { nextItemCode } from "@/lib/items";
import type { CurrentUser } from "@/lib/auth/dal";
import type { Role } from "@/lib/auth";
import {
  PhotoValidationError,
  uploadGoodsReceiptPhoto,
} from "@/lib/storage";
import { payloadHash } from "./hash";
import {
  approvalPayloadSchema,
  emergencyPayloadSchema,
  goodsReceiptPayloadSchema,
  gudangCheckPayloadSchema,
  issuePayloadSchema,
  itemCreatePayloadSchema,
  itemRefPayloadSchema,
  itemUpdatePayloadSchema,
  locationCreatePayloadSchema,
  locationRefPayloadSchema,
  locationUpdatePayloadSchema,
  notificationMarkAllReadPayloadSchema,
  notificationMarkReadPayloadSchema,
  requestCreatePayloadSchema,
  requestRefOnlyPayloadSchema,
  userCreatePayloadSchema,
  userTogglePayloadSchema,
  type OperationType,
  type SyncOperationInput,
} from "./schemas";

export type OperationResultStatus =
  | "SUCCESS"
  | "CONFLICT"
  | "FAILED"
  | "AUTH_REQUIRED";

export interface ProcessedOperation {
  client_uuid: string;
  operation_type: OperationType;
  status: OperationResultStatus;
  message: string;
  entity_type: string | null;
  entity_id: string | null;
  nomor: string | null;
}

export interface ProcessContext {
  resultsByClientUuid: Map<
    string,
    { entityId: string | null; nomor: string | null; status: string }
  >;
}

export const OPERATION_ROLES: Record<OperationType, Role[]> = {
  GOODS_RECEIPT_CREATE: ["GUDANG"],
  REQUEST_CREATE: ["PEMINTA"],
  REQUEST_GUDANG_CHECK: ["GUDANG"],
  REQUEST_APPROVE: ["APPROVER"],
  REQUEST_ISSUE: ["GUDANG"],
  REQUEST_CONFIRM_RECEIPT: ["PEMINTA"],
  EMERGENCY_OUTBOUND: ["GUDANG"],
  EMERGENCY_REVIEW: ["APPROVER", "ADMIN"],
  NOTIFICATION_MARK_READ: ["PEMINTA", "GUDANG", "APPROVER", "ADMIN"],
  NOTIFICATION_MARK_ALL_READ: ["PEMINTA", "GUDANG", "APPROVER", "ADMIN"],
  ITEM_CREATE: ["ADMIN", "GUDANG"],
  ITEM_UPDATE: ["ADMIN", "GUDANG"],
  ITEM_DELETE: ["ADMIN", "GUDANG"],
  ITEM_TOGGLE_ACTIVE: ["ADMIN", "GUDANG"],
  LOCATION_CREATE: ["ADMIN", "GUDANG"],
  LOCATION_UPDATE: ["ADMIN", "GUDANG"],
  LOCATION_DELETE: ["ADMIN", "GUDANG"],
  USER_CREATE: ["ADMIN"],
  USER_TOGGLE_ACTIVE: ["ADMIN"],
};

export class BusinessConflict extends Error {}

interface HandlerResult {
  entityType: string;
  entityId: string | null;
  nomor: string | null;
  message: string;
}

function parsePayload<T>(
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } },
  payload: Record<string, unknown>,
): T {
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "format tidak valid";
    throw new BusinessConflict(`Payload tidak valid: ${message}`);
  }
  return parsed.data;
}

function mergeItems(
  items: { item_id: string; jumlah: number }[],
): Map<string, number> {
  const merged = new Map<string, number>();
  for (const item of items) {
    merged.set(item.item_id, (merged.get(item.item_id) ?? 0) + item.jumlah);
  }
  return merged;
}

async function assertActiveItems(
  tx: Prisma.TransactionClient,
  itemIds: string[],
): Promise<void> {
  const items = await tx.item.findMany({
    where: { id: { in: itemIds }, aktif: true },
    select: { id: true },
  });
  if (items.length !== itemIds.length) {
    throw new BusinessConflict(
      "Sebagian barang tidak ditemukan atau sedang nonaktif.",
    );
  }
}

async function resolveRequestId(
  tx: Prisma.TransactionClient,
  payload: { request_id?: string; request_client_uuid?: string },
  ctx: ProcessContext,
): Promise<string> {
  if (payload.request_id) {
    return payload.request_id;
  }
  if (payload.request_client_uuid) {
    const fromBatch = ctx.resultsByClientUuid.get(
      payload.request_client_uuid,
    );
    if (fromBatch?.status === "SUCCESS" && fromBatch.entityId) {
      return fromBatch.entityId;
    }
    const registry = await tx.syncOperation.findUnique({
      where: { clientUuid: payload.request_client_uuid },
      select: { status: true, resultId: true },
    });
    if (registry?.status === "BERHASIL" && registry.resultId) {
      return registry.resultId;
    }
    throw new BusinessConflict(
      "Operasi prasyarat belum berhasil disinkronkan di server.",
    );
  }
  throw new BusinessConflict("Referensi permintaan tidak ada pada payload.");
}

async function dispatchOperation(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  op: SyncOperationInput,
  ctx: ProcessContext,
  fotoUrl: string | null,
): Promise<HandlerResult> {
  switch (op.operation_type) {
    case "GOODS_RECEIPT_CREATE": {
      const parsed = parsePayload(goodsReceiptPayloadSchema, op.payload);
      const merged = mergeItems(parsed.items);
      const itemIds = [...merged.keys()];
      await assertActiveItems(tx, itemIds);

      let nomorSurat = parsed.nomor_surat ?? "";
      if (nomorSurat) {
        const duplicate = await tx.goodsReceipt.findUnique({
          where: { nomorSurat },
          select: { id: true },
        });
        if (duplicate) {
          throw new BusinessConflict(
            `Nomor surat ${nomorSurat} sudah pernah digunakan.`,
          );
        }
      }
      const tanggal = new Date(`${parsed.tanggal}T00:00:00.000Z`);
      if (!nomorSurat) {
        const year = tanggal.getUTCFullYear();
        const existing = await tx.goodsReceipt.findMany({
          where: { nomorSurat: { startsWith: `BM-${year}-` } },
          select: { nomorSurat: true },
        });
        nomorSurat = nextGoodsReceiptNumber(
          existing.map((row) => row.nomorSurat),
          year,
        );
      }

      const receipt = await tx.goodsReceipt.create({
        data: {
          nomorSurat,
          tanggal,
          pengirim: parsed.pengirim,
          catatan: parsed.catatan ?? null,
          fotoUrl,
          createdBy: user.id,
          clientUuid: op.client_uuid,
        },
        select: { id: true },
      });
      await tx.goodsReceiptItem.createMany({
        data: itemIds.map((itemId) => ({
          receiptId: receipt.id,
          itemId,
          jumlah: merged.get(itemId) ?? 0,
        })),
      });
      await tx.stockMovement.createMany({
        data: itemIds.map((itemId) => ({
          itemId,
          tipe: "MASUK" as const,
          jumlah: merged.get(itemId) ?? 0,
          refType: "GOODS_RECEIPT",
          refId: receipt.id,
          userId: user.id,
          clientUuid: movementClientUuid(op.client_uuid, itemId),
        })),
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "GOODS_RECEIPT_CREATED",
          entityType: "GOODS_RECEIPT",
          entityId: receipt.id,
          metadata: {
            nomorSurat,
            itemCount: itemIds.length,
            clientUuid: op.client_uuid,
          },
        },
      });
      return {
        entityType: "GOODS_RECEIPT",
        entityId: receipt.id,
        nomor: nomorSurat,
        message: `Barang masuk ${nomorSurat} berhasil dicatat.`,
      };
    }

    case "REQUEST_CREATE": {
      const parsed = parsePayload(requestCreatePayloadSchema, op.payload);
      const merged = mergeItems(parsed.items);
      const itemIds = [...merged.keys()];
      await assertActiveItems(tx, itemIds);

      const now = new Date();
      const prefix = `REQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;
      const existingNumbers = await tx.goodsRequest.findMany({
        where: { nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextRequestNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const request = await tx.goodsRequest.create({
        data: {
          nomor,
          pemintaId: user.id,
          keperluan: parsed.keperluan,
          status: "DIAJUKAN",
          isEmergency: false,
          clientUuid: op.client_uuid,
        },
        select: { id: true },
      });
      await tx.requestItem.createMany({
        data: itemIds.map((itemId) => ({
          requestId: request.id,
          itemId,
          jumlahDiminta: merged.get(itemId) ?? 0,
          jumlahDikeluarkan: 0,
        })),
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "REQUEST_CREATED",
          entityType: "REQUEST",
          entityId: request.id,
          metadata: { nomor, clientUuid: op.client_uuid },
        },
      });
      const gudangUsers = await tx.user.findMany({
        where: { role: "GUDANG", aktif: true },
        select: { id: true },
      });
      if (gudangUsers.length > 0) {
        await tx.notification.createMany({
          data: gudangUsers.map((gudang) => ({
            userId: gudang.id,
            pesan: `Permintaan baru ${nomor} dari ${user.nama} menunggu pengecekan stok.`,
          })),
        });
      }
      return {
        entityType: "REQUEST",
        entityId: request.id,
        nomor,
        message: `Permintaan ${nomor} berhasil diajukan.`,
      };
    }

    case "REQUEST_GUDANG_CHECK": {
      const parsed = parsePayload(gudangCheckPayloadSchema, op.payload);
      if (parsed.perlu_pengadaan && !parsed.catatan_gudang) {
        throw new BusinessConflict(
          "Catatan wajib diisi bila menandai Perlu Pengadaan.",
        );
      }
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: { id: true, nomor: true, status: true, pemintaId: true },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      if (request.status !== "DIAJUKAN") {
        throw new BusinessConflict(
          `Permintaan sudah berstatus ${request.status}, tidak dapat dicek lagi.`,
        );
      }
      const catatanGudang = parsed.catatan_gudang ?? null;
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: {
          perluPengadaan: parsed.perlu_pengadaan,
          catatanGudang,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "REQUEST_GUDANG_CHECKED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            perluPengadaan: parsed.perlu_pengadaan,
            catatanGudang,
          },
        },
      });
      await tx.notification.create({
        data: {
          userId: request.pemintaId,
          pesan: parsed.perlu_pengadaan
            ? `Permintaan ${request.nomor} ditandai Perlu Pengadaan oleh gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`
            : `Permintaan ${request.nomor} sudah dicek gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
        },
      });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Pengecekan permintaan ${request.nomor} berhasil disimpan.`,
      };
    }

    case "REQUEST_APPROVE": {
      const parsed = parsePayload(approvalPayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: { id: true, nomor: true, status: true, pemintaId: true },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      if (request.status !== "DIAJUKAN") {
        throw new BusinessConflict(
          `Permintaan sudah berstatus ${request.status}, tidak dapat diputuskan lagi.`,
        );
      }
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: { status: parsed.keputusan },
      });
      await tx.approval.create({
        data: {
          requestId,
          approverId: user.id,
          keputusan: parsed.keputusan,
          catatan: parsed.catatan,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action:
            parsed.keputusan === "DISETUJUI"
              ? "REQUEST_APPROVED"
              : "REQUEST_REJECTED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: { keputusan: parsed.keputusan, catatan: parsed.catatan },
        },
      });
      const gudangUsers = await tx.user.findMany({
        where: { role: "GUDANG", aktif: true },
        select: { id: true },
      });
      const recipientIds = [request.pemintaId, ...gudangUsers.map((g) => g.id)];
      await tx.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          pesan:
            parsed.keputusan === "DISETUJUI"
              ? `Permintaan ${request.nomor} DISETUJUI approver. Catatan: ${parsed.catatan}`
              : `Permintaan ${request.nomor} DITOLAK approver. Catatan: ${parsed.catatan}`,
        })),
      });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Permintaan ${request.nomor} ${parsed.keputusan === "DISETUJUI" ? "disetujui" : "ditolak"}.`,
      };
    }

    case "REQUEST_ISSUE": {
      const parsed = parsePayload(issuePayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const merged = mergeItems(parsed.items);
      const totalIssued = [...merged.values()].reduce(
        (total, jumlah) => total + jumlah,
        0,
      );
      if (totalIssued <= 0) {
        throw new BusinessConflict(
          "Jumlah yang dikeluarkan masih kosong. Isi minimal satu item lebih dari 0.",
        );
      }
      const itemIds = [...merged.keys()];

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM requests WHERE id = ${requestId}::uuid FOR UPDATE`,
      );
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          nomor: true,
          status: true,
          pemintaId: true,
          items: {
            select: {
              itemId: true,
              jumlahDiminta: true,
              jumlahDikeluarkan: true,
              item: { select: { kode: true } },
            },
          },
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      if (request.status !== "DISETUJUI") {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, belum dapat dikeluarkan.`,
        );
      }

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`,
      );
      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: { in: itemIds } },
        _sum: { jumlah: true },
      });
      const movementsByItem = new Map<
        string,
        { tipe: (typeof grouped)[number]["tipe"]; jumlah: number }[]
      >();
      for (const row of grouped) {
        const list = movementsByItem.get(row.itemId) ?? [];
        list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
        movementsByItem.set(row.itemId, list);
      }

      const issuedMeta: {
        itemId: string;
        kode: string;
        jumlah: number;
        stockBefore: number;
      }[] = [];
      for (const itemId of itemIds) {
        const jumlah = merged.get(itemId) ?? 0;
        if (jumlah === 0) continue;
        const requestItem = request.items.find((row) => row.itemId === itemId);
        if (!requestItem) {
          throw new BusinessConflict(
            "Sebagian barang tidak termasuk dalam permintaan ini.",
          );
        }
        const sisa =
          requestItem.jumlahDiminta - requestItem.jumlahDikeluarkan;
        if (jumlah > sisa) {
          throw new BusinessConflict(
            `Jumlah dikeluarkan ${requestItem.item.kode} melebihi sisa yang disetujui (${sisa}).`,
          );
        }
        const stock = calculateStock(movementsByItem.get(itemId) ?? []);
        if (jumlah > stock) {
          throw new BusinessConflict(
            `Jumlah dikeluarkan ${requestItem.item.kode} melebihi stok tersedia (${stock}). Stok tidak boleh negatif.`,
          );
        }
        issuedMeta.push({
          itemId,
          kode: requestItem.item.kode,
          jumlah,
          stockBefore: stock,
        });
      }

      await tx.stockMovement.createMany({
        data: issuedMeta.map((row) => ({
          itemId: row.itemId,
          tipe: "KELUAR" as const,
          jumlah: row.jumlah,
          refType: "REQUEST",
          refId: requestId,
          userId: user.id,
          clientUuid: movementClientUuid(op.client_uuid, `ISSUE:${row.itemId}`),
        })),
      });
      for (const row of issuedMeta) {
        await createLowStockNotificationsIfCrossed(tx, {
          itemId: row.itemId,
          stockBefore: row.stockBefore,
          stockAfter: row.stockBefore - row.jumlah,
          refNomor: request.nomor,
        });
        await tx.requestItem.update({
          where: { requestId_itemId: { requestId, itemId: row.itemId } },
          data: { jumlahDikeluarkan: { increment: row.jumlah } },
        });
      }
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: { status: "DIKELUARKAN" },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "REQUEST_ISSUED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            nomor: request.nomor,
            items: issuedMeta,
            issueClientUuid: op.client_uuid,
          },
        },
      });
      await tx.notification.create({
        data: {
          userId: request.pemintaId,
          pesan: `Barang untuk permintaan ${request.nomor} sudah dikeluarkan gudang. Silakan konfirmasi penerimaan.`,
        },
      });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Barang untuk permintaan ${request.nomor} berhasil dikeluarkan.`,
      };
    }

    case "REQUEST_CONFIRM_RECEIPT": {
      const parsed = parsePayload(requestRefOnlyPayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: { id: true, nomor: true, status: true, pemintaId: true },
      });
      if (!request || request.pemintaId !== user.id) {
        throw new BusinessConflict("Permintaan bukan milik Anda.");
      }
      if (request.status !== "DIKELUARKAN") {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, belum dapat dikonfirmasi.`,
        );
      }
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: { status: "SELESAI" },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "REQUEST_RECEIPT_CONFIRMED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: { nomor: request.nomor },
        },
      });
      const gudangUsers = await tx.user.findMany({
        where: { role: "GUDANG", aktif: true },
        select: { id: true },
      });
      if (gudangUsers.length > 0) {
        await tx.notification.createMany({
          data: gudangUsers.map((gudang) => ({
            userId: gudang.id,
            pesan: `Permintaan ${request.nomor} telah diterima peminta (SELESAI).`,
          })),
        });
      }
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Penerimaan permintaan ${request.nomor} berhasil dikonfirmasi.`,
      };
    }

    case "EMERGENCY_OUTBOUND": {
      const parsed = parsePayload(emergencyPayloadSchema, op.payload);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id = ${parsed.item_id}::uuid FOR UPDATE`,
      );
      const item = await tx.item.findUnique({
        where: { id: parsed.item_id },
        select: { id: true, kode: true, nama: true, satuan: true, aktif: true },
      });
      if (!item || !item.aktif) {
        throw new BusinessConflict("Barang tidak ditemukan atau sedang nonaktif.");
      }
      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: item.id },
        _sum: { jumlah: true },
      });
      const stock = calculateStock(
        grouped.map((row) => ({
          tipe: row.tipe,
          jumlah: row._sum.jumlah ?? 0,
        })),
      );
      if (parsed.jumlah > stock) {
        throw new BusinessConflict(
          `Jumlah darurat ${item.kode} melebihi stok tersedia (${stock}). Stok tidak boleh negatif.`,
        );
      }

      const now = new Date();
      const prefix = `REQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;
      const existingNumbers = await tx.goodsRequest.findMany({
        where: { nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextRequestNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const request = await tx.goodsRequest.create({
        data: {
          nomor,
          pemintaId: user.id,
          keperluan: parsed.alasan,
          status: "SELESAI",
          isEmergency: true,
          alasanDarurat: parsed.alasan,
          dipakaiOleh: parsed.dipakai_oleh,
          clientUuid: op.client_uuid,
        },
        select: { id: true },
      });
      await tx.requestItem.create({
        data: {
          requestId: request.id,
          itemId: item.id,
          jumlahDiminta: parsed.jumlah,
          jumlahDikeluarkan: parsed.jumlah,
        },
      });
      await tx.stockMovement.create({
        data: {
          itemId: item.id,
          tipe: "KELUAR",
          jumlah: parsed.jumlah,
          refType: "EMERGENCY",
          refId: request.id,
          userId: user.id,
          clientUuid: movementClientUuid(
            op.client_uuid,
            `EMERGENCY:${item.id}`,
          ),
        },
      });
      await createLowStockNotificationsIfCrossed(tx, {
        itemId: item.id,
        stockBefore: stock,
        stockAfter: stock - parsed.jumlah,
        refNomor: nomor,
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "EMERGENCY_ISSUED",
          entityType: "REQUEST",
          entityId: request.id,
          metadata: {
            nomor,
            itemId: item.id,
            kode: item.kode,
            jumlah: parsed.jumlah,
            alasan: parsed.alasan,
            dipakaiOleh: parsed.dipakai_oleh,
            clientUuid: op.client_uuid,
          },
        },
      });
      const reviewers = await tx.user.findMany({
        where: { role: { in: ["APPROVER", "ADMIN"] }, aktif: true },
        select: { id: true },
      });
      if (reviewers.length > 0) {
        await tx.notification.createMany({
          data: reviewers.map((reviewer) => ({
            userId: reviewer.id,
            pesan: `Barang keluar darurat ${nomor} (${item.kode} x${parsed.jumlah}) dicatat ${user.nama} dan perlu ditinjau.`,
          })),
        });
      }
      return {
        entityType: "REQUEST",
        entityId: request.id,
        nomor,
        message: `Barang keluar darurat ${nomor} berhasil dicatat dan perlu ditinjau.`,
      };
    }

    case "EMERGENCY_REVIEW": {
      const parsed = parsePayload(requestRefOnlyPayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          nomor: true,
          isEmergency: true,
          pemintaId: true,
          ditinjauPada: true,
        },
      });
      if (!request || !request.isEmergency) {
        throw new BusinessConflict("Catatan darurat tidak ditemukan.");
      }
      if (!request.ditinjauPada) {
        await tx.goodsRequest.update({
          where: { id: requestId },
          data: { ditinjauPada: new Date(), ditinjauOlehId: user.id },
        });
        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: "EMERGENCY_REVIEWED",
            entityType: "REQUEST",
            entityId: requestId,
            metadata: { nomor: request.nomor },
          },
        });
        await tx.notification.create({
          data: {
            userId: request.pemintaId,
            pesan: `Barang keluar darurat ${request.nomor} telah ditinjau oleh ${user.nama}.`,
          },
        });
      }
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Catatan darurat ${request.nomor} sudah ditinjau.`,
      };
    }

    case "NOTIFICATION_MARK_READ": {
      const parsed = parsePayload(
        notificationMarkReadPayloadSchema,
        op.payload,
      );
      const updated = await tx.notification.updateMany({
        where: { id: parsed.notification_id, userId: user.id },
        data: { dibaca: true },
      });
      if (updated.count === 0) {
        throw new BusinessConflict("Notifikasi tidak ditemukan milik Anda.");
      }
      return {
        entityType: "NOTIFICATION",
        entityId: parsed.notification_id,
        nomor: null,
        message: "Notifikasi ditandai sudah dibaca.",
      };
    }

    case "NOTIFICATION_MARK_ALL_READ": {
      parsePayload(notificationMarkAllReadPayloadSchema, op.payload);
      await tx.notification.updateMany({
        where: { userId: user.id, dibaca: false },
        data: { dibaca: true },
      });
      return {
        entityType: "NOTIFICATION",
        entityId: null,
        nomor: null,
        message: "Semua notifikasi ditandai sudah dibaca.",
      };
    }

    case "ITEM_CREATE": {
      const parsed = parsePayload(itemCreatePayloadSchema, op.payload);
      let kode = parsed.kode?.trim() ?? "";
      if (kode) {
        const duplicate = await tx.item.findUnique({
          where: { kode },
          select: { id: true },
        });
        if (duplicate) {
          throw new BusinessConflict(`Kode barang ${kode} sudah dipakai.`);
        }
      } else {
        const rows = await tx.item.findMany({
          where: { kode: { startsWith: "BRG-" } },
          select: { kode: true },
        });
        kode = nextItemCode(rows.map((row) => row.kode));
      }
      const created = await tx.item.create({
        data: {
          kode,
          nama: parsed.nama,
          spesifikasi: parsed.spesifikasi ?? null,
          satuan: parsed.satuan,
          kategori: parsed.kategori ?? null,
          stokMinimum: parsed.stokMinimum,
          locationId: parsed.locationId ?? null,
          aktif: true,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "ITEM_CREATED",
          entityType: "ITEM",
          entityId: created.id,
          metadata: { kode, nama: parsed.nama },
        },
      });
      return {
        entityType: "ITEM",
        entityId: created.id,
        nomor: kode,
        message: `Barang ${kode} berhasil ditambahkan.`,
      };
    }

    case "ITEM_UPDATE": {
      const parsed = parsePayload(itemUpdatePayloadSchema, op.payload);
      const existing = await tx.item.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      const kode = parsed.kode?.trim() ? parsed.kode : existing.kode;
      if (kode !== existing.kode) {
        const duplicate = await tx.item.findUnique({
          where: { kode },
          select: { id: true },
        });
        if (duplicate) {
          throw new BusinessConflict(`Kode barang ${kode} sudah dipakai.`);
        }
      }
      await tx.item.update({
        where: { id: parsed.id },
        data: {
          kode,
          nama: parsed.nama,
          spesifikasi: parsed.spesifikasi ?? null,
          satuan: parsed.satuan,
          kategori: parsed.kategori ?? null,
          stokMinimum: parsed.stokMinimum,
          locationId: parsed.locationId ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "ITEM_UPDATED",
          entityType: "ITEM",
          entityId: parsed.id,
          metadata: { kode },
        },
      });
      return {
        entityType: "ITEM",
        entityId: parsed.id,
        nomor: kode,
        message: `Barang ${kode} berhasil diperbarui.`,
      };
    }

    case "ITEM_TOGGLE_ACTIVE": {
      const parsed = parsePayload(itemRefPayloadSchema, op.payload);
      const existing = await tx.item.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true, aktif: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      const updated = await tx.item.update({
        where: { id: parsed.id },
        data: { aktif: !existing.aktif },
        select: { aktif: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: updated.aktif ? "ITEM_ACTIVATED" : "ITEM_DEACTIVATED",
          entityType: "ITEM",
          entityId: parsed.id,
          metadata: { kode: existing.kode, aktif: updated.aktif },
        },
      });
      return {
        entityType: "ITEM",
        entityId: parsed.id,
        nomor: existing.kode,
        message: `Barang ${existing.kode} ${updated.aktif ? "diaktifkan" : "dinonaktifkan"}.`,
      };
    }

    case "ITEM_DELETE": {
      const parsed = parsePayload(itemRefPayloadSchema, op.payload);
      const existing = await tx.item.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true, nama: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      const [movementCount, receiptItemCount, requestItemCount] =
        await Promise.all([
          tx.stockMovement.count({ where: { itemId: parsed.id } }),
          tx.goodsReceiptItem.count({ where: { itemId: parsed.id } }),
          tx.requestItem.count({ where: { itemId: parsed.id } }),
        ]);
      if (movementCount > 0 || receiptItemCount > 0 || requestItemCount > 0) {
        throw new BusinessConflict(
          `Barang ${existing.kode} tidak dapat dihapus karena sudah memiliki riwayat mutasi atau dipakai di transaksi. Gunakan Nonaktifkan.`,
        );
      }
      await tx.item.delete({ where: { id: parsed.id } });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "ITEM_DELETED",
          entityType: "ITEM",
          entityId: parsed.id,
          metadata: { kode: existing.kode, nama: existing.nama },
        },
      });
      return {
        entityType: "ITEM",
        entityId: parsed.id,
        nomor: existing.kode,
        message: `Barang ${existing.kode} berhasil dihapus.`,
      };
    }

    case "LOCATION_CREATE": {
      const parsed = parsePayload(locationCreatePayloadSchema, op.payload);
      const duplicate = await tx.location.findUnique({
        where: { kode: parsed.kode },
        select: { id: true },
      });
      if (duplicate) {
        throw new BusinessConflict(`Kode lokasi ${parsed.kode} sudah dipakai.`);
      }
      const created = await tx.location.create({
        data: { kode: parsed.kode, nama: parsed.nama },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "LOCATION_CREATED",
          entityType: "LOCATION",
          entityId: created.id,
          metadata: { kode: parsed.kode, nama: parsed.nama },
        },
      });
      return {
        entityType: "LOCATION",
        entityId: created.id,
        nomor: parsed.kode,
        message: `Lokasi ${parsed.kode} berhasil ditambahkan.`,
      };
    }

    case "LOCATION_UPDATE": {
      const parsed = parsePayload(locationUpdatePayloadSchema, op.payload);
      const existing = await tx.location.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true },
      });
      if (!existing) {
        throw new BusinessConflict("Lokasi tidak ditemukan.");
      }
      if (parsed.kode !== existing.kode) {
        const duplicate = await tx.location.findUnique({
          where: { kode: parsed.kode },
          select: { id: true },
        });
        if (duplicate) {
          throw new BusinessConflict(`Kode lokasi ${parsed.kode} sudah dipakai.`);
        }
      }
      await tx.location.update({
        where: { id: parsed.id },
        data: { kode: parsed.kode, nama: parsed.nama },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "LOCATION_UPDATED",
          entityType: "LOCATION",
          entityId: parsed.id,
          metadata: { kode: parsed.kode },
        },
      });
      return {
        entityType: "LOCATION",
        entityId: parsed.id,
        nomor: parsed.kode,
        message: `Lokasi ${parsed.kode} berhasil diperbarui.`,
      };
    }

    case "LOCATION_DELETE": {
      const parsed = parsePayload(locationRefPayloadSchema, op.payload);
      const existing = await tx.location.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true, nama: true },
      });
      if (!existing) {
        throw new BusinessConflict("Lokasi tidak ditemukan.");
      }
      const itemCount = await tx.item.count({
        where: { locationId: parsed.id },
      });
      if (itemCount > 0) {
        throw new BusinessConflict(
          `Lokasi ${existing.kode} tidak dapat dihapus karena masih dipakai ${itemCount} barang.`,
        );
      }
      await tx.location.delete({ where: { id: parsed.id } });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "LOCATION_DELETED",
          entityType: "LOCATION",
          entityId: parsed.id,
          metadata: { kode: existing.kode, nama: existing.nama },
        },
      });
      return {
        entityType: "LOCATION",
        entityId: parsed.id,
        nomor: existing.kode,
        message: `Lokasi ${existing.kode} berhasil dihapus.`,
      };
    }

    case "USER_CREATE": {
      const parsed = parsePayload(userCreatePayloadSchema, op.payload);
      const duplicate = await tx.user.findUnique({
        where: { username: parsed.username },
        select: { id: true },
      });
      if (duplicate) {
        throw new BusinessConflict(
          `Username ${parsed.username} sudah dipakai.`,
        );
      }
      const passwordHash = await bcrypt.hash(parsed.password, 10);
      const created = await tx.user.create({
        data: {
          nama: parsed.nama,
          username: parsed.username,
          passwordHash,
          role: parsed.role,
          aktif: true,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "USER_CREATED",
          entityType: "USER",
          entityId: created.id,
          metadata: { username: parsed.username, role: parsed.role },
        },
      });
      return {
        entityType: "USER",
        entityId: created.id,
        nomor: parsed.username,
        message: `Pengguna ${parsed.username} berhasil ditambahkan.`,
      };
    }

    case "USER_TOGGLE_ACTIVE": {
      const parsed = parsePayload(userTogglePayloadSchema, op.payload);
      const target = await tx.user.findUnique({
        where: { id: parsed.id },
        select: { id: true, username: true, aktif: true },
      });
      if (!target) {
        throw new BusinessConflict("Pengguna tidak ditemukan.");
      }
      if (parsed.id === user.id && target.aktif) {
        throw new BusinessConflict(
          "Anda tidak dapat menonaktifkan akun Anda sendiri.",
        );
      }
      const updated = await tx.user.update({
        where: { id: parsed.id },
        data: { aktif: !target.aktif },
        select: { aktif: true },
      });
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: updated.aktif ? "USER_ACTIVATED" : "USER_DEACTIVATED",
          entityType: "USER",
          entityId: parsed.id,
          metadata: { username: target.username, aktif: updated.aktif },
        },
      });
      return {
        entityType: "USER",
        entityId: parsed.id,
        nomor: target.username,
        message: `Pengguna ${target.username} ${updated.aktif ? "diaktifkan" : "dinonaktifkan"}.`,
      };
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function recordSyncLog(
  user: CurrentUser,
  op: SyncOperationInput,
  status: "BERHASIL" | "KONFLIK" | "GAGAL",
  message: string,
  entityType: string | null,
  entityId: string | null,
): Promise<void> {
  try {
    await db.syncLog.upsert({
      where: { clientUuid: op.client_uuid },
      create: {
        clientUuid: op.client_uuid,
        userId: user.id,
        entityType: entityType ?? op.operation_type,
        entityId,
        action: op.operation_type,
        status,
        message,
        syncedAt: new Date(),
      },
      update: {
        userId: user.id,
        entityType: entityType ?? op.operation_type,
        entityId,
        action: op.operation_type,
        status,
        message,
        syncedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("Gagal mencatat sync_log", error);
  }
}

async function recordRegistryOutcome(
  user: CurrentUser,
  op: SyncOperationInput,
  hash: string,
  status: "KONFLIK" | "GAGAL",
  message: string,
): Promise<void> {
  try {
    await db.syncOperation.create({
      data: {
        clientUuid: op.client_uuid,
        operationType: op.operation_type,
        userId: user.id,
        payloadHash: hash,
        status,
        errorMessage: message,
        schemaVersion: op.schema_version,
      },
    });
  } catch {
    // Baris registry sudah ada (race) — hasil pemenang dipakai apa adanya.
  }
}

/** Proses satu operasi sinkronisasi secara idempotent & atomik per operasi. */
export async function processSyncOperation(
  op: SyncOperationInput,
  user: CurrentUser,
  ctx: ProcessContext,
): Promise<ProcessedOperation> {
  const hash = payloadHash(op.payload);

  const existing = await db.syncOperation.findUnique({
    where: { clientUuid: op.client_uuid },
    select: {
      userId: true,
      payloadHash: true,
      status: true,
      resultId: true,
      resultNomor: true,
      errorMessage: true,
    },
  });
  if (existing) {
    // Idempotency ter-scope per akun: UUID milik akun lain tidak pernah
    // mengembalikan hasil/perbedaan hash milik akun tersebut.
    if (existing.userId !== user.id) {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message: "client_uuid sudah digunakan oleh akun lain.",
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }
    if (existing.payloadHash !== hash) {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message:
          "client_uuid yang sama sudah digunakan dengan payload berbeda.",
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }
    if (existing.status === "BERHASIL") {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "SUCCESS",
        message: "Operasi ini sudah diproses sebelumnya.",
        entity_type: null,
        entity_id: existing.resultId,
        nomor: existing.resultNomor,
      };
    }
    if (existing.status === "KONFLIK") {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message: existing.errorMessage ?? "Konflik dengan data server.",
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }
    if (existing.status === "GAGAL") {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "FAILED",
        message: existing.errorMessage ?? "Operasi ini gagal diproses.",
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }
    // DIPROSES yang tertinggal dari proses yang terputus: proses ulang dari
    // awal aman karena registry+data bisnis ditulis dalam satu transaksi.
  }

  let fotoUrl: string | null = null;
  let photoWarning: string | null = null;

  try {
    if (op.operation_type === "GOODS_RECEIPT_CREATE") {
      const dataUrl = op.payload.foto_data_url;
      if (typeof dataUrl === "string" && dataUrl) {
        const uploaded = await uploadGoodsReceiptPhoto(dataUrl);
        fotoUrl = uploaded.url;
        photoWarning = uploaded.warning;
      }
    }

    const result = await db.$transaction(
      async (tx) => {
        await tx.syncOperation.create({
          data: {
            clientUuid: op.client_uuid,
            operationType: op.operation_type,
            userId: user.id,
            payloadHash: hash,
            status: "DIPROSES",
            schemaVersion: op.schema_version,
          },
        });
        const handlerResult = await dispatchOperation(
          tx,
          user,
          op,
          ctx,
          fotoUrl,
        );
        await tx.syncOperation.update({
          where: { clientUuid: op.client_uuid },
          data: {
            status: "BERHASIL",
            resultId: handlerResult.entityId,
            resultNomor: handlerResult.nomor,
          },
        });
        return handlerResult;
      },
      { maxWait: 10_000, timeout: 30_000 },
    );

    ctx.resultsByClientUuid.set(op.client_uuid, {
      entityId: result.entityId,
      nomor: result.nomor,
      status: "SUCCESS",
    });
    const message = photoWarning
      ? `${result.message} Catatan: ${photoWarning}`
      : result.message;
    await recordSyncLog(user, op, "BERHASIL", message, result.entityType, result.entityId);
    return {
      client_uuid: op.client_uuid,
      operation_type: op.operation_type,
      status: "SUCCESS",
      message,
      entity_type: result.entityType,
      entity_id: result.entityId,
      nomor: result.nomor,
    };
  } catch (error) {
    if (error instanceof PhotoValidationError) {
      await recordRegistryOutcome(user, op, hash, "KONFLIK", error.message);
      await recordSyncLog(user, op, "KONFLIK", error.message, null, null);
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message: error.message,
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }

    if (error instanceof BusinessConflict) {
      await recordRegistryOutcome(user, op, hash, "KONFLIK", error.message);
      await recordSyncLog(user, op, "KONFLIK", error.message, null, null);
      ctx.resultsByClientUuid.set(op.client_uuid, {
        entityId: null,
        nomor: null,
        status: "CONFLICT",
      });
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message: error.message,
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }

    if (isUniqueViolation(error)) {
      const raced = await db.syncOperation.findUnique({
        where: { clientUuid: op.client_uuid },
        select: {
          userId: true,
          payloadHash: true,
          status: true,
          resultId: true,
          resultNomor: true,
          errorMessage: true,
        },
      });
      if (raced && raced.userId !== user.id) {
        return {
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "CONFLICT",
          message: "client_uuid sudah digunakan oleh akun lain.",
          entity_type: null,
          entity_id: null,
          nomor: null,
        };
      }
      if (raced && raced.payloadHash !== hash) {
        const message =
          "client_uuid yang sama sudah digunakan dengan payload berbeda.";
        await recordSyncLog(user, op, "KONFLIK", message, null, null);
        return {
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "CONFLICT",
          message,
          entity_type: null,
          entity_id: null,
          nomor: null,
        };
      }
      if (raced?.status === "BERHASIL") {
        ctx.resultsByClientUuid.set(op.client_uuid, {
          entityId: raced.resultId,
          nomor: raced.resultNomor,
          status: "SUCCESS",
        });
        return {
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "SUCCESS",
          message: "Operasi ini sudah diproses sebelumnya.",
          entity_type: null,
          entity_id: raced.resultId,
          nomor: raced.resultNomor,
        };
      }
      if (raced?.status === "KONFLIK") {
        return {
          client_uuid: op.client_uuid,
          operation_type: op.operation_type,
          status: "CONFLICT",
          message: raced.errorMessage ?? "Konflik dengan data server.",
          entity_type: null,
          entity_id: null,
          nomor: null,
        };
      }
    }

    console.error("Gagal memproses operasi sinkronisasi", op.operation_type, error);
    const message = "Operasi gagal diproses di server. Silakan coba lagi.";
    await recordRegistryOutcome(user, op, hash, "GAGAL", message);
    await recordSyncLog(user, op, "GAGAL", message, null, null);
    return {
      client_uuid: op.client_uuid,
      operation_type: op.operation_type,
      status: "FAILED",
      message,
      entity_type: null,
      entity_id: null,
      nomor: null,
    };
  }
}
