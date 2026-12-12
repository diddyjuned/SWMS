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

/** PEMINTA dan GUDANG wajib terikat ke satu kapal; APPROVER/ADMIN boleh global. */
export function roleRequiresKapal(role: Role): boolean {
  return role === "PEMINTA" || role === "GUDANG";
}

/** Label kapal untuk UI: "KPL-A — Kapal A", atau "Semua Kapal" untuk global. */
export function kapalLabel(
  kapal: { kode: string; nama: string } | null | undefined,
): string {
  return kapal ? `${kapal.kode} — ${kapal.nama}` : "Semua Kapal";
}
