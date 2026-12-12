import { MovementType, type PrismaClient } from "@prisma/client";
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
  const movements = await client.stockMovement.findMany({
    where: { itemId },
    select: { tipe: true, jumlah: true },
  });
  return calculateStock(movements);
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
