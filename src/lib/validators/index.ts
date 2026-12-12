import { z } from "zod";

// Semua aksi tulis dari client wajib membawa client_uuid agar idempotent
// (aman dikirim ulang saat sinkronisasi offline).
export const clientUuidSchema = z.uuid();

export type ClientUuid = z.infer<typeof clientUuidSchema>;
