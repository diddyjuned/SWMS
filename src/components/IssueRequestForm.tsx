"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

export interface IssueRow {
  itemId: string;
  nama: string;
  kode: string;
  satuan: string;
  sisaDisetujui: number;
  stock: number;
}

interface IssueRequestFormProps {
  userId: string;
  requestId: string;
  rows: IssueRow[];
  /** Jalur langsung stok rutin: jumlah penuh, tanpa approval. */
  direct?: boolean;
}

export default function IssueRequestForm({
  userId,
  requestId,
  rows,
  direct = false,
}: IssueRequestFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const itemIds = formData.getAll("itemId").map(String);
    const quantities = formData.getAll("jumlah").map(String);

    await enqueueOperation(userId, {
      operationType: "REQUEST_ISSUE",
      payload: {
        request_id: requestId,
        items: itemIds.map((itemId, index) => ({
          item_id: itemId,
          jumlah: Number(quantities[index] ?? 0),
        })),
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? direct
          ? "Pengeluaran langsung berhasil disinkronkan ke server."
          : "Pengeluaran berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server (mis. stok kurang). Lihat halaman Sinkronisasi."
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
      {rows.map((row) => {
        const maxJumlah = Math.max(0, Math.min(row.sisaDisetujui, row.stock));
        return (
          <div key={row.itemId} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="itemId" value={row.itemId} />
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium text-slate-900 dark:text-slate-50">
                {row.nama}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {row.kode} · {direct ? "diminta" : "disetujui"}{" "}
                {row.sisaDisetujui} {row.satuan} · stok tersedia {row.stock}{" "}
                {row.satuan}
              </p>
            </div>
            <div className="w-32">
              <label
                htmlFor={`jumlah-${row.itemId}`}
                className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
              >
                Jumlah dikeluarkan
              </label>
              <input
                id={`jumlah-${row.itemId}`}
                name="jumlah"
                type="number"
                required
                readOnly={direct}
                min={0}
                max={maxJumlah}
                step={1}
                defaultValue={maxJumlah}
                className={inputClass}
              />
            </div>
          </div>
        );
      })}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting
          ? "Menyimpan…"
          : direct
            ? "Keluarkan Langsung Semua Barang"
            : "Keluarkan Barang"}
      </button>
    </form>
  );
}
