import { describe, expect, test } from "vitest";
import { operationPayloadHash, payloadHash, stableStringify } from "./hash";

describe("operationPayloadHash", () => {
  test("tipe operasi berbeda menghasilkan hash berbeda untuk payload sama", () => {
    const payload = { request_id: "some-uuid" };
    expect(operationPayloadHash("REQUEST_CONFIRM_RECEIPT", payload)).not.toBe(
      operationPayloadHash("EMERGENCY_REVIEW", payload),
    );
  });

  test("urutan kunci objek tidak memengaruhi hash", () => {
    expect(
      operationPayloadHash("REQUEST_CREATE", { a: 1, b: { c: 2, d: 3 } }),
    ).toBe(
      operationPayloadHash("REQUEST_CREATE", { b: { d: 3, c: 2 }, a: 1 }),
    );
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
  });

  test("payloadHash lama tetap tersedia untuk kompatibilitas registry lama", () => {
    expect(payloadHash({ a: 1 })).toMatch(/^[0-9a-f]{64}$/);
    expect(operationPayloadHash("REQUEST_CREATE", { a: 1 })).not.toBe(
      payloadHash({ a: 1 }),
    );
  });
});
