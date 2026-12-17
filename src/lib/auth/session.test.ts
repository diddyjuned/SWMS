import { describe, expect, test } from "vitest";
import { createSessionToken, verifySessionToken } from "./session";

describe("token sesi", () => {
  test("token yang dibuat dapat diverifikasi kembali", () => {
    const token = createSessionToken({ userId: "user-1", role: "GUDANG" });

    const payload = verifySessionToken(token);
    expect(payload?.userId).toBe("user-1");
    expect(payload?.role).toBe("GUDANG");
    expect(payload?.expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });

  test("token yang diubah isinya ditolak", () => {
    const token = createSessionToken({ userId: "user-1", role: "PEMOHON" });
    const tampered = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;

    expect(verifySessionToken(tampered)).toBeNull();
  });

  test("token kedaluwarsa ditolak", () => {
    const token = createSessionToken(
      { userId: "user-1", role: "ADMIN" },
      -10,
    );

    expect(verifySessionToken(token)).toBeNull();
  });

  test("token kosong / tidak berbentuk token ditolak", () => {
    expect(verifySessionToken(undefined)).toBeNull();
    expect(verifySessionToken("bukan-token")).toBeNull();
  });
});
