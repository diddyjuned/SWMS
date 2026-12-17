import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, roleHomePath, type Role } from "@/lib/auth";
import { verifySessionToken } from "@/lib/auth/session";

// Pemetaan prefix route terproteksi ke role yang diizinkan.
const PROTECTED_PREFIXES: { prefix: string; roles: Role[] }[] = [
  { prefix: "/pemohon", roles: ["PEMOHON"] },
  { prefix: "/gudang", roles: ["GUDANG"] },
  { prefix: "/approver", roles: ["APPROVER"] },
  { prefix: "/admin", roles: ["ADMIN"] },
  { prefix: "/barang", roles: ["ADMIN", "GUDANG"] },
  { prefix: "/barang-masuk", roles: ["GUDANG"] },
  { prefix: "/permintaan", roles: ["PEMOHON"] },
  { prefix: "/usulan", roles: ["PEMOHON"] },
  { prefix: "/akun", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/stok-kapal", roles: ["PEMOHON"] },
  { prefix: "/stok-armada", roles: ["GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/peminjaman-tools", roles: ["PEMOHON"] },
  { prefix: "/permintaan-gudang", roles: ["GUDANG"] },
  { prefix: "/persetujuan", roles: ["APPROVER"] },
  { prefix: "/barang-keluar-darurat", roles: ["GUDANG"] },
  { prefix: "/perlu-ditinjau", roles: ["APPROVER", "ADMIN"] },
  { prefix: "/dashboard", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/pelacakan", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/notifikasi", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/stok-opname", roles: ["GUDANG", "PEMOHON", "APPROVER", "ADMIN"] },
  { prefix: "/sinkronisasi", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/bantuan", roles: ["PEMOHON", "GUDANG", "APPROVER", "ADMIN"] },
  { prefix: "/lokasi", roles: ["ADMIN", "GUDANG"] },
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

  if (!protectedRoute.roles.includes(session.role)) {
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
