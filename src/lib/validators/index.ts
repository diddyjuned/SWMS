import { z } from "zod";
import { ROLES } from "../auth";

// Semua aksi tulis dari client wajib membawa client_uuid agar idempotent
// (aman dikirim ulang saat sinkronisasi offline).
export const clientUuidSchema = z.uuid();

export type ClientUuid = z.infer<typeof clientUuidSchema>;

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "Username wajib diisi.")
    .transform((value) => value.toLowerCase()),
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const createUserSchema = z.object({
  nama: z.string().trim().min(2, "Nama minimal 2 karakter."),
  username: z
    .string()
    .trim()
    .min(3, "Username minimal 3 karakter.")
    .max(30, "Username maksimal 30 karakter.")
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      "Username hanya boleh huruf, angka, titik, strip, dan underscore.",
    )
    .transform((value) => value.toLowerCase()),
  password: z.string().min(6, "Kata sandi minimal 6 karakter."),
  role: z.enum(ROLES),
  // Departemen pengguna PEMOHON: PEMBORAN/ENGINE/DECK, kosong = semua.
  // Fase 4: hanya filter tampilan default katalog, bukan batas izin.
  departemen: z
    .union([z.literal(""), z.enum(["PEMBORAN", "ENGINE", "DECK"]), z.null()])
    .transform((value) => (value === "" ? null : value))
    .optional(),
  // Fase 4: penanggung jawab kapal; hanya sah untuk PEMOHON (handler).
  isKoordinator: z.boolean().optional(),
  // Kapal tempat pengguna terikat. Kosong/null = global (hanya sah untuk
  // APPROVER/ADMIN; aturan role ini ditegakkan di handler bisnis).
  kapalId: z
    .union([z.literal(""), z.uuid(), z.null()])
    .transform((value) => (value === "" ? null : value))
    .optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

// Ganti kata sandi mandiri (Fase 4): online-only via Server Action — sandi
// tidak pernah masuk outbox/Dexie.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi."),
    newPassword: z.string().min(6, "Kata sandi baru minimal 6 karakter."),
    confirmPassword: z.string().min(1, "Konfirmasi kata sandi wajib diisi."),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "Konfirmasi kata sandi tidak sama.",
    path: ["confirmPassword"],
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// String kosong dari form diubah menjadi null (spesifikasi/kategori/lokasi opsional).
const optionalTextSchema = z
  .union([z.literal(""), z.string().trim().min(1)])
  .transform((value) => (value === "" ? null : value))
  .optional();

const optionalUuidSchema = z
  .union([z.literal(""), z.uuid()])
  .transform((value) => (value === "" ? null : value))
  .optional();

export const itemFormSchema = z.object({
  // Kode kosong berarti minta kode baku otomatis (BRG-0001, BRG-0002, ...).
  kode: z
    .string()
    .trim()
    .max(20, "Kode maksimal 20 karakter.")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => value === "" || /^[A-Z0-9][A-Z0-9-]*$/.test(value),
      "Kode hanya boleh huruf, angka, dan strip.",
    )
    .optional(),
  nama: z.string().trim().min(2, "Nama minimal 2 karakter."),
  spesifikasi: optionalTextSchema,
  satuan: z.string().trim().min(1, "Satuan wajib diisi."),
  kategori: optionalTextSchema,
  // Kode IMPA 6 digit untuk stores generik (opsional).
  kodeImpa: z
    .union([z.literal(""), z.string().trim()])
    .transform((value) => (value === "" ? null : value))
    .refine(
      (value) => value === null || /^\d{6}$/.test(value),
      "Kode IMPA harus tepat 6 digit angka.",
    )
    .optional(),
  // Maker part number untuk spare teknis (opsional, teks bebas).
  partNumber: z
    .union([z.literal(""), z.string().trim().min(1).max(60, "Part number maksimal 60 karakter.")])
    .transform((value) => (value === "" ? null : value))
    .optional(),
  departemen: z.enum(["UMUM", "PEMBORAN", "ENGINE", "DECK"]).optional(),
  tanggalKedaluwarsa: z
    .union([
      z.literal(""),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kedaluwarsa harus berformat YYYY-MM-DD.")
        .transform((value) => new Date(`${value}T00:00:00.000Z`)),
    ])
    .transform((value) => (value === "" ? null : value))
    .optional(),
  stokMinimum: z.coerce
    .number()
    .int("Stok minimum harus bilangan bulat.")
    .min(0, "Stok minimum tidak boleh negatif."),
  locationId: optionalUuidSchema,
  // Kapal pemilik barang (wajib dipilih pengguna global saat membuat baru;
  // pengguna terikat selalu memakai kapalnya sendiri di server).
  kapalId: optionalUuidSchema,
});

