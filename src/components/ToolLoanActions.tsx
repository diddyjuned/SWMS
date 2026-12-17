"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Wrench } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import { inputClass, labelClass } from "./uiClasses";

function resultMessage(summary: {
  synced: number;
  conflict: number;
  failed: number;
  authRequired: boolean;
}): string {
  if (summary.synced > 0) return "Berhasil disinkronkan ke server.";
  if (summary.conflict > 0 || summary.failed > 0) {
    return "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi.";
  }
  if (summary.authRequired) {
    return "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan.";
  }
  return "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.";
}

export function BorrowToolForm({
  userId,
  items,
}: {
  userId: string;
  items: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "TOOL_LOAN_CREATE",
      payload: {
        item_id: String(formData.get("itemId") ?? ""),
        dipinjam_oleh: String(formData.get("dipinjamOleh") ?? ""),
        keperluan: String(formData.get("keperluan") ?? "").trim() || null,
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setOpen(false);
      router.refresh();
    }
    setMessage(resultMessage(summary));
    setSubmitting(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setMessage(null);
          setOpen(true);
        }}
        disabled={items.length === 0}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700 disabled:opacity-40"
      >
        <Wrench className="h-4 w-4" aria-hidden="true" />
        Pinjamkan Tool
      </button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Pinjamkan Tool"
        description="Pencatatan pinjam-kembali di luar ledger stok — stok kapal tidak berkurang."
        footer={
          <Button type="submit" form="tool-loan-create" loading={submitting}>
            Simpan Peminjaman
          </Button>
        }
      >
        <form
          id="tool-loan-create"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {message ? (
            <p
              role="status"
              className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
            >
              {message}
            </p>
          ) : null}
          <div>
            <label htmlFor="loanItemId" className={labelClass}>
              Tool (stok di kapal)
            </label>
            <select
              id="loanItemId"
              name="itemId"
              required
              defaultValue=""
              className={inputClass}
            >
              <option value="">— Pilih tool —</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="dipinjamOleh" className={labelClass}>
              Dipinjam oleh
            </label>
            <input
              id="dipinjamOleh"
              name="dipinjamOleh"
              type="text"
              required
              minLength={2}
              placeholder="Nama kru/teknisi peminjam"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="keperluanPinjam" className={labelClass}>
              Keperluan (opsional)
            </label>
            <input
              id="keperluanPinjam"
              name="keperluan"
              type="text"
              maxLength={300}
              placeholder="Contoh: perbaikan pompa di kamar mesin"
              className={inputClass}
            />
          </div>
        </form>
      </Dialog>
    </>
  );
}

export function ReturnToolButton({
  userId,
  loanId,
  itemLabel,
}: {
  userId: string;
  loanId: string;
  itemLabel: string;
}) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleClick() {
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "TOOL_LOAN_RETURN",
      payload: { loan_id: loanId },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(resultMessage(summary));
    setSubmitting(false);
  }

  return (
    <span className="flex w-full flex-col items-stretch gap-1 sm:w-auto sm:items-end">
      <button
        type="button"
        onClick={handleClick}
        disabled={submitting}
        aria-label={`Kembalikan ${itemLabel}`}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap text-foreground hover:bg-slate-50 disabled:opacity-40 sm:w-auto dark:hover:bg-slate-800"
      >
        {submitting ? "Menyimpan…" : "Kembalikan"}
      </button>
      {message ? (
        <span className="text-left text-xs text-secondary sm:max-w-56 sm:text-right dark:text-slate-400">
          {message}
        </span>
      ) : null}
    </span>
  );
}
