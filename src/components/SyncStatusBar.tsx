"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Wifi, WifiOff } from "lucide-react";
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
    setState((previous) => ({
      ...previous,
      online: navigator.onLine,
      pending: operations.filter(
        (op) => op.status === "PENDING" || op.status === "SYNCING",
      ).length,
      failed: operations.filter((op) => op.status === "FAILED").length,
      conflict: operations.filter((op) => op.status === "CONFLICT").length,
      lastSyncedAt: syncRow?.lastSyncedAt ?? previous.lastSyncedAt,
      lastError: syncRow?.lastError ?? null,
    }));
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
    const interval = window.setInterval(() => {
      void refreshLocal();
    }, 4000);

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
  const barClass = authExpired || hasProblems
    ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
    : state.online
      ? "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100";

  return (
    <div
      className={`flex w-full basis-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm ${barClass}`}
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        {state.online ? (
          <Wifi className="h-4 w-4" aria-hidden="true" />
        ) : (
          <WifiOff className="h-4 w-4" aria-hidden="true" />
        )}
        {state.online ? "Online" : "Offline"}
      </span>
      <span>
        {state.pending > 0
          ? `${state.pending} antrean menunggu sinkronisasi`
          : "Tidak ada antrean"}
        {state.failed > 0 ? ` · ${state.failed} gagal` : ""}
        {state.conflict > 0 ? ` · ${state.conflict} konflik` : ""}
      </span>
      <span className="text-xs opacity-80">
        Terakhir sinkron: {formatTime(state.lastSyncedAt)}
      </span>
      {authExpired ? (
        <span className="font-medium">
          Sesi berakhir — antrean tetap aman di perangkat. Silakan masuk
          kembali.
        </span>
      ) : null}
      {hasProblems ? (
        <Link href="/sinkronisasi" className="font-semibold underline">
          Lihat gagal/konflik
        </Link>
      ) : null}
      <button
        type="button"
        disabled={!state.online || state.syncing || authExpired}
        onClick={() => void runSync()}
        className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900"
      >
        <RefreshCw
          className={`h-4 w-4 ${state.syncing ? "animate-spin" : ""}`}
          aria-hidden="true"
        />
        {state.syncing ? "Menyinkronkan…" : "Sinkron Sekarang"}
      </button>
    </div>
  );
}
