import { z } from "zod";
import {
  createUserSchema,
  itemFormSchema,
  kapalFormSchema,
  locationFormSchema,
} from "@/lib/validators";

export const OPERATION_TYPES = [
  "GOODS_RECEIPT_CREATE",
  "REQUEST_CREATE",
  "REQUEST_GUDANG_CHECK",
  "REQUEST_PENGADAAN_UPDATE",
  "REQUEST_APPROVE",
  "REQUEST_ISSUE",
  "REQUEST_CONFIRM_RECEIPT",
  "PROPOSAL_CREATE",
  "PROPOSAL_WITHDRAW",
  "PROPOSAL_FINALIZE",
  "PROPOSAL_REJECT",
  "VESSEL_CONSUME",
  "VESSEL_STOCK_INITIAL",
  "TOOL_LOAN_CREATE",
  "TOOL_LOAN_RETURN",
  "STOCK_TRANSFER",
  "EMERGENCY_OUTBOUND",
  "EMERGENCY_REVIEW",
  "NOTIFICATION_MARK_READ",
  "NOTIFICATION_MARK_ALL_READ",
  "ITEM_CREATE",
  "ITEM_UPDATE",
  "ITEM_DELETE",
  "ITEM_TOGGLE_ACTIVE",
  "LOCATION_CREATE",
  "LOCATION_UPDATE",
  "LOCATION_DELETE",
  "USER_CREATE",
  "USER_TOGGLE_ACTIVE",
  "KAPAL_CREATE",
  "KAPAL_TOGGLE_ACTIVE",
  "STOCKTAKE_CREATE",
  "STOCKTAKE_SAVE_COUNTS",
  "STOCKTAKE_SUBMIT",
  "STOCKTAKE_APPROVE",
  "STOCKTAKE_POST",
  "STOCKTAKE_CANCEL",
] as const;

export type OperationType = (typeof OPERATION_TYPES)[number];

export const syncOperationSchema = z.object({
  client_uuid: z.uuid(),
  operation_type: z.enum(OPERATION_TYPES),
  payload: z.record(z.string(), z.unknown()),
  dependency_id: z.uuid().nullable().optional(),
  schema_version: z.number().int().min(1).default(1),
});

export type SyncOperationInput = z.infer<typeof syncOperationSchema>;

export const syncBatchSchema = z.object({
  operations: z
    .array(syncOperationSchema)
    .min(1, "Minimal satu operasi.")
    .max(10, "Maksimal 10 operasi per batch."),
});

const syncItemSchema = z.object({
  item_id: z.uuid(),
  jumlah: z.coerce.number().int(),
});

/** Baris bebas Fase 4: barang yang belum ada di katalog pusat (nama + ukuran). */
const syncFreeItemSchema = z.object({
  nama_bebas: z.string().trim().min(2, "Nama barang bebas minimal 2 karakter.").max(120),
  ukuran_bebas: z.string().trim().max(120).nullable().optional(),
  satuan_bebas: z.string().trim().min(1, "Satuan barang bebas wajib diisi.").max(30),
  jumlah: z.coerce.number().int().positive(),
});

const optionalLineCatatan = z.string().trim().max(300).nullable().optional();

export const goodsReceiptPayloadSchema = z.object({
  nomor_surat: z
    .string()
    .trim()
    .max(30)
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => value === "" || /^[A-Z0-9][A-Z0-9./-]*$/.test(value),
      "Nomor surat hanya boleh huruf, angka, strip, titik, dan garis miring.",
    )
    .optional(),
  tanggal: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD."),
  pengirim: z.string().trim().min(2, "Pengirim minimal 2 karakter."),
  catatan: z.string().trim().nullable().optional(),
  foto_data_url: z.string().optional(),
  items: z
    .array(
      syncItemSchema.extend({
        jumlah: z.coerce.number().int().positive(),
        nomor_batch: z.string().trim().max(40, "Nomor batch maksimal 40 karakter.").nullable().optional(),
        tanggal_kedaluwarsa: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kedaluwarsa harus YYYY-MM-DD.")
          .transform((value) => new Date(`${value}T00:00:00.000Z`))
          .nullable()
          .optional(),
      }),
    )
    .min(1, "Minimal satu item."),
});

