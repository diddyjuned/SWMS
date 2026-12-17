import {
  MovementType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { db } from "./db";
import { KAPAL_STOK_BATAS, PUSAT_STOK_KRITIS } from "./stockThresholds";

export { KAPAL_STOK_BATAS, PUSAT_STOK_KRITIS };

export interface StockMovementLike {
  tipe: MovementType;
  jumlah: number;
}

type StockMovementClient = Pick<PrismaClient, "stockMovement">;

/**
 * Stok selalu dihitung dari ledger stock_movements, tidak pernah disimpan
 * sebagai angka yang ditimpa:
 *   stok = SUM(MASUK) - SUM(KELUAR) + SUM(PENYESUAIAN)
 * MASUK/KELUAR selalu dijumlahkan sebagai nilai positif;
 * PENYESUAIAN bertanda (positif menambah, negatif mengurangi).
 */
export function calculateStock(movements: StockMovementLike[]): number {
  return movements.reduce((total, movement) => {
    switch (movement.tipe) {
      case MovementType.MASUK:
        return total + movement.jumlah;
      case MovementType.KELUAR:
        return total - movement.jumlah;
      case MovementType.PENYESUAIAN:
        return total + movement.jumlah;
    }
  }, 0);
}

/** Batas "mendekati kedaluwarsa" (default 30 hari dari sekarang, request-time). */
export function expiryHorizon(days = 30): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

/** Label manusiawi untuk `refType` movement pada tampilan (CSV tetap kode mentah). */
export function movementRefLabel(refType: string | null | undefined): string {
  switch (refType) {
    case "REQUEST_RECEIVE":
      return "Terima dari Gudang Pusat";
    case "PEMAKAIAN_KAPAL":
      return "Pemakaian di kapal";
    case "REQUEST":
      return "Pengiriman Gudang Pusat";
    case "GOODS_RECEIPT":
      return "Barang masuk";
    case "EMERGENCY":
      return "Barang keluar darurat";
    case "STOCKTAKE":
      return "Stok opname";
    case "STOK_AWAL":
      return "Stok awal";
    case "TRANSFER":
      return "Transfer antar-lokasi";
    default:
      return refType ?? "";
  }
}

export async function getStock(
  itemId: string,
  kapalId: string,
  client: StockMovementClient = db,
): Promise<number> {
  // Agregasi di database per tipe — tidak memuat seluruh riwayat ledger.
  // kapalId WAJIB: satu item katalog (pusat) memiliki saldo terpisah di
  // Gudang Pusat dan di tiap kapal; menghilangkan filter ini akan
  // menjumlahkan semua lokasi secara diam-diam.
  const grouped = await client.stockMovement.groupBy({
    by: ["tipe"],
    where: { itemId, kapalId },
    _sum: { jumlah: true },
  });
  return calculateStock(
    grouped.map((row) => ({
      tipe: row.tipe,
      jumlah: row._sum.jumlah ?? 0,
    })),
  );
}

/** Stok banyak item sekaligus dalam satu query groupBy pada satu lokasi saldo. */
export async function getStockMap(
  itemIds: string[],
  kapalId: string,
  client: StockMovementClient = db,
): Promise<Map<string, number>> {
  const result = new Map<string, number>(
    itemIds.map((itemId) => [itemId, 0]),
  );
  if (itemIds.length === 0) {
    return result;
  }

  const grouped = await client.stockMovement.groupBy({
    by: ["itemId", "tipe"],
    where: { itemId: { in: itemIds }, kapalId },
    _sum: { jumlah: true },
  });

  const movementsByItem = new Map<string, StockMovementLike[]>();
  for (const row of grouped) {
    const list = movementsByItem.get(row.itemId) ?? [];
    list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
    movementsByItem.set(row.itemId, list);
  }

  for (const itemId of itemIds) {
    result.set(itemId, calculateStock(movementsByItem.get(itemId) ?? []));
  }
  return result;
}

export interface KapalStockRow {
  itemId: string;
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  kodeImpa: string | null;
  partNumber: string | null;
  fotoUrl: string | null;
  departemen: string;
  tanggalKedaluwarsa: Date | null;
  stokMinimum: number;
  aktif: boolean;
  stock: number;
}

type StockListClient = Pick<PrismaClient, "stockMovement" | "item">;

/**
 * Daftar barang yang memiliki mutasi pada satu lokasi saldo (kapal/gudang
 * pusat) beserta saldo sesaatnya. Item katalog yang belum pernah bermutasi
 * di lokasi itu tidak muncul (memang belum ada di sana).
 */
export async function getKapalStockList(
  kapalId: string,
  client: StockListClient = db,
): Promise<KapalStockRow[]> {
  const groups = await client.stockMovement.groupBy({
    by: ["itemId"],
    where: { kapalId },
    _count: { _all: true },
    orderBy: { itemId: "asc" },
    take: 1000,
  });
  const itemIds = groups.map((row) => row.itemId);
  if (itemIds.length === 0) {
    return [];
  }
  const [items, stocks] = await Promise.all([
    client.item.findMany({
      where: { id: { in: itemIds } },
      select: {
        id: true,
        kode: true,
        nama: true,
        spesifikasi: true,
        satuan: true,
        kategori: true,
        kodeImpa: true,
        partNumber: true,
        fotoUrl: true,
        departemen: true,
        tanggalKedaluwarsa: true,
        stokMinimum: true,
        aktif: true,
      },
    }),
    getStockMap(itemIds, kapalId, client),
  ]);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const rows: KapalStockRow[] = [];
  for (const itemId of itemIds) {
    const item = itemById.get(itemId);
    if (!item) continue;
    rows.push({
      itemId: item.id,
      kode: item.kode,
      nama: item.nama,
      spesifikasi: item.spesifikasi,
      satuan: item.satuan,
      kategori: item.kategori,
      kodeImpa: item.kodeImpa,
      partNumber: item.partNumber,
      fotoUrl: item.fotoUrl,
      departemen: item.departemen,
      tanggalKedaluwarsa: item.tanggalKedaluwarsa,
      stokMinimum: item.stokMinimum,
      aktif: item.aktif,
      stock: stocks.get(itemId) ?? 0,
    });
  }
  return rows;
}

/** True bila stok berpindah dari >= minimum menjadi < minimum. */
export function didCrossMinimum(
  stockBefore: number,
  stockAfter: number,
  stokMinimum: number,
): boolean {
  return stockBefore >= stokMinimum && stockAfter < stokMinimum;
}

/** True bila stok Gudang Pusat berpindah dari > batas kritis menjadi <= batas (default 1). */
export function didCrossPusatKritis(
  stockBefore: number,
  stockAfter: number,
  batas: number = PUSAT_STOK_KRITIS,
): boolean {
  return stockBefore > batas && stockAfter <= batas;
}

/** True bila stok kapal berpindah dari < batas menjadi >= batas (default 4, anti-menumpuk). */
export function didCrossKapalBatas(
  stockBefore: number,
  stockAfter: number,
  batas: number = KAPAL_STOK_BATAS,
): boolean {
  return stockBefore < batas && stockAfter >= batas;
}

/**
 * Buat notifikasi reorder-point untuk petugas lokasi gerakan dan semua
 * ADMIN global bila stok item baru saja jatuh melewati stok minimum dalam
 * transaksi yang berjalan. Dipanggil di dalam transaksi pemotongan stok
 * (keluar/darurat/opname) setelah movement dibuat. Mengembalikan jumlah
 * notifikasi yang dibuat.
 */
export async function createLowStockNotificationsIfCrossed(
  tx: Prisma.TransactionClient,
  params: {
    itemId: string;
    /** Lokasi saldo tempat gerakan terjadi (pusat atau kapal terkait). */
    movementKapalId: string;
    movementKapalKode?: string;
    stockBefore: number;
    stockAfter: number;
    refNomor: string;
  },
): Promise<number> {
  const item = await tx.item.findUnique({
    where: { id: params.itemId },
    select: {
      kode: true,
      nama: true,
      satuan: true,
      stokMinimum: true,
      kapalId: true,
    },
  });
  if (!item) {
    return 0;
  }
  const crossedMinimum = didCrossMinimum(
    params.stockBefore,
    params.stockAfter,
    item.stokMinimum,
  );
  // Arahan atasan: stok Gudang Pusat sisa <= 1 juga kritis, di samping
  // stokMinimum per barang. Bila keduanya terpicu dalam transaksi yang sama
  // cukup satu notifikasi gabungan (anti-dobel).
  const isPusatMovement = params.movementKapalId === item.kapalId;
  const crossedPusatKritis =
    isPusatMovement &&
    didCrossPusatKritis(params.stockBefore, params.stockAfter);
  if (!crossedMinimum && !crossedPusatKritis) {
    return 0;
  }

  // Penerima: petugas lokasi gerakan, petugas Gudang Pusat (item.kapalId
  // selalu pusat — sinyal replenishment), dan ADMIN global. Stok kapal yang
  // jatuh memberi sinyal ke pusat dengan konteks kapal di pesan; stok pusat
  // yang jatuh menjangkau pusat + global — ditambah APPROVER kantor global
  // agar kantor cepat bisa memulai pengadaan.
  const recipients = await tx.user.findMany({
    where: {
      role: { in: ["GUDANG", "ADMIN"] },
      aktif: true,
      OR: [
        { kapalId: params.movementKapalId },
        { kapalId: item.kapalId },
        { kapalId: null },
      ],
    },
    select: { id: true },
  });
  if (isPusatMovement) {
    const approvers = await tx.user.findMany({
      where: { role: "APPROVER", aktif: true, kapalId: null },
      select: { id: true },
    });
    const seen = new Set(recipients.map((recipient) => recipient.id));
    for (const approver of approvers) {
      if (!seen.has(approver.id)) {
        recipients.push(approver);
        seen.add(approver.id);
      }
    }
  }
  if (recipients.length === 0) {
    return 0;
  }

  const conditions: string[] = [];
  if (crossedMinimum) {
    conditions.push(
      `turun di bawah stok minimum: ${params.stockAfter} ${item.satuan} (minimum ${item.stokMinimum} ${item.satuan})`,
    );
  }
  if (crossedPusatKritis) {
    conditions.push(
      `stok Gudang Pusat sisa ${params.stockAfter} ${item.satuan} (batas kritis ≤ ${PUSAT_STOK_KRITIS} ${item.satuan})`,
    );
  }
  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      kapalId: params.movementKapalId,
      pesan: `${params.movementKapalKode ? `[${params.movementKapalKode}] ` : ""}Stok ${item.kode} (${item.nama}) ${conditions.join(" dan ")} setelah ${params.refNomor}. ${crossedPusatKritis ? "Perlu segera pengadaan. Perlu pesan ulang." : "Perlu pesan ulang."}`,
    })),
  });
  return recipients.length;
}

