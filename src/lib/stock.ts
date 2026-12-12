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

export async function getStock(
  itemId: string,
  client: StockMovementClient = db,
): Promise<number> {
  // Agregasi di database per tipe — tidak memuat seluruh riwayat ledger.
  const grouped = await client.stockMovement.groupBy({
    by: ["tipe"],
    where: { itemId },
    _sum: { jumlah: true },
  });
  return calculateStock(
    grouped.map((row) => ({
      tipe: row.tipe,
      jumlah: row._sum.jumlah ?? 0,
    })),
  );
}

/** Stok banyak item sekaligus dalam satu query groupBy. */
export async function getStockMap(
  itemIds: string[],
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
    where: { itemId: { in: itemIds } },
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

  // Hanya petugas kapal yang sama (atau ADMIN global) yang diberi tahu —
  // notifikasi stok satu kapal tidak boleh bocor ke kapal lain.
  const recipients = await tx.user.findMany({
    where: {
      role: { in: ["GUDANG", "ADMIN"] },
      aktif: true,
      OR: [{ kapalId: item.kapalId }, { kapalId: null }],
    },
    select: { id: true },
  });
  if (recipients.length === 0) {
    return 0;
  }

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      kapalId: item.kapalId,
      pesan: `Stok ${item.kode} (${item.nama}) turun di bawah stok minimum: ${params.stockAfter} ${item.satuan} (minimum ${item.stokMinimum} ${item.satuan}) setelah ${params.refNomor}. Perlu pesan ulang.`,
    })),
  });
  return recipients.length;
}
