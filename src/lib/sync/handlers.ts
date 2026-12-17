import bcrypt from "bcrypt";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  calculateStock,
  createKapalStockLimitNotificationsIfCrossed,
  createLowStockNotificationsIfCrossed,
  getStockMap,
} from "@/lib/stock";
import { movementClientUuid, nextGoodsReceiptNumber } from "@/lib/goodsReceipts";
import {
  PENGADAAN_LABELS,
  nextRequestNumber,
  pengadaanStageIndex,
} from "@/lib/requests";
import {
  canonicalSatuan,
  findDuplicateCandidates,
  nextItemCode,
  type DuplicateLookupItem,
} from "@/lib/items";
import { nextStocktakeNumber, stocktakeDifference } from "@/lib/stocktake";
import type { CurrentUser } from "@/lib/auth/dal";
import type { Role } from "@/lib/auth";
import {
  canAccessKapal,
  canAccessOrder,
  getPusatKapal,
  recipientKapalWhere,
  resolveCreateKapalId,
} from "@/lib/kapal";
import {
  PhotoValidationError,
  uploadGoodsReceiptPhoto,
  uploadItemPhoto,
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
  vesselConsumePayloadSchema,
  confirmReceiptPayloadSchema,
  pengadaanUpdatePayloadSchema,
  toolLoanCreatePayloadSchema,
  toolLoanReturnPayloadSchema,
  stockTransferPayloadSchema,
  proposalCreatePayloadSchema,
  proposalFinalizePayloadSchema,
  proposalRefOnlyPayloadSchema,
  proposalRejectPayloadSchema,
  vesselStockInitialPayloadSchema,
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
  REQUEST_CREATE: ["PEMOHON"],
  REQUEST_GUDANG_CHECK: ["GUDANG"],
  // Fase 5: tahap pengadaan boleh digerakkan GUDANG pusat maupun APPROVER
  // kantor (tim ramping) — divalidasi ulang per handler.
  REQUEST_PENGADAAN_UPDATE: ["GUDANG", "APPROVER"],
  REQUEST_APPROVE: ["APPROVER"],
  REQUEST_ISSUE: ["GUDANG"],
  REQUEST_CONFIRM_RECEIPT: ["PEMOHON"],
  PROPOSAL_CREATE: ["PEMOHON"],
  PROPOSAL_WITHDRAW: ["PEMOHON"],
  PROPOSAL_FINALIZE: ["PEMOHON"],
  PROPOSAL_REJECT: ["PEMOHON"],
  VESSEL_CONSUME: ["PEMOHON"],
  VESSEL_STOCK_INITIAL: ["PEMOHON"],
  TOOL_LOAN_CREATE: ["PEMOHON"],
  TOOL_LOAN_RETURN: ["PEMOHON"],
  STOCK_TRANSFER: ["PEMOHON"],
  EMERGENCY_OUTBOUND: ["GUDANG"],
  EMERGENCY_REVIEW: ["APPROVER", "ADMIN"],
  NOTIFICATION_MARK_READ: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"],
  NOTIFICATION_MARK_ALL_READ: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"],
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
  STOCKTAKE_CREATE: ["GUDANG", "PEMOHON"],
  STOCKTAKE_SAVE_COUNTS: ["GUDANG", "PEMOHON"],
  STOCKTAKE_SUBMIT: ["GUDANG", "PEMOHON"],
  STOCKTAKE_APPROVE: ["APPROVER"],
  STOCKTAKE_POST: ["GUDANG", "PEMOHON"],
  STOCKTAKE_CANCEL: ["GUDANG", "PEMOHON", "ADMIN"],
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

export interface OrderLineInput {
  itemId: string | null;
  namaBebas?: string | null;
  ukuranBebas?: string | null;
  satuanBebas?: string | null;
  jumlah: number;
  catatan?: string | null;
}

/**
 * Normalisasi baris order/usulan Fase 4: baris katalog yang sama digabung
 * (jumlah dijumlahkan), baris bebas dipertahankan satu per satu.
 */
export function normalizeOrderLines(
  items: (
    | { item_id: string; jumlah: number; catatan?: string | null }
    | {
        nama_bebas: string;
        ukuran_bebas?: string | null;
        satuan_bebas: string;
        jumlah: number;
        catatan?: string | null;
      }
  )[],
): OrderLineInput[] {
  const catalog = new Map<string, OrderLineInput>();
  const free: OrderLineInput[] = [];
  for (const item of items) {
    if ("item_id" in item) {
      const existing = catalog.get(item.item_id);
      if (existing) {
        existing.jumlah += item.jumlah;
        existing.catatan = existing.catatan ?? item.catatan ?? null;
      } else {
        catalog.set(item.item_id, {
          itemId: item.item_id,
          jumlah: item.jumlah,
          catatan: item.catatan ?? null,
        });
      }
    } else {
      free.push({
        itemId: null,
        namaBebas: item.nama_bebas,
        ukuranBebas: item.ukuran_bebas ?? null,
        satuanBebas: item.satuan_bebas,
        jumlah: item.jumlah,
        catatan: item.catatan ?? null,
      });
    }
  }
  return [...catalog.values(), ...free];
}

/** Fase 4: order keluar kapal hanya boleh difinalkan koordinator kapal itu. */
function assertShipKoordinator(user: CurrentUser): void {
  if (!user.isKoordinator) {
    throw new BusinessConflict(
      "Hanya koordinator kapal yang berwenang melakukan aksi ini.",
    );
  }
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
    throw new BusinessConflict("Rak Gudang Pusat tidak ditemukan.");
  }
}

/** Gudang Pusat atau CONFLICT yang jelas bila belum dibuat (bukan FAILED generik). */
async function getPusatOrConflict(
  tx: Prisma.TransactionClient,
): Promise<{ id: string; kode: string; nama: string; aktif: boolean }> {
  try {
    return await getPusatKapal(tx);
  } catch {
    throw new BusinessConflict(
      "Gudang Pusat (GDG-PUSAT) belum dibuat. Hubungi admin sistem.",
    );
  }
}

/** Pastikan kapal yang dipilih adalah Gudang Pusat dan aktif. */
async function assertPusatKapal(
  tx: Prisma.TransactionClient,
  kapalId: string,
): Promise<void> {
  const kapal = await tx.kapal.findUnique({
    where: { id: kapalId },
    select: { isPusat: true, aktif: true },
  });
  if (!kapal?.aktif || !kapal.isPusat) {
    throw new BusinessConflict(
      "Master katalog/rak hanya boleh dimiliki Gudang Pusat.",
    );
  }
}

/**
 * Semua item wajib aktif dan berasal dari katalog Gudang Pusat.
 * Fase 4: departemen hanya filter tampilan — tidak ada blokir lintas
 * departemen di server.
 */
async function assertItemsFromPusat(
  tx: Prisma.TransactionClient,
  itemIds: string[],
  pusatId: string,
): Promise<void> {
  if (itemIds.length === 0) return;
  const items = await tx.item.findMany({
    where: { id: { in: itemIds }, aktif: true },
    select: { id: true, kode: true, kapalId: true },
  });
  if (
    items.length !== itemIds.length ||
    items.some((item) => item.kapalId !== pusatId)
  ) {
    throw new BusinessConflict(
      "Sebagian barang bukan dari katalog Gudang Pusat atau sedang nonaktif.",
    );
  }
}

/** Petugas GUDANG aktif yang terikat Gudang Pusat. */
async function findPusatGudang(
  tx: Prisma.TransactionClient,
  pusatId: string,
): Promise<{ id: string }[]> {
  return tx.user.findMany({
    where: { role: "GUDANG", aktif: true, kapalId: pusatId },
    select: { id: true },
  });
}

/** Seluruh akun PEMOHON aktif pada satu kapal operasional. */
async function findShipPemohon(
  tx: Prisma.TransactionClient,
  kapalId: string,
): Promise<{ id: string }[]> {
  return tx.user.findMany({
    where: { role: "PEMOHON", aktif: true, kapalId },
    select: { id: true },
  });
}

/** Akses order Model B: pusat/global/level-kapal (lihat `canAccessOrder`). */
function assertOrderAccess(
  user: CurrentUser,
  orderKapalId: string,
  pusatId: string,
  message = "Permintaan tidak ditemukan.",
): void {
  if (!canAccessOrder(user, orderKapalId, pusatId)) {
    throw new BusinessConflict(message);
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

async function resolveProposalId(
  tx: Prisma.TransactionClient,
  payload: { proposal_id?: string; proposal_client_uuid?: string },
  ctx: ProcessContext,
): Promise<string> {
  return resolveEntityId(
    tx,
    { id: payload.proposal_id, clientUuid: payload.proposal_client_uuid },
    ctx,
    "usulan",
  );
}

/** Akun koordinator aktif pada satu kapal operasional. */
async function findShipKoordinator(
  tx: Prisma.TransactionClient,
  kapalId: string,
): Promise<{ id: string }[]> {
  return tx.user.findMany({
    where: {
      role: "PEMOHON",
      aktif: true,
      kapalId,
      isKoordinator: true,
    },
    select: { id: true },
  });
}

/**
 * Fase 5: setelah Barang Masuk supplier tercatat, order Perlu Pengadaan yang
 * sisa kebutuhan seluruh itemnya kini ter-cover stok Gudang Pusat otomatis
 * maju ke TERSEDIA_DI_GUDANG ("Siap Dikirim"). Alokasi virtual FIFO: order
 * tertua lebih dulu mengurangi stok virtual, sehingga stok yang sama tidak
 * menjanjikan dua order sekaligus. Status ini hanya informasi — pengiriman
 * nyata tetap divalidasi stok pusat oleh REQUEST_ISSUE.
 */
async function markPengadaanTersediaIfStockCovers(
  tx: Prisma.TransactionClient,
  user: CurrentUser,
  pusatId: string,
  receivedItemIds: string[],
  nomorSurat: string,
): Promise<void> {
  const candidates = await tx.goodsRequest.findMany({
    where: {
      perluPengadaan: true,
      status: { in: ["DIAJUKAN", "DISETUJUI", "DIKELUARKAN"] },
      pengadaanStatus: { not: "TERSEDIA_DI_GUDANG" },
      items: { some: { itemId: { in: receivedItemIds } } },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      kapalId: true,
      kapal: { select: { kode: true } },
      nomor: true,
      pengadaanStatus: true,
      items: {
        select: { itemId: true, jumlahDiminta: true, jumlahDikeluarkan: true },
      },
    },
  });
  if (candidates.length === 0) return;

  const relevantItemIds = [
    ...new Set(
      candidates.flatMap((candidate) =>
        candidate.items
          .map((row) => row.itemId)
          .filter((id): id is string => Boolean(id)),
      ),
    ),
  ];
  const virtualStock = await getStockMap(relevantItemIds, pusatId, tx);
  const gudangPusatUsers = await findPusatGudang(tx, pusatId);

  for (const candidate of candidates) {
    // Baris bebas yang belum tertaut tidak bisa dinyatakan tersedia.
    if (candidate.items.some((row) => !row.itemId)) continue;
    const remaining = candidate.items.map((row) => ({
      itemId: row.itemId as string,
      qty: row.jumlahDiminta - row.jumlahDikeluarkan,
    }));
    if (!remaining.every((row) => (virtualStock.get(row.itemId) ?? 0) >= row.qty)) {
      continue;
    }
    for (const row of remaining) {
      virtualStock.set(
        row.itemId,
        (virtualStock.get(row.itemId) ?? 0) - row.qty,
      );
    }
    await tx.goodsRequest.update({
      where: { id: candidate.id },
      data: {
        pengadaanStatus: "TERSEDIA_DI_GUDANG",
        pengadaanDiperbaruiPada: new Date(),
      },
    });
    await tx.auditLog.create({
      data: {
        kapalId: candidate.kapalId,
        userId: user.id,
        action: "REQUEST_PENGADAAN_UPDATED",
        entityType: "REQUEST",
        entityId: candidate.id,
        metadata: {
          tahapPengadaan: "TERSEDIA_DI_GUDANG",
          tahapSebelumnya: candidate.pengadaanStatus,
          otomatis: true,
          sebab: "BARANG_MASUK",
          nomorSurat,
        },
      },
    });
    const koordinator = await findShipKoordinator(tx, candidate.kapalId);
    const shipUsers =
      koordinator.length > 0
        ? koordinator
        : await findShipPemohon(tx, candidate.kapalId);
    const recipientIds = [
      ...new Set([
        ...gudangPusatUsers.map((gudang) => gudang.id),
        ...shipUsers.map((pemohon) => pemohon.id),
      ]),
    ];
    if (recipientIds.length > 0) {
      const pesan = `Pengadaan order ${candidate.nomor} [${candidate.kapal.kode}] tersedia di Gudang Pusat (barang masuk ${nomorSurat}). Gudang dapat mengirim ke kapal setelah disetujui kantor.`;
      await tx.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          kapalId: candidate.kapalId,
          pesan,
        })),
      });
    }
  }
}

