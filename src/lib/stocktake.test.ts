import { describe, expect, test } from "vitest";
import { nextStocktakeNumber, stocktakeDifference } from "./stocktake";

describe("stocktakeDifference", () => {
  test("fisik kurang dari sistem menghasilkan selisih negatif", () => {
    expect(stocktakeDifference(17, 20)).toBe(-3);
  });

  test("fisik lebih dari sistem menghasilkan selisih positif", () => {
    expect(stocktakeDifference(23, 20)).toBe(3);
  });

  test("sesuai menghasilkan nol", () => {
    expect(stocktakeDifference(20, 20)).toBe(0);
  });
});

describe("nextStocktakeNumber", () => {
  const date = new Date(2026, 11, 12);

  test("bulan pertama menghasilkan OT-YYYYMM-0001", () => {
    expect(nextStocktakeNumber([], date)).toBe("OT-202612-0001");
    expect(nextStocktakeNumber(["OT-202611-0007"], date)).toBe("OT-202612-0001");
  });

  test("melanjutkan nomor terbesar pada bulan yang sama", () => {
    expect(
      nextStocktakeNumber(["OT-202612-0003", "OT-202612-0010"], date),
    ).toBe("OT-202612-0011");
  });
});
