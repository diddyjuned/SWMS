import { describe, expect, test } from "vitest";
import { itemFormSchema } from "./validators";
import {
  emergencyPayloadSchema,
  requestCreatePayloadSchema,
} from "./sync/schemas";

const baseItem = {
  kode: "",
  nama: "Filter Oli Mesin",
  spesifikasi: "",
  satuan: "pcs",
  kategori: "",
  stokMinimum: 2,
  locationId: "",
  kapalId: "",
};

describe("field standar maritim (poin 2 ringan)", () => {
  test("kode IMPA kosong menjadi null, 6 digit diterima, selain itu ditolak", () => {
    expect(
      itemFormSchema.parse({ ...baseItem, kodeImpa: "" }).kodeImpa,
    ).toBeNull();
    expect(
      itemFormSchema.parse({ ...baseItem, kodeImpa: "123456" }).kodeImpa,
    ).toBe("123456");
    expect(() =>
      itemFormSchema.parse({ ...baseItem, kodeImpa: "12345" }),
    ).toThrow();
    expect(() =>
      itemFormSchema.parse({ ...baseItem, kodeImpa: "ABC123" }),
    ).toThrow();
  });

  test("part number opsional, kosong menjadi null, maksimal 60 karakter", () => {
    expect(
      itemFormSchema.parse({ ...baseItem, partNumber: "" }).partNumber,
    ).toBeNull();
    expect(
      itemFormSchema.parse({ ...baseItem, partNumber: "MAN-51.70101-0020" })
        .partNumber,
    ).toBe("MAN-51.70101-0020");
    expect(() =>
      itemFormSchema.parse({ ...baseItem, partNumber: "x".repeat(61) }),
    ).toThrow();
  });

  test("nama mesin opsional pada permintaan dan darurat", () => {
    const item = {
      item_id: "11111111-1111-4111-8111-111111111111",
      jumlah: 1,
    };
    expect(
      requestCreatePayloadSchema.parse({
        keperluan: "Perawatan rutin",
        nama_mesin: "Main Engine No. 1",
        items: [item],
      }).nama_mesin,
    ).toBe("Main Engine No. 1");
    expect(
      requestCreatePayloadSchema.parse({
        keperluan: "Perawatan rutin",
        items: [item],
      }).nama_mesin,
    ).toBeUndefined();
    expect(
      emergencyPayloadSchema.parse({
        item_id: item.item_id,
        jumlah: 1,
        alasan: "Filter tersumbat",
        dipakai_oleh: "Masinis Jaga",
        nama_mesin: "Aux Gen 2",
      }).nama_mesin,
    ).toBe("Aux Gen 2");
  });
});
