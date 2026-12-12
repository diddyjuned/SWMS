import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  calculateStock,
  createLowStockNotificationsIfCrossed,
  getStockMap,
} from "@/lib/stock";
import { movementClientUuid, nextGoodsReceiptNumber } from "@/lib/goodsReceipts";
import { nextRequestNumber } from "@/lib/requests";
import { nextItemCode } from "@/lib/items";
import { nextStocktakeNumber, stocktakeDifference } from "@/lib/stocktake";
import type { CurrentUser } from "@/lib/auth/dal";
import type { Role } from "@/lib/auth";
import {
  canAccessKapal,
  recipientKapalWhere,
  resolveCreateKapalId,
  roleRequiresKapal,
} from "@/lib/kapal";
import {
  PhotoValidationError,
  uploadGoodsReceiptPhoto,
} from "@/lib/storage";
import { operationPayloadHash, payloadHash } from "./hash";
import {
  approvalPayloadSchema,
  emergencyPayloadSchema,
  goodsReceiptPayloadSchema,
  gudangCheckPayloadSchema,
  issuePayloadSchema,
  itemCreatePayloadSchema,
  itemRefPayloadSchema,
  itemUpdatePayloadSchema,
  kapalCreatePayloadSchema,
  kapalRefPayloadSchema,
  locationCreatePayloadSchema,
  locationRefPayloadSchema,
  locationUpdatePayloadSchema,
  notificationMarkAllReadPayloadSchema,
  notificationMarkReadPayloadSchema,
  requestCreatePayloadSchema,
  requestRefOnlyPayloadSchema,
  stocktakeApprovePayloadSchema,
  stocktakeCancelPayloadSchema,
  stocktakeCreatePayloadSchema,
  stocktakePostPayloadSchema,
  stocktakeSaveCountsPayloadSchema,
  stocktakeSubmitPayloadSchema,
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
  KAPAL_CREATE: ["ADMIN"],
  KAPAL_TOGGLE_ACTIVE: ["ADMIN"],
  STOCKTAKE_CREATE: ["GUDANG"],
  STOCKTAKE_SAVE_COUNTS: ["GUDANG"],
  STOCKTAKE_SUBMIT: ["GUDANG"],
  STOCKTAKE_APPROVE: ["APPROVER"],
  STOCKTAKE_POST: ["GUDANG"],
  STOCKTAKE_CANCEL: ["GUDANG", "ADMIN"],
};

export class BusinessConflict extends Error {
  constructor(
    message: string,
    public recount?: {
      sessionId: string;
      itemIds: string[];
      revertToCounting: boolean;
      auditAction: string;
    },
  ) {
    super(message);
  }
}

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

/**
 * Pastikan pengguna boleh mengakses kapal tertentu. Pengguna global
 * (kapalId null) boleh mengakses semua kapal; pengguna terikat hanya
 * kapalnya sendiri. Pesan dibuat generik agar tidak membocorkan
 * keberadaan data kapal lain.
 */
function assertKapalAccess(
  user: CurrentUser,
  kapalId: string | null | undefined,
  message = "Data ini bukan milik kapal Anda.",
): void {
  if (!canAccessKapal(user, kapalId)) {
    throw new BusinessConflict(message);
  }
}

/** Pastikan kapal ada dan aktif. */
async function assertActiveKapal(
  tx: Prisma.TransactionClient,
  kapalId: string,
): Promise<void> {
  const kapal = await tx.kapal.findUnique({
    where: { id: kapalId },
    select: { aktif: true },
  });
  if (!kapal?.aktif) {
    throw new BusinessConflict("Kapal tidak ditemukan atau sedang nonaktif.");
  }
}

/**
 * Kapal untuk pembuatan dokumen baru dari payload: pengguna terikat selalu
 * kapalnya sendiri (payload kapal lain ditolak), pengguna global wajib
 * memilih kapal. Kapal harus ada dan aktif.
 */
async function requirePayloadKapalId(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  requestedKapalId: string | null | undefined,
): Promise<string> {
  if (
    user.kapalId &&
    requestedKapalId &&
    requestedKapalId !== user.kapalId
  ) {
    throw new BusinessConflict("Kapal pada payload bukan kapal Anda.");
  }
  const kapalId = resolveCreateKapalId(user, requestedKapalId);
  if (!kapalId) {
    throw new BusinessConflict("Kapal wajib dipilih.");
  }
  await assertActiveKapal(tx, kapalId);
  return kapalId;
}

/**
 * Validasi semua barang aktif dan berasal dari SATU kapal yang sama;
 * mengembalikan kapalId tersebut. Dokumen transaksi (surat masuk,
 * permintaan) tidak boleh mencampur barang antar kapal.
 */
async function resolveItemsKapalId(
  tx: Prisma.TransactionClient,
  itemIds: string[],
): Promise<string> {
  const items = await tx.item.findMany({
    where: { id: { in: itemIds }, aktif: true },
    select: { id: true, kapalId: true },
  });
  if (items.length !== itemIds.length) {
    throw new BusinessConflict(
      "Sebagian barang tidak ditemukan atau sedang nonaktif.",
    );
  }
  const kapalIds = new Set(items.map((item) => item.kapalId));
  if (kapalIds.size !== 1) {
    throw new BusinessConflict(
      "Semua barang dalam satu dokumen harus berasal dari kapal yang sama.",
    );
  }
  return items[0].kapalId;
}

/** Pastikan lokasi ada dan berada di kapal yang diharapkan. */
async function assertLocationKapal(
  tx: Prisma.TransactionClient,
  locationId: string,
  kapalId: string,
): Promise<void> {
  const location = await tx.location.findUnique({
    where: { id: locationId },
    select: { kapalId: true },
  });
  if (!location || location.kapalId !== kapalId) {
    throw new BusinessConflict("Lokasi rak bukan milik kapal ini.");
  }
}

/** Pengguna aktif penerima notifikasi untuk satu kapal (+ pengguna global). */
async function findKapalRecipients(
  tx: Prisma.TransactionClient,
  roles: Role[],
  kapalId: string,
): Promise<{ id: string }[]> {
  return tx.user.findMany({
    where: {
      role: { in: roles },
      aktif: true,
      ...recipientKapalWhere(kapalId),
    },
    select: { id: true },
  });
}

