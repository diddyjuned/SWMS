import { Prisma } from "@prisma/client";
import { describe, expect, test, vi } from "vitest";
import { isTransientDbError, withDbRetry } from "./db";

function knownError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(`fake ${code}`, {
    code,
    clientVersion: "6.19.3",
  });
}

describe("withDbRetry (transient pooler Supabase)", () => {
  test("P1017 dikenali sebagai transient; error bisnis tidak", () => {
    expect(isTransientDbError(knownError("P1017"))).toBe(true);
    expect(isTransientDbError(knownError("P1001"))).toBe(true);
    expect(isTransientDbError(knownError("P2002"))).toBe(false);
    expect(isTransientDbError(new Error("lain"))).toBe(false);
  });

  test("berhasil pada percobaan kedua setelah P1017", async () => {
    const operation = vi
      .fn()
      .mockRejectedValueOnce(knownError("P1017"))
      .mockResolvedValueOnce("ok");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(withDbRetry(operation, "uji")).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(2);
  });

  test("error non-transient langsung dilempar tanpa retry", async () => {
    const operation = vi.fn().mockRejectedValue(knownError("P2002"));
    await expect(withDbRetry(operation, "uji")).rejects.toMatchObject({
      code: "P2002",
    });
    expect(operation).toHaveBeenCalledTimes(1);
  });

  test("transient berulang dilempar setelah 3 percobaan", async () => {
    const operation = vi.fn().mockRejectedValue(knownError("P1017"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(withDbRetry(operation, "uji")).rejects.toMatchObject({
      code: "P1017",
    });
    expect(operation).toHaveBeenCalledTimes(3);
  });
});
