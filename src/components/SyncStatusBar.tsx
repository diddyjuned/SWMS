"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CloudOff, RefreshCw, Wifi } from "lucide-react";
import { getLocalDb } from "@/offline/dexie";
import { pullSnapshot, syncNow } from "@/offline/sync";

interface SyncStatusUi {
  online: boolean;
  pending: number;
  failed: number;
  conflict: number;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

function formatTime(iso: string | null): string {
  if (!iso) return "belum pernah";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString("id-ID", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
}

export default function SyncStatusBar({ userId }: { userId: string }) {
  const router = useRouter();
  const [state, setState] = useState<SyncStatusUi>({
    // Deterministik untuk SSR/hydration; status asli dibaca di effect.
    online: true,
    pending: 0,
    failed: 0,
    conflict: 0,
    syncing: false,
    lastSyncedAt: null,
    lastError: null,
  });
  const initializedRef = useRef(false);
  const lastRefreshRef = useRef(0);

  async function refreshLocal() {
    const db = getLocalDb(userId);
    const operations = await db.outbox.toArray();
    const syncRow = await db.syncState.get("current");
    const pending = operations.filter(
      (op) => op.status === "PENDING" || op.status === "SYNCING",
    ).length;
    const failed = operations.filter((op) => op.status === "FAILED").length;
    const conflict = operations.filter(
      (op) => op.status === "CONFLICT",
    ).length;
    const lastError = syncRow?.lastError ?? null;
    setState((previous) => {
      const nextState: SyncStatusUi = {
        ...previous,
        online: navigator.onLine,
        pending,
        failed,
        conflict,
        lastSyncedAt: syncRow?.lastSyncedAt ?? previous.lastSyncedAt,
        lastError,
      };
      // Polling berkala tidak boleh memicu render ulang bila tidak berubah.
      return nextState.online === previous.online &&
        nextState.pending === previous.pending &&
        nextState.failed === previous.failed &&
        nextState.conflict === previous.conflict &&
        nextState.lastSyncedAt === previous.lastSyncedAt &&
        nextState.lastError === previous.lastError
        ? previous
        : nextState;
    });
  }

  async function runSync() {
    setState((previous) => ({ ...previous, syncing: true }));
    try {
      await syncNow(userId);
    } finally {
      setState((previous) => ({ ...previous, syncing: false }));
      await refreshLocal();
    }
  }

  useEffect(() => {
    let cancelled = false;

    const onOnline = () => {
      setState((previous) => ({ ...previous, online: true }));
      void runSync();
    };
    const onOffline = () => {
      setState((previous) => ({ ...previous, online: false }));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void runSync();
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (
        (event.data as { type?: string } | null)?.type === "SWMS_SYNC"
      ) {
        void runSync();
      }
    };
    const onChanged = () => {
      void refreshLocal();
      const now = Date.now();
      if (now - lastRefreshRef.current > 2000) {
        lastRefreshRef.current = now;
        router.refresh();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("message", onSwMessage);
    window.addEventListener("swms-sync-changed", onChanged);
    // Polling lambat hanya sebagai jaring pengaman: pembaruan utama sudah
    // event-driven (swms-sync-changed, online, visibilitychange di atas).
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshLocal();
      }
    }, 15000);

    if (!initializedRef.current) {
      initializedRef.current = true;
      void (async () => {
        await pullSnapshot(userId);
        if (!cancelled) {
          await runSync();
        }
      })();
    } else {
      void refreshLocal();
    }

    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("message", onSwMessage);
      window.removeEventListener("swms-sync-changed", onChanged);
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const authExpired = state.lastError?.includes("Sesi berakhir") ?? false;
  const hasProblems = state.failed > 0 || state.conflict > 0;
  const needsBanner = authExpired || hasProblems || !state.online || state.pending > 0;
  const statusLabel = state.syncing
    ? "Menyinkronkan…"
    : authExpired
      ? "Sesi berakhir"
      : !state.online
        ? "Offline"
        : hasProblems
          ? `${state.failed + state.conflict} konflik/gagal`
          : state.pending > 0
            ? `${state.pending} antrean`
            : "Online";

  return (
    <div className="flex min-w-0 items-center gap-2">
      {/* Compact inline status pill (selalu terlihat di topbar) */}
      <div
        className={`inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-medium transition-colors sm:gap-2 sm:px-2.5 ${
          authExpired || hasProblems
            ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
            : !state.online
              ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
              : state.pending > 0
                ? "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-200"
                : "border-emerald-200 bg-emerald-50/70 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-200"
        }`}
        title={`Terakhir sinkron: ${formatTime(state.lastSyncedAt)}`}
      >
        {authExpired || hasProblems ? (
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : !state.online ? (
          <CloudOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        )}
        {/* Label disembunyikan di layar sangat sempit (<360px); status tetap
            terbaca lewat ikon + aria-label, dan Detail muncul di >=sm. */}
        <span className="hidden max-w-24 truncate whitespace-nowrap xs:inline">
          {statusLabel}
        </span>
        <span className="sr-only xs:hidden">{statusLabel}</span>
        {needsBanner && (hasProblems || state.pending > 0) ? (
          <Link
            href="/sinkronisasi"
            className="-my-2.5 hidden min-h-11 items-center underline decoration-current/60 underline-offset-2 hover:opacity-80 sm:inline-flex"
          >
            Detail
          </Link>
        ) : null}
        <button
          type="button"
          onClick={() => void runSync()}
          disabled={!state.online || authExpired || state.syncing}
          aria-label="Sinkron Sekarang"
          title="Sinkron Sekarang"
          className="-my-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-black/10 disabled:opacity-40 dark:hover:bg-white/10"
        >
          <RefreshCw
            className={`h-3 w-3 ${state.syncing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
        </button>
      </div>
    </div>
  );
}