export type ItemFormInput = z.infer<typeof itemFormSchema>;

export const locationFormSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode lokasi wajib diisi.")
    .max(20, "Kode lokasi maksimal 20 karakter.")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => /^[A-Z0-9][A-Z0-9-]*$/.test(value),
      "Kode lokasi hanya boleh huruf, angka, dan strip.",
    ),
  nama: z.string().trim().min(2, "Nama lokasi minimal 2 karakter."),
  // Kapal pemilik lokasi (wajib dipilih pengguna global saat membuat baru).
  kapalId: optionalUuidSchema,
});

export type LocationFormInput = z.infer<typeof locationFormSchema>;

export const kapalFormSchema = z.object({
  kode: z
    .string()
    .trim()
    .min(1, "Kode kapal wajib diisi.")
    .max(20, "Kode kapal maksimal 20 karakter.")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => /^[A-Z0-9][A-Z0-9-]*$/.test(value),
      "Kode kapal hanya boleh huruf, angka, dan strip.",
    ),
  nama: z.string().trim().min(2, "Nama kapal minimal 2 karakter."),
});

export type KapalFormInput = z.infer<typeof kapalFormSchema>;

export const goodsReceiptSchema = z.object({
  // Nomor surat dari kertas; kosong berarti dibuat otomatis (BM-<tahun>-XXXX).
  nomorSurat: z
    .string()
    .trim()
    .max(30, "Nomor surat maksimal 30 karakter.")
    .transform((value) => value.toUpperCase())
    .refine(
      (value) => value === "" || /^[A-Z0-9][A-Z0-9./-]*$/.test(value),
      "Nomor surat hanya boleh huruf, angka, strip, titik, dan garis miring.",
    )
    .optional(),
  tanggal: z
    .union([
      z.literal(""),
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal harus berformat YYYY-MM-DD.")
        .transform((value) => new Date(`${value}T00:00:00.000Z`)),
    ])
    .optional(),
  pengirim: z.string().trim().min(2, "Pengirim minimal 2 karakter."),
  catatan: optionalTextSchema,
  clientUuid: z.uuid(),
});

export type GoodsReceiptInput = z.infer<typeof goodsReceiptSchema>;

export const goodsReceiptItemSchema = z.object({
  itemId: z.uuid(),
  jumlah: z.coerce
    .number()
    .int("Jumlah harus bilangan bulat.")
    .positive("Jumlah harus lebih dari 0."),
});

export type GoodsReceiptItemInput = z.infer<
  typeof goodsReceiptItemSchema
>;

export const createRequestSchema = z.object({
  keperluan: z.string().trim().min(3, "Keperluan minimal 3 karakter."),
  clientUuid: z.uuid(),
});

export type CreateRequestInput = z.infer<typeof createRequestSchema>;

export const requestItemSchema = z.object({
  itemId: z.uuid(),
  jumlah: z.coerce
    .number()
    .int("Jumlah harus bilangan bulat.")
    .positive("Jumlah harus lebih dari 0."),
});

export type RequestItemInput = z.infer<typeof requestItemSchema>;

export const gudangCheckSchema = z.object({
  // Checkbox yang tidak dicentang tidak ikut terkirim; action meneruskan
  // "false" secara eksplisit bila field ini absen.
  perluPengadaan: z
    .union([z.literal("true"), z.literal("false")])
    .transform((value) => value === "true"),
  catatanGudang: optionalTextSchema,
});

export type GudangCheckInput = z.infer<typeof gudangCheckSchema>;

export const approvalDecisionSchema = z.object({
  keputusan: z.enum(["DISETUJUI", "DITOLAK"]),
  catatan: z.string().trim().min(1, "Catatan wajib diisi."),
});

export type ApprovalDecisionInput = z.infer<
  typeof approvalDecisionSchema
>;

export const issueItemSchema = z.object({
  itemId: z.uuid(),
  jumlah: z.coerce
    .number()
    .int("Jumlah harus bilangan bulat.")
    .min(0, "Jumlah tidak boleh negatif."),
});

export type IssueItemInput = z.infer<typeof issueItemSchema>;

export const emergencyOutboundSchema = z.object({
  itemId: z.uuid(),
  jumlah: z.coerce
    .number()
    .int("Jumlah harus bilangan bulat.")
    .positive("Jumlah harus lebih dari 0."),
  alasan: z.string().trim().min(3, "Alasan wajib diisi."),
  dipakaiOleh: z.string().trim().min(2, "Nama pemakai wajib diisi."),
  clientUuid: z.uuid(),
});

export type EmergencyOutboundInput = z.infer<
  typeof emergencyOutboundSchema
>;
