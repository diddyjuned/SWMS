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
