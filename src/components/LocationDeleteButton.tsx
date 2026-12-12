"use client";

import { useState } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";

interface LocationDeleteButtonProps {
  userId: string;
  locationId: string;
}

export default function LocationDeleteButton({
  userId,
  locationId,
}: LocationDeleteButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "LOCATION_DELETE",
      payload: { id: locationId },
    });
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Lokasi berhasil dihapus di server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setBusy(false);
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      {message ? (
        <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
          {message}
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleClick()}
        className="min-h-11 rounded-lg border border-red-300 px-4 font-medium text-red-700 disabled:opacity-60 dark:border-red-800 dark:text-red-300"
      >
        Hapus
      </button>
    </span>
  );
}