/**
 * Notifikasi anti-menumpuk stok kapal: buat satu notifikasi saat stok di
 * satu kapal NAik melintasi batas (default 4) — dipanggil di dalam transaksi
 * penambahan stok kapal (terima order, stok awal, transfer masuk, opname
 * surplus). Penerima: koordinator kapal tersebut (fallback seluruh PEMOHON
 * aktif kapal itu bila belum ada koordinator) dan petugas Gudang Pusat.
 * Gerakan pada saldo Gudang Pusat itu sendiri tidak diproses di sini.
 */
export async function createKapalStockLimitNotificationsIfCrossed(
  tx: Prisma.TransactionClient,
  params: {
    itemId: string;
    /** Lokasi saldo tujuan (kapal operasional). */
    movementKapalId: string;
    movementKapalKode?: string;
    stockBefore: number;
    stockAfter: number;
    refNomor: string;
  },
): Promise<number> {
  const item = await tx.item.findUnique({
    where: { id: params.itemId },
    select: { kode: true, nama: true, satuan: true, kapalId: true },
  });
  if (!item) {
    return 0;
  }
  if (params.movementKapalId === item.kapalId) {
    return 0; // saldo pusat, bukan stok kapal
  }
  if (
    !didCrossKapalBatas(params.stockBefore, params.stockAfter, KAPAL_STOK_BATAS)
  ) {
    return 0;
  }

  const koordinator = await tx.user.findMany({
    where: {
      role: "PEMOHON",
      aktif: true,
      kapalId: params.movementKapalId,
      isKoordinator: true,
    },
    select: { id: true },
  });
  const shipUsers =
    koordinator.length > 0
      ? koordinator
      : await tx.user.findMany({
          where: {
            role: "PEMOHON",
            aktif: true,
            kapalId: params.movementKapalId,
          },
          select: { id: true },
        });
  const gudangPusat = await tx.user.findMany({
    where: { role: "GUDANG", aktif: true, kapalId: item.kapalId },
    select: { id: true },
  });
  const recipientIds = [
    ...new Set([
      ...shipUsers.map((user) => user.id),
      ...gudangPusat.map((user) => user.id),
    ]),
  ];
  if (recipientIds.length === 0) {
    return 0;
  }

  await tx.notification.createMany({
    data: recipientIds.map((userId) => ({
      userId,
      kapalId: params.movementKapalId,
      pesan: `${params.movementKapalKode ? `[${params.movementKapalKode}] ` : ""}Stok ${item.kode} (${item.nama}) di kapal mencapai ${params.stockAfter} ${item.satuan} (batas ${KAPAL_STOK_BATAS} ${item.satuan}) setelah ${params.refNomor}. Stok di gudang kapal mulai menumpuk — pertimbangkan tidak order barang ini lagi dulu.`,
    })),
  });
  return recipientIds.length;
}