/** Katalog pusat untuk pemeriksaan duplikat master barang (Fase 4B). */
async function loadPusatItemsForDuplicates(
  tx: Prisma.TransactionClient,
  pusatId: string,
): Promise<DuplicateLookupItem[]> {
  return tx.item.findMany({
    where: { kapalId: pusatId },
    select: {
      id: true,
      kode: true,
      nama: true,
      spesifikasi: true,
      satuan: true,
      kodeImpa: true,
      partNumber: true,
      aktif: true,
    },
    take: 2000,
  });
}

/**
 * Penjaga duplikat: persis sama (nama+ukuran+satuan ternormalisasi) ditolak;
 * kandidat mirip dikembalikan untuk dicatat di audit.
 */
async function assertNoExactItemDuplicate(
  tx: Prisma.TransactionClient,
  pusatId: string,
  candidate: {
    nama: string;
    spesifikasi?: string | null;
    satuan: string;
    kodeImpa?: string | null;
    partNumber?: string | null;
  },
  excludeId?: string,
): Promise<string[]> {
  const existing = await loadPusatItemsForDuplicates(tx, pusatId);
  const { exact, similar } = findDuplicateCandidates(
    existing,
    {
      kode: "",
      nama: candidate.nama,
      spesifikasi: candidate.spesifikasi ?? null,
      satuan: candidate.satuan,
      kodeImpa: candidate.kodeImpa ?? null,
      partNumber: candidate.partNumber ?? null,
    },
    excludeId,
  );
  if (exact.length > 0) {
    const first = exact[0];
    throw new BusinessConflict(
      `Barang yang sama sudah ada di katalog: ${first.kode} — ${first.nama}${first.spesifikasi ? ` (${first.spesifikasi})` : ""}. Pakai barang itu (restock/pilih yang ada) daripada membuat baru.`,
    );
  }
  return similar.map((item) => item.id);
}

/**
 * Pembuatan order resmi bersama (langsung oleh koordinator maupun
 * finalisasi usulan): nomor per kapal, baris katalog+bebas, audit, dan
 * notifikasi gudang pusat dalam satu transaksi pemanggil.
 */
