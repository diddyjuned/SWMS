"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";

interface ConfirmReceiptButtonProps {
  userId: string;
  requestId: string;
}

export default function ConfirmReceiptButton({
  userId,
  requestId,
}: ConfirmReceiptButtonProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "REQUEST_CONFIRM_RECEIPT",
      payload: { request_id: requestId },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Konfirmasi penerimaan berhasil disinkronkan."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <div className="flex flex-col gap-2">
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}
      <button
        type="button"
        onClick={handleClick}
        disabled={submitting}
        className="min-h-13 w-full rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white disabled:opacity-60"
      >
        {submitting
          ? "Menyimpan…"
          : "Konfirmasi Terima di Kapal (Masuk ke Stok Kapal)"}
      </button>
    </div>
  );
}
