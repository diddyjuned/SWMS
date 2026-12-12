"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  LayoutDashboard,
  Ship,
  LifeBuoy,
  ListChecks,
  LogOut,
  MapPin,
  Menu,
  Package,
  PackagePlus,
  Search,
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

export interface ShellUser {
  id: string;
  nama: string;
  username: string;
  role: Role;
  /** Kapal terikat pengguna; null = global "Semua Kapal". */
  kapalId?: string | null;
  kapalLabel?: string;
}

interface MenuItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

const MENUS: Record<Role, MenuItem[]> = {
  PEMINTA: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/permintaan", label: "Permintaan Saya", icon: ClipboardList },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
  ],
  GUDANG: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/barang", label: "Inventaris", icon: Package },
    { href: "/barang-masuk", label: "Barang Masuk", icon: PackagePlus },
    { href: "/permintaan-gudang", label: "Permintaan", icon: ClipboardCheck },
    { href: "/barang-keluar-darurat", label: "Darurat", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
    { href: "/lokasi", label: "Lokasi", icon: MapPin },
  ],
  APPROVER: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/persetujuan", label: "Persetujuan", icon: ClipboardCheck },
    { href: "/pelacakan", label: "Pelacakan", icon: Search },
    { href: "/perlu-ditinjau", label: "Peninjauan Darurat", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
  ],
  ADMIN: [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/kapal", label: "Kapal", icon: Ship },
    { href: "/admin/pengguna", label: "Pengguna", icon: Users },
    { href: "/barang", label: "Master Barang", icon: Package },
    { href: "/lokasi", label: "Lokasi", icon: MapPin },
    { href: "/perlu-ditinjau", label: "Perlu Ditinjau", icon: TriangleAlert },
    { href: "/stok-opname", label: "Stok Opname", icon: ListChecks },
  ],
};

const BREADCRUMB_LABELS: Record<string, string> = {
  dashboard: "Dashboard",
  barang: "Barang",
  permintaan: "Permintaan",
  "permintaan-gudang": "Permintaan Gudang",
  persetujuan: "Persetujuan",
  "perlu-ditinjau": "Perlu Ditinjau",
  "barang-masuk": "Barang Masuk",
  "barang-keluar-darurat": "Barang Keluar Darurat",
  pelacakan: "Pelacakan",
  sinkronisasi: "Sinkronisasi",
  notifikasi: "Notifikasi",
  lokasi: "Lokasi",
  admin: "Admin",
  kapal: "Kapal",
  pengguna: "Pengguna",
  peminta: "Beranda Peminta",
  gudang: "Beranda Gudang",
  approver: "Beranda Approver",
  tambah: "Tambah",
  edit: "Ubah",
};