async function createOfficialRequest(
  tx: Prisma.TransactionClient,
  params: {
    user: CurrentUser;
    pusatId: string;
    kapalId: string;
    keperluan: string;
    namaMesin?: string | null;
    lines: OrderLineInput[];
    clientUuid: string;
    auditExtra?: Record<string, unknown>;
  },
): Promise<{ id: string; nomor: string }> {
  const { user, pusatId, kapalId, lines } = params;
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
      pemohonId: user.id,
      keperluan: params.keperluan,
      namaMesin: params.namaMesin || null,
      status: "DIAJUKAN",
      isEmergency: false,
      clientUuid: params.clientUuid,
    },
    select: { id: true },
  });
  if (lines.length > 0) {
    await tx.requestItem.createMany({
      data: lines.map((line) => ({
        requestId: request.id,
        itemId: line.itemId,
        namaBebas: line.itemId ? null : line.namaBebas ?? null,
        ukuranBebas: line.itemId ? null : line.ukuranBebas ?? null,
        satuanBebas: line.itemId ? null : line.satuanBebas ?? null,
        jumlahDiminta: line.jumlah,
        jumlahDikeluarkan: 0,
      })),
    });
  }
  await tx.auditLog.create({
    data: {
      kapalId,
      userId: user.id,
      action: "REQUEST_CREATED",
      entityType: "REQUEST",
      entityId: request.id,
      metadata: {
        nomor,
        namaMesin: params.namaMesin || null,
        clientUuid: params.clientUuid,
        ...(params.auditExtra ?? {}),
      },
    },
  });
  const shipKapal = await tx.kapal.findUnique({
    where: { id: kapalId },
    select: { kode: true },
  });
  const gudangUsers = await findPusatGudang(tx, pusatId);
  if (gudangUsers.length > 0) {
    await tx.notification.createMany({
      data: gudangUsers.map((gudang) => ({
        userId: gudang.id,
        kapalId,
        pesan: `Order baru [${shipKapal?.kode ?? kapalId}] ${nomor} dari ${user.nama} menunggu pengecekan stok Gudang Pusat.`,
      })),
    });
  }
  return { id: request.id, nomor };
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
      // Barang masuk supplier hanya untuk katalog Gudang Pusat.
      const pusat = await getPusatOrConflict(tx);
      if (kapalId !== pusat.id) {
        throw new BusinessConflict(
          "Barang masuk hanya untuk katalog Gudang Pusat.",
        );
      }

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
      const batchByItem = new Map<
        string,
        { nomorBatch: string | null; tanggalKedaluwarsa: Date | null }
      >();
      for (const row of parsed.items) {
        if (!batchByItem.has(row.item_id)) {
          batchByItem.set(row.item_id, {
            nomorBatch: row.nomor_batch || null,
            tanggalKedaluwarsa: row.tanggal_kedaluwarsa ?? null,
          });
        }
      }
      await tx.goodsReceiptItem.createMany({
        data: itemIds.map((itemId) => ({
          receiptId: receipt.id,
          itemId,
          jumlah: merged.get(itemId) ?? 0,
          nomorBatch: batchByItem.get(itemId)?.nomorBatch ?? null,
          tanggalKedaluwarsa:
            batchByItem.get(itemId)?.tanggalKedaluwarsa ?? null,
        })),
      });
      for (const itemId of itemIds) {
        const expiry = batchByItem.get(itemId)?.tanggalKedaluwarsa;
        if (expiry) {
          await tx.item.update({
            where: { id: itemId },
            data: { tanggalKedaluwarsa: expiry },
          });
        }
      }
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
      // Fase 5: barang supplier yang baru masuk bisa menyelesaikan tahap
      // pengadaan order Perlu Pengadaan yang menunggu item ini.
      await markPengadaanTersediaIfStockCovers(
        tx,
        user,
        pusat.id,
        itemIds,
        nomorSurat,
      );
      return {
        entityType: "GOODS_RECEIPT",
        entityId: receipt.id,
        nomor: nomorSurat,
        message: `Barang masuk ${nomorSurat} berhasil dicatat.`,
      };
    }

    case "REQUEST_CREATE": {
      const parsed = parsePayload(requestCreatePayloadSchema, op.payload);
      const lines = normalizeOrderLines(parsed.items);
      const itemIds = lines
        .map((line) => line.itemId)
        .filter((id): id is string => Boolean(id));
      // Model B + Fase 4: order resmi dibuat koordinator kapal operasional
      // terhadap katalog Gudang Pusat; kapal order = kapal pemesan.
      const pusat = await getPusatOrConflict(tx);
      if (!user.kapalId || user.kapalId === pusat.id) {
        throw new BusinessConflict(
          "Order hanya dapat dibuat akun PEMOHON kapal operasional.",
        );
      }
      assertShipKoordinator(user);
      await assertItemsFromPusat(tx, itemIds, pusat.id);
      await assertActiveKapal(tx, user.kapalId);
      const created = await createOfficialRequest(tx, {
        user,
        pusatId: pusat.id,
        kapalId: user.kapalId,
        keperluan: parsed.keperluan,
        namaMesin: parsed.nama_mesin || null,
        lines,
        clientUuid: op.client_uuid,
      });
      return {
        entityType: "REQUEST",
        entityId: created.id,
        nomor: created.nomor,
        message: `Order ${created.nomor} berhasil diajukan ke Gudang Pusat.`,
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
          pemohonId: true,
          items: {
            select: {
              id: true,
              itemId: true,
              namaBebas: true,
              ukuranBebas: true,
              jumlahDiminta: true,
            },
          },
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      const pusat = await getPusatOrConflict(tx);
      assertOrderAccess(user, request.kapalId, pusat.id);
      if (request.status !== "DIAJUKAN") {
        throw new BusinessConflict(
          `Permintaan sudah berstatus ${request.status}, tidak dapat dicek lagi.`,
        );
      }
      // Fase 4: tautkan baris bebas ke master katalog (yang ada atau baru).
      const currentLines = request.items.map((row) => ({ ...row }));
      const linkedMeta: { [key: string]: Prisma.InputJsonValue }[] = [];
      const mergedMeta: { [key: string]: Prisma.InputJsonValue }[] = [];
      for (const link of parsed.links ?? []) {
        const line = currentLines.find((row) => row.id === link.request_item_id);
        if (!line) {
          throw new BusinessConflict("Baris order untuk penautan tidak ditemukan.");
        }
        if (line.itemId) {
          throw new BusinessConflict(
            "Baris order ini sudah tertaut ke barang katalog.",
          );
        }
        if (link.item_id && link.item_baru) {
          throw new BusinessConflict(
            "Penautan baris bebas memilih satu cara: pakai barang yang ada atau buat baru.",
          );
        }
        let targetItemId = link.item_id ?? null;
        let createdItem: { id: string; kode: string } | null = null;
        if (link.item_baru) {
          const draft = link.item_baru;
          if (draft.locationId) {
            await assertLocationKapal(tx, draft.locationId, pusat.id);
          }
          const similarIds = await assertNoExactItemDuplicate(tx, pusat.id, {
            nama: draft.nama,
            spesifikasi: draft.spesifikasi ?? null,
            satuan: draft.satuan,
            kodeImpa: draft.kodeImpa ?? null,
            partNumber: draft.partNumber ?? null,
          });
          const codeRows = await tx.item.findMany({
            where: { kapalId: pusat.id, kode: { startsWith: "BRG-" } },
            select: { kode: true },
          });
          const kode = nextItemCode(codeRows.map((row) => row.kode));
          createdItem = await tx.item.create({
            data: {
              kapalId: pusat.id,
              kode,
              nama: draft.nama,
              spesifikasi: draft.spesifikasi ?? null,
              satuan: draft.satuan,
              kategori: draft.kategori ?? null,
              kodeImpa: draft.kodeImpa ?? null,
              partNumber: draft.partNumber ?? null,
              departemen: draft.departemen ?? "UMUM",
              tanggalKedaluwarsa:
                draft.tanggalKedaluwarsa instanceof Date
                  ? draft.tanggalKedaluwarsa
                  : null,
              stokMinimum: draft.stokMinimum,
              locationId: draft.locationId ?? null,
              aktif: true,
            },
            select: { id: true, kode: true },
          });
          targetItemId = createdItem.id;
          await tx.auditLog.create({
            data: {
              kapalId: pusat.id,
              userId: user.id,
              action: "ITEM_CREATED",
              entityType: "ITEM",
              entityId: createdItem.id,
              metadata: {
                kode,
                nama: draft.nama,
                fromFreeLineRequestId: requestId,
                possibleDuplicateOfIds: similarIds,
              },
            },
          });
        }
        if (!targetItemId) {
          throw new BusinessConflict(
            "Penautan baris bebas wajib memilih barang yang ada atau membuat master baru.",
          );
        }
        const target = await tx.item.findUnique({
          where: { id: targetItemId },
          select: { id: true, kode: true, kapalId: true, aktif: true },
        });
        if (!target?.aktif || target.kapalId !== pusat.id) {
          throw new BusinessConflict(
            "Barang tujuan penautan bukan katalog Gudang Pusat aktif.",
          );
        }
        const existingLine = currentLines.find(
          (row) => row.itemId === target.id && row.id !== line.id,
        );
        if (existingLine) {
          await tx.requestItem.update({
            where: { id: existingLine.id },
            data: { jumlahDiminta: { increment: line.jumlahDiminta } },
          });
          await tx.requestItem.delete({ where: { id: line.id } });
          currentLines.splice(currentLines.indexOf(line), 1);
          const mergeRecord = {
            requestItemId: existingLine.id,
            itemId: target.id,
            kode: target.kode,
            namaBebas: line.namaBebas ?? "",
            ukuranBebas: line.ukuranBebas ?? "",
            jumlahDigabung: line.jumlahDiminta,
          };
          mergedMeta.push(mergeRecord);
          await tx.auditLog.create({
            data: {
              kapalId: request.kapalId,
              userId: user.id,
              action: "REQUEST_ITEM_MERGED",
              entityType: "REQUEST",
              entityId: requestId,
              metadata: mergeRecord,
            },
          });
        } else {
          await tx.requestItem.update({
            where: { id: line.id },
            data: { itemId: target.id },
          });
          line.itemId = target.id;
          linkedMeta.push({
            requestItemId: line.id,
            itemId: target.id,
            kode: target.kode,
            itemBaru: Boolean(createdItem),
          });
        }
      }
      if (currentLines.some((row) => !row.itemId)) {
        throw new BusinessConflict(
          "Masih ada baris barang bebas yang belum tertaut ke katalog. Tautkan ke barang yang ada atau buat master baru terlebih dulu.",
        );
      }
      const catatanGudang = parsed.catatan_gudang ?? null;
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: {
          perluPengadaan: parsed.perlu_pengadaan,
          catatanGudang,
          gudangCheckedAt: new Date(),
          // Fase 5 tahap 1: cek dengan Perlu Pengadaan otomatis membuka
          // tahap Pengajuan pada sub-status pengadaan.
          ...(parsed.perlu_pengadaan
            ? {
                pengadaanStatus: "PENGAJUAN" as const,
                pengadaanDiperbaruiPada: new Date(),
              }
            : {}),
          ...(parsed.estimasi_tersedia_pada !== undefined
            ? { estimasiTersediaPada: parsed.estimasi_tersedia_pada }
            : {}),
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
            estimasiTersediaPada: parsed.estimasi_tersedia_pada ?? null,
            linkedFreeLines: linkedMeta,
            mergedFreeLines: mergedMeta,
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
          userId: request.pemohonId,
          pesan: parsed.perlu_pengadaan
            ? `Order ${request.nomor} ditandai Perlu Pengadaan oleh Gudang Pusat.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`
            : `Order ${request.nomor} sudah dicek Gudang Pusat.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
        },
      ];
      // Semua order yang sudah dicek masuk antrean keputusan kantor:
      // approver global selalu diberi notifikasi dengan label hasil cek
      // terhadap saldo Gudang Pusat.
      const linkedItemIds = currentLines
        .map((row) => row.itemId)
        .filter((id): id is string => Boolean(id));
      const stocks = await getStockMap(linkedItemIds, pusat.id, tx);
      const anyKurang = currentLines.some(
        (row) =>
          row.itemId !== null &&
          (stocks.get(row.itemId) ?? 0) < row.jumlahDiminta,
      );
      const globalApprovers = await tx.user.findMany({
        where: { role: "APPROVER", aktif: true, kapalId: null },
        select: { id: true },
      });
      for (const approver of globalApprovers) {
        notificationsToCreate.push({
          kapalId: request.kapalId,
          userId: approver.id,
          pesan: `Order [${request.kapal.kode}] ${request.nomor} ${
            parsed.perlu_pengadaan
              ? "ditandai Perlu Pengadaan oleh gudang"
              : anyKurang
                ? "sudah dicek gudang (stok pusat kurang)"
                : "sudah dicek gudang (stok pusat cukup)"
          } dan menunggu persetujuan kantor.${catatanGudang ? ` Catatan: ${catatanGudang}` : ""}`,
        });
      }
      await tx.notification.createMany({ data: notificationsToCreate });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Pengecekan permintaan ${request.nomor} berhasil disimpan.`,
      };
    }

    case "REQUEST_PENGADAAN_UPDATE": {
      // Fase 5: GUDANG pusat dan APPROVER kantor global sama-sama boleh
      // menggerakkan tahap pengadaan (tim ramping) — berurutan satu tahap
      // atau tetap pada tahap sama untuk memperbarui PO/catatan/estimasi.
      const parsed = parsePayload(pengadaanUpdatePayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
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
          pemohonId: true,
          perluPengadaan: true,
          pengadaanStatus: true,
          nomorPo: true,
          catatanPengadaan: true,
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      const pusat = await getPusatOrConflict(tx);
      if (user.role === "GUDANG") {
        if (user.kapalId !== pusat.id) {
          throw new BusinessConflict(
            "Tahap pengadaan hanya dapat diubah Gudang Pusat atau approver kantor.",
          );
        }
        assertOrderAccess(user, request.kapalId, pusat.id);
      } else if (user.role === "APPROVER") {
        if (user.kapalId) {
          throw new BusinessConflict(
            "Tahap pengadaan hanya dapat diubah approver kantor (global).",
          );
        }
      } else {
        throw new BusinessConflict(
          "Tahap pengadaan hanya dapat diubah Gudang Pusat atau approver kantor.",
        );
      }
      if (!request.perluPengadaan) {
        throw new BusinessConflict(
          "Order ini tidak ditandai Perlu Pengadaan, jadi tidak punya tahap pengadaan.",
        );
      }
      if (
        request.status !== "DIAJUKAN" &&
        request.status !== "DISETUJUI" &&
        request.status !== "DIKELUARKAN"
      ) {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, tahap pengadaan tidak dapat diubah lagi.`,
        );
      }
      // Order lama yang dicek sebelum Fase 5 dianggap sudah di PENGAJUAN.
      const currentStatus = request.pengadaanStatus ?? "PENGAJUAN";
      const currentIndex = pengadaanStageIndex(currentStatus);
      const targetIndex = pengadaanStageIndex(parsed.tahap);
      if (targetIndex < currentIndex) {
        throw new BusinessConflict(
          `Tahap pengadaan tidak dapat mundur dari ${PENGADAAN_LABELS[currentStatus]} ke ${PENGADAAN_LABELS[parsed.tahap]}.`,
        );
      }
      if (targetIndex > currentIndex + 1) {
        throw new BusinessConflict(
          `Tahap pengadaan harus berurutan: dari ${PENGADAAN_LABELS[currentStatus]} tahap berikutnya adalah ${PENGADAAN_LABELS[parsed.tahap === "PENGIRIMAN_KE_GUDANG" ? "PURCHASING" : "PENGAJUAN"]}.`,
        );
      }
      const nomorPo =
        parsed.nomor_po !== undefined
          ? (parsed.nomor_po || null)
          : request.nomorPo;
      const catatanPengadaan =
        parsed.catatan_pengadaan !== undefined
          ? (parsed.catatan_pengadaan || null)
          : request.catatanPengadaan;
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: {
          pengadaanStatus: parsed.tahap,
          pengadaanDiperbaruiPada: new Date(),
          ...(parsed.nomor_po !== undefined ? { nomorPo } : {}),
          ...(parsed.catatan_pengadaan !== undefined
            ? { catatanPengadaan }
            : {}),
          ...(parsed.estimasi_tersedia_pada !== undefined
            ? { estimasiTersediaPada: parsed.estimasi_tersedia_pada }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: request.kapalId,
          userId: user.id,
          action: "REQUEST_PENGADAAN_UPDATED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            tahapPengadaan: parsed.tahap,
            tahapSebelumnya: currentStatus,
            nomorPo,
            catatanPengadaan,
            estimasiTersediaPada: parsed.estimasi_tersedia_pada ?? null,
          },
        },
      });
      const shipPemohon = await findShipPemohon(tx, request.kapalId);
      const counterpart =
        user.role === "GUDANG"
          ? await tx.user.findMany({
              where: { role: "APPROVER", aktif: true, kapalId: null },
              select: { id: true },
            })
          : await findPusatGudang(tx, pusat.id);
      const recipientIds = [
        ...new Set([
          request.pemohonId,
          ...shipPemohon.map((pemohon) => pemohon.id),
          ...counterpart.map((other) => other.id),
        ]),
      ].filter((id) => id !== user.id);
      if (recipientIds.length > 0) {
        const suffixParts = [
          nomorPo ? `PO ${nomorPo}` : null,
          catatanPengadaan,
        ].filter(Boolean);
        await tx.notification.createMany({
          data: recipientIds.map((userId) => ({
            userId,
            kapalId: request.kapalId,
            pesan: `Pengadaan order ${request.nomor} [${request.kapal.kode}] kini tahap ${PENGADAAN_LABELS[parsed.tahap]}.${suffixParts.length ? ` ${suffixParts.join(" · ")}` : ""}`,
          })),
        });
      }
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Tahap pengadaan order ${request.nomor} kini ${PENGADAAN_LABELS[parsed.tahap]}.`,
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
          pemohonId: true,
          perluPengadaan: true,
          pengadaanStatus: true,
          gudangCheckedAt: true,
        },
      });
      if (!request) {
        throw new BusinessConflict("Permintaan tidak ditemukan.");
      }
      // Model B: keputusan order hanya oleh approver kantor (global).
      if (user.kapalId) {
        throw new BusinessConflict(
          "Order hanya dapat diputuskan approver kantor (global), bukan approver terikat kapal.",
        );
      }
      if (request.status !== "DIAJUKAN") {
        throw new BusinessConflict(
          `Permintaan sudah berstatus ${request.status}, tidak dapat diputuskan lagi.`,
        );
      }
      if (!request.gudangCheckedAt) {
        throw new BusinessConflict(
          "Permintaan belum diperiksa gudang. Tunggu pengecekan stok gudang terlebih dahulu.",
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
      // Fase 5: persetujuan kantor atas order Perlu Pengadaan sekaligus
      // membuka tahap 2 Purchasing (bila belum maju lewat jalur manual).
      const autoKePurchasing =
        parsed.keputusan === "DISETUJUI" &&
        request.perluPengadaan &&
        (!request.pengadaanStatus ||
          request.pengadaanStatus === "PENGAJUAN");
      if (autoKePurchasing) {
        const tahapSebelumnya = request.pengadaanStatus ?? "PENGAJUAN";
        await tx.goodsRequest.update({
          where: { id: requestId },
          data: {
            pengadaanStatus: "PURCHASING",
            pengadaanDiperbaruiPada: new Date(),
          },
        });
        await tx.auditLog.create({
          data: {
            kapalId: request.kapalId,
            userId: user.id,
            action: "REQUEST_PENGADAAN_UPDATED",
            entityType: "REQUEST",
            entityId: requestId,
            metadata: {
              tahapPengadaan: "PURCHASING",
              tahapSebelumnya,
              otomatis: true,
              sebab: "PERSETUJUAN_KANTOR",
            },
          },
        });
      }
      const pusat = await getPusatOrConflict(tx);
      const gudangPusatUsers = await findPusatGudang(tx, pusat.id);
      const shipPemohon = await findShipPemohon(tx, request.kapalId);
      const recipientIds = [
        ...new Set([
          request.pemohonId,
          ...gudangPusatUsers.map((g) => g.id),
          ...shipPemohon.map((p) => p.id),
        ]),
      ];
      await tx.notification.createMany({
        data: recipientIds.map((userId) => ({
          userId,
          kapalId: request.kapalId,
          pesan:
            parsed.keputusan === "DISETUJUI"
              ? autoKePurchasing
                ? `Order ${request.nomor} DISETUJUI kantor dan masuk tahap Purchasing (pengadaan). Catatan: ${parsed.catatan}`
                : `Order ${request.nomor} DISETUJUI kantor. Catatan: ${parsed.catatan}`
              : `Order ${request.nomor} DITOLAK kantor. Catatan: ${parsed.catatan}`,
        })),
      });
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: `Order ${request.nomor} ${parsed.keputusan === "DISETUJUI" ? "disetujui" : "ditolak"}.`,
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
          pemohonId: true,
          perluPengadaan: true,
          gudangCheckedAt: true,
          nomorPengiriman: true,
          catatanPengiriman: true,
          dikirimPada: true,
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
      const pusat = await getPusatOrConflict(tx);
      assertOrderAccess(user, request.kapalId, pusat.id);
      // Model B + Fase 3: REQUEST_ISSUE adalah pengiriman Gudang Pusat →
      // kapal, wajib sudah disetujui kantor. Pengiriman boleh bertahap:
      // status DISETUJUI (sebagian terkirim) atau DIKELUARKAN (lanjutan)
      // sama-sama menerima pengiriman berikutnya sampai sisa habis.
      if (
        request.status !== "DISETUJUI" &&
        request.status !== "DIKELUARKAN"
      ) {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, belum dapat dikirim.`,
        );
      }
      if (request.items.some((row) => !row.itemId)) {
        throw new BusinessConflict(
          "Masih ada baris barang bebas yang belum tertaut ke katalog. Tautkan dulu pada tahap cek gudang.",
        );
      }

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`,
      );
      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: { in: itemIds }, kapalId: pusat.id },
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
            `Jumlah dikeluarkan ${requestItem.item?.kode ?? itemId} melebihi sisa yang disetujui (${sisa}).`,
          );
        }
        const stock = calculateStock(movementsByItem.get(itemId) ?? []);
        if (jumlah > stock) {
          throw new BusinessConflict(
            `Jumlah dikirim ${requestItem.item?.kode ?? itemId} melebihi stok Gudang Pusat tersedia (${stock}). Stok tidak boleh negatif.`,
          );
        }
        issuedMeta.push({
          itemId,
          kode: requestItem.item?.kode ?? itemId,
          jumlah,
          stockBefore: stock,
        });
      }

      await tx.stockMovement.createMany({
        data: issuedMeta.map((row) => ({
          kapalId: pusat.id,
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
          movementKapalId: pusat.id,
          movementKapalKode: pusat.kode,
          stockBefore: row.stockBefore,
          stockAfter: row.stockBefore - row.jumlah,
          refNomor: request.nomor,
        });
        await tx.requestItem.update({
          where: { requestId_itemId: { requestId, itemId: row.itemId } },
          data: { jumlahDikeluarkan: { increment: row.jumlah } },
        });
      }
      const fullyShipped = request.items.every(
        (item) =>
          item.jumlahDikeluarkan +
            (item.itemId ? (merged.get(item.itemId) ?? 0) : 0) >=
          item.jumlahDiminta,
      );
      await tx.goodsRequest.update({
        where: { id: requestId },
        data: {
          status: fullyShipped ? "DIKELUARKAN" : "DISETUJUI",
          nomorPengiriman:
            parsed.nomor_pengiriman || request.nomorPengiriman || null,
          catatanPengiriman:
            parsed.catatan_pengiriman || request.catatanPengiriman || null,
          dikirimPada: request.dikirimPada ?? new Date(),
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: request.kapalId,
          userId: user.id,
          action: "REQUEST_ISSUED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            nomor: request.nomor,
            nomorPengiriman: parsed.nomor_pengiriman || null,
            pengirimanSebagian: !fullyShipped,
            items: issuedMeta,
            issueClientUuid: op.client_uuid,
          },
        },
      });
      const shipPemohon = await findShipPemohon(tx, request.kapalId);
      if (shipPemohon.length > 0) {
        await tx.notification.createMany({
          data: shipPemohon.map((pemohon) => ({
            kapalId: request.kapalId,
            userId: pemohon.id,
            pesan: fullyShipped
              ? `Pengiriman order ${request.nomor} sudah dikirim dari Gudang Pusat. Konfirmasi terima saat barang tiba di kapal.`
              : `Sebagian order ${request.nomor} sudah dikirim dari Gudang Pusat (pengiriman bertahap). Konfirmasi terima saat barang tiba di kapal.`,
          })),
        });
      }
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message: fullyShipped
          ? `Order ${request.nomor} berhasil dikirim ke kapal.`
          : `Sebagian order ${request.nomor} berhasil dikirim; sisa masih menunggu pengiriman berikutnya.`,
      };
    }

    case "REQUEST_CONFIRM_RECEIPT": {
      const parsed = parsePayload(confirmReceiptPayloadSchema, op.payload);
      const requestId = await resolveRequestId(tx, parsed, ctx);
      // Kunci baris dulu: konfirmasi ganda dua kru kapal yang sama
      // terserialisasi dan tidak dapat membuat MASUK ganda.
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
          diterimaPada: true,
          items: {
            select: {
              itemId: true,
              jumlahDiminta: true,
              jumlahDikeluarkan: true,
              jumlahDiterima: true,
              item: { select: { kode: true } },
            },
          },
        },
      });
      // Fase 4: penerimaan hanya oleh koordinator kapal pemesan.
      if (!request || !user.kapalId || user.kapalId !== request.kapalId) {
        throw new BusinessConflict("Permintaan bukan milik kapal Anda.");
      }
      assertShipKoordinator(user);
      if (request.items.some((row) => !row.itemId)) {
        throw new BusinessConflict(
          "Masih ada baris barang bebas yang belum tertaut ke katalog.",
        );
      }
      if (request.status !== "DISETUJUI" && request.status !== "DIKELUARKAN") {
        throw new BusinessConflict(
          `Permintaan berstatus ${request.status}, belum dapat dikonfirmasi.`,
        );
      }
      // Fase 3: jumlah diterima per item boleh parsial. Payload lama tanpa
      // items berarti terima penuh sisa yang sudah dikirim.
      const receivedByItem = new Map<string, number>();
      if (parsed.items) {
        for (const row of parsed.items) {
          receivedByItem.set(
            row.item_id,
            (receivedByItem.get(row.item_id) ?? 0) + row.jumlah_diterima,
          );
        }
        for (const itemId of receivedByItem.keys()) {
          if (!request.items.some((row) => row.itemId === itemId)) {
            throw new BusinessConflict(
              "Sebagian barang tidak termasuk dalam permintaan ini.",
            );
          }
        }
      }
      const receivedItems = request.items
        .map((row) => {
          const sisaTerima = row.jumlahDikeluarkan - row.jumlahDiterima;
          const qty = parsed.items
            ? (receivedByItem.get(row.itemId ?? "") ?? 0)
            : sisaTerima;
          if (qty > sisaTerima) {
            throw new BusinessConflict(
              `Jumlah diterima ${row.item?.kode ?? row.itemId ?? "barang"} melebihi sisa yang sudah dikirim dan belum diterima (${sisaTerima}).`,
            );
          }
          return {
            itemId: row.itemId ?? "",
            kode: row.item?.kode ?? row.itemId ?? "barang",
            jumlah: qty,
          };
        })
        .filter((row) => row.jumlah > 0);
      const totalReceivedNow = receivedItems.reduce(
        (sum, row) => sum + row.jumlah,
        0,
      );
      const closeWithDiscrepancy =
        parsed.selesaikan_dengan_selisih === true;
      if (totalReceivedNow === 0 && !closeWithDiscrepancy) {
        throw new BusinessConflict(
          "Jumlah diterima masih kosong. Isi jumlah yang benar-benar tiba, atau tandai selesai dengan selisih.",
        );
      }

      if (receivedItems.length > 0) {
        // Saldo kapal sebelum penerimaan: bahan notif anti-menumpuk (>=4).
        const shipStockBefore = await getStockMap(
          receivedItems.map((row) => row.itemId),
          request.kapalId,
          tx,
        );
        await tx.stockMovement.createMany({
          data: receivedItems.map((row) => ({
            kapalId: request.kapalId,
            itemId: row.itemId,
            tipe: "MASUK" as const,
            jumlah: row.jumlah,
            refType: "REQUEST_RECEIVE",
            refId: requestId,
            userId: user.id,
            clientUuid: movementClientUuid(
              op.client_uuid,
              `RECEIVE:${row.itemId}`,
            ),
          })),
        });
        for (const row of receivedItems) {
          await tx.requestItem.update({
            where: {
              requestId_itemId: { requestId, itemId: row.itemId },
            },
            data: { jumlahDiterima: { increment: row.jumlah } },
          });
          const stockBefore = shipStockBefore.get(row.itemId) ?? 0;
          await createKapalStockLimitNotificationsIfCrossed(tx, {
            itemId: row.itemId,
            movementKapalId: request.kapalId,
            stockBefore,
            stockAfter: stockBefore + row.jumlah,
            refNomor: request.nomor,
          });
        }
      }

      const cumReceived = (itemId: string | null) =>
        (request.items.find((row) => row.itemId === itemId)?.jumlahDiterima ??
          0) +
        (receivedItems.find((row) => row.itemId === itemId)?.jumlah ?? 0);
      const fullyReceived = request.items.every(
        (row) => cumReceived(row.itemId) >= row.jumlahDikeluarkan,
      );
      const fullyShipped = request.items.every(
        (row) => row.jumlahDikeluarkan >= row.jumlahDiminta,
      );
      const selisihItems = request.items
        .map((row) => ({
          itemId: row.itemId ?? "",
          kode: row.item?.kode ?? row.itemId ?? "barang",
          selisih: row.jumlahDikeluarkan - cumReceived(row.itemId),
        }))
        .filter((row) => row.selisih > 0);
      const statusNext = closeWithDiscrepancy
        ? "SELESAI"
        : fullyReceived && fullyShipped
          ? "SELESAI"
          : fullyReceived
            ? "DISETUJUI"
            : "DIKELUARKAN";

      await tx.goodsRequest.update({
        where: { id: requestId },
        data: {
          status: statusNext,
          ...(statusNext === "SELESAI"
            ? {
                diterimaPada: request.diterimaPada ?? new Date(),
                diterimaOlehId: user.id,
              }
            : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: request.kapalId,
          userId: user.id,
          action: "REQUEST_RECEIPT_CONFIRMED",
          entityType: "REQUEST",
          entityId: requestId,
          metadata: {
            nomor: request.nomor,
            items: receivedItems,
            selisih: selisihItems,
            selesaikanDenganSelisih: closeWithDiscrepancy,
            statusSetelah: statusNext,
          },
        },
      });
      if (statusNext === "SELESAI") {
        const pusat = await getPusatOrConflict(tx);
        const gudangPusatUsers = await findPusatGudang(tx, pusat.id);
        if (gudangPusatUsers.length > 0) {
          await tx.notification.createMany({
            data: gudangPusatUsers.map((gudang) => ({
              userId: gudang.id,
              kapalId: request.kapalId,
              pesan:
                closeWithDiscrepancy && selisihItems.length > 0
                  ? `Order ${request.nomor} selesai diterima di kapal dengan selisih (${selisihItems.map((s) => `${s.kode} kurang ${s.selisih}`).join(", ")}).`
                  : `Order ${request.nomor} telah diterima di kapal (SELESAI).`,
            })),
          });
        }
      }
      return {
        entityType: "REQUEST",
        entityId: requestId,
        nomor: request.nomor,
        message:
          statusNext === "SELESAI"
            ? `Penerimaan order ${request.nomor} selesai dikonfirmasi dan masuk ke stok kapal.`
            : fullyReceived
              ? `Sebagian penerimaan order ${request.nomor} tercatat; menunggu pengiriman berikutnya.`
              : `Sebagian penerimaan order ${request.nomor} tercatat di stok kapal.`,
      };
    }

    case "PROPOSAL_CREATE": {
      const parsed = parsePayload(proposalCreatePayloadSchema, op.payload);
      const lines = normalizeOrderLines(parsed.items);
      const itemIds = lines
        .map((line) => line.itemId)
        .filter((id): id is string => Boolean(id));
      const pusat = await getPusatOrConflict(tx);
      if (
        user.role !== "PEMOHON" ||
        !user.kapalId ||
        user.kapalId === pusat.id
      ) {
        throw new BusinessConflict(
          "Usulan hanya dapat dibuat akun PEMOHON kapal operasional.",
        );
      }
      await assertItemsFromPusat(tx, itemIds, pusat.id);
      await assertActiveKapal(tx, user.kapalId);
      const kapalId = user.kapalId;
      const proposal = await tx.shipProposal.create({
        data: {
          kapalId,
          pengusulId: user.id,
          keperluan: parsed.keperluan,
          namaMesin: parsed.nama_mesin || null,
          status: "MENUNGGU_KOORDINATOR",
          mendesak: parsed.mendesak ?? false,
          clientUuid: op.client_uuid,
          items: {
            create: lines.map((line) => ({
              itemId: line.itemId,
              namaBebas: line.itemId ? null : line.namaBebas ?? null,
              ukuranBebas: line.itemId ? null : line.ukuranBebas ?? null,
              satuanBebas: line.itemId ? null : line.satuanBebas ?? null,
              jumlah: line.jumlah,
              catatan: line.catatan ?? null,
            })),
          },
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "PROPOSAL_CREATED",
          entityType: "SHIP_PROPOSAL",
          entityId: proposal.id,
          metadata: {
            keperluan: parsed.keperluan,
            mendesak: parsed.mendesak ?? false,
            clientUuid: op.client_uuid,
            lineCount: lines.length,
          },
        },
      });
      const koordinatorUsers = await findShipKoordinator(tx, kapalId);
      const notifyIds = koordinatorUsers
        .map((k) => k.id)
        .filter((id) => id !== user.id);
      if (notifyIds.length > 0) {
        await tx.notification.createMany({
          data: notifyIds.map((userId) => ({
            userId,
            kapalId,
            pesan: `Usulan baru${parsed.mendesak ? " mendesak" : ""} dari ${user.nama} menunggu finalisasi koordinator. Keperluan: ${parsed.keperluan}`,
          })),
        });
      }
      return {
        entityType: "SHIP_PROPOSAL",
        entityId: proposal.id,
        nomor: null,
        message: "Usulan berhasil dikirim ke koordinator kapal.",
      };
    }

    case "PROPOSAL_WITHDRAW": {
      const parsed = parsePayload(proposalRefOnlyPayloadSchema, op.payload);
      const proposalId = await resolveProposalId(tx, parsed, ctx);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM ship_proposals WHERE id = ${proposalId}::uuid FOR UPDATE`,
      );
      const proposal = await tx.shipProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, kapalId: true, pengusulId: true, status: true },
      });
      if (!proposal || proposal.pengusulId !== user.id) {
        throw new BusinessConflict("Usulan tidak ditemukan.");
      }
      if (proposal.status !== "MENUNGGU_KOORDINATOR") {
        throw new BusinessConflict(
          "Usulan sudah diproses koordinator dan tidak dapat ditarik.",
        );
      }
      await tx.shipProposal.update({
        where: { id: proposal.id },
        data: { status: "DITARIK" },
      });
      await tx.auditLog.create({
        data: {
          kapalId: proposal.kapalId,
          userId: user.id,
          action: "PROPOSAL_WITHDRAWN",
          entityType: "SHIP_PROPOSAL",
          entityId: proposal.id,
          metadata: { clientUuid: op.client_uuid },
        },
      });
      return {
        entityType: "SHIP_PROPOSAL",
        entityId: proposal.id,
        nomor: null,
        message: "Usulan ditarik kembali.",
      };
    }

    case "PROPOSAL_FINALIZE": {
      const parsed = parsePayload(proposalFinalizePayloadSchema, op.payload);
      const proposalId = await resolveProposalId(tx, parsed, ctx);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM ship_proposals WHERE id = ${proposalId}::uuid FOR UPDATE`,
      );
      const proposal = await tx.shipProposal.findUnique({
        where: { id: proposalId },
        select: {
          id: true,
          kapalId: true,
          pengusulId: true,
          pengusul: { select: { nama: true } },
          keperluan: true,
          namaMesin: true,
          status: true,
          items: {
            select: {
              id: true,
              itemId: true,
              namaBebas: true,
              ukuranBebas: true,
              satuanBebas: true,
              jumlah: true,
              catatan: true,
            },
          },
        },
      });
      if (!proposal || !user.kapalId || proposal.kapalId !== user.kapalId) {
        throw new BusinessConflict("Usulan bukan milik kapal Anda.");
      }
      assertShipKoordinator(user);
      if (proposal.status !== "MENUNGGU_KOORDINATOR") {
        throw new BusinessConflict(
          "Usulan sudah diproses dan tidak dapat difinalkan lagi.",
        );
      }
      const pusat = await getPusatOrConflict(tx);
      const adjustments = new Map(
        (parsed.adjustments ?? []).map((row) => [
          row.proposal_item_id,
          row.jumlah_final,
        ]),
      );
      const sourceMeta: { [key: string]: Prisma.InputJsonValue }[] = [];
      const finalLines: OrderLineInput[] = [];
      const catalogByItem = new Map<string, OrderLineInput>();
      for (const item of proposal.items) {
        const finalQty = adjustments.get(item.id) ?? item.jumlah;
        if (finalQty <= 0) continue;
        sourceMeta.push({
          proposalItemId: item.id,
          pengusulId: proposal.pengusulId,
          pengusulNama: proposal.pengusul.nama,
          itemId: item.itemId ?? "",
          namaBebas: item.namaBebas ?? "",
          ukuranBebas: item.ukuranBebas ?? "",
          catatan: item.catatan ?? "",
          jumlahUsulan: item.jumlah,
          jumlahFinal: finalQty,
        });
        if (item.itemId) {
          const existing = catalogByItem.get(item.itemId);
          if (existing) {
            existing.jumlah += finalQty;
          } else {
            const line: OrderLineInput = {
              itemId: item.itemId,
              jumlah: finalQty,
              catatan: item.catatan ?? null,
            };
            catalogByItem.set(item.itemId, line);
            finalLines.push(line);
          }
        } else {
          finalLines.push({
            itemId: null,
            namaBebas: item.namaBebas ?? null,
            ukuranBebas: item.ukuranBebas ?? null,
            satuanBebas: item.satuanBebas ?? null,
            jumlah: finalQty,
            catatan: item.catatan ?? null,
          });
        }
      }
      if (finalLines.length === 0) {
        throw new BusinessConflict(
          "Semua baris usulan kosong/dibuang. Finalisasi dibatalkan.",
        );
      }
      const catalogIds = finalLines
        .map((line) => line.itemId)
        .filter((id): id is string => Boolean(id));
      await assertItemsFromPusat(tx, catalogIds, pusat.id);
      await assertActiveKapal(tx, proposal.kapalId);
      const created = await createOfficialRequest(tx, {
        user,
        pusatId: pusat.id,
        kapalId: proposal.kapalId,
        keperluan: proposal.keperluan,
        namaMesin: proposal.namaMesin,
        lines: finalLines,
        clientUuid: op.client_uuid,
        auditExtra: {
          proposalId: proposal.id,
          pengusulId: proposal.pengusulId,
          catatanKoordinator: parsed.catatan_final ?? null,
          sourceLines: sourceMeta,
        },
      });
      await tx.shipProposal.update({
        where: { id: proposal.id },
        data: {
          status: "DIFINALKAN",
          finalRequestId: created.id,
          catatanKoordinator: parsed.catatan_final ?? null,
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: proposal.kapalId,
          userId: user.id,
          action: "PROPOSAL_FINALIZED",
          entityType: "SHIP_PROPOSAL",
          entityId: proposal.id,
          metadata: {
            requestId: created.id,
            requestNomor: created.nomor,
            clientUuid: op.client_uuid,
            sourceLines: sourceMeta,
          },
        },
      });
      await tx.notification.create({
        data: {
          userId: proposal.pengusulId,
          kapalId: proposal.kapalId,
          pesan: `Usulan Anda difinalkan koordinator menjadi order ${created.nomor}.`,
        },
      });
      return {
        entityType: "SHIP_PROPOSAL",
        entityId: proposal.id,
        nomor: created.nomor,
        message: `Usulan difinalkan menjadi order ${created.nomor}.`,
      };
    }

    case "PROPOSAL_REJECT": {
      const parsed = parsePayload(proposalRejectPayloadSchema, op.payload);
      const proposalId = await resolveProposalId(tx, parsed, ctx);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM ship_proposals WHERE id = ${proposalId}::uuid FOR UPDATE`,
      );
      const proposal = await tx.shipProposal.findUnique({
        where: { id: proposalId },
        select: { id: true, kapalId: true, pengusulId: true, status: true },
      });
      if (!proposal || !user.kapalId || proposal.kapalId !== user.kapalId) {
        throw new BusinessConflict("Usulan bukan milik kapal Anda.");
      }
      assertShipKoordinator(user);
      if (proposal.status !== "MENUNGGU_KOORDINATOR") {
        throw new BusinessConflict(
          "Usulan sudah diproses dan tidak dapat ditolak lagi.",
        );
      }
      await tx.shipProposal.update({
        where: { id: proposal.id },
        data: { status: "DITOLAK", catatanKoordinator: parsed.catatan },
      });
      await tx.auditLog.create({
        data: {
          kapalId: proposal.kapalId,
          userId: user.id,
          action: "PROPOSAL_REJECTED",
          entityType: "SHIP_PROPOSAL",
          entityId: proposal.id,
          metadata: { catatan: parsed.catatan, clientUuid: op.client_uuid },
        },
      });
      await tx.notification.create({
        data: {
          userId: proposal.pengusulId,
          kapalId: proposal.kapalId,
          pesan: `Usulan Anda ditolak koordinator. Catatan: ${parsed.catatan}`,
        },
      });
      return {
        entityType: "SHIP_PROPOSAL",
        entityId: proposal.id,
        nomor: null,
        message: "Usulan ditolak dengan catatan.",
      };
    }

    case "VESSEL_STOCK_INITIAL": {
      const parsed = parsePayload(vesselStockInitialPayloadSchema, op.payload);
      const merged = mergeItems(parsed.items);
      const pusat = await getPusatOrConflict(tx);
      if (
        user.role !== "PEMOHON" ||
        !user.kapalId ||
        user.kapalId === pusat.id
      ) {
        throw new BusinessConflict(
          "Stok awal kapal hanya oleh akun PEMOHON kapal operasional.",
        );
      }
      assertShipKoordinator(user);
      const kapalId = user.kapalId;
      await assertActiveKapal(tx, kapalId);
      const shipKapal = await tx.kapal.findUnique({
        where: { id: kapalId },
        select: { kode: true },
      });
      const itemIds = [...merged.keys()];
      await assertItemsFromPusat(tx, itemIds, pusat.id);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id::text IN (${Prisma.join(itemIds)}) ORDER BY id FOR UPDATE`,
      );
      const existingMovements = await tx.stockMovement.groupBy({
        by: ["itemId"],
        where: { itemId: { in: itemIds }, kapalId },
        _count: { _all: true },
      });
      if (existingMovements.length > 0) {
        throw new BusinessConflict(
          "Sebagian barang sudah pernah bermutasi di kapal ini. Stok awal hanya untuk pencatatan pertama; koreksi berikutnya lewat opname kapal.",
        );
      }
      const items = await tx.item.findMany({
        where: { id: { in: itemIds } },
        select: { id: true, kode: true },
      });
      const kodeById = new Map(items.map((item) => [item.id, item.kode]));
      await tx.stockMovement.createMany({
        data: itemIds.map((itemId) => ({
          kapalId,
          itemId,
          tipe: "MASUK" as const,
          jumlah: merged.get(itemId) ?? 0,
          refType: "STOK_AWAL",
          refId: null,
          catatan: "Stok awal kapal (pencatatan cut-off)",
          userId: user.id,
          clientUuid: movementClientUuid(op.client_uuid, `INITIAL:${itemId}`),
        })),
      });
      // Belum pernah bermutasi (cek di atas) berarti saldo sebelum = 0.
      for (const itemId of itemIds) {
        await createKapalStockLimitNotificationsIfCrossed(tx, {
          itemId,
          movementKapalId: kapalId,
          movementKapalKode: shipKapal?.kode,
          stockBefore: 0,
          stockAfter: merged.get(itemId) ?? 0,
          refNomor: "stok awal kapal",
        });
      }
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "VESSEL_STOCK_INITIALIZED",
          entityType: "SHIP_PROPOSAL",
          entityId: null,
          metadata: {
            clientUuid: op.client_uuid,
            items: itemIds.map((itemId) => ({
              itemId,
              kode: kodeById.get(itemId) ?? itemId,
              jumlah: merged.get(itemId) ?? 0,
            })),
          },
        },
      });
      return {
        entityType: "STOCK_MOVEMENT",
        entityId: null,
        nomor: null,
        message: `Stok awal ${itemIds.length} barang tercatat di kapal.`,
      };
    }

    case "VESSEL_CONSUME": {
      const parsed = parsePayload(vesselConsumePayloadSchema, op.payload);
      // Pemakaian di kapal hanya oleh akun PEMOHON kapal operasional
      // (bukan pusat/global) — dicek ulang di sini meski route sync sudah
      // memetakan role, agar handler aman dipanggil langsung.
      const pusat = await getPusatOrConflict(tx);
      if (
        user.role !== "PEMOHON" ||
        !user.kapalId ||
        user.kapalId === pusat.id
      ) {
        throw new BusinessConflict(
          "Pemakaian hanya dapat dicatat akun PEMOHON kapal operasional.",
        );
      }
      const kapalId = user.kapalId;
      await assertActiveKapal(tx, kapalId);
      const shipKapal = await tx.kapal.findUnique({
        where: { id: kapalId },
        select: { kode: true },
      });

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id = ${parsed.item_id}::uuid FOR UPDATE`,
      );
      const item = await tx.item.findUnique({
        where: { id: parsed.item_id },
        select: {
          id: true,
          kapalId: true,
          kode: true,
          aktif: true,
          departemen: true,
        },
      });
      // Fase 4: item nonaktif tetap boleh dipakai dari saldo kapal yang
      // sudah ada (stoknya yang membatasi); departemen hanya filter UI.
      if (!item || item.kapalId !== pusat.id) {
        throw new BusinessConflict(
          "Barang tidak ditemukan di katalog Gudang Pusat.",
        );
      }
      const grouped = await tx.stockMovement.groupBy({
        by: ["tipe"],
        where: { itemId: item.id, kapalId },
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
          `Jumlah pemakaian ${item.kode} melebihi stok kapal tersedia (${stock}). Stok tidak boleh negatif.`,
        );
      }

      const catatanParts = [
        parsed.nama_mesin ? `[${parsed.nama_mesin}]` : null,
        parsed.keperluan,
        `Dipakai oleh ${parsed.dipakai_oleh}`,
      ].filter(Boolean);
      const movement = await tx.stockMovement.create({
        data: {
          kapalId,
          itemId: item.id,
          tipe: "KELUAR",
          jumlah: parsed.jumlah,
          refType: "PEMAKAIAN_KAPAL",
          refId: null,
          catatan: catatanParts.join(" · "),
          userId: user.id,
          clientUuid: movementClientUuid(
            op.client_uuid,
            `CONSUME:${item.id}`,
          ),
        },
        select: { id: true },
      });
      await createLowStockNotificationsIfCrossed(tx, {
        itemId: item.id,
        movementKapalId: kapalId,
        movementKapalKode: shipKapal?.kode,
        stockBefore: stock,
        stockAfter: stock - parsed.jumlah,
        refNomor: "pemakaian di kapal",
      });
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "VESSEL_ITEM_CONSUMED",
          entityType: "STOCK_MOVEMENT",
          entityId: movement.id,
          metadata: {
            itemId: item.id,
            kode: item.kode,
            jumlah: parsed.jumlah,
            namaMesin: parsed.nama_mesin || null,
            dipakaiOleh: parsed.dipakai_oleh,
            keperluan: parsed.keperluan,
            clientUuid: op.client_uuid,
          },
        },
      });
      return {
        entityType: "STOCK_MOVEMENT",
        entityId: movement.id,
        nomor: item.kode,
        message: `Pemakaian ${item.kode} x${parsed.jumlah} tercatat di stok kapal.`,
      };
    }

    case "TOOL_LOAN_CREATE": {
      const parsed = parsePayload(toolLoanCreatePayloadSchema, op.payload);
      const pusat = await getPusatOrConflict(tx);
      if (
        user.role !== "PEMOHON" ||
        !user.kapalId ||
        user.kapalId === pusat.id
      ) {
        throw new BusinessConflict(
          "Peminjaman tools hanya oleh akun PEMOHON kapal operasional.",
        );
      }
      const kapalId = user.kapalId;
      await assertActiveKapal(tx, kapalId);
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id = ${parsed.item_id}::uuid FOR UPDATE`,
      );
      const item = await tx.item.findUnique({
        where: { id: parsed.item_id },
        select: {
          id: true,
          kapalId: true,
          kode: true,
          aktif: true,
          departemen: true,
        },
      });
      if (!item || !item.aktif || item.kapalId !== pusat.id) {
        throw new BusinessConflict(
          "Barang tidak ditemukan di katalog Gudang Pusat atau sedang nonaktif.",
        );
      }
      const grouped = await tx.stockMovement.groupBy({
        by: ["tipe"],
        where: { itemId: item.id, kapalId },
        _sum: { jumlah: true },
      });
      const stock = calculateStock(
        grouped.map((row) => ({
          tipe: row.tipe,
          jumlah: row._sum.jumlah ?? 0,
        })),
      );
      const activeLoans = await tx.toolLoan.count({
        where: { itemId: item.id, kapalId, tanggalKembali: null },
      });
      if (stock - activeLoans < 1) {
        throw new BusinessConflict(
          `Tidak ada ${item.kode} yang tersedia dipinjam di kapal (stok ${stock}, sedang dipinjam ${activeLoans}).`,
        );
      }
      const loan = await tx.toolLoan.create({
        data: {
          kapalId,
          itemId: item.id,
          dipinjamOleh: parsed.dipinjam_oleh,
          keperluan: parsed.keperluan || null,
          createdById: user.id,
          clientUuid: op.client_uuid,
        },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          kapalId,
          userId: user.id,
          action: "TOOL_LOAN_CREATED",
          entityType: "TOOL_LOAN",
          entityId: loan.id,
          metadata: {
            itemId: item.id,
            kode: item.kode,
            dipinjamOleh: parsed.dipinjam_oleh,
            keperluan: parsed.keperluan || null,
          },
        },
      });
      return {
        entityType: "TOOL_LOAN",
        entityId: loan.id,
        nomor: item.kode,
        message: `Peminjaman ${item.kode} kepada ${parsed.dipinjam_oleh} tercatat.`,
      };
    }

    case "TOOL_LOAN_RETURN": {
      const parsed = parsePayload(toolLoanReturnPayloadSchema, op.payload);
      const loan = await tx.toolLoan.findUnique({
        where: { id: parsed.loan_id },
        select: {
          id: true,
          kapalId: true,
          tanggalKembali: true,
          item: { select: { kode: true } },
        },
      });
      if (!loan || !user.kapalId || loan.kapalId !== user.kapalId) {
        throw new BusinessConflict(
          "Peminjaman tidak ditemukan di kapal Anda.",
        );
      }
      if (loan.tanggalKembali) {
        throw new BusinessConflict("Tool ini sudah dikembalikan.");
      }
      await tx.toolLoan.update({
        where: { id: loan.id },
        data: {
          tanggalKembali: new Date(),
          keteranganKembali: parsed.keterangan_kembali || null,
        },
      });
      await tx.auditLog.create({
        data: {
          kapalId: loan.kapalId,
          userId: user.id,
          action: "TOOL_LOAN_RETURNED",
          entityType: "TOOL_LOAN",
          entityId: loan.id,
          metadata: {
            kode: loan.item.kode,
            keteranganKembali: parsed.keterangan_kembali || null,
          },
        },
      });
      return {
        entityType: "TOOL_LOAN",
        entityId: loan.id,
        nomor: loan.item.kode,
        message: `Pengembalian ${loan.item.kode} tercatat.`,
      };
    }

    case "STOCK_TRANSFER": {
      const parsed = parsePayload(stockTransferPayloadSchema, op.payload);
      const pusat = await getPusatOrConflict(tx);
      if (
        user.role !== "PEMOHON" ||
        !user.kapalId ||
        user.kapalId === pusat.id
      ) {
        throw new BusinessConflict(
          "Transfer hanya dapat dicatat akun PEMOHON kapal operasional.",
        );
      }
      assertShipKoordinator(user);
      const sourceKapalId = user.kapalId;
      await assertActiveKapal(tx, sourceKapalId);
      const sourceKapal = await tx.kapal.findUnique({
        where: { id: sourceKapalId },
        select: { kode: true },
      });
      const destKapal = await tx.kapal.findUnique({
        where: { id: parsed.tujuan_kapal_id },
        select: { id: true, kode: true, nama: true, aktif: true, isPusat: true },
      });
      if (!destKapal?.aktif) {
        throw new BusinessConflict(
          "Kapal tujuan tidak ditemukan atau sedang nonaktif.",
        );
      }
      if (destKapal.id === sourceKapalId) {
        throw new BusinessConflict(
          "Kapal tujuan sama dengan kapal asal.",
        );
      }

      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM items WHERE id = ${parsed.item_id}::uuid FOR UPDATE`,
      );
      const item = await tx.item.findUnique({
        where: { id: parsed.item_id },
        select: {
          id: true,
          kapalId: true,
          kode: true,
          aktif: true,
          departemen: true,
        },
      });
      // Item nonaktif tetap boleh ditransfer keluar dari saldo kapal
      // (Fase 4); departemen hanya filter tampilan.
      if (!item || item.kapalId !== pusat.id) {
        throw new BusinessConflict(
          "Barang tidak ditemukan di katalog Gudang Pusat.",
        );
      }
      const grouped = await tx.stockMovement.groupBy({
        by: ["tipe"],
        where: { itemId: item.id, kapalId: sourceKapalId },
        _sum: { jumlah: true },
      });
      const stock = calculateStock(
        grouped.map((row) => ({
          tipe: row.tipe,
          jumlah: row._sum.jumlah ?? 0,
        })),
      );
      // Tool yang sedang dipinjam tidak ada di rak kapal untuk ditransfer.
      const activeLoans = await tx.toolLoan.count({
        where: { itemId: item.id, kapalId: sourceKapalId, tanggalKembali: null },
      });
      const transferable = stock - activeLoans;
      // Saldo tujuan sebelum transfer (bahan notif anti-menumpuk >=4).
      const destGrouped = await tx.stockMovement.groupBy({
        by: ["tipe"],
        where: { itemId: item.id, kapalId: destKapal.id },
        _sum: { jumlah: true },
      });
      const destStockBefore = calculateStock(
        destGrouped.map((row) => ({
          tipe: row.tipe,
          jumlah: row._sum.jumlah ?? 0,
        })),
      );
      if (parsed.jumlah > transferable) {
        throw new BusinessConflict(
          `Jumlah transfer ${item.kode} melebihi stok yang dapat ditransfer (${transferable}; stok ${stock}, sedang dipinjam ${activeLoans}). Stok tidak boleh negatif.`,
        );
      }

      const keperluanText = parsed.keperluan ? ` · ${parsed.keperluan}` : "";
      const keluar = await tx.stockMovement.create({
        data: {
          kapalId: sourceKapalId,
          itemId: item.id,
          tipe: "KELUAR",
          jumlah: parsed.jumlah,
          refType: "TRANSFER",
          refId: null,
          catatan: `Transfer ke ${destKapal.kode}${keperluanText}`,
          userId: user.id,
          clientUuid: movementClientUuid(
            op.client_uuid,
            `TRANSFER_OUT:${item.id}`,
          ),
        },
        select: { id: true },
      });
      await tx.stockMovement.create({
        data: {
          kapalId: destKapal.id,
          itemId: item.id,
          tipe: "MASUK",
          jumlah: parsed.jumlah,
          refType: "TRANSFER",
          refId: keluar.id,
          catatan: `Transfer dari ${sourceKapal?.kode ?? sourceKapalId}${keperluanText}`,
          userId: user.id,
          clientUuid: movementClientUuid(
            op.client_uuid,
            `TRANSFER_IN:${item.id}`,
          ),
        },
      });
      await createLowStockNotificationsIfCrossed(tx, {
        itemId: item.id,
        movementKapalId: sourceKapalId,
        movementKapalKode: sourceKapal?.kode,
        stockBefore: stock,
        stockAfter: stock - parsed.jumlah,
        refNomor: "transfer stok",
      });
      await createKapalStockLimitNotificationsIfCrossed(tx, {
        itemId: item.id,
        movementKapalId: destKapal.id,
        movementKapalKode: destKapal.kode,
        stockBefore: destStockBefore,
        stockAfter: destStockBefore + parsed.jumlah,
        refNomor: "transfer stok",
      });
      await tx.auditLog.create({
        data: {
          kapalId: sourceKapalId,
          userId: user.id,
          action: "STOCK_TRANSFERRED",
          entityType: "STOCK_MOVEMENT",
          entityId: keluar.id,
          metadata: {
            itemId: item.id,
            kode: item.kode,
            jumlah: parsed.jumlah,
            dariKapalId: sourceKapalId,
            keKapalId: destKapal.id,
            keKapalKode: destKapal.kode,
            keperluan: parsed.keperluan || null,
          },
        },
      });
      return {
        entityType: "STOCK_MOVEMENT",
        entityId: keluar.id,
        nomor: item.kode,
        message: `Transfer ${item.kode} x${parsed.jumlah} ke ${destKapal.kode} tercatat.`,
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
          kapal: { select: { kode: true } },
        },
      });
      if (!item || !item.aktif) {
        throw new BusinessConflict("Barang tidak ditemukan atau sedang nonaktif.");
      }
      assertKapalAccess(user, item.kapalId);
      await assertActiveKapal(tx, item.kapalId);
      const grouped = await tx.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: item.id, kapalId: item.kapalId },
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
          pemohonId: user.id,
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
        movementKapalId: item.kapalId,
        movementKapalKode: item.kapal.kode,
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
          pemohonId: true,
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
            userId: request.pemohonId,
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
      await assertPusatKapal(tx, kapalId);
      if (parsed.locationId) {
        await assertLocationKapal(tx, parsed.locationId, kapalId);
      }
      // Fase 4B: cari dulu, baru buat — duplikat persis ditolak, kode selalu
      // otomatis dari sistem (kode manual pada payload lama diabaikan).
      const similarDuplicateIds = await assertNoExactItemDuplicate(tx, kapalId, {
        nama: parsed.nama,
        spesifikasi: parsed.spesifikasi ?? null,
        satuan: parsed.satuan,
        kodeImpa: parsed.kodeImpa ?? null,
        partNumber: parsed.partNumber ?? null,
      });
      const rows = await tx.item.findMany({
        where: { kapalId, kode: { startsWith: "BRG-" } },
        select: { kode: true },
      });
      const kode = nextItemCode(rows.map((row) => row.kode));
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
          fotoUrl,
          departemen: parsed.departemen ?? "UMUM",
          tanggalKedaluwarsa:
            parsed.tanggalKedaluwarsa instanceof Date
              ? parsed.tanggalKedaluwarsa
              : null,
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
            fotoUrlPresent: Boolean(fotoUrl),
            possibleDuplicateOfIds: similarDuplicateIds,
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
        select: { id: true, kapalId: true, kode: true, satuan: true },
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
      // Fase 4B: kode adalah identitas sistem — tidak dapat diubah.
      const requestedKode = parsed.kode?.trim() ?? "";
      if (requestedKode && requestedKode !== existing.kode) {
        throw new BusinessConflict(
          "Kode barang tidak dapat diubah. Kode diterbitkan sistem dan menjadi identitas di semua riwayat mutasi.",
        );
      }
      const kode = existing.kode;
      // Satuan terkunci setelah barang punya mutasi (arti angka ledger historis).
      if (canonicalSatuan(parsed.satuan) !== canonicalSatuan(existing.satuan)) {
        const movementCount = await tx.stockMovement.count({
          where: { itemId: existing.id },
        });
        if (movementCount > 0) {
          throw new BusinessConflict(
            "Satuan tidak dapat diubah setelah barang mempunyai mutasi stok. Buat barang satuan baru bila memang berbeda satuan.",
          );
        }
      }
      const similarDuplicateIds = await assertNoExactItemDuplicate(
        tx,
        existing.kapalId,
        {
          nama: parsed.nama,
          spesifikasi: parsed.spesifikasi ?? null,
          satuan: parsed.satuan,
          kodeImpa: parsed.kodeImpa ?? null,
          partNumber: parsed.partNumber ?? null,
        },
        existing.id,
      );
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
          departemen: parsed.departemen ?? "UMUM",
          tanggalKedaluwarsa:
            parsed.tanggalKedaluwarsa instanceof Date
              ? parsed.tanggalKedaluwarsa
              : null,
          ...(fotoUrl ? { fotoUrl } : {}),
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
          metadata: { kode, possibleDuplicateOfIds: similarDuplicateIds },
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
      await assertPusatKapal(tx, kapalId);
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
      // Aturan ikatan kapal Model B (lihat docs/model-b.md §2):
      // PEMOHON → kapal operasional; GUDANG → tepat Gudang Pusat;
      // APPROVER/ADMIN → global (null) saja.
      const pusat = await getPusatOrConflict(tx);
      if (user.kapalId && user.kapalId !== pusat.id) {
        throw new BusinessConflict(
          "Akun terikat kapal operasional tidak dapat membuat pengguna baru.",
        );
      }
      let kapalId: string | null;
      if (parsed.role === "PEMOHON") {
        if (!parsed.kapalId) {
          throw new BusinessConflict(
            "Pengguna PEMOHON wajib terikat ke satu kapal operasional.",
          );
        }
        const kapal = await tx.kapal.findUnique({
          where: { id: parsed.kapalId },
          select: { isPusat: true, aktif: true },
        });
        if (!kapal?.aktif || kapal.isPusat) {
          throw new BusinessConflict(
            "Kapal operasional tidak ditemukan atau sedang nonaktif.",
          );
        }
        kapalId = parsed.kapalId;
      } else if (parsed.role === "GUDANG") {
        if (parsed.kapalId && parsed.kapalId !== pusat.id) {
          throw new BusinessConflict(
            "Pengguna GUDANG hanya terikat ke Gudang Pusat.",
          );
        }
        kapalId = pusat.id;
      } else {
        if (parsed.kapalId) {
          throw new BusinessConflict(
            "APPROVER/ADMIN harus global (tanpa kapal).",
          );
        }
        kapalId = null;
      }
      if (parsed.isKoordinator && parsed.role !== "PEMOHON") {
        throw new BusinessConflict(
          "Penanda koordinator hanya untuk pengguna PEMOHON kapal operasional.",
        );
      }
      if (parsed.role === "PEMOHON" && !parsed.isKoordinator && !parsed.departemen) {
        throw new BusinessConflict(
          "Jenis kru wajib dipilih untuk akun Kru Kapal.",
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
          departemen:
            parsed.role === "PEMOHON" ? (parsed.departemen ?? null) : null,
          isKoordinator:
            parsed.role === "PEMOHON" ? (parsed.isKoordinator ?? false) : false,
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
          metadata: {
            username: parsed.username,
            role: parsed.role,
            isKoordinator:
              parsed.role === "PEMOHON" ? (parsed.isKoordinator ?? false) : false,
          },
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
        data: { kode: parsed.kode, nama: parsed.nama, isPusat: false, aktif: true },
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
        select: { id: true, kode: true, nama: true, aktif: true, isPusat: true },
      });
      if (!existing) {
        throw new BusinessConflict("Kapal tidak ditemukan.");
      }
      if (existing.isPusat) {
        throw new BusinessConflict(
          "Gudang Pusat tidak dapat dinonaktifkan/digantikan lewat aplikasi.",
        );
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
      const pusat = await getPusatOrConflict(tx);
      let kapalId: string;
      let itemIds: string[];
      if (user.role === "PEMOHON") {
        // Opname kapal (Fase 3): pemohon menghitung seluruh stok kapalnya
        // sendiri; snapshot dari item yang pernah bermutasi di kapal itu.
        if (!user.kapalId || user.kapalId === pusat.id) {
          throw new BusinessConflict(
            "Opname kapal hanya oleh akun PEMOHON kapal operasional.",
          );
        }
        assertShipKoordinator(user);
        if (locationId) {
          throw new BusinessConflict(
            "Opname kapal menghitung seluruh stok kapal; rak Gudang Pusat tidak berlaku.",
          );
        }
        kapalId = user.kapalId;
        await assertActiveKapal(tx, kapalId);
        const groups = await tx.stockMovement.groupBy({
          by: ["itemId"],
          where: { kapalId },
          _count: { _all: true },
          orderBy: { itemId: "asc" },
          take: 1000,
        });
        const activeItems = await tx.item.findMany({
          where: { id: { in: groups.map((g) => g.itemId) }, aktif: true },
          select: { id: true },
        });
        itemIds = activeItems.map((item) => item.id);
      } else {
        if (locationId) {
          const location = await tx.location.findUnique({
            where: { id: locationId },
            select: { id: true, kapalId: true },
          });
          if (!location) {
            throw new BusinessConflict("Rak Gudang Pusat tidak ditemukan.");
          }
          if (parsed.kapal_id && parsed.kapal_id !== location.kapalId) {
            throw new BusinessConflict("Rak Gudang Pusat bukan milik kapal yang dipilih.");
          }
          assertKapalAccess(user, location.kapalId, "Rak Gudang Pusat tidak ditemukan.");
          kapalId = location.kapalId;
          await assertActiveKapal(tx, kapalId);
        } else {
          kapalId = await requirePayloadKapalId(tx, user, parsed.kapal_id);
        }
        await assertPusatKapal(tx, kapalId);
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
        itemIds = items.map((item) => item.id);
      }
      if (itemIds.length === 0) {
        throw new BusinessConflict(
          "Tidak ada barang aktif pada lokasi yang dipilih.",
        );
      }
      const [stockGroups, countGroups] = await Promise.all([
        tx.stockMovement.groupBy({
          by: ["itemId", "tipe"],
          where: { itemId: { in: itemIds }, kapalId },
          _sum: { jumlah: true },
        }),
        tx.stockMovement.groupBy({
          by: ["itemId"],
          where: { itemId: { in: itemIds }, kapalId },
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
            where: { itemId: { in: recountIds }, kapalId: session.kapalId },
            _sum: { jumlah: true },
          }),
          tx.stockMovement.groupBy({
            by: ["itemId"],
            where: { itemId: { in: recountIds }, kapalId: session.kapalId },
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
        where: { itemId: { in: itemIds }, kapalId: session.kapalId },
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
      if (user.kapalId) {
        throw new BusinessConflict(
          "Stok opname hanya disetujui approver kantor (global).",
        );
      }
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
          kapal: { select: { kode: true } },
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
      // Sesi kapal diposting pembuatnya (pemohon kapal); sesi pusat oleh gudang pusat.
      {
        const pusatForPost = await getPusatOrConflict(tx);
        if (session.kapalId !== pusatForPost.id) {
          assertShipKoordinator(user);
          if (session.createdBy !== user.id) {
            throw new BusinessConflict("Sesi ini bukan milik Anda.");
          }
        }
      }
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
          where: { itemId: { in: itemIds }, kapalId: session.kapalId },
          _count: { _all: true },
        }),
        tx.stockMovement.groupBy({
          by: ["itemId", "tipe"],
          where: { itemId: { in: itemIds }, kapalId: session.kapalId },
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
            movementKapalId: session.kapalId,
            movementKapalKode: session.kapal.kode,
            stockBefore: row.stockBefore,
            stockAfter: row.stockBefore + row.difference,
            refNomor: session.nomor,
          });
          await createKapalStockLimitNotificationsIfCrossed(tx, {
            itemId: row.itemId,
            movementKapalId: session.kapalId,
            movementKapalKode: session.kapal.kode,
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
    if (
      op.operation_type === "GOODS_RECEIPT_CREATE" ||
      op.operation_type === "ITEM_CREATE" ||
      op.operation_type === "ITEM_UPDATE"
    ) {
      const dataUrl = op.payload.foto_data_url;
      if (typeof dataUrl === "string" && dataUrl) {
        const uploaded =
          op.operation_type === "GOODS_RECEIPT_CREATE"
            ? await uploadGoodsReceiptPhoto(dataUrl)
            : await uploadItemPhoto(dataUrl);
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
