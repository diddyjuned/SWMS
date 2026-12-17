"use client";

import { useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  Wrench,
  LogOut,
  MapPin,
  Menu,
  Package,
  PackagePlus,
  RefreshCw,
  Search,
  Ship,
  ShoppingCart,
  KeyRound,
  TriangleAlert,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/auth";
import { logoutAction } from "@/lib/auth/actions";
import SyncStatusBar from "./SyncStatusBar";
import { cn } from "./ui/utils";
import { useFocusTrap } from "./ui/useFocusTrap";

export interface ShellUser {
  id: string;
  nama: string;
  username: string;
  role: Role;
  /** Kapal terikat pengguna; null = global "Semua Kapal". */
  kapalId?: string | null;
  kapalLabel?: string;
  /** PEMINTA penanggung jawab kapal (Fase 4). */
  isKoordinator?: boolean;
}

interface MenuItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const GANTI_SANDI_MENU: MenuItem = {
  href: "/akun/ganti-sandi",
  label: "Ganti Kata Sandi",
  icon: KeyRound,
};

const MENUS: Record<Role, MenuItem[]> = {
  PEMINTA: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/permintaan", label: "Order Saya", icon: ClipboardList },
    { href: "/usulan", label: "Usulan", icon: ClipboardCheck },
    { href: "/permintaan/tambah", label: "Katalog Order", icon: ShoppingCart },
    { href: "/usulan/tambah", label: "Katalog Usulan", icon: ShoppingCart },
    { href: "/stok-kapal", label: "Stok Kapal Saya", icon: Package },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
    { href: "/peminjaman-tools", label: "Peminjaman Tools", icon: Wrench },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
    GANTI_SANDI_MENU,
  ],
  GUDANG: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/barang", label: "Inventaris", icon: Package },
    { href: "/barang-masuk", label: "Barang Masuk", icon: PackagePlus },
    { href: "/permintaan-gudang", label: "Order Masuk", icon: ClipboardCheck },
    { href: "/barang-keluar-darurat", label: "Darurat", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
    { href: "/lokasi", label: "Rak Gudang Pusat", icon: MapPin },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
    GANTI_SANDI_MENU,
  ],
  APPROVER: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/persetujuan", label: "Persetujuan", icon: ClipboardCheck },
    { href: "/perlu-ditinjau", label: "Peninjauan Darurat", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
    GANTI_SANDI_MENU,
  ],
  ADMIN: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/kapal", label: "Kapal", icon: Ship },
    { href: "/admin/pengguna", label: "Pengguna", icon: Users },
    { href: "/barang", label: "Master Barang", icon: Package },
    { href: "/lokasi", label: "Rak Gudang Pusat", icon: MapPin },
    { href: "/perlu-ditinjau", label: "Perlu Ditinjau", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
    GANTI_SANDI_MENU,
  ],
};

const KOORDINATOR_BOTTOM: MenuItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/permintaan/tambah", label: "Katalog", icon: ShoppingCart },
  { href: "/permintaan", label: "Order Kapal", icon: ClipboardList },
  { href: "/stok-kapal", label: "Stok Kapal", icon: Package },
];

const KRU_BOTTOM: MenuItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/usulan/tambah", label: "Katalog", icon: ShoppingCart },
  { href: "/usulan", label: "Usulan Saya", icon: ClipboardList },
  { href: "/stok-kapal", label: "Stok Kapal", icon: Package },
];

/**
 * Menu per role+jabatan (Fase 4, diperjelas): koordinator membuat order
 * resmi langsung (Katalog Order) dan memfinalkan usulan kru (Usulan Masuk);
 * kru membuat usulan (Katalog Usulan) dan memantau usulan/order kapalnya.
 * Katalog tidak ditampilkan ganda: koordinator tidak perlu Katalog Usulan
 * (ia membuat order resmi langsung), kru tidak dapat Katalog Order.
 */
function menusForUser(user: ShellUser): MenuItem[] {
  const menus = MENUS[user.role];
  if (user.role !== "PEMINTA") return menus;
  return menus.flatMap((item) => {
    if (item.href === "/permintaan/tambah") {
      return user.isKoordinator ? [item] : [];
    }
    if (item.href === "/usulan/tambah") {
      return user.isKoordinator ? [] : [item];
    }
    if (item.href === "/permintaan") {
      return [{ ...item, label: "Order Kapal" }];
    }
    if (item.href === "/usulan") {
      return [
        {
          ...item,
          label: user.isKoordinator ? "Usulan Masuk" : "Usulan Saya",
        },
      ];
    }
    return [item];
  });
}

