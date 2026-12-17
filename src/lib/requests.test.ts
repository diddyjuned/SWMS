import { describe, expect, test } from "vitest";
import { buildRequestTimeline, nextRequestNumber } from "./requests";

describe("nextRequestNumber", () => {
  const date = new Date(2026, 11, 12); // Desember 2026

  test("bulan pertama menghasilkan REQ-YYYYMM-0001", () => {
    expect(nextRequestNumber([], date)).toBe("REQ-202612-0001");
    expect(nextRequestNumber(["REQ-202611-0099"], date)).toBe(
      "REQ-202612-0001",
    );
  });

  test("melanjutkan nomor terbesar pada bulan yang sama", () => {
    expect(
      nextRequestNumber(["REQ-202612-0001", "REQ-202612-0009"], date),
    ).toBe("REQ-202612-0010");
  });
});

describe("buildRequestTimeline", () => {
  test("memetakan audit log menjadi label timeline berurutan", () => {
    const events = buildRequestTimeline(
      [
        {
          id: "1",
          action: "REQUEST_CREATED",
          createdAt: new Date("2026-12-12T01:00:00Z"),
          metadata: null,
          user: { nama: "Peminta Satu" },
        },
        {
          id: "2",
          action: "REQUEST_GUDANG_CHECKED",
          createdAt: new Date("2026-12-12T02:00:00Z"),
          metadata: { perluPengadaan: true, catatanGudang: "Stok kurang" },
          user: { nama: "Petugas Gudang" },
        },
        {
          id: "3",
          action: "REQUEST_APPROVED",
          createdAt: new Date("2026-12-12T03:00:00Z"),
          metadata: { catatan: "Disetujui" },
          user: { nama: "Approver" },
        },
        {
          id: "4",
          action: "REQUEST_ISSUED",
          createdAt: new Date("2026-12-12T04:00:00Z"),
          metadata: null,
          user: { nama: "Petugas Gudang" },
        },
        {
          id: "5",
          action: "REQUEST_RECEIPT_CONFIRMED",
          createdAt: new Date("2026-12-12T05:00:00Z"),
          metadata: null,
          user: { nama: "Peminta Satu" },
        },
      ],
      {
        createdAt: new Date("2026-12-12T01:00:00Z"),
        pemintaNama: "Peminta Satu",
      },
    );

    expect(events.map((event) => event.label)).toEqual([
      "Permintaan diajukan",
      "Dicek gudang — Perlu Pengadaan",
      "Disetujui approver",
      "Barang dikeluarkan gudang",
      "Diterima peminta",
    ]);
    expect(events[1].detail).toBe("Stok kurang");
  });

  test("memetakan tahap pengadaan (Fase 5) dengan nomor PO dan catatan", () => {
    const events = buildRequestTimeline(
      [
        {
          id: "1",
          action: "REQUEST_CREATED",
          createdAt: new Date("2026-12-14T01:00:00Z"),
          metadata: null,
          user: { nama: "Koordinator" },
        },
        {
          id: "2",
          action: "REQUEST_PENGADAAN_UPDATED",
          createdAt: new Date("2026-12-14T02:00:00Z"),
          metadata: {
            tahapPengadaan: "PURCHASING",
            nomorPo: "PO-2026-014",
            catatanPengadaan: "Pesan ke PT Sumber Jaya",
          },
          user: { nama: "Petugas Gudang" },
        },
        {
          id: "3",
          action: "REQUEST_PENGADAAN_UPDATED",
          createdAt: new Date("2026-12-15T02:00:00Z"),
          metadata: { tahapPengadaan: "TERSEDIA_DI_GUDANG", otomatis: true },
          user: { nama: "Petugas Gudang" },
        },
      ],
      {
        createdAt: new Date("2026-12-14T01:00:00Z"),
        pemintaNama: "Koordinator",
      },
    );

    expect(events.map((event) => event.label)).toEqual([
      "Permintaan diajukan",
      "Pengadaan: Purchasing",
      "Pengadaan: Tersedia di Gudang (Siap Dikirim)",
    ]);
    expect(events[1].detail).toBe("PO PO-2026-014 · Pesan ke PT Sumber Jaya");
  });

  test("tanpa audit log memakai event diajukan sebagai fallback", () => {
    const events = buildRequestTimeline([], {
      createdAt: new Date("2026-12-12T01:00:00Z"),
      pemintaNama: "Peminta Satu",
    });

    expect(events).toHaveLength(1);
    expect(events[0].label).toBe("Permintaan diajukan");
  });
});
