import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, withDbRetry } from "@/lib/db";
import { SESSION_COOKIE_NAME, roleHomePath, type Role } from "./index";
import {
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "./session";

export interface CurrentUser {
  id: string;
  nama: string;
  username: string;
  role: Role;
  /** Kapal tempat pengguna terikat; null = global (semua kapal, APPROVER/ADMIN). */
  kapalId: string | null;
  kapal: { id: string; kode: string; nama: string } | null;
  /** Departemen PEMOHON ("ENGINE"/"DECK"); null = semua departemen. */
  departemen: string | null;
  /** PEMOHON penanggung jawab kapal: finalisasi order, terima, opname/transfer. */
  isKoordinator: boolean;
}

/**
 * Data Access Layer sesi: memverifikasi cookie, lalu memeriksa user ke
 * database (akun nonaktif langsung dianggap tidak masuk). Di-memoize per
 * request render dengan React cache.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  // Cache Components: verifikasi token membaca Date.now() untuk expiry,
  // jadi prerender harus ditunda sampai request-time lewat io().
  await io();
  const payload = verifySessionToken(token);
  if (!payload) {
    return null;
  }

  const user = await withDbRetry(
    () =>
      db.user.findUnique({
        where: { id: payload.userId },
        select: {
          id: true,
          nama: true,
          username: true,
          role: true,
          aktif: true,
          kapalId: true,
          departemen: true,
          isKoordinator: true,
          kapal: { select: { id: true, kode: true, nama: true, aktif: true } },
        },
      }),
    "getCurrentUser",
  );

  if (!user || !user.aktif) {
    return null;
  }
  // Pengguna yang terikat ke kapal nonaktif tidak dapat masuk/mengakses;
  // pengguna global (tanpa kapal) tidak terpengaruh.
  if (user.kapal && !user.kapal.aktif) {
    return null;
  }

  return {
    id: user.id,
    nama: user.nama,
    username: user.username,
    role: user.role,
    kapalId: user.kapalId,
    departemen: user.departemen,
    isKoordinator: user.isKoordinator ?? false,
    kapal: user.kapal
      ? { id: user.kapal.id, kode: user.kapal.kode, nama: user.kapal.nama }
      : null,
  };
});

/**
 * Guard per role untuk halaman & server action: belum masuk -> /login,
 * role tidak sesuai -> ke beranda role sendiri dengan tanda akses ditolak.
 */
export async function requireRole(...allowedRoles: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (!allowedRoles.includes(user.role)) {
    redirect(`${roleHomePath(user.role)}?akses=ditolak`);
  }
  return user;
}

export async function setSessionCookie(user: {
  id: string;
  role: Role;
}): Promise<void> {
  const token = createSessionToken({ userId: user.id, role: user.role });
  (await cookies()).set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE_NAME);
}
