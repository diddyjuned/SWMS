import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import { logoutAction } from "@/lib/auth/actions";
import { roleHomePath, type Role } from "@/lib/auth";

const ROLE_MENUS: Record<Role, { href: string; label: string }[]> = {
  PEMINTA: [
    { href: "/peminta", label: "Beranda Peminta" },
    { href: "/permintaan", label: "Permintaan Saya" },
  ],
  GUDANG: [
    { href: "/gudang", label: "Beranda Gudang" },
    { href: "/barang", label: "Daftar Barang" },
    { href: "/barang-masuk", label: "Barang Masuk" },
    { href: "/permintaan-gudang", label: "Permintaan" },
    { href: "/barang-keluar-darurat", label: "Darurat" },
    { href: "/lokasi", label: "Lokasi" },
  ],
  APPROVER: [
    { href: "/approver", label: "Beranda Approver" },
    { href: "/persetujuan", label: "Persetujuan" },
    { href: "/perlu-ditinjau", label: "Perlu Ditinjau" },
  ],
  ADMIN: [
    { href: "/admin", label: "Beranda Admin" },
    { href: "/barang", label: "Daftar Barang" },
    { href: "/lokasi", label: "Lokasi" },
    { href: "/perlu-ditinjau", label: "Perlu Ditinjau" },
    { href: "/admin/pengguna", label: "Kelola Pengguna" },
  ],
};

export default function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="text-lg font-bold text-slate-900 dark:text-slate-50">
          SWMS Kapal
        </Link>
        <Suspense
          fallback={<span className="text-sm text-slate-500">Memuat…</span>}
        >
          <UserNav />
        </Suspense>
      </div>
    </header>
  );
}

async function UserNav() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Link
        href="/login"
        className="ml-auto inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-4 font-medium text-white dark:bg-slate-100 dark:text-slate-900"
      >
        Masuk
      </Link>
    );
  }

  const unreadCount = await db.notification.count({
    where: { userId: user.id, dibaca: false },
  });

  const navLinkClass =
    "inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800";

  return (
    <nav className="ml-auto flex flex-wrap items-center gap-2" aria-label="Navigasi utama">
      <Link href="/" className={navLinkClass}>
        Beranda
      </Link>
      <Link href="/dashboard" className={navLinkClass}>
        Dashboard
      </Link>
      <Link href="/pelacakan" className={navLinkClass}>
        Pelacakan
      </Link>
      {ROLE_MENUS[user.role].map((menu) => (
        <Link
          key={menu.href}
          href={menu.href}
          className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {menu.label}
        </Link>
      ))}
      <Link
        href="/notifikasi"
        aria-label={
          unreadCount > 0
            ? `Notifikasi, ${unreadCount} belum dibaca`
            : "Notifikasi"
        }
        className="relative inline-flex min-h-11 items-center rounded-lg px-3 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          className="h-6 w-6"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0"
          />
        </svg>
        <span className="sr-only">Notifikasi</span>
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white"
          >
            {unreadCount}
          </span>
        ) : null}
      </Link>
      <Link
        href={roleHomePath(user.role)}
        className="hidden text-sm text-slate-500 sm:inline dark:text-slate-400"
      >
        {user.nama} ({user.role})
      </Link>
      <form action={logoutAction}>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
        >
          Keluar
        </button>
      </form>
    </nav>
  );
}
