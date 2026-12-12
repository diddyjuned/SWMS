import { describe, expect, test } from "vitest";
import { MovementType, type PrismaClient } from "@prisma/client";
import { calculateStock, getStock } from "./stock";

describe("calculateStock", () => {
  test("menjumlahkan MASUK, mengurangi KELUAR, dan menerapkan PENYESUAIAN bertanda", () => {
    const hasil = calculateStock([
      { tipe: MovementType.MASUK, jumlah: 10 },
      { tipe: MovementType.MASUK, jumlah: 5 },
      { tipe: MovementType.KELUAR, jumlah: 3 },
      { tipe: MovementType.PENYESUAIAN, jumlah: -2 },
      { tipe: MovementType.PENYESUAIAN, jumlah: 1 },
    ]);

    expect(hasil).toBe(11);
  });

  test("tanpa movement menghasilkan stok 0", () => {
    expect(calculateStock([])).toBe(0);
  });
});

describe("getStock", () => {
  test("mengambil movement milik item lalu menghitungnya dari ledger", async () => {
    const client = {
      stockMovement: {
        findMany: async ({ where }: { where: { itemId: string } }) => {
          expect(where.itemId).toBe("item-1");
          return [
            { tipe: MovementType.MASUK, jumlah: 8 },
            { tipe: MovementType.KELUAR, jumlah: 2 },
            { tipe: MovementType.PENYESUAIAN, jumlah: -1 },
          ];
        },
      },
    } as unknown as Pick<PrismaClient, "stockMovement">;

    await expect(getStock("item-1", client)).resolves.toBe(5);
  });
});
