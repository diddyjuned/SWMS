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
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