export const requestCreatePayloadSchema = z.object({
  keperluan: z.string().trim().min(3, "Keperluan minimal 3 karakter."),
  // Mesin/aset tujuan (opsional): "Main Engine No. 1", "Aux Gen 2", dst.
  nama_mesin: z.string().trim().max(100, "Nama mesin maksimal 100 karakter.").nullable().optional(),
  items: z
    .array(
      z.union([
        syncItemSchema.extend({ jumlah: z.coerce.number().int().positive() }),
        syncFreeItemSchema,
      ]),
    )
    .min(1, "Minimal satu item."),
});

const proposalRefSchema = z.object({
  proposal_id: z.uuid().optional(),
  proposal_client_uuid: z.uuid().optional(),
});

export const proposalCreatePayloadSchema = z.object({
  keperluan: z.string().trim().min(3, "Keperluan minimal 3 karakter."),
  nama_mesin: z.string().trim().max(100, "Nama mesin maksimal 100 karakter.").nullable().optional(),
  mendesak: z.boolean().optional(),
  items: z
    .array(
      z.union([
        syncItemSchema.extend({
          jumlah: z.coerce.number().int().positive(),
          catatan: optionalLineCatatan,
        }),
        syncFreeItemSchema.extend({ catatan: optionalLineCatatan }),
      ]),
    )
    .min(1, "Minimal satu item."),
});

export const proposalRefOnlyPayloadSchema = proposalRefSchema;

export const proposalRejectPayloadSchema = proposalRefSchema.extend({
  catatan: z.string().trim().min(1, "Catatan penolakan wajib diisi.").max(500),
});

export const proposalFinalizePayloadSchema = proposalRefSchema.extend({
  catatan_final: z.string().trim().max(500).nullable().optional(),
  adjustments: z
    .array(
      z.object({
        proposal_item_id: z.uuid(),
        jumlah_final: z.coerce.number().int().min(0),
      }),
    )
    .optional(),
});

export const vesselStockInitialPayloadSchema = z.object({
  items: z
    .array(syncItemSchema.extend({ jumlah: z.coerce.number().int().positive() }))
    .min(1, "Minimal satu item."),
});

const requestRefSchema = z.object({
  request_id: z.uuid().optional(),
  request_client_uuid: z.uuid().optional(),
});

export const gudangCheckPayloadSchema = requestRefSchema.extend({
  perlu_pengadaan: z.boolean(),
  catatan_gudang: z.string().trim().nullable().optional(),
  estimasi_tersedia_pada: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Estimasi harus berformat YYYY-MM-DD.")
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .nullable()
    .optional(),
  // Fase 4: penautan baris bebas ke master katalog (yang ada atau baru).
  links: z
    .array(
      z.object({
        request_item_id: z.uuid(),
        item_id: z.uuid().optional(),
        item_baru: itemFormSchema.optional(),
      }),
    )
    .optional(),
});

/**
 * Perpindahan tahap pengadaan order Perlu Pengadaan (Fase 5): hanya tahap
 * manual PENGAJUAN/PURCHASING/PENGIRIMAN_KE_GUDANG. TERSEDIA_DI_GUDANG
 * tidak boleh dikirim client — itu otomatis dari Barang Masuk supplier.
 */
export const pengadaanUpdatePayloadSchema = requestRefSchema.extend({
  tahap: z.enum(["PENGAJUAN", "PURCHASING", "PENGIRIMAN_KE_GUDANG"]),
  nomor_po: z.string().trim().max(40, "Nomor PO maksimal 40 karakter.").nullable().optional(),
  catatan_pengadaan: z
    .string()
    .trim()
    .max(500, "Catatan pengadaan maksimal 500 karakter.")
    .nullable()
    .optional(),
  estimasi_tersedia_pada: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Estimasi harus berformat YYYY-MM-DD.")
    .transform((value) => new Date(`${value}T00:00:00.000Z`))
    .nullable()
    .optional(),
});

export const approvalPayloadSchema = requestRefSchema.extend({
  keputusan: z.enum(["DISETUJUI", "DITOLAK"]),
  catatan: z.string().trim().min(1, "Catatan wajib diisi."),
});

export const issuePayloadSchema = requestRefSchema.extend({
  items: z
    .array(syncItemSchema.extend({ jumlah: z.coerce.number().int().min(0) }))
    .min(1, "Minimal satu item."),
  nomor_pengiriman: z.string().trim().max(40, "Nomor pengiriman maksimal 40 karakter.").nullable().optional(),
  catatan_pengiriman: z.string().trim().max(300, "Catatan pengiriman maksimal 300 karakter.").nullable().optional(),
});

