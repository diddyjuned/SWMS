import { describe, expect, test } from "vitest";
import {
  canAccessKapal,
  kapalLabel,
  kapalScopeWhere,
  recipientKapalWhere,
  resolveKapalScope,
  resolveCreateKapalId,
  roleRequiresKapal,
  type KapalScopedUser,
} from "./kapal";

const boundA: KapalScopedUser = { id: "u-a", role: "GUDANG", kapalId: "kapal-a" };
const globalApprover: KapalScopedUser = {
  id: "u-g",
  role: "APPROVER",
  kapalId: null,
};

describe("isolasi kapal", () => {
  test("pengguna terikat hanya dapat mengakses kapalnya sendiri", () => {
    expect(canAccessKapal(boundA, "kapal-a")).toBe(true);
    expect(canAccessKapal(boundA, "kapal-b")).toBe(false);
    expect(canAccessKapal(boundA, null)).toBe(false);
    expect(canAccessKapal(boundA, undefined)).toBe(false);
  });

  test("pengguna global dapat mengakses semua kapal", () => {
    expect(canAccessKapal(globalApprover, "kapal-a")).toBe(true);
    expect(canAccessKapal(globalApprover, "kapal-b")).toBe(true);
  });

  test("scope baca: terikat selalu kapalnya, global mengikuti pilihan atau semua", () => {
    expect(resolveKapalScope(boundA, "kapal-b")).toBe("kapal-a");
    expect(resolveKapalScope(globalApprover, "kapal-b")).toBe("kapal-b");
    expect(resolveKapalScope(globalApprover, null)).toBeNull();
    expect(resolveKapalScope(globalApprover)).toBeNull();
  });

  test("kapal buat baru: terikat selalu kapalnya, global wajib memilih", () => {
    expect(resolveCreateKapalId(boundA, "kapal-b")).toBe("kapal-a");
    expect(resolveCreateKapalId(boundA, null)).toBe("kapal-a");
    expect(resolveCreateKapalId(globalApprover, "kapal-b")).toBe("kapal-b");
    expect(resolveCreateKapalId(globalApprover, null)).toBeNull();
  });

  test("where scope dan penerima notifikasi per kapal", () => {
    expect(kapalScopeWhere(boundA)).toEqual({ kapalId: "kapal-a" });
    expect(kapalScopeWhere(globalApprover)).toEqual({});
    expect(recipientKapalWhere("kapal-a")).toEqual({
      OR: [{ kapalId: "kapal-a" }, { kapalId: null }],
    });
  });

  test("PEMINTA/GUDANG wajib kapal, APPROVER/ADMIN boleh global", () => {
    expect(roleRequiresKapal("PEMINTA")).toBe(true);
    expect(roleRequiresKapal("GUDANG")).toBe(true);
    expect(roleRequiresKapal("APPROVER")).toBe(false);
    expect(roleRequiresKapal("ADMIN")).toBe(false);
  });

  test("label kapal", () => {
    expect(kapalLabel({ kode: "KPL-A", nama: "Kapal A" })).toBe(
      "KPL-A — Kapal A",
    );
    expect(kapalLabel(null)).toBe("Semua Kapal");
  });
});
