import type { PrismaClient } from "@prisma/client";
import type { Role } from "@/lib/auth";

/**
 * Isolasi multi-kapal.
 *
 * Setiap pengguna terikat ke satu kapal (`kapalId` terisi) ATAU global
 * (`kapalId === null`, hanya APPROVER/ADMIN di darat). Pengguna terikat
 * hanya boleh melihat/mengubah data kapalnya sendiri; pengguna global
 * boleh mengakses semua kapal (dan wajib memilih kapal saat membuat data
 * baru per kapal).
 */
export interface KapalScopedUser {
  id: string;
  role: Role;
  kapalId: string | null;
}

export interface KapalOption {
  id: string;
  kode: string;
  nama: string;
}

/** True bila pengguna boleh mengakses data kapal tersebut. */
export function canAccessKapal(
  user: KapalScopedUser,
  kapalId: string | null | undefined,
): boolean {
  if (!user.kapalId) return true;
  return Boolean(kapalId) && user.kapalId === kapalId;
}

/**
 * Kapal efektif untuk operasi baca global: kapal terikat pengguna bila ada,
 * selain itu kapal yang diminta (query parameter) bila valid, atau null
 * yang berarti "semua kapal".
 */
export function resolveKapalScope(
  user: KapalScopedUser,
  requestedKapalId?: string | null,
): string | null {
  if (user.kapalId) return user.kapalId;
  return requestedKapalId || null;
}

/**
 * Kapal efektif untuk operasi tulis pembuatan data baru.
 * - Pengguna terikat: selalu kapalnya sendiri (payload yang menyebut kapal
 *   lain ditolak pemanggil).
 * - Pengguna global: kapal dari payload (wajib dipilih di form).
 * Mengembalikan null bila global belum memilih kapal.
 */
export function resolveCreateKapalId(
  user: KapalScopedUser,
  requestedKapalId?: string | null,
): string | null {
  if (user.kapalId) return user.kapalId;
  return requestedKapalId || null;
}

/**
 * Fragment `where` Prisma untuk menyaring baris milik satu kapal.
 * Untuk pengguna global mengembalikan {} (semua kapal). Sebar dengan
 * `...kapalScopeWhere(user)` di dalam where input Prisma.
 */
export function kapalScopeWhere(user: KapalScopedUser): { kapalId: string } | Record<string, never> {
  return user.kapalId ? { kapalId: user.kapalId } : {};
}

/**
 * Fragment `where` untuk penerima notifikasi: pengguna aktif dengan role
 * tertentu yang terikat ke kapal tujuan ATAU global. Mencegah notifikasi
 * satu kapal bocor ke petugas kapal lain.
 */
export function recipientKapalWhere(kapalId: string): {
  OR: [{ kapalId: string }, { kapalId: null }];
} {
  return { OR: [{ kapalId }, { kapalId: null }] };
}

/** PEMOHON dan GUDANG wajib terikat ke satu kapal; APPROVER/ADMIN boleh global. */
export function roleRequiresKapal(role: Role): boolean {
  return role === "PEMOHON" || role === "GUDANG";
}

export interface PusatKapal {
  id: string;
  kode: string;
  nama: string;
  aktif: boolean;
}

type KapalLookupClient = Pick<PrismaClient, "kapal">;

/**
 * Ambil Gudang Pusat (satu-satunya kapal ber-isPusat). Gagal eksplisit bila
 * belum dibuat — jangan diam-diam fallback, karena seluruh alur distribusi
 * bergantung pada pusat yang benar.
 */
export async function getPusatKapal(
  client: KapalLookupClient,
): Promise<PusatKapal> {
  const pusat = await client.kapal.findFirst({
    where: { isPusat: true },
    select: { id: true, kode: true, nama: true, aktif: true },
  });
  if (!pusat) {
    throw new Error(
      "Gudang Pusat (GDG-PUSAT) belum dibuat. Buat lewat seed/SQL admin DB terlebih dahulu.",
    );
  }
  return pusat;
}

/** True bila pengguna terikat ke Gudang Pusat tersebut. */
export function isPusatUser(
  user: KapalScopedUser,
  pusatId: string | null | undefined,
): boolean {
  return Boolean(pusatId) && user.kapalId === pusatId;
}

/**
 * Aturan akses order distribusi (Model B):
 * - pengguna global: semua order;
 * - GUDANG terikat pusat: semua order kapal operasional;
 * - pengguna terikat lain: hanya order kapalnya sendiri.
 * `assertKapalAccess` polos TIDAK cukup untuk aktor pusat (ia akan menolak
 * order kapal lain) — handler order memakai helper ini.
 */
export function canAccessOrder(
  user: KapalScopedUser,
  orderKapalId: string | null | undefined,
  pusatId: string | null | undefined,
): boolean {
  if (!user.kapalId) return true;
  if (isPusatUser(user, pusatId)) {
    return user.role === "GUDANG";
  }
  return Boolean(orderKapalId) && user.kapalId === orderKapalId;
}

/** Label kapal untuk UI: "KPL-A — Kapal A", atau "Semua Kapal" untuk global. */
export function kapalLabel(
  kapal: { kode: string; nama: string } | null | undefined,
): string {
  return kapal ? `${kapal.kode} — ${kapal.nama}` : "Semua Kapal";
}
