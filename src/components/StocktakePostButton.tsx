"use client";

import { useState } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";

interface StocktakePostButtonProps {
  userId: string;
  sessionId: string;
}

export default function StocktakePostButton({
  userId,
  sessionId,
}: StocktakePostButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "STOCKTAKE_POST",
      payload: { session_id: sessionId },
    });
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Penyesuaian berhasil diposting ke ledger stok."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server (mis. stok berubah sejak snapshot). Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <div className="flex flex-col gap-2">
      {message ? (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          {message}
        </p>
      ) : null}
      <Button
        type="button"
        size="lg"
        variant="accent"
        loading={submitting}
        onClick={() => void handleClick()}
        className="w-full"
      >
        Posting Penyesuaian ke Ledger
      </Button>
    </div>
  );
}
