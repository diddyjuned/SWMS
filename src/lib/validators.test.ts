import { describe, expect, test } from "vitest";
import { itemFormSchema } from "./validators";
import {
  emergencyPayloadSchema,
  issuePayloadSchema,
  requestCreatePayloadSchema,
  vesselConsumePayloadSchema,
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

  test("payload pengiriman menerima nomor & catatan pengiriman opsional", () => {
    const parsed = issuePayloadSchema.parse({
      request_id: "11111111-1111-4111-8111-111111111111",
      items: [{ item_id: "22222222-2222-4222-8222-222222222222", jumlah: 1 }],
      nomor_pengiriman: "SPG-2026-001",
      catatan_pengiriman: "Via agen pelabuhan",
    });
    expect(parsed.nomor_pengiriman).toBe("SPG-2026-001");
    expect(parsed.catatan_pengiriman).toBe("Via agen pelabuhan");
    expect(() =>
      issuePayloadSchema.parse({
        request_id: "11111111-1111-4111-8111-111111111111",
        items: [{ item_id: "22222222-2222-4222-8222-222222222222", jumlah: 1 }],
        nomor_pengiriman: "x".repeat(41),
      }),
    ).toThrow();
  });

  test("payload pemakaian kapal wajib jumlah>0, keperluan & pemakai; nama mesin opsional", () => {
    const parsed = vesselConsumePayloadSchema.parse({
      item_id: "11111111-1111-4111-8111-111111111111",
      jumlah: 2,
      keperluan: "Ganti filter rutin",
      nama_mesin: "Main Engine No. 1",
      dipakai_oleh: "Masinis Jaga",
    });
    expect(parsed.jumlah).toBe(2);
    expect(parsed.nama_mesin).toBe("Main Engine No. 1");
    expect(() =>
      vesselConsumePayloadSchema.parse({
        item_id: "11111111-1111-4111-8111-111111111111",
        jumlah: 0,
        keperluan: "Ganti filter rutin",
        dipakai_oleh: "Masinis Jaga",
      }),
    ).toThrow();
    expect(() =>
      vesselConsumePayloadSchema.parse({
        item_id: "11111111-1111-4111-8111-111111111111",
        jumlah: 1,
        keperluan: "ab",
        dipakai_oleh: "Masinis Jaga",
      }),
    ).toThrow();
    expect(() =>
      vesselConsumePayloadSchema.parse({
        item_id: "11111111-1111-4111-8111-111111111111",
        jumlah: 1,
        keperluan: "Ganti filter rutin",
        dipakai_oleh: "M",
      }),
    ).toThrow();
  });
});
