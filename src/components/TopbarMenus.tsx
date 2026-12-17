"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  KeyRound,
  LifeBuoy,
  LogOut,
  RefreshCw,
  Ship,
} from "lucide-react";
import { logoutAction } from "@/lib/auth/actions";
import { enqueueOperation, syncNow } from "@/offline/sync";
import SyncStatusBar from "./SyncStatusBar";
import { cn } from "./ui/utils";

export interface TopbarNotification {
  id: string;
  pesan: string;
  dibaca: boolean;
  waktuLabel: string;
}

export interface TopbarMenusProps {
  userId: string;
  userName: string;
  username: string;
  roleLabel: string;
  kapalLabel: string;
  initials: string;
  unreadCount: number;
  notifications: TopbarNotification[];
}

type OpenMenu = "notifications" | "account" | null;

/**
 * Aksi kanan topbar: indikator sinkron, lonceng notifikasi (panel mengambang),
 * dan menu akun (panel mengambang). Ikon tidak langsung berpindah halaman —
 * tautan ke halaman lengkap tersedia di dalam masing-masing panel.
 */
export default function TopbarMenus({
  userId,
  userName,
  username,
  roleLabel,
  kapalLabel,
  initials,
  unreadCount,
  notifications,
}: TopbarMenusProps) {
  const pathname = usePathname();
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [items, setItems] = useState<TopbarNotification[]>(notifications);
  const [unread, setUnread] = useState(unreadCount);
  const [syncedSource, setSyncedSource] = useState({
    notifications,
    unreadCount,
  });
  const [lastPathname, setLastPathname] = useState(pathname);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRefs = useRef<Record<Exclude<OpenMenu, null>, HTMLButtonElement | null>>({
    notifications: null,
    account: null,
  });

  // Sinkronkan state lokal saat server mengirim data notifikasi terbaru
  // (mis. setelah router.refresh dari sinkronisasi). Pola "adjust state saat
  // render" agar tidak memicu render bertingkat lewat effect.
  if (
    syncedSource.notifications !== notifications ||
    syncedSource.unreadCount !== unreadCount
  ) {
    setSyncedSource({ notifications, unreadCount });
    setItems(notifications);
    setUnread(unreadCount);
  }

  // Tutup panel setiap pindah halaman.
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setOpenMenu(null);
  }

  useEffect(() => {
    if (!openMenu) return;

    function onPointerDown(event: PointerEvent) {
      if (
        rootRef.current &&
        !rootRef.current.contains(event.target as Node)
      ) {
        setOpenMenu(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenMenu((current) => {
          if (current) {
            triggerRefs.current[current]?.focus();
          }
          return null;
        });
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

  async function markRead(notificationId: string) {
    try {
      await enqueueOperation(userId, {
        operationType: "NOTIFICATION_MARK_READ",
        payload: { notification_id: notificationId },
      });
    } catch {
      return;
    }
    setItems((previous) =>
      previous.map((item) =>
        item.id === notificationId ? { ...item, dibaca: true } : item,
      ),
    );
    setUnread((previous) => Math.max(0, previous - 1));
    void syncNow(userId).catch(() => undefined);
  }

  async function markAllRead() {
    try {
      await enqueueOperation(userId, {
        operationType: "NOTIFICATION_MARK_ALL_READ",
        payload: {},
      });
    } catch {
      return;
    }
    setItems((previous) =>
      previous.map((item) => ({ ...item, dibaca: true })),
    );
    setUnread(0);
    void syncNow(userId).catch(() => undefined);
  }

  const triggerClass =
    "relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-secondary transition-colors hover:bg-slate-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:text-slate-300 dark:hover:bg-slate-800";

  return (
    <div
      ref={rootRef}
      className="relative ml-auto flex items-center gap-1 sm:gap-2"
    >
      <SyncStatusBar userId={userId} />

      {/* Lonceng notifikasi */}
      <button
        ref={(node) => {
          triggerRefs.current.notifications = node;
        }}
        type="button"
        aria-label={
          unread > 0
            ? `Notifikasi, ${unread} belum dibaca`
            : "Notifikasi"
        }
        aria-haspopup="dialog"
        aria-expanded={openMenu === "notifications"}
        aria-controls="topbar-notifications-panel"
        onClick={() =>
          setOpenMenu((current) =>
            current === "notifications" ? null : "notifications",
          )
        }
        className={cn(
          triggerClass,
          openMenu === "notifications" &&
            "bg-slate-100 text-foreground dark:bg-slate-800",
        )}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-surface"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {openMenu === "notifications" ? (
        <div
          id="topbar-notifications-panel"
          role="dialog"
          aria-label="Notifikasi terbaru"
          className="absolute top-[calc(100%+0.65rem)] right-0 z-50 flex w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-popover"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border py-1.5 pr-1.5 pl-4">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-sm font-semibold">Notifikasi</h2>
              {unread > 0 ? (
                <span className="inline-flex items-center rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unread > 99 ? "99+" : unread} baru
                </span>
              ) : null}
            </div>
            {unread > 0 ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-xs font-semibold text-accent hover:bg-teal-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-teal-950/50"
              >
                Tandai semua
              </button>
            ) : null}
          </div>

          {items.length === 0 ? (
            <div className="flex flex-col items-center gap-1.5 px-5 py-8 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 text-secondary dark:bg-slate-800 dark:text-slate-300">
                <Bell className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="text-sm font-semibold">Belum ada notifikasi</p>
              <p className="text-xs text-secondary dark:text-slate-400">
                Aktivitas penting terkait kapal dan akun Anda akan muncul di sini.
              </p>
            </div>
          ) : (
            <ul className="max-h-[min(24rem,55dvh)] divide-y divide-border overflow-y-auto overscroll-contain">
              {items.map((item) => {
                const content = (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                        item.dibaca ? "bg-slate-300 dark:bg-slate-700" : "bg-accent",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block text-sm break-words",
                          item.dibaca
                            ? "text-secondary dark:text-slate-300"
                            : "font-medium text-foreground",
                        )}
                      >
                        {item.pesan}
                      </span>
                      <span className="mt-1 block text-[11px] text-secondary dark:text-slate-400">
                        {item.waktuLabel}
                        {item.dibaca ? "" : " · Belum dibaca"}
                      </span>
                    </span>
                    {!item.dibaca ? (
                      <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-accent dark:bg-teal-950/60">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    ) : null}
                  </>
                );

                return (
                  <li key={item.id}>
                    {item.dibaca ? (
                      <div className="flex items-start gap-2.5 px-4 py-3">
                        {content}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void markRead(item.id)}
                        aria-label={`Tandai dibaca: ${item.pesan}`}
                        className="flex min-h-11 w-full items-start gap-2.5 px-4 py-3 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none dark:hover:bg-slate-800/60 dark:focus-visible:bg-slate-800/60"
                      >
                        {content}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <Link
            href="/notifikasi"
            onClick={() => setOpenMenu(null)}
            className="flex min-h-11 items-center justify-center gap-1 border-t border-border px-4 text-sm font-semibold text-accent transition-colors hover:bg-teal-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent dark:hover:bg-teal-950/40"
          >
            Lihat semua notifikasi
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : null}

      {/* Menu akun */}
      <button
        ref={(node) => {
          triggerRefs.current.account = node;
        }}
        type="button"
        aria-label="Menu akun"
        aria-haspopup="menu"
        aria-expanded={openMenu === "account"}
        aria-controls="topbar-account-panel"
        onClick={() =>
          setOpenMenu((current) =>
            current === "account" ? null : "account",
          )
        }
        className={cn(
          "inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-0.5 text-left transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-1.5 lg:justify-start lg:border-l lg:border-border lg:pl-3 dark:hover:bg-slate-800",
          openMenu === "account" && "bg-slate-100 dark:bg-slate-800",
        )}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {initials}
        </span>
        <span className="hidden leading-tight lg:block">
          <span className="block max-w-36 truncate text-xs font-semibold text-foreground">
            {userName}
          </span>
          <span className="block max-w-36 truncate text-[11px] text-secondary dark:text-slate-400">
            {roleLabel}
          </span>
        </span>
        <ChevronDown
          className={cn(
            "hidden h-4 w-4 shrink-0 text-secondary transition-transform lg:block dark:text-slate-400",
            openMenu === "account" && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {openMenu === "account" ? (
        <div
          id="topbar-account-panel"
          role="menu"
          aria-label="Menu akun"
          className="absolute top-[calc(100%+0.65rem)] right-0 z-50 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-popover"
        >
          <div className="flex items-center gap-3 border-b border-border px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{userName}</p>
              <p className="truncate text-xs text-secondary dark:text-slate-400">
                @{username} · {roleLabel}
              </p>
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-secondary dark:text-slate-400">
                <Ship className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{kapalLabel}</span>
              </p>
            </div>
          </div>

          <div className="p-1.5">
            <Link
              href="/akun/ganti-sandi"
              role="menuitem"
              onClick={() => setOpenMenu(null)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
            >
              <KeyRound className="h-4 w-4 text-secondary dark:text-slate-400" aria-hidden="true" />
              Ganti Kata Sandi
            </Link>
            <Link
              href="/sinkronisasi"
              role="menuitem"
              onClick={() => setOpenMenu(null)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-4 w-4 text-secondary dark:text-slate-400" aria-hidden="true" />
              Sinkronisasi
            </Link>
            <Link
              href="/bantuan"
              role="menuitem"
              onClick={() => setOpenMenu(null)}
              className="flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-foreground hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent dark:hover:bg-slate-800"
            >
              <LifeBuoy className="h-4 w-4 text-secondary dark:text-slate-400" aria-hidden="true" />
              Bantuan
            </Link>
          </div>

          <div className="border-t border-border p-1.5">
            <form action={logoutAction}>
              <button
                type="submit"
                role="menuitem"
                className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-danger hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger dark:hover:bg-red-950/40"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Keluar
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