async function resolveEntityId(
  tx: Prisma.TransactionClient,
  ref: { id?: string; clientUuid?: string },
  ctx: ProcessContext,
  label: string,
): Promise<string> {
  if (ref.id) {
    return ref.id;
  }
  if (ref.clientUuid) {
    const fromBatch = ctx.resultsByClientUuid.get(ref.clientUuid);
    if (fromBatch?.status === "SUCCESS" && fromBatch.entityId) {
      return fromBatch.entityId;
    }
    const registry = await tx.syncOperation.findUnique({
      where: { clientUuid: ref.clientUuid },
      select: { status: true, resultId: true },
    });
    if (registry?.status === "BERHASIL" && registry.resultId) {
      return registry.resultId;
    }
    throw new BusinessConflict(
      "Operasi prasyarat belum berhasil disinkronkan di server.",
    );
  }
  throw new BusinessConflict(`Referensi ${label} tidak ada pada payload.`);
}

async function resolveRequestId(
  tx: Prisma.TransactionClient,
  payload: { request_id?: string; request_client_uuid?: string },
  ctx: ProcessContext,
): Promise<string> {
  return resolveEntityId(
    tx,
    { id: payload.request_id, clientUuid: payload.request_client_uuid },
    ctx,
    "permintaan",
  );
}

