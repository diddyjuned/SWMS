"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Wrench } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import ProductImage from "@/components/business/ProductImage";
import { inputClass, labelClass } from "./uiClasses";

interface VesselConsumeFormProps {
  userId: string;
  item: {
    id: string;
    kode: string;
    nama: string;
    satuan: string;
    fotoUrl: string | null;
    stock: number;
  };
}

/** Catat pemakaian satu barang di kapal (Fase 2) — 1 klik, jalan offline. */
export default function VesselConsumeForm({
  userId,
  item,
}: VesselConsumeFormProps) {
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
      operationType: "VESSEL_CONSUME",
      payload: {
        item_id: item.id,
        jumlah: Number(formData.get("jumlah") ?? 0),
        keperluan: String(formData.get("keperluan") ?? ""),
        nama_mesin: String(formData.get("namaMesin") ?? "").trim() || null,
        dipakai_oleh: String(formData.get("dipakaiOleh") ?? ""),
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setOpen(false);
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Pemakaian berhasil disinkronkan."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server (mis. stok kurang). Lihat halaman Sinkronisasi."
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
        <Wrench className="h-4 w-4" aria-hidden="true" />
        Catat Pemakaian
      </button>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={`Catat Pemakaian — ${item.nama}`}
        description={`${item.kode} · Stok di kapal: ${item.stock} ${item.satuan}`}
      >
        <form
          id={`consume-${item.id}`}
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
          <div className="flex items-center gap-3">
            <ProductImage
              fotoUrl={item.fotoUrl}
              alt={item.nama}
              kode={item.kode}
              className="h-20 w-20 shrink-0 rounded-lg"
            />
            <p className="text-sm text-secondary dark:text-slate-400">
              Barang dicatat keluar dari stok kapal ini (bukan Gudang Pusat)
              dan tidak menunggu approval kantor.
            </p>
          </div>
          <div>
            <label htmlFor={`jumlah-${item.id}`} className={labelClass}>
              Jumlah dipakai
            </label>
            <input
              id={`jumlah-${item.id}`}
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
            <label htmlFor={`namaMesin-${item.id}`} className={labelClass}>
              Mesin / aset tujuan (opsional)
            </label>
            <input
              id={`namaMesin-${item.id}`}
              name="namaMesin"
              type="text"
              maxLength={100}
              placeholder="Main Engine No. 1, Aux Gen 2, dst."
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`dipakaiOleh-${item.id}`} className={labelClass}>
              Dipakai oleh
            </label>
            <input
              id={`dipakaiOleh-${item.id}`}
              name="dipakaiOleh"
              type="text"
              required
              minLength={2}
              placeholder="Nama kru/teknisi pemakai"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor={`keperluan-${item.id}`} className={labelClass}>
              Keperluan
            </label>
            <textarea
              id={`keperluan-${item.id}`}
              name="keperluan"
              required
              minLength={3}
              rows={3}
              placeholder="Untuk apa barang ini dipakai?"
              className={inputClass}
            />
          </div>
          <Button type="submit" form={`consume-${item.id}`} loading={submitting} className="w-full">
            Simpan Pemakaian
          </Button>
        </form>
      </Dialog>
    </>
  );
}
