import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, roleHomePath, type Role } from "@/lib/auth";
import { verifySessionToken } from "@/lib/auth/session";

// Pemetaan prefix route terproteksi ke role yang wajib.
const PROTECTED_PREFIXES: { prefix: string; role: Role }[] = [
  { prefix: "/peminta", role: "PEMINTA" },
  { prefix: "/gudang", role: "GUDANG" },
  { prefix: "/approver", role: "APPROVER" },
  { prefix: "/admin", role: "ADMIN" },
];

/**
 * Proxy hanya melakukan cek optimistik dari cookie (tanpa query database):
 * belum masuk -> /login; role token tidak sesuai -> beranda role sendiri.
 * Autorisasi aman tetap dilakukan di halaman/server action lewat DAL
 * (requireRole/getCurrentUser), termasuk cek akun aktif ke database.
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const protectedRoute = PROTECTED_PREFIXES.find(
    (route) => path === route.prefix || path.startsWith(`${route.prefix}/`),
  );
  if (!protectedRoute) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token);

  if (!session) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (session.role !== protectedRoute.role) {
    const url = new URL(roleHomePath(session.role), request.url);
    url.searchParams.set("akses", "ditolak");
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// Jalankan proxy pada semua route aplikasi kecuali aset statis & service worker.
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|serwist|manifest.webmanifest).*)",
  ],
};