function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Breadcrumb() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) {
    return <span className="font-medium text-foreground">Beranda</span>;
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm">
      <Link href="/" className="text-secondary hover:text-foreground dark:text-slate-400">
        SWMS Kapal
      </Link>
      {segments.map((segment, index) => {
        const href = `/${segments.slice(0, index + 1).join("/")}`;
        const label =
          BREADCRUMB_LABELS[segment] ??
          (/^[0-9a-f-]{36}$/i.test(segment) ? "Detail" : segment);
        const isLast = index === segments.length - 1;
        return (
          <span key={href} className="inline-flex items-center gap-1">
            <ChevronRight className="h-4 w-4 text-secondary" aria-hidden="true" />
            {isLast ? (
              <span aria-current="page" className="font-medium text-foreground">
                {label}
              </span>
            ) : (
              <Link href={href} className="text-secondary hover:text-foreground dark:text-slate-400">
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

  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="bg-primary px-4 py-3 text-primary-foreground">
          <span className="inline-flex items-center gap-2 font-bold">
            <Warehouse className="h-5 w-5" aria-hidden="true" />
            SWMS Kapal
          </span>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    );
  }

  const menus = MENUS[user.role];
  const bottomItems = menus.slice(0, 4);

  const navLinkClass = (href: string) =>
    cn(
      "flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium transition-colors",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
      isActivePath(pathname, href)
        ? "bg-sidebar-active text-white"
        : "text-sidebar-foreground hover:bg-white/10 hover:text-white",
    );

  const logoutForm = (
    <form action={logoutAction}>
      <button
        type="submit"
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg border border-white/20 px-3 text-sm font-medium text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        Keluar
      </button>
    </form>
  );

  return (
    <div className="min-h-dvh bg-background text-foreground md:flex">
      {/* Sidebar desktop */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b border-white/10 px-5 py-5">
          <Link href="/dashboard" className="inline-flex items-center gap-2 text-white">
            <Warehouse className="h-6 w-6" aria-hidden="true" />
            <span>
              <span className="block font-bold">SWMS Kapal</span>
              <span className="block text-xs text-sidebar-foreground">
                {user.kapalLabel ?? "Gudang Kapal"}
              </span>
            </span>
          </Link>
        </div>
        <nav aria-label="Navigasi utama" className="flex-1 space-y-1 overflow-y-auto p-3">
          {menus.map((item) => (
            <Link key={item.href} href={item.href} className={navLinkClass(item.href)}>
              <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <Link href="/sinkronisasi" className={navLinkClass("/sinkronisasi")}>
            <ClipboardList className="h-5 w-5 shrink-0" aria-hidden="true" />
            Sinkronisasi
          </Link>
          <Link href="/bantuan" className={navLinkClass("/bantuan")}>
            <LifeBuoy className="h-5 w-5 shrink-0" aria-hidden="true" />
            Bantuan
          </Link>
        </nav>
        <div className="border-t border-white/10 p-4">
          <p className="mb-1 truncate font-semibold text-white">{user.nama}</p>
          <p className="mb-3 text-xs text-sidebar-foreground">
            @{user.username} · {user.role}
            {user.kapalLabel ? ` · ${user.kapalLabel}` : ""}
          </p>
          {logoutForm}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4">
            <button
              type="button"
              aria-label="Buka menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800 md:hidden"
            >
              <Menu className="h-6 w-6" aria-hidden="true" />
            </button>
            <Link href="/dashboard" className="inline-flex items-center gap-2 font-bold md:hidden">
              <Warehouse className="h-5 w-5" aria-hidden="true" />
              SWMS Kapal
            </Link>
            <div className="hidden md:block">
              <Breadcrumb />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <Link
                href="/notifikasi"
                aria-label={
                  unreadCount > 0
                    ? `Notifikasi, ${unreadCount} belum dibaca`
                    : "Notifikasi"
                }
                className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
              >
                <Bell className="h-6 w-6" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-1 right-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white"
                  >
                    {unreadCount}
                  </span>
                ) : null}
              </Link>
              <span className="hidden text-sm text-secondary lg:inline dark:text-slate-400">
                {user.nama} ({user.role})
                {user.kapalLabel ? ` · ${user.kapalLabel}` : ""}
              </span>
            </div>
          </div>
          <div className="px-4 pb-3">
            <SyncStatusBar userId={user.id} />
          </div>
        </header>

        {/* Drawer mobile */}
        {drawerOpen ? (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
            <button
              type="button"
              aria-label="Tutup menu"
              onClick={() => setDrawerOpen(false)}
              className="absolute inset-0 bg-slate-900/50"
            />
            <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-sidebar text-sidebar-foreground shadow-popover">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <span className="inline-flex items-center gap-2 font-bold text-white">
                  <Warehouse className="h-5 w-5" aria-hidden="true" />
                  SWMS Kapal
                </span>
                <button
                  ref={closeRef}
                  type="button"
                  aria-label="Tutup menu"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <X className="h-6 w-6" aria-hidden="true" />
                </button>
              </div>
              <nav aria-label="Menu seluler" className="flex-1 space-y-1 overflow-y-auto p-3">
                {menus.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={navLinkClass(item.href)}
                  >
                    <item.icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                ))}
                <Link
                  href="/sinkronisasi"
                  onClick={() => setDrawerOpen(false)}
                  className={navLinkClass("/sinkronisasi")}
                >
                  <ClipboardList className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Sinkronisasi
                </Link>
                <Link
                  href="/pelacakan"
                  onClick={() => setDrawerOpen(false)}
                  className={navLinkClass("/pelacakan")}
                >
                  <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Pelacakan
                </Link>
                <Link
                  href="/bantuan"
                  onClick={() => setDrawerOpen(false)}
                  className={navLinkClass("/bantuan")}
                >
                  <LifeBuoy className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Bantuan
                </Link>
              </nav>
              <div className="border-t border-white/10 p-4">
                <p className="mb-1 font-semibold text-white">{user.nama}</p>
                <p className="mb-3 text-xs">@{user.username} · {user.role}</p>
                {logoutForm}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex-1 pb-20 md:pb-0">{children}</div>

        {/* Navigasi bawah mobile */}
        <nav
          aria-label="Navigasi bawah seluler"
          className="fixed inset-x-0 bottom-0 z-40 grid border-t border-border bg-surface md:hidden"
          style={{
            gridTemplateColumns: `repeat(${bottomItems.length}, minmax(0, 1fr))`,
          }}
        >
          {bottomItems.map((item) => {
            const active = isActivePath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium",
                  active ? "text-accent" : "text-secondary dark:text-slate-400",
                )}
              >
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
