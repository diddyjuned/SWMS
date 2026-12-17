import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

/**
 * Kode error Prisma yang bersifat transient pada pooler Supabase
 * (koneksi ditutup server / pooler saat idle): P1017 server menutup
 * koneksi, P1001 tidak terjangkau, P1008 timeout operasi, P2024
 * pool timeout. Operasi yang gagal dengan kode ini aman diulang
 * pada jalur baca auth (idempotent read).
 */
const TRANSIENT_DB_CODES = new Set(["P1001", "P1008", "P1017", "P2024"]);

export function isTransientDbError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    TRANSIENT_DB_CODES.has(error.code)
  );
}

/** Jalankan query baca dengan retry terbatas untuk error koneksi transient pooler. */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  label = "query",
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransientDbError(error) || attempt === 2) {
        throw error;
      }
      console.warn(
        `[db-retry] ${label}: koneksi transient gagal (percobaan ${attempt + 1}/3), mencoba lagi…`,
      );
      await new Promise((resolve) =>
        setTimeout(resolve, 300 * (attempt + 1)),
      );
    }
  }
  throw lastError;
}
