import { describe, expect, test } from "vitest";
import {
  movementClientUuid,
  nextGoodsReceiptNumber,
} from "./goodsReceipts";

describe("nextGoodsReceiptNumber", () => {
  test("tahun pertama menghasilkan BM-<tahun>-0001", () => {
    expect(nextGoodsReceiptNumber([], 2026)).toBe("BM-2026-0001");
    expect(nextGoodsReceiptNumber(["BM-2025-0099"], 2026)).toBe(
      "BM-2026-0001",
    );
  });

  test("melanjutkan nomor terbesar pada tahun yang sama", () => {
    expect(
      nextGoodsReceiptNumber(["BM-2026-0001", "BM-2026-0009"], 2026),
    ).toBe("BM-2026-0010");
  });
});

describe("movementClientUuid", () => {
  const receiptUuid = "11111111-2222-4333-8444-555555555555";

  test("stabil untuk pasangan yang sama dan berbentuk UUID", () => {
    const first = movementClientUuid(receiptUuid, "item-1");
    const second = movementClientUuid(receiptUuid, "item-1");

    expect(first).toBe(second);
    expect(first).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  test("berbeda untuk item atau receipt yang berbeda", () => {
    expect(movementClientUuid(receiptUuid, "item-1")).not.toBe(
      movementClientUuid(receiptUuid, "item-2"),
    );
    expect(movementClientUuid(receiptUuid, "item-1")).not.toBe(
      movementClientUuid("22222222-3333-4444-8555-666666666666", "item-1"),
    );
  });
});
