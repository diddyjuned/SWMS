import { describe, expect, test } from "vitest";
import { createUserSchema, itemFormSchema } from "./validators";
import {
  confirmReceiptPayloadSchema,
  emergencyPayloadSchema,
  goodsReceiptPayloadSchema,
  issuePayloadSchema,
  pengadaanUpdatePayloadSchema,
  requestCreatePayloadSchema,
  stockTransferPayloadSchema,
  toolLoanCreatePayloadSchema,
  toolLoanReturnPayloadSchema,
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

  test("Fase 3: departemen item hanya UMUM/ENGINE/DECK; kedaluwarsa kosong menjadi null", () => {
    expect(
      itemFormSchema.parse({ ...baseItem, departemen: "ENGINE" }).departemen,
    ).toBe("ENGINE");
    expect(
      itemFormSchema.parse({ ...baseItem, tanggalKedaluwarsa: "" })
        .tanggalKedaluwarsa,
    ).toBeNull();
    const withExpiry = itemFormSchema.parse({
      ...baseItem,
      tanggalKedaluwarsa: "2027-01-31",
    });
    expect(withExpiry.tanggalKedaluwarsa).toBeInstanceOf(Date);
    expect(
      (withExpiry.tanggalKedaluwarsa as Date).toISOString().slice(0, 10),
    ).toBe("2027-01-31");
    expect(() =>
      itemFormSchema.parse({ ...baseItem, departemen: "KEUANGAN" }),
    ).toThrow();
    expect(() =>
      itemFormSchema.parse({ ...baseItem, tanggalKedaluwarsa: "31-01-2027" }),
    ).toThrow();
  });

  test("Fase 3: departemen pengguna PEMINTA kosong menjadi null, ENGINE/DECK diterima", () => {
    const baseUser = {
      nama: "Crew Uji",
      username: "crewuji",
      password: "rahasia1",
      role: "PEMINTA" as const,
      kapalId: "11111111-1111-4111-8111-111111111111",
    };
    expect(createUserSchema.parse({ ...baseUser, departemen: "" }).departemen).toBeNull();
    expect(
      createUserSchema.parse({ ...baseUser, departemen: "ENGINE" }).departemen,
    ).toBe("ENGINE");
    expect(() =>
      createUserSchema.parse({ ...baseUser, departemen: "UMUM" }),
    ).toThrow();
  });

  test("Fase 4: isKoordinator diterima boolean; payload baris bebas & usulan ter-validasi xor", async () => {
    const baseUser = {
      nama: "Koordinator Uji",
      username: "koorduji",
      password: "rahasia1",
      role: "PEMINTA" as const,
      kapalId: "11111111-1111-4111-8111-111111111111",
    };
    expect(
      createUserSchema.parse({ ...baseUser, isKoordinator: true })
        .isKoordinator,
    ).toBe(true);
    expect(
      createUserSchema.parse({ ...baseUser }).isKoordinator,
    ).toBeUndefined();

    const { requestCreatePayloadSchema, proposalCreatePayloadSchema } =
      await import("./sync/schemas");
    const itemId = "22222222-2222-4222-8222-222222222222";
    expect(
      requestCreatePayloadSchema.parse({
        keperluan: "Baut untuk mesin",
        items: [
          { item_id: itemId, jumlah: 2 },
          {
            nama_bebas: "Baut Set",
            ukuran_bebas: "M12 x 50",
            satuan_bebas: "pcs",
            jumlah: 4,
          },
        ],
      }).items,
    ).toHaveLength(2);
    expect(() =>
      requestCreatePayloadSchema.parse({
        keperluan: "Baris tanpa identitas",
        items: [{ jumlah: 1 }],
      }),
    ).toThrow();
    expect(
      proposalCreatePayloadSchema.parse({
        keperluan: "Usulan engine",
        mendesak: true,
        items: [{ item_id: itemId, jumlah: 1, catatan: "Main Engine" }],
      }).mendesak,
    ).toBe(true);
  });

  test("Fase 3: payload terima parsial, pinjaman tools, dan transfer ter-validasi", () => {
    const itemId = "22222222-2222-4222-8222-222222222222";
    const parsed = confirmReceiptPayloadSchema.parse({
      request_id: "11111111-1111-4111-8111-111111111111",
      items: [{ item_id: itemId, jumlah_diterima: 3 }],
      selesaikan_dengan_selisih: true,
    });
    expect(parsed.items?.[0].jumlah_diterima).toBe(3);
    expect(parsed.selesaikan_dengan_selisih).toBe(true);
    expect(() =>
      confirmReceiptPayloadSchema.parse({
        items: [{ item_id: itemId, jumlah_diterima: -1 }],
      }),
    ).toThrow();

    expect(
      toolLoanCreatePayloadSchema.parse({
        item_id: itemId,
        dipinjam_oleh: "Masinis Jaga",
        keperluan: null,
      }).dipinjam_oleh,
    ).toBe("Masinis Jaga");
    expect(() =>
      toolLoanCreatePayloadSchema.parse({ item_id: itemId, dipinjam_oleh: "M" }),
    ).toThrow();
    expect(
      toolLoanReturnPayloadSchema.parse({ loan_id: itemId }).loan_id,
    ).toBe(itemId);

    expect(
      stockTransferPayloadSchema.parse({
        item_id: itemId,
        jumlah: 2,
        tujuan_kapal_id: "33333333-3333-4333-8333-333333333333",
      }).jumlah,
    ).toBe(2);
    expect(() =>
      stockTransferPayloadSchema.parse({
        item_id: itemId,
        jumlah: 0,
        tujuan_kapal_id: "33333333-3333-4333-8333-333333333333",
      }),
    ).toThrow();
  });

  test("Fase 3: barang masuk membawa nomor batch & kedaluwarsa per baris (opsional)", () => {
    const parsed = goodsReceiptPayloadSchema.parse({
      tanggal: "2026-12-13",
      pengirim: "PT Sumber Agung",
      items: [
        {
          item_id: "22222222-2222-4222-8222-222222222222",
          jumlah: 5,
          nomor_batch: "LOT-2026-12",
          tanggal_kedaluwarsa: "2027-06-30",
        },
      ],
    });
    expect(parsed.items[0].nomor_batch).toBe("LOT-2026-12");
    expect(parsed.items[0].tanggal_kedaluwarsa).toBeInstanceOf(Date);
    expect(() =>
      goodsReceiptPayloadSchema.parse({
        tanggal: "2026-12-13",
        pengirim: "PT Sumber Agung",
        items: [
          {
            item_id: "22222222-2222-4222-8222-222222222222",
            jumlah: 5,
            tanggal_kedaluwarsa: "30/06/2027",
          },
        ],
      }),
    ).toThrow();
  });

  test("Fase 5: update tahap pengadaan hanya menerima tahap manual + PO/catatan opsional", () => {
    const parsed = pengadaanUpdatePayloadSchema.parse({
      request_id: "33333333-3333-4333-8333-333333333333",
      tahap: "PURCHASING",
      nomor_po: "PO-2026-014",
      catatan_pengadaan: "Pesan ke vendor",
      estimasi_tersedia_pada: "2026-12-20",
    });
    expect(parsed.tahap).toBe("PURCHASING");
    expect(parsed.nomor_po).toBe("PO-2026-014");
    expect(parsed.estimasi_tersedia_pada).toBeInstanceOf(Date);
    // TERSEDIA_DI_GUDANG hanya otomatis dari Barang Masuk, bukan dari client.
    expect(() =>
      pengadaanUpdatePayloadSchema.parse({
        request_id: "33333333-3333-4333-8333-333333333333",
        tahap: "TERSEDIA_DI_GUDANG",
      }),
    ).toThrow();
  });
});
