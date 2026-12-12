import { describe, expect, test } from "vitest";
import { nextItemCode } from "./items";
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

describe("locationFormSchema", () => {
  test("kode lokasi diubah ke huruf besar", () => {
    expect(
      locationFormSchema.parse({ kode: "rak-c03", nama: "Rak C-03" }).kode,
    ).toBe("RAK-C03");
  });
});
