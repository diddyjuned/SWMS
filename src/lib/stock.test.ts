import { describe, expect, test } from "vitest";
import { MovementType, type PrismaClient } from "@prisma/client";
import {
  KAPAL_STOK_BATAS,
  PUSAT_STOK_KRITIS,
  calculateStock,
  didCrossKapalBatas,
  didCrossMinimum,
  didCrossPusatKritis,
  getStock,
} from "./stock";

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

describe("ambang tetap atasan (pusat ≤1, kapal ≥4)", () => {
  test("konstanta arahan atasan", () => {
    expect(PUSAT_STOK_KRITIS).toBe(1);
    expect(KAPAL_STOK_BATAS).toBe(4);
  });

  test("didCrossPusatKritis hanya true saat turun melintasi ≤1", () => {
    expect(didCrossPusatKritis(2, 1)).toBe(true);
    expect(didCrossPusatKritis(5, 0)).toBe(true);
    expect(didCrossPusatKritis(1, 0)).toBe(false); // sudah kritis sebelumnya
    expect(didCrossPusatKritis(3, 2)).toBe(false); // belum sampai 1
    expect(didCrossPusatKritis(0, 4)).toBe(false); // naik
  });

  test("didCrossKapalBatas hanya true saat naik melintasi ≥4", () => {
    expect(didCrossKapalBatas(3, 4)).toBe(true);
    expect(didCrossKapalBatas(0, 7)).toBe(true);
    expect(didCrossKapalBatas(4, 6)).toBe(false); // sudah di atas batas
    expect(didCrossKapalBatas(1, 3)).toBe(false); // belum mencapai 4
    expect(didCrossKapalBatas(6, 2)).toBe(false); // turun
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
