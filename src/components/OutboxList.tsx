"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  getLocalDb,
  type OutboxOperation,
  type OutboxStatus,
} from "@/offline/dexie";
import { syncNow } from "@/offline/sync";

const OPERATION_LABELS: Record<string, string> = {
  GOODS_RECEIPT_CREATE: "Barang masuk",
  REQUEST_CREATE: "Permintaan barang",
  REQUEST_GUDANG_CHECK: "Pengecekan gudang",
  REQUEST_APPROVE: "Keputusan approval",
  REQUEST_ISSUE: "Pengeluaran barang",
  REQUEST_CONFIRM_RECEIPT: "Konfirmasi penerimaan",
  REQUEST_PENGADAAN_UPDATE: "Update pengadaan",
  EMERGENCY_OUTBOUND: "Barang keluar darurat",
  EMERGENCY_REVIEW: "Tinjau darurat",
  NOTIFICATION_MARK_READ: "Tandai notifikasi dibaca",
  NOTIFICATION_MARK_ALL_READ: "Tandai semua notifikasi dibaca",
  PROPOSAL_FINALIZE: "Finalkan usulan",
  VESSEL_CONSUME: "Pemakaian kapal",
  VESSEL_STOCK_INITIAL: "Stok awal kapal",
  STOCK_TRANSFER: "Transfer stok",
  STOCKTAKE_CREATE: "Buat sesi opname",
  STOCKTAKE_SAVE_COUNTS: "Simpan hitungan opname",
  STOCKTAKE_SUBMIT: "Ajukan opname",
  STOCKTAKE_APPROVE: "Keputusan opname",
  STOCKTAKE_CANCEL: "Batalkan opname",
  STOCKTAKE_POST: "Posting opname",
  TOOL_LOAN_CREATE: "Pinjam tool",
  TOOL_LOAN_RETURN: "Kembalikan tool",
  ITEM_CREATE: "Buat master barang",
  ITEM_TOGGLE_ACTIVE: "Ubah status barang",
  KAPAL_CREATE: "Buat kapal",
  KAPAL_TOGGLE_ACTIVE: "Ubah status kapal",
  LOCATION_DELETE: "Hapus lokasi",
  USER_CREATE: "Buat pengguna",
  USER_TOGGLE_ACTIVE: "Ubah status pengguna",
};

const STATUS_STYLES: Record<OutboxStatus, string> = {
  PENDING: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  SYNCING: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
  SYNCED: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  FAILED: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  CONFLICT: "bg-red-600 text-white",
};

function formatWaktu(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
}

export default function OutboxList({ userId }: { userId: string }) {
  const [operations, setOperations] = useState<OutboxOperation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getLocalDb(userId);
    const rows = await db.outbox.orderBy("createdAt").toArray();
    setOperations(rows.reverse());
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void load();
    }, 0);
    const interval = window.setInterval(() => {
      void load();
    }, 4000);
    const onChanged = () => void load();
    window.addEventListener("swms-sync-changed", onChanged);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener("swms-sync-changed", onChanged);
    };
  }, [load]);

  async function handleSyncNow() {
    setBusy(true);
    await syncNow(userId);
    await load();
    setBusy(false);
  }

  async function handleRetry(operation: OutboxOperation) {
    const db = getLocalDb(userId);
    operation.status = "PENDING";
    operation.nextAttemptAt = null;
    operation.errorMessage = null;
    // Handler kejadian (bukan render): waktu sekarang memang diinginkan.
    // eslint-disable-next-line react-hooks/purity
    operation.updatedAt = Date.now();
    await db.outbox.put(operation);
    await handleSyncNow();
  }

  if (!loaded) {
    return <p className="text-center text-sm text-slate-500">Memuat antrean…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {operations.length} operasi di perangkat ini
        </p>
        <button
          type="button"
          onClick={() => void handleSyncNow()}
          disabled={busy}
          className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
        >
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
          {busy ? "Menyinkronkan…" : "Sinkron Sekarang"}
        </button>
      </div>

      {operations.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Antrean kosong. Semua operasi sudah tersinkronkan.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {operations.map((operation) => (
            <li
              key={operation.clientUuid}
              className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 font-semibold break-words text-slate-900 dark:text-slate-50">
                  {OPERATION_LABELS[operation.operationType] ??
                    operation.operationType}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLES[operation.status]}`}
                >
                  {operation.status}
                </span>
                {operation.resultNomor ? (
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {operation.resultNomor}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs break-all text-slate-500 dark:text-slate-400">
                {operation.clientUuid} · dibuat {formatWaktu(operation.createdAt)} ·
                percobaan {operation.attemptCount}
                {operation.dependencyId
                  ? ` · tergantung ${operation.dependencyId.slice(0, 8)}…`
                  : ""}
              </p>
              {operation.errorMessage ? (
                <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">
                  {operation.errorMessage}
                </p>
              ) : null}
              {operation.status === "FAILED" ? (
                <button
                  type="button"
                  onClick={() => void handleRetry({ ...operation })}
                  className="mt-2 min-h-11 rounded-lg border border-slate-300 px-4 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
                >
                  Coba Lagi
                </button>
              ) : null}
              {operation.status === "CONFLICT" ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Konflik tidak dikirim ulang otomatis. Perbaiki data di
                  halaman terkait, lalu buat operasi baru.
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
