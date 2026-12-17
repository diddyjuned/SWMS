import { describe, expect, test } from "vitest";
import {
  canonicalSatuan,
  findDuplicateCandidates,
  nextItemCode,
  normalizeItemText,
  type DuplicateLookupItem,
} from "./items";
import { itemFormSchema, locationFormSchema } from "./validators";

describe("nextItemCode", () => {
  test("tanpa kode BRG menghasilkan BRG-0001", () => {
    expect(nextItemCode([])).toBe("BRG-0001");
    expect(nextItemCode(["DEMO-FC-12", "XYZ-9"])).toBe("BRG-0001");
  });

  test("melanjutkan nomor terbesar", () => {
    expect(nextItemCode(["BRG-0001", "BRG-0009", "DEMO-BV-12"])).toBe(
      "BRG-0010",
    );
  });
});

describe("itemFormSchema", () => {
  test("kode kecil diubah ke huruf besar dan lokasi kosong menjadi null", () => {
    const parsed = itemFormSchema.parse({
      kode: "brg-0042",
      nama: "Flow Control 1/2 inci",
      spesifikasi: " ulir 1/2 inci ",
      satuan: "pcs",
      kategori: "",
      stokMinimum: "3",
      locationId: "",
    });

    expect(parsed.kode).toBe("BRG-0042");
    expect(parsed.spesifikasi).toBe("ulir 1/2 inci");
    expect(parsed.kategori).toBeNull();
    expect(parsed.stokMinimum).toBe(3);
    expect(parsed.locationId).toBeNull();
  });

  test("kode kosong diterima untuk digenerate otomatis", () => {
    const parsed = itemFormSchema.parse({
      kode: "",
      nama: "Ball Valve 1/2 inci",
      satuan: "pcs",
      stokMinimum: 0,
      locationId: "",
    });

    expect(parsed.kode).toBe("");
  });

  test("stok minimum negatif ditolak", () => {
    expect(() =>
      itemFormSchema.parse({
        nama: "Ball Valve 1/2 inci",
        satuan: "pcs",
        stokMinimum: -1,
      }),
    ).toThrow();
  });
});

describe("findDuplicateCandidates (Fase 4B)", () => {
  const catalog: DuplicateLookupItem[] = [
    {
      id: "1",
      kode: "BRG-0001",
      nama: "Baut Set M12 x 50",
      spesifikasi: "Baut set segi enam M12 x 50 mm",
      satuan: "pcs",
      kodeImpa: null,
      partNumber: null,
      aktif: true,
    },
    {
      id: "2",
      kode: "BRG-0002",
      nama: "Baut Set M12 x 80",
      spesifikasi: "Baut set segi enam M12 x 80 mm",
      satuan: "pcs",
      kodeImpa: "123456",
      partNumber: null,
      aktif: true,
    },
  ];

  test("normalisasi mengecilkan huruf, menyeragamkan x, dan memetakan satuan", () => {
    expect(normalizeItemText("  Baut   Set ×M12 ")).toBe("baut set xm12");
    expect(canonicalSatuan("Buah")).toBe("pcs");
    expect(canonicalSatuan(" PCS ")).toBe("pcs");
  });

  test("persis sama (nama+ukuran+satuan ternormalisasi) terdeteksi exact", () => {
    const { exact } = findDuplicateCandidates(catalog, {
      kode: "",
      nama: "baut set m12 × 50",
      spesifikasi: "Baut set segi enam M12 x 50 mm",
      satuan: "buah",
      kodeImpa: null,
      partNumber: null,
    });
    expect(exact.map((item) => item.id)).toEqual(["1"]);
  });

  test("nama sama tetapi ukuran beda hanya mirip bila token ukuran tumpang-tindih / IMPA sama", () => {
    const byImpa = findDuplicateCandidates(catalog, {
      kode: "",
      nama: "Sesuatu Lain",
      spesifikasi: null,
      satuan: "pcs",
      kodeImpa: "123456",
      partNumber: null,
    });
    expect(byImpa.exact).toHaveLength(0);
    expect(byImpa.similar.map((item) => item.id)).toEqual(["2"]);

    const bySize = findDuplicateCandidates(catalog, {
      kode: "",
      nama: "Baut Set M12 x 80",
      spesifikasi: "Ukuran ulir 80 mm",
      satuan: "pcs",
      kodeImpa: null,
      partNumber: null,
    });
    expect(bySize.exact).toHaveLength(0);
    expect(bySize.similar.map((item) => item.id)).toContain("2");
  });

  test("excludeId melewati barang itu sendiri (update)", () => {
    const { exact } = findDuplicateCandidates(
      catalog,
      {
        kode: "",
        nama: "Baut Set M12 x 50",
        spesifikasi: "Baut set segi enam M12 x 50 mm",
        satuan: "pcs",
        kodeImpa: null,
        partNumber: null,
      },
      "1",
    );
    expect(exact).toHaveLength(0);
  });
});

describe("locationFormSchema", () => {
  test("kode lokasi diubah ke huruf besar", () => {
    expect(
      locationFormSchema.parse({ kode: "rak-c03", nama: "Rak C-03" }).kode,
    ).toBe("RAK-C03");
  });
});