const BREADCRUMB_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  barang: "Inventaris",
  permintaan: "Permintaan",
  "stok-kapal": "Stok Kapal Saya",
  "stok-opname": "Stok Opname",
  "peminjaman-tools": "Peminjaman Tools",
  "permintaan-gudang": "Permintaan Gudang",
  persetujuan: "Persetujuan",
  "perlu-ditinjau": "Perlu Ditinjau",
  "barang-masuk": "Barang Masuk",
  "barang-keluar-darurat": "Barang Keluar Darurat",
  pelacakan: "Pelacakan",
  sinkronisasi: "Sinkronisasi",
  notifikasi: "Notifikasi",
  lokasi: "Rak Gudang Pusat",
  usulan: "Usulan",
  akun: "Akun",
  "ganti-sandi": "Ganti Kata Sandi",
  bantuan: "Bantuan",
  admin: "Admin",
  kapal: "Kapal",
  pengguna: "Pengguna",
  peminta: "Beranda Peminta",
  gudang: "Beranda Gudang",
  approver: "Beranda Approver",
  tambah: "Tambah",
  edit: "Ubah",
};

const ROLE_LABELS: Record<Role, string> = {
  PEMINTA: "Peminta",
  GUDANG: "Gudang",
  APPROVER: "Approver",
  ADMIN: "Admin",
};

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Href aktif = yang PALING spesifik (terpanjang) yang cocok dengan pathname,
 * supaya /permintaan/tambah tidak menyalakan sekaligus menu /permintaan.
 */
function longestActiveHref(pathname: string, hrefs: string[]): string | null {
  let best: string | null = null;
  for (const href of hrefs) {
    if (isActivePath(pathname, href) && (!best || href.length > best.length)) {
      best = href;
    }
  }
  return best;
}

