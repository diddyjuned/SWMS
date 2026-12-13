import { describe, expect, test } from "vitest";
import { MovementType, type PrismaClient } from "@prisma/client";
import { calculateStock, didCrossMinimum, getStock } from "./stock";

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
        groupBy: async ({
          where,
        }: {
          where: { itemId: string; kapalId: string };
        }) => {
          expect(where.itemId).toBe("item-1");
          expect(where.kapalId).toBe("kapal-1");
          return [
            { tipe: MovementType.MASUK, _sum: { jumlah: 8 } },
            { tipe: MovementType.KELUAR, _sum: { jumlah: 2 } },
            { tipe: MovementType.PENYESUAIAN, _sum: { jumlah: -1 } },
          ];
        },
      },
    } as unknown as Pick<PrismaClient, "stockMovement">;

    await expect(getStock("item-1", "kapal-1", client)).resolves.toBe(5);
  });
});

describe("didCrossMinimum", () => {
  test("hanya true saat stok berpindah dari di atas minimum ke di bawahnya", () => {
    expect(didCrossMinimum(10, 2, 3)).toBe(true);
    expect(didCrossMinimum(10, 3, 3)).toBe(false); // tepat di minimum belum jatuh
    expect(didCrossMinimum(2, 1, 3)).toBe(false); // sudah di bawah sebelumnya
    expect(didCrossMinimum(2, 9, 3)).toBe(false); // naik
  });
});