async function resolveStocktakeSessionId(
  tx: Prisma.TransactionClient,
  payload: { session_id?: string; session_client_uuid?: string },
  ctx: ProcessContext,
): Promise<string> {
  return resolveEntityId(
    tx,
    { id: payload.session_id, clientUuid: payload.session_client_uuid },
    ctx,
    "sesi stok opname",
  );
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
      const kapalId = await resolveItemsKapalId(tx, itemIds);
      assertKapalAccess(user, kapalId);
      await assertActiveKapal(tx, kapalId);

      let nomorSurat = parsed.nomor_surat ?? "";
      if (nomorSurat) {
        const duplicate = await tx.goodsReceipt.findUnique({
          where: { kapalId_nomorSurat: { kapalId, nomorSurat } },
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
          where: { kapalId, nomorSurat: { startsWith: `BM-${year}-` } },
          select: { nomorSurat: true },
        });
        nomorSurat = nextGoodsReceiptNumber(
          existing.map((row) => row.nomorSurat),
          year,
        );
      }

      const receipt = await tx.goodsReceipt.create({
        data: {
          kapalId,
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
          kapalId,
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
          kapalId,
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
      const kapalId = await resolveItemsKapalId(tx, itemIds);
      assertKapalAccess(user, kapalId);
      await assertActiveKapal(tx, kapalId);

      const now = new Date();
      const prefix = `REQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;
      const existingNumbers = await tx.goodsRequest.findMany({
        where: { kapalId, nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextRequestNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const request = await tx.goodsRequest.create({
        data: {
          kapalId,
          nomor,
          pemintaId: user.id,
          keperluan: parsed.keperluan,
          namaMesin: parsed.nama_mesin || null,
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
          kapalId,
          userId: user.id,
          action: "REQUEST_CREATED",
          entityType: "REQUEST",
          entityId: request.id,
          metadata: {
            nomor,
            namaMesin: parsed.nama_mesin || null,
            clientUuid: op.client_uuid,
          },
        },
      });
      const gudangUsers = await findKapalRecipients(tx, ["GUDANG"], kapalId);
      if (gudangUsers.length > 0) {
        await tx.notification.createMany({
          data: gudangUsers.map((gudang) => ({
            userId: gudang.id,
            kapalId,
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
      // Kunci baris permintaan agar pengecekan tidak balapan dengan
      // approval/pengeluaran langsung yang bersamaan (pola sama seperti
      // REQUEST_ISSUE: kunci requests dulu, baru items).
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM requests WHERE id = ${requestId}::uuid FOR UPDATE`,
      );
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          kapalId: true,
          kapal: { select: { kode: true } },
          nomor: true,
          status: true,
          pemintaId: true,
          items: { select: { itemId: true, jumlahDiminta: true } },
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      assertKapalAccess(user, request.kapalId, "Permintaan tidak ditemukan.");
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
          gudangCheckedAt: new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: request.kapalId,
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
      const notificationsToCreate: {
        kapalId: string;
        userId: string;
        pesan: string;
      }[] = [
        {
          kapalId: request.kapalId,
          userId: request.pemintaId,
          pesan: parsed.perlu_pengadaan
            ? `Permintaan ${request.nomor} ditandai Perlu Pengadaan oleh gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`
            : `Permintaan ${request.nomor} sudah dicek gudang.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
        },
      ];
      if (parsed.perlu_pengadaan) {
        // Pengadaan adalah wewenang approver darat (global) — beri notifikasi otomatis.
        const globalApprovers = await tx.user.findMany({
          where: { role: "APPROVER", aktif: true, kapalId: null },
          select: { id: true },
        });
        for (const approver of globalApprovers) {
          notificationsToCreate.push({
            kapalId: request.kapalId,
            userId: approver.id,
            pesan: `Permintaan [${request.kapal.kode}] ${request.nomor} ditandai Perlu Pengadaan oleh gudang dan menunggu persetujuan darat.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
          });
        }
      } else {
        // Jika stok tidak cukup penuh, beri tahu approver onboard (atau global
        // sebagai fallback bila kapal tidak punya approver onboard) untuk keputusan
        // pengeluaran sebagian.
        const stocks = await getStockMap(
          request.items.map((row) => row.itemId),
          tx,
        );
        const anyKurang = request.items.some(
          (row) => (stocks.get(row.itemId) ?? 0) < row.jumlahDiminta,
        );
        if (anyKurang) {
          let approvers = await tx.user.findMany({
            where: {
              role: "APPROVER",
              aktif: true,
              kapalId: request.kapalId,
            },
            select: { id: true },
          });
          if (approvers.length === 0) {
            approvers = await tx.user.findMany({
              where: { role: "APPROVER", aktif: true, kapalId: null },
              select: { id: true },
            });
          }
          for (const approver of approvers) {
            notificationsToCreate.push({
              kapalId: request.kapalId,
              userId: approver.id,
              pesan: `Permintaan [${request.kapal.kode}] ${request.nomor} sudah dicek gudang (stok kurang/sebagian) dan menunggu persetujuan.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
            });
          }
        }
      }
      await tx.notification.createMany({ data: notificationsToCreate });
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
      // Kunci baris permintaan: keputusan tidak boleh menimpa status hasil
      // pengeluaran langsung/approval lain yang commit lebih dulu.
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM requests WHERE id = ${requestId}::uuid FOR UPDATE`,
      );
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          pemintaId: true,
          perluPengadaan: true,
          gudangCheckedAt: true,
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      assertKapalAccess(user, request.kapalId, "Permintaan tidak ditemukan.");
      if (request.status !== "DIAJUKAN") {
        throw new BusinessConflict(
          `Permintaan sudah berstatus ${request.status}, tidak dapat diputuskan lagi.`,
        );
      }
      // Mencegah bypass aturan Perlu Pengadaan: gudang wajib memeriksa stok
      // terlebih dahulu sebelum approver onboard/darat dapat memutuskan.
      if (!request.gudangCheckedAt) {
        throw new BusinessConflict(
          "Permintaan belum diperiksa gudang. Tunggu pengecekan stok gudang terlebih dahulu.",
        );
      }
      // Routing hybrid: permintaan yang ditandai Perlu Pengadaan adalah
      // keputusan pengadaan darat — hanya APPROVER global (kapalId null)
      // yang boleh memutuskan, bukan approver onboard kapal tersebut.
      // Permintaan biasa boleh diputuskan approver onboard (terikat) atau
      // global sebagai fallback (kapal tanpa akun approver onboard).
      if (request.perluPengadaan && user.kapalId) {
        throw new BusinessConflict(
          "Permintaan yang ditandai Perlu Pengadaan harus diputuskan approver darat (global), bukan approver onboard.",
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
          kapalId: request.kapalId,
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
      const gudangUsers = await findKapalRecipients(
        tx,
        ["GUDANG"],
        request.kapalId,
      );
      const recipientIds = [request.pemintaId, ...gudangUsers.map((g) => g.id)];
      await tx.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          kapalId: request.kapalId,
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
          kapalId: true,
          nomor: true,
          status: true,
          pemintaId: true,
          perluPengadaan: true,
          gudangCheckedAt: true,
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
      assertKapalAccess(user, request.kapalId, "Permintaan tidak ditemukan.");
      // Hybrid: REQUEST_ISSUE pada permintaan DIAJUKAN adalah jalur langsung
      // (direct) untuk konsumsi rutin stok onboard — dapat dilakukan dalam
      // 1 klik (dan aman saat offline) tanpa menunggu REQUEST_GUDANG_CHECK
      // tersinkron dulu, selama tidak ditandai Perlu Pengadaan dan jumlah
      // dikeluarkan adalah jumlah penuh yang diminta (stok divalidasi setelah lock).
      // Pengeluaran sebagian atau stok belum penuh tetap lewat persetujuan.
      const directIssue = request.status === "DIAJUKAN";
      if (request.status !== "DISETUJUI" && !directIssue) {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, belum dapat dikeluarkan.`,
        );
      }
      if (directIssue) {
        if (request.perluPengadaan) {
          throw new BusinessConflict(
            "Permintaan ditandai Perlu Pengadaan tidak dapat dikeluarkan langsung. Tunggu keputusan approver darat.",
          );
        }
        for (const item of request.items) {
          const sisa = item.jumlahDiminta - item.jumlahDikeluarkan;
          if ((merged.get(item.itemId) ?? 0) !== sisa) {
            throw new BusinessConflict(
              "Keluarkan langsung hanya untuk jumlah penuh sesuai permintaan. Untuk pengeluaran sebagian, minta persetujuan approver dulu.",
            );
          }
        }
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
          kapalId: request.kapalId,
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
        data: {
          status: "DIKELUARKAN",
          ...(directIssue && !request.gudangCheckedAt
            ? { gudangCheckedAt: new Date() }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: request.kapalId,
          userId: user.id,
          action: directIssue ? "REQUEST_ISSUED_DIRECT" : "REQUEST_ISSUED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            nomor: request.nomor,
            langsung: directIssue,
            items: issuedMeta,
            issueClientUuid: op.client_uuid,
          },
        },
      });
      await tx.notification.create({
        data: {
          kapalId: request.kapalId,
          userId: request.pemintaId,
          pesan: `Barang untuk permintaan ${request.nomor} sudah dikeluarkan gudang. Silakan konfirmasi penerimaan.`,
        },
      });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: directIssue
          ? `Barang untuk permintaan ${request.nomor} berhasil dikeluarkan langsung (stok rutin).`
          : `Barang untuk permintaan ${request.nomor} berhasil dikeluarkan.`,
      };
    }

    case "REQUEST_CONFIRM_RECEIPT": {
      const parsed = parsePayload(requestRefOnlyPayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      const request = await tx.goodsRequest.findUnique({
        where: { id: requestId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          pemintaId: true,
        },
      });
      if (!request || request.pemintaId !== user.id) {
        throw new BusinessConflict("Permintaan bukan milik Anda.");
      }
      assertKapalAccess(user, request.kapalId, "Permintaan bukan milik Anda.");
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
          kapalId: request.kapalId,
          userId: user.id,
          action: "REQUEST_RECEIPT_CONFIRMED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: { nomor: request.nomor },
        },
      });
      const gudangUsers = await findKapalRecipients(
        tx,
        ["GUDANG"],
        request.kapalId,
      );
      if (gudangUsers.length > 0) {
        await tx.notification.createMany({
          data: gudangUsers.map((gudang) => ({
            userId: gudang.id,
            kapalId: request.kapalId,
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
        select: {
          id: true,
          kapalId: true,
          kode: true,
          nama: true,
          satuan: true,
          aktif: true,
        },
      });
      if (!item || !item.aktif) {
        throw new BusinessConflict("Barang tidak ditemukan atau sedang nonaktif.");
      }
      assertKapalAccess(user, item.kapalId);
      await assertActiveKapal(tx, item.kapalId);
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
        where: { kapalId: item.kapalId, nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextRequestNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const request = await tx.goodsRequest.create({
        data: {
          kapalId: item.kapalId,
          nomor,
          pemintaId: user.id,
          keperluan: parsed.alasan,
          namaMesin: parsed.nama_mesin || null,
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
          kapalId: item.kapalId,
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
          kapalId: item.kapalId,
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
            namaMesin: parsed.nama_mesin || null,
            clientUuid: op.client_uuid,
          },
        },
      });
      const reviewers = await findKapalRecipients(
        tx,
        ["APPROVER", "ADMIN"],
        item.kapalId,
      );
      if (reviewers.length > 0) {
        await tx.notification.createMany({
          data: reviewers.map((reviewer) => ({
            userId: reviewer.id,
            kapalId: item.kapalId,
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
          kapalId: true,
          nomor: true,
          isEmergency: true,
          pemintaId: true,
          ditinjauPada: true,
        },
      });
      if (!request || !request.isEmergency) {
        throw new BusinessConflict("Catatan darurat tidak ditemukan.");
      }
      assertKapalAccess(user, request.kapalId, "Catatan darurat tidak ditemukan.");
      if (!request.ditinjauPada) {
        await tx.goodsRequest.update({
          where: { id: requestId },
          data: { ditinjauPada: new Date(), ditinjauOlehId: user.id },
        });
        await tx.auditLog.create({
          data: {
            kapalId: request.kapalId,
            userId: user.id,
            action: "EMERGENCY_REVIEWED",
            entityType: "REQUEST",
            entityId: requestId,
            metadata: { nomor: request.nomor },
          },
        });
        await tx.notification.create({
          data: {
            kapalId: request.kapalId,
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
      const kapalId = await requirePayloadKapalId(tx, user, parsed.kapalId);
      if (parsed.locationId) {
        await assertLocationKapal(tx, parsed.locationId, kapalId);
      }
      let kode = parsed.kode?.trim() ?? "";
      if (kode) {
        const duplicate = await tx.item.findUnique({
          where: { kapalId_kode: { kapalId, kode } },
          select: { id: true },
        });
        if (duplicate) {
          throw new BusinessConflict(`Kode barang ${kode} sudah dipakai.`);
        }
      } else {
        const rows = await tx.item.findMany({
          where: { kapalId, kode: { startsWith: "BRG-" } },
          select: { kode: true },
        });
        kode = nextItemCode(rows.map((row) => row.kode));
      }
      const created = await tx.item.create({
        data: {
          kapalId,
          kode,
          nama: parsed.nama,
          spesifikasi: parsed.spesifikasi ?? null,
          satuan: parsed.satuan,
          kategori: parsed.kategori ?? null,
          kodeImpa: parsed.kodeImpa ?? null,
          partNumber: parsed.partNumber ?? null,
          stokMinimum: parsed.stokMinimum,
          locationId: parsed.locationId ?? null,
          aktif: true,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "ITEM_CREATED",
          entityType: "ITEM",
          entityId: created.id,
          metadata: {
            kode,
            nama: parsed.nama,
            kodeImpa: parsed.kodeImpa ?? null,
            partNumber: parsed.partNumber ?? null,
          },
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
        select: { id: true, kapalId: true, kode: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      assertKapalAccess(user, existing.kapalId, "Barang tidak ditemukan.");
      // Kapal barang tidak dapat dipindahkan lewat form ubah.
      if (parsed.kapalId && parsed.kapalId !== existing.kapalId) {
        throw new BusinessConflict("Kapal barang tidak dapat diubah.");
      }
      if (parsed.locationId) {
        await assertLocationKapal(tx, parsed.locationId, existing.kapalId);
      }
      const kode = parsed.kode?.trim() ? parsed.kode : existing.kode;
      if (kode !== existing.kode) {
        const duplicate = await tx.item.findUnique({
          where: { kapalId_kode: { kapalId: existing.kapalId, kode } },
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
          kodeImpa: parsed.kodeImpa ?? null,
          partNumber: parsed.partNumber ?? null,
          stokMinimum: parsed.stokMinimum,
          locationId: parsed.locationId ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: existing.kapalId,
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
        select: { id: true, kapalId: true, kode: true, aktif: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      assertKapalAccess(user, existing.kapalId, "Barang tidak ditemukan.");
      const updated = await tx.item.update({
        where: { id: parsed.id },
        data: { aktif: !existing.aktif },
        select: { aktif: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId: existing.kapalId,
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
        select: { id: true, kapalId: true, kode: true, nama: true },
      });
      if (!existing) {
        throw new BusinessConflict("Barang tidak ditemukan.");
      }
      assertKapalAccess(user, existing.kapalId, "Barang tidak ditemukan.");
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
          kapalId: existing.kapalId,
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
      const kapalId = await requirePayloadKapalId(tx, user, parsed.kapalId);
      const duplicate = await tx.location.findUnique({
        where: { kapalId_kode: { kapalId, kode: parsed.kode } },
        select: { id: true },
      });
      if (duplicate) {
        throw new BusinessConflict(`Kode lokasi ${parsed.kode} sudah dipakai.`);
      }
      const created = await tx.location.create({
        data: { kapalId, kode: parsed.kode, nama: parsed.nama },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId,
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
        select: { id: true, kapalId: true, kode: true },
      });
      if (!existing) {
        throw new BusinessConflict("Lokasi tidak ditemukan.");
      }
      assertKapalAccess(user, existing.kapalId, "Lokasi tidak ditemukan.");
      if (parsed.kapalId && parsed.kapalId !== existing.kapalId) {
        throw new BusinessConflict("Kapal lokasi tidak dapat diubah.");
      }
      if (parsed.kode !== existing.kode) {
        const duplicate = await tx.location.findUnique({
          where: { kapalId_kode: { kapalId: existing.kapalId, kode: parsed.kode } },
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
          kapalId: existing.kapalId,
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
        select: { id: true, kapalId: true, kode: true, nama: true },
      });
      if (!existing) {
        throw new BusinessConflict("Lokasi tidak ditemukan.");
      }
      assertKapalAccess(user, existing.kapalId, "Lokasi tidak ditemukan.");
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
          kapalId: existing.kapalId,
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
      // Ikatan kapal pengguna baru:
      // - Admin terikat hanya boleh membuat pengguna di kapalnya sendiri.
      // - Admin global memilih kapal; PEMINTA/GUDANG wajib terikat kapal,
      //   APPROVER/ADMIN boleh global (kapalId null).
      let kapalId: string | null;
      if (user.kapalId) {
        if (parsed.kapalId && parsed.kapalId !== user.kapalId) {
          throw new BusinessConflict("Kapal pada payload bukan kapal Anda.");
        }
        kapalId = user.kapalId;
      } else {
        kapalId = parsed.kapalId ?? null;
        if (kapalId) {
          await assertActiveKapal(tx, kapalId);
        }
      }
      if (roleRequiresKapal(parsed.role) && !kapalId) {
        throw new BusinessConflict(
          "Pengguna PEMINTA/GUDANG wajib terikat ke satu kapal. Pilih kapal terlebih dahulu.",
        );
      }
      const passwordHash = await bcrypt.hash(parsed.password, 10);
      const created = await tx.user.create({
        data: {
          nama: parsed.nama,
          username: parsed.username,
          passwordHash,
          role: parsed.role,
          kapalId,
          aktif: true,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId,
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
        select: { id: true, username: true, aktif: true, kapalId: true },
      });
      if (!target) {
        throw new BusinessConflict("Pengguna tidak ditemukan.");
      }
      // Admin terikat hanya boleh mengelola pengguna kapalnya sendiri.
      assertKapalAccess(user, target.kapalId, "Pengguna tidak ditemukan.");
      if (user.kapalId && !target.kapalId) {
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
          kapalId: target.kapalId,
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

    case "KAPAL_CREATE": {
      const parsed = parsePayload(kapalCreatePayloadSchema, op.payload);
      // Hanya ADMIN global (darat) yang boleh menambah kapal baru.
      if (user.kapalId) {
        throw new BusinessConflict(
          "Hanya ADMIN global yang dapat menambah kapal.",
        );
      }
      const duplicate = await tx.kapal.findUnique({
        where: { kode: parsed.kode },
        select: { id: true },
      });
      if (duplicate) {
        throw new BusinessConflict(`Kode kapal ${parsed.kode} sudah dipakai.`);
      }
      const created = await tx.kapal.create({
        data: { kode: parsed.kode, nama: parsed.nama, aktif: true },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId: created.id,
          userId: user.id,
          action: "KAPAL_CREATED",
          entityType: "KAPAL",
          entityId: created.id,
          metadata: { kode: parsed.kode, nama: parsed.nama },
        },
      });
      return {
        entityType: "KAPAL",
        entityId: created.id,
        nomor: parsed.kode,
        message: `Kapal ${parsed.kode} berhasil ditambahkan. Buat akun pengguna kapal ini lewat Admin → Pengguna.`,
      };
    }

    case "KAPAL_TOGGLE_ACTIVE": {
      const parsed = parsePayload(kapalRefPayloadSchema, op.payload);
      if (user.kapalId) {
        throw new BusinessConflict(
          "Hanya ADMIN global yang dapat menonaktifkan/mengaktifkan kapal.",
        );
      }
      const existing = await tx.kapal.findUnique({
        where: { id: parsed.id },
        select: { id: true, kode: true, nama: true, aktif: true },
      });
      if (!existing) {
        throw new BusinessConflict("Kapal tidak ditemukan.");
      }
      const updated = await tx.kapal.update({
        where: { id: parsed.id },
        data: { aktif: !existing.aktif },
        select: { aktif: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId: existing.id,
          userId: user.id,
          action: updated.aktif ? "KAPAL_ACTIVATED" : "KAPAL_DEACTIVATED",
          entityType: "KAPAL",
          entityId: existing.id,
          metadata: { kode: existing.kode, nama: existing.nama, aktif: updated.aktif },
        },
      });
      return {
        entityType: "KAPAL",
        entityId: existing.id,
        nomor: existing.kode,
        message: `Kapal ${existing.kode} ${updated.aktif ? "diaktifkan kembali" : "dinonaktifkan. Pengguna kapal ini tidak dapat login selama nonaktif."}`,
      };
    }

    case "STOCKTAKE_CREATE": {
      const parsed = parsePayload(stocktakeCreatePayloadSchema, op.payload);
      const locationId = parsed.location_id ?? null;
      let kapalId: string;
      if (locationId) {
        const location = await tx.location.findUnique({
          where: { id: locationId },
          select: { id: true, kapalId: true },
        });
        if (!location) {
          throw new BusinessConflict("Lokasi rak tidak ditemukan.");
        }
        if (parsed.kapal_id && parsed.kapal_id !== location.kapalId) {
          throw new BusinessConflict("Lokasi rak bukan milik kapal yang dipilih.");
        }
        assertKapalAccess(user, location.kapalId, "Lokasi rak tidak ditemukan.");
        kapalId = location.kapalId;
        await assertActiveKapal(tx, kapalId);
      } else {
        kapalId = await requirePayloadKapalId(tx, user, parsed.kapal_id);
      }
      const items = await tx.item.findMany({
        where: {
          aktif: true,
          kapalId,
          ...(locationId ? { locationId } : {}),
        },
        orderBy: { kode: "asc" },
        take: 1000,
        select: { id: true },
      });
      if (items.length === 0) {
        throw new BusinessConflict(
          "Tidak ada barang aktif pada lokasi yang dipilih.",
        );
      }
      const itemIds = items.map((item) => item.id);
      const [stockGroups, countGroups] = await Promise.all([
        tx.stockMovement.groupBy({
          by: ["itemId", "tipe"],
          where: { itemId: { in: itemIds } },
          _sum: { jumlah: true },
        }),
        tx.stockMovement.groupBy({
          by: ["itemId"],
          where: { itemId: { in: itemIds } },
          _count: { _all: true },
        }),
      ]);
      const movementsByItem = new Map<
        string,
        { tipe: (typeof stockGroups)[number]["tipe"]; jumlah: number }[]
      >();
      for (const row of stockGroups) {
        const list = movementsByItem.get(row.itemId) ?? [];
        list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
        movementsByItem.set(row.itemId, list);
      }
      const ledgerCountByItem = new Map(
        countGroups.map((row) => [row.itemId, row._count._all]),
      );

      const now = new Date();
      const prefix = `OT-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-`;
      const existingNumbers = await tx.stocktakeSession.findMany({
        where: { kapalId, nomor: { startsWith: prefix } },
        select: { nomor: true },
      });
      const nomor = nextStocktakeNumber(
        existingNumbers.map((row) => row.nomor),
        now,
      );

      const session = await tx.stocktakeSession.create({
        data: {
          kapalId,
          nomor,
          status: "DRAFT",
          locationId,
          createdBy: user.id,
          clientUuid: op.client_uuid,
          notes: parsed.notes ?? null,
        },
        select: { id: true },
      });
      await tx.stocktakeItem.createMany({
        data: itemIds.map((itemId) => ({
          sessionId: session.id,
          itemId,
          systemQtySnapshot: calculateStock(
            movementsByItem.get(itemId) ?? [],
          ),
          snapshotLedgerCount: ledgerCountByItem.get(itemId) ?? 0,
          snapshotAt: now,
        })),
      });
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "STOCKTAKE_CREATED",
          entityType: "STOCKTAKE",
          entityId: session.id,
          metadata: { nomor, itemCount: itemIds.length, locationId },
        },
      });
      return {
        entityType: "STOCKTAKE",
        entityId: session.id,
        nomor,
        message: `Sesi stok opname ${nomor} berhasil dibuat.`,
      };
    }

    case "STOCKTAKE_SAVE_COUNTS": {
      const parsed = parsePayload(stocktakeSaveCountsPayloadSchema, op.payload);
      const sessionId = await resolveStocktakeSessionId(tx, parsed, ctx);

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM stocktake_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`,
      );
      const session = await tx.stocktakeSession.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          createdBy: true,
        },
      });
      if (!session) {
        throw new BusinessConflict("Sesi stok opname tidak ditemukan.");
      }
      if (session.createdBy !== user.id) {
        throw new BusinessConflict("Sesi ini bukan milik Anda.");
      }
      assertKapalAccess(user, session.kapalId, "Sesi ini bukan milik Anda.");
      if (session.status !== "DRAFT" && session.status !== "COUNTING") {
        throw new BusinessConflict(
          `Sesi berstatus ${session.status}, hasil hitung tidak dapat diubah.`,
        );
      }

      const entries = new Map(
        parsed.entries.map((entry) => [entry.item_id, entry]),
      );
      const entryItemIds = [...entries.keys()];
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(entryItemIds)}) ORDER BY id FOR UPDATE`,
      );
      const sessionItems = await tx.stocktakeItem.findMany({
        where: { sessionId, itemId: { in: entryItemIds } },
        select: {
          id: true,
          itemId: true,
          systemQtySnapshot: true,
          snapshotLedgerCount: true,
          needsRecount: true,
        },
      });
      if (sessionItems.length !== entryItemIds.length) {
        throw new BusinessConflict(
          "Sebagian barang tidak termasuk dalam sesi ini.",
        );
      }

      const recountItems = sessionItems.filter((row) => row.needsRecount);
      const freshStocks = new Map<string, number>();
      const freshCounts = new Map<string, number>();
      if (recountItems.length > 0) {
        const recountIds = recountItems.map((row) => row.itemId);
        const [stockGroups, countGroups] = await Promise.all([
          tx.stockMovement.groupBy({
            by: ["itemId", "tipe"],
            where: { itemId: { in: recountIds } },
            _sum: { jumlah: true },
          }),
          tx.stockMovement.groupBy({
            by: ["itemId"],
            where: { itemId: { in: recountIds } },
            _count: { _all: true },
          }),
        ]);
        const byItem = new Map<
          string,
          { tipe: (typeof stockGroups)[number]["tipe"]; jumlah: number }[]
        >();
        for (const row of stockGroups) {
          const list = byItem.get(row.itemId) ?? [];
          list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
          byItem.set(row.itemId, list);
        }
        for (const itemId of recountIds) {
          freshStocks.set(itemId, calculateStock(byItem.get(itemId) ?? []));
        }
        for (const row of countGroups) {
          freshCounts.set(row.itemId, row._count._all);
        }
      }

      const now = new Date();
      for (const row of sessionItems) {
        const entry = entries.get(row.itemId);
        if (!entry) continue;
        const refresh = row.needsRecount;
        const systemQty = refresh
          ? (freshStocks.get(row.itemId) ?? 0)
          : row.systemQtySnapshot;
        await tx.stocktakeItem.update({
          where: { id: row.id },
          data: {
            systemQtySnapshot: systemQty,
            snapshotLedgerCount: refresh
              ? (freshCounts.get(row.itemId) ?? 0)
              : row.snapshotLedgerCount,
            snapshotAt: refresh ? now : undefined,
            countedQty: entry.counted_qty,
            difference: stocktakeDifference(entry.counted_qty, systemQty),
            countNotes: entry.count_notes ?? null,
            countedById: user.id,
            countedAt: now,
            needsRecount: false,
          },
        });
      }

      if (session.status === "DRAFT") {
        await tx.stocktakeSession.update({
          where: { id: sessionId },
          data: { status: "COUNTING" },
        });
      }
      await tx.auditLog.create({
        data: {
          kapalId: session.kapalId,
          userId: user.id,
          action: "STOCKTAKE_COUNT_SAVED",
          entityType: "STOCKTAKE",
          entityId: sessionId,
          metadata: { nomor: session.nomor, entryCount: entries.size },
        },
      });
      return {
        entityType: "STOCKTAKE",
        entityId: sessionId,
        nomor: session.nomor,
        message: `Hasil hitung sesi ${session.nomor} tersimpan sebagai draft.`,
      };
    }

    case "STOCKTAKE_SUBMIT": {
      const parsed = parsePayload(stocktakeSubmitPayloadSchema, op.payload);
      const sessionId = await resolveStocktakeSessionId(tx, parsed, ctx);

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM stocktake_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`,
      );
      const session = await tx.stocktakeSession.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          createdBy: true,
          items: {
            select: {
              itemId: true,
              countedQty: true,
              snapshotLedgerCount: true,
              item: { select: { kode: true } },
            },
          },
        },
      });
      if (!session) {
        throw new BusinessConflict("Sesi stok opname tidak ditemukan.");
      }
      if (session.createdBy !== user.id) {
        throw new BusinessConflict("Sesi ini bukan milik Anda.");
      }
      assertKapalAccess(user, session.kapalId, "Sesi ini bukan milik Anda.");
      if (session.status !== "COUNTING") {
        throw new BusinessConflict(
          `Sesi berstatus ${session.status}, belum dapat diajukan. Simpan hasil hitung terlebih dahulu.`,
        );
      }
      const uncounted = session.items.filter((row) => row.countedQty === null);
      if (uncounted.length > 0) {
        throw new BusinessConflict(
          `${uncounted.length} barang belum dihitung. Lengkapi semua hitungan sebelum mengajukan.`,
        );
      }

      const itemIds = session.items.map((row) => row.itemId);
      const countGroups = await tx.stockMovement.groupBy({
        by: ["itemId"],
        where: { itemId: { in: itemIds } },
        _count: { _all: true },
      });
      const currentCounts = new Map(
        countGroups.map((row) => [row.itemId, row._count._all]),
      );
      const changed = session.items.filter(
        (row) => (currentCounts.get(row.itemId) ?? 0) !== row.snapshotLedgerCount,
      );
      if (changed.length > 0) {
        throw new BusinessConflict(
          `Stok berubah sejak snapshot untuk ${changed.map((row) => row.item.kode).join(", ")}. Hitung ulang item tersebut.`,
          {
            sessionId,
            itemIds: changed.map((row) => row.itemId),
            revertToCounting: false,
            auditAction: "STOCKTAKE_RECOUNT_NEEDED",
          },
        );
      }

      await tx.stocktakeSession.update({
        where: { id: sessionId },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          kapalId: session.kapalId,
          userId: user.id,
          action: "STOCKTAKE_SUBMITTED",
          entityType: "STOCKTAKE",
          entityId: sessionId,
          metadata: { nomor: session.nomor },
        },
      });
      const approvers = await findKapalRecipients(
        tx,
        ["APPROVER", "ADMIN"],
        session.kapalId,
      );
      if (approvers.length > 0) {
        await tx.notification.createMany({
          data: approvers.map((approver) => ({
            userId: approver.id,
            kapalId: session.kapalId,
            pesan: `Sesi stok opname ${session.nomor} dari ${user.nama} menunggu persetujuan.`,
          })),
        });
      }
      return {
        entityType: "STOCKTAKE",
        entityId: sessionId,
        nomor: session.nomor,
        message: `Sesi stok opname ${session.nomor} berhasil diajukan.`,
      };
    }

    case "STOCKTAKE_APPROVE": {
      const parsed = parsePayload(stocktakeApprovePayloadSchema, op.payload);
      const sessionId = await resolveStocktakeSessionId(tx, parsed, ctx);

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM stocktake_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`,
      );
      const session = await tx.stocktakeSession.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          createdBy: true,
        },
      });
      if (!session) {
        throw new BusinessConflict("Sesi stok opname tidak ditemukan.");
      }
      assertKapalAccess(user, session.kapalId, "Sesi stok opname tidak ditemukan.");
      if (session.status !== "SUBMITTED") {
        throw new BusinessConflict(
          `Sesi berstatus ${session.status}, tidak dapat diputuskan sekarang.`,
        );
      }
      await tx.stocktakeSession.update({
        where: { id: sessionId },
        data: {
          status: parsed.keputusan === "DISETUJUI" ? "APPROVED" : "REJECTED",
          approvedById: user.id,
          approvedAt: new Date(),
          reviewNotes: parsed.catatan,
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: session.kapalId,
          userId: user.id,
          action:
            parsed.keputusan === "DISETUJUI"
              ? "STOCKTAKE_APPROVED"
              : "STOCKTAKE_REJECTED",
          entityType: "STOCKTAKE",
          entityId: sessionId,
          metadata: { nomor: session.nomor, catatan: parsed.catatan },
        },
      });
      await tx.notification.create({
        data: {
          kapalId: session.kapalId,
          userId: session.createdBy,
          pesan:
            parsed.keputusan === "DISETUJUI"
              ? `Sesi stok opname ${session.nomor} DISETUJUI approver. Catatan: ${parsed.catatan}`
              : `Sesi stok opname ${session.nomor} DITOLAK approver. Catatan: ${parsed.catatan}`,
        },
      });
      return {
        entityType: "STOCKTAKE",
        entityId: sessionId,
        nomor: session.nomor,
        message: `Sesi stok opname ${session.nomor} ${parsed.keputusan === "DISETUJUI" ? "disetujui" : "ditolak"}.`,
      };
    }

    case "STOCKTAKE_POST": {
      const parsed = parsePayload(stocktakePostPayloadSchema, op.payload);
      const sessionId = await resolveStocktakeSessionId(tx, parsed, ctx);

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM stocktake_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`,
      );
      const session = await tx.stocktakeSession.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          createdBy: true,
          approvedById: true,
          items: {
            select: {
              id: true,
              itemId: true,
              systemQtySnapshot: true,
              snapshotLedgerCount: true,
              countedQty: true,
              item: { select: { kode: true, satuan: true } },
            },
          },
        },
      });
      if (!session) {
        throw new BusinessConflict("Sesi stok opname tidak ditemukan.");
      }
      assertKapalAccess(user, session.kapalId, "Sesi stok opname tidak ditemukan.");
      if (session.status !== "APPROVED") {
        throw new BusinessConflict(
          session.status === "POSTED"
            ? `Sesi ${session.nomor} sudah diposting.`
            : `Sesi berstatus ${session.status}, belum dapat diposting.`,
        );
      }

      const itemIds = session.items.map((row) => row.itemId);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`,
      );
      const [countGroups, stockGroups] = await Promise.all([
        tx.stockMovement.groupBy({
          by: ["itemId"],
          where: { itemId: { in: itemIds } },
          _count: { _all: true },
        }),
        tx.stockMovement.groupBy({
          by: ["itemId", "tipe"],
          where: { itemId: { in: itemIds } },
          _sum: { jumlah: true },
        }),
      ]);
      const currentCounts = new Map(
        countGroups.map((row) => [row.itemId, row._count._all]),
      );
      const movementsByItem = new Map<
        string,
        { tipe: (typeof stockGroups)[number]["tipe"]; jumlah: number }[]
      >();
      for (const row of stockGroups) {
        const list = movementsByItem.get(row.itemId) ?? [];
        list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
        movementsByItem.set(row.itemId, list);
      }

      const changed = session.items.filter(
        (row) => (currentCounts.get(row.itemId) ?? 0) !== row.snapshotLedgerCount,
      );
      if (changed.length > 0) {
        throw new BusinessConflict(
          `Stok berubah sejak snapshot untuk ${changed.map((row) => row.item.kode).join(", ")}. Hitung ulang item tersebut sebelum posting.`,
          {
            sessionId,
            itemIds: changed.map((row) => row.itemId),
            revertToCounting: true,
            auditAction: "STOCKTAKE_CONFLICT_RECOUNT",
          },
        );
      }

      const adjustments: {
        itemId: string;
        kode: string;
        difference: number;
        stockBefore: number;
      }[] = [];
      for (const row of session.items) {
        const countedQty = row.countedQty ?? row.systemQtySnapshot;
        const difference = stocktakeDifference(
          countedQty,
          row.systemQtySnapshot,
        );
        const stockBefore = calculateStock(movementsByItem.get(row.itemId) ?? []);
        if (stockBefore + difference < 0) {
          throw new BusinessConflict(
            `Penyesuaian ${row.item.kode} akan membuat stok negatif.`,
          );
        }
        if (difference !== 0) {
          adjustments.push({
            itemId: row.itemId,
            kode: row.item.kode,
            difference,
            stockBefore,
          });
        }
      }

      if (adjustments.length > 0) {
        await tx.stockMovement.createMany({
          data: adjustments.map((row) => ({
            kapalId: session.kapalId,
            itemId: row.itemId,
            tipe: "PENYESUAIAN" as const,
            jumlah: row.difference,
            refType: "STOCKTAKE",
            refId: sessionId,
            userId: user.id,
            clientUuid: movementClientUuid(
              op.client_uuid,
              `STOCKTAKE:${row.itemId}`,
            ),
          })),
        });
        for (const row of adjustments) {
          await createLowStockNotificationsIfCrossed(tx, {
            itemId: row.itemId,
            stockBefore: row.stockBefore,
            stockAfter: row.stockBefore + row.difference,
            refNomor: session.nomor,
          });
        }
      }

      await tx.stocktakeSession.update({
        where: { id: sessionId },
        data: { status: "POSTED" },
      });
      await tx.auditLog.create({
        data: {
          kapalId: session.kapalId,
          userId: user.id,
          action: "STOCKTAKE_POSTED",
          entityType: "STOCKTAKE",
          entityId: sessionId,
          metadata: {
            nomor: session.nomor,
            approvedById: session.approvedById,
            adjustments: adjustments.map((row) => ({
              itemId: row.itemId,
              kode: row.kode,
              difference: row.difference,
            })),
          },
        },
      });

      const notifyIds = [
        ...new Set(
          [session.createdBy, session.approvedById].filter(
            (id): id is string => Boolean(id) && id !== user.id,
          ),
        ),
      ];
      if (notifyIds.length > 0) {
        await tx.notification.createMany({
          data: notifyIds.map((userId) => ({
            userId,
            kapalId: session.kapalId,
            pesan: `Sesi stok opname ${session.nomor} sudah diposting ke ledger stok.`,
          })),
        });
      }

      return {
        entityType: "STOCKTAKE",
        entityId: sessionId,
        nomor: session.nomor,
        message: `Sesi stok opname ${session.nomor} berhasil diposting ke ledger.`,
      };
    }

    case "STOCKTAKE_CANCEL": {
      const parsed = parsePayload(stocktakeCancelPayloadSchema, op.payload);
      const sessionId = await resolveStocktakeSessionId(tx, parsed, ctx);

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM stocktake_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`,
      );
      const session = await tx.stocktakeSession.findUnique({
        where: { id: sessionId },
        select: {
          id: true,
          kapalId: true,
          nomor: true,
          status: true,
          createdBy: true,
        },
      });
      if (!session) {
        throw new BusinessConflict("Sesi stok opname tidak ditemukan.");
      }
      if (session.createdBy !== user.id && user.role !== "ADMIN") {
        throw new BusinessConflict("Sesi ini bukan milik Anda.");
      }
      assertKapalAccess(user, session.kapalId, "Sesi ini bukan milik Anda.");
      if (session.status !== "DRAFT" && session.status !== "COUNTING") {
        throw new BusinessConflict(
          `Sesi berstatus ${session.status}, tidak dapat dibatalkan.`,
        );
      }
      await tx.stocktakeSession.update({
        where: { id: sessionId },
        data: { status: "CANCELLED" },
      });
      await tx.auditLog.create({
        data: {
          kapalId: session.kapalId,
          userId: user.id,
          action: "STOCKTAKE_CANCELLED",
          entityType: "STOCKTAKE",
          entityId: sessionId,
          metadata: { nomor: session.nomor },
        },
      });
      return {
        entityType: "STOCKTAKE",
        entityId: sessionId,
        nomor: session.nomor,
        message: `Sesi stok opname ${session.nomor} dibatalkan.`,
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
        kapalId: user.kapalId,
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
  const hash = operationPayloadHash(op.operation_type, op.payload);
  const legacyHash = payloadHash(op.payload);

  const existing = await db.syncOperation.findUnique({
    where: { clientUuid: op.client_uuid },
    select: {
      userId: true,
      operationType: true,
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
    if (existing.operationType !== op.operation_type) {
      return {
        client_uuid: op.client_uuid,
        operation_type: op.operation_type,
        status: "CONFLICT",
        message:
          "client_uuid yang sama sudah digunakan untuk tipe operasi yang berbeda.",
        entity_type: null,
        entity_id: null,
        nomor: null,
      };
    }
    if (existing.payloadHash !== hash && existing.payloadHash !== legacyHash) {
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
            kapalId: user.kapalId,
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
      // Konflik snapshot opname: flag item perlu dihitung ulang dalam
      // transaksi terpisah (transaksi bisnisnya sendiri sudah rollback).
      const recount = error.recount;
      if (recount && recount.itemIds.length > 0) {
        try {
          await db.$transaction(async (tx) => {
            await tx.stocktakeItem.updateMany({
              where: {
                sessionId: recount.sessionId,
                itemId: { in: recount.itemIds },
              },
              data: { needsRecount: true },
            });
            if (recount.revertToCounting) {
              await tx.stocktakeSession.update({
                where: { id: recount.sessionId },
                data: {
                  status: "COUNTING",
                  approvedById: null,
                  approvedAt: null,
                  submittedAt: null,
                },
              });
            }
            await tx.auditLog.create({
              data: {
                kapalId: user.kapalId,
                userId: user.id,
                action: recount.auditAction,
                entityType: "STOCKTAKE",
                entityId: recount.sessionId,
                metadata: {
                  itemIds: recount.itemIds,
                  message: error.message,
                },
              },
            });
          });
        } catch (recountError) {
          console.error("Gagal menandai item perlu hitung ulang", recountError);
        }
      }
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
          operationType: true,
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
      if (raced && raced.operationType !== op.operation_type) {
        const message =
          "client_uuid yang sama sudah digunakan untuk tipe operasi yang berbeda.";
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
      if (
        raced &&
        raced.payloadHash !== hash &&
        raced.payloadHash !== legacyHash
      ) {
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
