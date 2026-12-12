"use client";

import { useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";

interface ApprovalDecisionFormProps {
  userId: string;
  requestId: string;
  keputusan: "DISETUJUI" | "DITOLAK";
  labelCatatan: string;
  labelTombol: string;
  idPrefix: string;
  buttonClassName: string;
}

const textareaClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50";

export default function ApprovalDecisionForm({
  userId,
  requestId,
  keputusan,
  labelCatatan,
  labelTombol,
  idPrefix,
  buttonClassName,
}: ApprovalDecisionFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "REQUEST_APPROVE",
      payload: {
        request_id: requestId,
        keputusan,
        catatan: String(formData.get("catatan") ?? ""),
      },
    });
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? `Keputusan berhasil disinkronkan ke server.`
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}
      <div>
        <label
          htmlFor={`${idPrefix}-catatan`}
          className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
        >
          {labelCatatan}
        </label>
        <textarea
          id={`${idPrefix}-catatan`}
          name="catatan"
          required
          rows={2}
          placeholder="Catatan untuk peminta dan gudang"
          className={textareaClass}
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className={`min-h-13 rounded-xl px-6 py-3 font-semibold text-white disabled:opacity-60 ${buttonClassName}`}
      >
        {submitting ? "Menyimpan…" : labelTombol}
      </button>
    </form>
  );
}
