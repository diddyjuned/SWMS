"use client";

import { useState } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";

interface ItemActionsProps {
  userId: string;
  itemId: string;
  aktif: boolean;
}

export default function ItemActions({
  userId,
  itemId,
  aktif,
}: ItemActionsProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(operationType: "ITEM_TOGGLE_ACTIVE" | "ITEM_DELETE") {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType,
      payload: { id: itemId },
    });
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Perubahan berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setBusy(false);
  }

  return (
    <span className="flex flex-wrap items-center gap-3">
      {message ? (
        <span role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
          {message}
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void run("ITEM_TOGGLE_ACTIVE")}
        className="min-h-12 rounded-xl border border-slate-300 px-5 font-medium text-slate-800 disabled:opacity-60 dark:border-slate-700 dark:text-slate-100"
      >
        {aktif ? "Nonaktifkan" : "Aktifkan"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run("ITEM_DELETE")}
        className="min-h-12 rounded-xl border border-red-300 px-5 font-medium text-red-700 disabled:opacity-60 dark:border-red-800 dark:text-red-300"
      >
        Hapus Barang
      </button>
    </span>
  );
}
