"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import { inputClass, labelClass } from "./uiClasses";

interface StockTransferFormProps {
  userId: string;
  sourceKapalId: string;
  destinations: { id: string; kode: string; nama: string; isPusat: boolean }[];
  item: {
    id: string;
    kode: string;
    nama: string;
    satuan: string;
    stock: number;
  };
}

/** Transfer/retur saldo kapal ke Gudang Pusat atau kapal lain (Fase 3). */
export default function StockTransferForm({
  userId,
  sourceKapalId,
  destinations,
  item,
}: StockTransferFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const options = destinations.filter((d) => d.id !== sourceKapalId);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "STOCK_TRANSFER",
      payload: {
        item_id: item.id,
        jumlah: Number(formData.get("jumlah") ?? 0),
        tujuan_kapal_id: String(formData.get("tujuanKapalId") ?? ""),
        keperluan: String(formData.get("keperluan") ?? "").trim() || null,
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setOpen(false);
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Transfer berhasil disinkronkan."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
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
        disabled={item.stock <= 0}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-foreground hover:bg-slate-50 disabled:opacity-40 dark:hover:bg-slate-800"
      >
        <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
        Transfer/Retur
      </button>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Transfer — ${item.nama}`}
        description={`${item.kode} · Stok di kapal ini: ${item.stock} ${item.satuan}. Retur ke Gudang Pusat menambah saldo pusat pada transaksi yang sama.`}
        footer={
          <Button type="submit" form={`transfer-${item.id}`} loading={submitting}>
            Simpan Transfer
          </Button>
        }
      >
        <form
          id={`transfer-${item.id}`}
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
            <label htmlFor={`tujuan-${item.id}`} className={labelClass}>
              Tujuan
            </label>
            <select
              id={`tujuan-${item.id}`}
              name="tujuanKapalId"
              required
              defaultValue=""
              className={inputClass}
            >
              <option value="" disabled>
                — Pilih tujuan —
              </option>
              {options.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.isPusat ? "Gudang Pusat" : "Kapal"} — {dest.kode} ·{" "}
                  {dest.nama}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`jumlahTransfer-${item.id}`} className={labelClass}>
              Jumlah ditransfer
            </label>
            <input
              id={`jumlahTransfer-${item.id}`}
              name="jumlah"
              type="number"
              required
              min={1}
              max={item.stock}
              step={1}
              defaultValue={1}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`keperluanTransfer-${item.id}`} className={labelClass}>
              Keperluan (opsional)
            </label>
            <input
              id={`keperluanTransfer-${item.id}`}
              name="keperluan"
              type="text"
              maxLength={300}
              placeholder="Contoh: retur kelebihan stok ke pusat"
              className={inputClass}
            />
          </div>
        </form>
      </Dialog>
    </>
  );
}