export const requestRefOnlyPayloadSchema = requestRefSchema;

export const emergencyPayloadSchema = z.object({
  item_id: z.uuid(),
  jumlah: z.coerce.number().int().positive(),
  alasan: z.string().trim().min(3, "Alasan minimal 3 karakter."),
  dipakai_oleh: z.string().trim().min(2, "Nama pemakai wajib diisi."),
  nama_mesin: z.string().trim().max(100, "Nama mesin maksimal 100 karakter.").nullable().optional(),
});

export const vesselConsumePayloadSchema = z.object({
  item_id: z.uuid(),
  jumlah: z.coerce.number().int().positive(),
  keperluan: z.string().trim().min(3, "Keperluan minimal 3 karakter."),
  nama_mesin: z.string().trim().max(100, "Nama mesin maksimal 100 karakter.").nullable().optional(),
  dipakai_oleh: z.string().trim().min(2, "Nama pemakai wajib diisi."),
});

export const confirmReceiptPayloadSchema = requestRefSchema.extend({
  items: z
    .array(
      z.object({
        item_id: z.uuid(),
        jumlah_diterima: z.coerce.number().int().min(0),
      }),
    )
    .optional(),
  selesaikan_dengan_selisih: z.boolean().optional(),
});

export const toolLoanCreatePayloadSchema = z.object({
  item_id: z.uuid(),
  dipinjam_oleh: z.string().trim().min(2, "Nama peminjam wajib diisi."),
  keperluan: z.string().trim().max(300, "Keperluan maksimal 300 karakter.").nullable().optional(),
});

export const toolLoanReturnPayloadSchema = z.object({
  loan_id: z.uuid(),
  keterangan_kembali: z.string().trim().max(300, "Keterangan maksimal 300 karakter.").nullable().optional(),
});

export const stockTransferPayloadSchema = z.object({
  item_id: z.uuid(),
  jumlah: z.coerce.number().int().positive(),
  tujuan_kapal_id: z.uuid(),
  keperluan: z.string().trim().max(300, "Keperluan maksimal 300 karakter.").nullable().optional(),
});

export const notificationMarkReadPayloadSchema = z.object({
  notification_id: z.uuid(),
});

export const notificationMarkAllReadPayloadSchema = z.object({});

export const itemCreatePayloadSchema = itemFormSchema;
export const itemUpdatePayloadSchema = itemFormSchema.extend({
  id: z.uuid(),
});
export const itemRefPayloadSchema = z.object({ id: z.uuid() });
export const locationCreatePayloadSchema = locationFormSchema;
export const locationUpdatePayloadSchema = locationFormSchema.extend({
  id: z.uuid(),
});
export const locationRefPayloadSchema = z.object({ id: z.uuid() });
export const userCreatePayloadSchema = createUserSchema;
export const userTogglePayloadSchema = z.object({ id: z.uuid() });
export const kapalCreatePayloadSchema = kapalFormSchema;
export const kapalRefPayloadSchema = z.object({ id: z.uuid() });

export const stocktakeCreatePayloadSchema = z.object({
  location_id: z.uuid().nullable().optional(),
  // Kapal sesi (wajib dipilih pengguna global bila tanpa lokasi; pengguna
  // terikat selalu memakai kapalnya sendiri di server).
  kapal_id: z.uuid().nullable().optional(),
  notes: z.string().trim().nullable().optional(),
});

const stocktakeRefSchema = z.object({
  session_id: z.uuid().optional(),
  session_client_uuid: z.uuid().optional(),
});

export const stocktakeSaveCountsPayloadSchema = stocktakeRefSchema.extend({
  entries: z
    .array(
      z.object({
        item_id: z.uuid(),
        counted_qty: z.coerce.number().int().min(0),
        count_notes: z.string().trim().nullable().optional(),
      }),
    )
    .min(1, "Minimal satu hasil hitung."),
});

export const stocktakeSubmitPayloadSchema = stocktakeRefSchema;
export const stocktakePostPayloadSchema = stocktakeRefSchema;
export const stocktakeCancelPayloadSchema = stocktakeRefSchema;

export const stocktakeApprovePayloadSchema = stocktakeRefSchema.extend({
  keputusan: z.enum(["DISETUJUI", "DITOLAK"]),
  catatan: z.string().trim().min(1, "Catatan wajib diisi."),
});
