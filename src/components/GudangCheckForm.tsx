"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";

interface GudangCheckFormProps {
  userId: string;
  requestId: string;
  perluPengadaanDefault: boolean;
  catatanDefault: string;
}

export default function GudangCheckForm({
  userId,
  requestId,
  perluPengadaanDefault,
  catatanDefault,
}: GudangCheckFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const catatan = String(formData.get("catatanGudang") ?? "").trim();

    await enqueueOperation(userId, {
      operationType: "REQUEST_GUDANG_CHECK",
      payload: {
        request_id: requestId,
        perlu_pengadaan: formData.get("perluPengadaan") === "true",
        catatan_gudang: catatan || null,
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Pengecekan berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}
      <label className="flex min-h-12 items-center gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200">
        <input
          type="checkbox"
          name="perluPengadaan"
          value="true"
          defaultChecked={perluPengadaanDefault}
          className="h-5 w-5 shrink-0"
        />
        Perlu Pengadaan (stok tidak mencukupi)
      </label>
      <div>
        <label htmlFor="catatanGudang" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
          Catatan gudang
        </label>
        <textarea
          id="catatanGudang"
          name="catatanGudang"
          rows={3}
          defaultValue={catatanDefault}
          placeholder="Contoh: stok hanya 3, perlu pesan 20 pcs dulu."
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Simpan Pengecekan"}
      </button>
    </form>
  );
}
