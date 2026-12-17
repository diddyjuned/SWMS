"use client";

import { useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";

export interface StocktakeCountRow {
  itemId: string;
  kode: string;
  nama: string;
  satuan: string;
  locationLabel: string;
  systemQty: number;
  countedQty: number | null;
  countNotes: string | null;
  needsRecount: boolean;
}

interface StocktakeCountFormProps {
  userId: string;
  sessionId: string;
  rows: StocktakeCountRow[];
}

function syncMessage(
  summary: Awaited<ReturnType<typeof syncNow>>,
  successText: string,
): string {
  if (summary.synced > 0) return successText;
  if (summary.conflict > 0 || summary.failed > 0) {
    return "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi untuk penyebabnya.";
  }
  if (summary.authRequired) {
    return "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan.";
  }
  return "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.";
}

export default function StocktakeCountForm({
  userId,
  sessionId,
  rows,
}: StocktakeCountFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSaveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const entries: {
      item_id: string;
      counted_qty: number;
      count_notes: string | null;
    }[] = [];

    for (const row of rows) {
      const rawQty = String(formData.get(`counted_${row.itemId}`) ?? "").trim();
      if (rawQty === "") continue;
      const notes = String(
        formData.get(`notes_${row.itemId}`) ?? "",
      ).trim();
      entries.push({
        item_id: row.itemId,
        counted_qty: Number(rawQty),
        count_notes: notes || null,
      });
    }

    if (entries.length === 0) {
      setMessage("Belum ada hasil hitung yang diisi. Isi jumlah fisik minimal satu barang.");
      setSubmitting(false);
      return;
    }

    await enqueueOperation(userId, {
      operationType: "STOCKTAKE_SAVE_COUNTS",
      payload: { session_id: sessionId, entries },
    });
    const summary = await syncNow(userId);
    setMessage(syncMessage(summary, "Hasil hitung berhasil tersimpan."));
    setSubmitting(false);
  }

  async function handleSubmitForReview() {
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "STOCKTAKE_SUBMIT",
      payload: { session_id: sessionId },
    });
    const summary = await syncNow(userId);
    setMessage(
      syncMessage(summary, "Sesi berhasil diajukan untuk ditinjau."),
    );
    setSubmitting(false);
  }

  return (
    <form onSubmit={handleSaveDraft} className="flex flex-col gap-4">
      {message ? (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          {message}
        </p>
      ) : null}

      <ul className="flex flex-col gap-3">
        {rows.map((row) => (
          <li
            key={row.itemId}
            className="rounded-xl border border-border bg-surface px-4 py-3 shadow-card"
          >
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="font-semibold text-foreground">{row.nama}</span>
              <span className="text-sm text-secondary dark:text-slate-400">
                {row.kode} · {row.locationLabel}
              </span>
            </div>
            <p className="mt-1 text-sm text-secondary dark:text-slate-300">
              Stok sistem: <strong>{row.systemQty} {row.satuan}</strong>
              {row.needsRecount ? (
                <span className="ml-2 rounded-full bg-purple-100 px-2 py-0.5 text-xs font-semibold text-purple-900 dark:bg-purple-950 dark:text-purple-200">
                  Perlu dihitung ulang
                </span>
              ) : null}
            </p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`counted_${row.itemId}`}
                  className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
                >
                  Jumlah fisik
                </label>
                <Input
                  id={`counted_${row.itemId}`}
                  name={`counted_${row.itemId}`}
                  type="number"
                  min={0}
                  step={1}
                  defaultValue={row.countedQty ?? ""}
                  placeholder="Belum dihitung"
                />
              </div>
              <div>
                <label
                  htmlFor={`notes_${row.itemId}`}
                  className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
                >
                  Catatan item (opsional)
                </label>
                <Textarea
                  id={`notes_${row.itemId}`}
                  name={`notes_${row.itemId}`}
                  rows={1}
                  defaultValue={row.countNotes ?? ""}
                  placeholder="Opsional"
                />
              </div>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" size="lg" loading={submitting} className="w-full sm:flex-1">
          Simpan Draft Hitungan
        </Button>
        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={submitting}
          onClick={() => void handleSubmitForReview()}
          className="w-full sm:flex-1"
        >
          Ajukan untuk Ditinjau
        </Button>
      </div>
      <p className="text-xs text-secondary dark:text-slate-400">
        Simpan draft terlebih dahulu, lalu ajukan. Bila stok berubah sejak
        snapshot diambil, item terkait akan ditandai perlu dihitung ulang.
      </p>
    </form>
  );
}