function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return <span className="font-semibold text-foreground">Beranda</span>;
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm">
      <Link
        href="/dashboard"
        className="text-secondary transition-colors hover:text-foreground dark:text-slate-400"
      >
        SWMS
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const label =
          BREADCRUMB_LABELS[segment] ??
          (/^[0-9a-f-]{36}$/i.test(segment) ? "Detail" : segment);
        const isLast = index === segments.length - 1;
        return (
          <span key={href} className="inline-flex items-center gap-1">
            <ChevronRight
              className="h-3.5 w-3.5 text-slate-400"
              aria-hidden="true"
            />
            {isLast ? (
              <span
                aria-current="page"
                className="font-semibold text-foreground"
              >
                {label}
              </span>
            ) : (
              <Link
                href={href}
                className="text-secondary transition-colors hover:text-foreground dark:text-slate-400"
              >
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export interface AppShellProps {
  user: ShellUser | null;
  unreadCount?: number;
  children: ReactNode;
}

export default function AppShell({
  user,
  unreadCount = 0,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);

  useFocusTrap(drawerOpen, drawerRef, closeRef, () => setDrawerOpen(false));

  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col bg-background text-foreground">
        {children}
      </div>
    );
  }

  const menus = menusForUser(user);
  const bottomItems =
    user.role === "PEMINTA"
      ? user.isKoordinator
        ? KOORDINATOR_BOTTOM
        : KRU_BOTTOM
      : menus.slice(0, 4);
  const initials = initialsOf(user.nama);
  const sidebarActiveHref = longestActiveHref(pathname, [
    ...menus.map((item) => item.href),
    "/sinkronisasi",
    "/bantuan",
  ]);
  const bottomActiveHref = longestActiveHref(
    pathname,
    bottomItems.map((item) => item.href),
  );

  const navLinkClass = (href: string) =>
    cn(
      "group relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
      sidebarActiveHref === href
        ? "bg-teal-500/15 text-teal-300 shadow-xs ring-1 ring-teal-400/25"
        : "text-slate-300 hover:bg-white/5 hover:text-white",
    );

  const logoutForm = (
    <form action={logoutAction}>
      <button
        type="submit"
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 text-sm font-medium text-slate-200 transition-colors hover:border-white/25 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Keluar
      </button>
    </form>
  );

  return (
    <div className="min-h-dvh bg-background text-foreground md:flex">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-slate-800/80 bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b border-white/10 px-4 py-4">
          <Link
            href="/dashboard"
            className="flex items-center gap-3 rounded-lg p-1 text-white transition-opacity hover:opacity-90"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-500/20 text-teal-400 ring-1 ring-teal-400/30">
              <Warehouse className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold tracking-tight">
                SWMS Kapal
              </span>
              <span className="block truncate text-[11px] text-slate-400">
                Smart Warehouse System
              </span>
            </span>
          </Link>
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs text-slate-200 ring-1 ring-white/10">
            <Ship className="h-3.5 w-3.5 shrink-0 text-teal-400" aria-hidden="true" />
            <span className="truncate font-medium">
              {user.kapalLabel ?? "Semua Kapal"}
            </span>
          </div>
        </div>

        <nav
          aria-label="Navigasi utama"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
        >
          <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            Operasional
          </p>
          {menus.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={navLinkClass(item.href)}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          ))}

          <div className="pt-4">
            <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Sistem
            </p>
            <div className="space-y-1">
              <Link
                href="/sinkronisasi"
                className={navLinkClass("/sinkronisasi")}
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Sinkronisasi</span>
              </Link>
              <Link href="/bantuan" className={navLinkClass("/bantuan")}>
                <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Bantuan</span>
              </Link>
            </div>
          </div>
        </nav>

        <div className="border-t border-white/10 p-3.5">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-600 text-xs font-bold text-white">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">
                {user.nama}
              </p>
              <p className="truncate text-xs text-slate-400">
                @{user.username} · {ROLE_LABELS[user.role]}
              </p>
            </div>
          </div>
          {logoutForm}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar ringkas 1 baris */}
        <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md">
          <div className="flex h-15 items-center gap-2 px-3 sm:gap-3 sm:px-6">
            <button
              type="button"
              aria-label="Buka menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800 md:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="hidden min-w-0 md:block">
              <Breadcrumb />
            </div>

            <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
              <SyncStatusBar userId={user.id} />

              <Link
                href="/notifikasi"
                aria-label={
                  unreadCount > 0
                    ? `Notifikasi, ${unreadCount} belum dibaca`
                    : "Notifikasi"
                }
                className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-slate-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-surface"
                  >
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </Link>

              <div className="hidden items-center gap-2 border-l border-border pl-3 lg:flex">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {initials}
                </span>
                <div className="leading-tight">
                  <p className="text-xs font-semibold text-foreground">
                    {user.nama}
                  </p>
                  <p className="text-[11px] text-secondary dark:text-slate-400">
                    {ROLE_LABELS[user.role]}
                    {user.kapalLabel ? ` · ${user.kapalLabel}` : ""}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Drawer mobile */}
        {drawerOpen ? (
          <div
            className="fixed inset-0 z-50 md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
          >
            <button
              type="button"
              aria-label="Tutup menu"
              aria-hidden="true"
              tabIndex={-1}
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <div ref={drawerRef} tabIndex={-1} className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar text-sidebar-foreground shadow-popover outline-none">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
                <span className="inline-flex items-center gap-2.5 font-bold text-white">
                  <Warehouse
                    className="h-5 w-5 text-teal-400"
                    aria-hidden="true"
                  />
                  SWMS Kapal
                </span>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Tutup menu"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="border-b border-white/10 px-4 py-2.5">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-teal-300">
                  <Ship className="h-3.5 w-3.5" aria-hidden="true" />
                  {user.kapalLabel ?? "Semua Kapal"}
                </span>
              </div>
              <nav
                aria-label="Menu seluler"
                className="flex-1 space-y-1 overflow-y-auto p-3"
              >
                {menus.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={navLinkClass(item.href)}
                  >
                    <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
                <Link
                  href="/sinkronisasi"
                  onClick={() => setDrawerOpen(false)}
                  className={navLinkClass("/sinkronisasi")}
                >
                  <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Sinkronisasi
                </Link>
                <Link
                  href="/bantuan"
                  onClick={() => setDrawerOpen(false)}
                  className={navLinkClass("/bantuan")}
                >
                  <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Bantuan
                </Link>
              </nav>
              <div className="border-t border-white/10 p-4">
                <p className="mb-0.5 font-semibold text-white">{user.nama}</p>
                <p className="mb-3 text-xs text-slate-400">
                  @{user.username} · {ROLE_LABELS[user.role]}
                </p>
                {logoutForm}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex-1 pb-20 md:pb-6">{children}</div>

        {/* Navigasi bawah mobile */}
        <nav
          aria-label="Navigasi bawah seluler"
          className="fixed inset-x-0 bottom-0 z-40 grid border-t border-border bg-surface/95 backdrop-blur-md md:hidden"
          style={{
            gridTemplateColumns: `repeat(${bottomItems.length}, minmax(0, 1fr))`,
          }}
        >
          {bottomItems.map((item) => {
            const active = bottomActiveHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-accent"
                    : "text-secondary dark:text-slate-400",
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-accent"
                  />
                ) : null}
                <item.icon className="h-5 w-5" aria-hidden="true" />
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
