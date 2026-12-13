import {
  MovementType,
  type Prisma,
  type PrismaClient,
} from "@prisma/client";
import { db } from "./db";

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

/**
 * Buat notifikasi reorder-point untuk GUDANG kapal item tersebut dan semua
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
  if (!didCrossMinimum(params.stockBefore, params.stockAfter, item.stokMinimum)) {
    return 0;
  }

  // Penerima: petugas lokasi gerakan, petugas Gudang Pusat (item.kapalId
  // selalu pusat — sinyal replenishment), dan ADMIN global. Stok kapal yang
  // jatuh memberi sinyal ke pusat dengan konteks kapal di pesan; stok pusat
  // yang jatuh hanya menjangkau pusat + global (lokasi gerakan = pusat).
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
  if (recipients.length === 0) {
    return 0;
  }

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      kapalId: params.movementKapalId,
      pesan: `${params.movementKapalKode ? `[${params.movementKapalKode}] ` : ""}Stok ${item.kode} (${item.nama}) turun di bawah stok minimum: ${params.stockAfter} ${item.satuan} (minimum ${item.stokMinimum} ${item.satuan}) setelah ${params.refNomor}. Perlu pesan ulang.`,
    })),
  });
  return recipients.length;
}
