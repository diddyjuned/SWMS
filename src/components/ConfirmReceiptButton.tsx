"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import { inputClass, labelClass } from "./uiClasses";

export interface ConfirmReceiptRow {
  itemId: string;
  nama: string;
  kode: string;
  satuan: string;
  /** Sisa yang sudah dikirim dan belum diterima. */
  sisaBelumDiterima: number;
  jumlahDikirim: number;
}

interface ConfirmReceiptButtonProps {
  userId: string;
  requestId: string;
  rows?: ConfirmReceiptRow[];
}

/**
 * Konfirmasi terima di kapal (Fase 3): jumlah diterima per item boleh
 * parsial dari yang sudah dikirim; opsi "selesaikan dengan selisih"
 * menutup order meski ada yang kurang diterima (selisih tercatat di audit).
 */
export default function ConfirmReceiptButton({
  userId,
  requestId,
  rows,
}: ConfirmReceiptButtonProps) {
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

    const payloadItems = rows
      ? rows.map((row) => ({
          item_id: row.itemId,
          jumlah_diterima: Number(formData.get(`diterima-${row.itemId}`) ?? 0),
        }))
      : undefined;

    await enqueueOperation(userId, {
      operationType: "REQUEST_CONFIRM_RECEIPT",
      payload: {
        request_id: requestId,
        ...(payloadItems ? { items: payloadItems } : {}),
        selesaikan_dengan_selisih:
          formData.get("selesaikanDenganSelisih") === "true",
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setOpen(false);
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
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {message}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setMessage(null);
          setOpen(true);
        }}
        disabled={submitting}
        className="min-h-13 w-full rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white disabled:opacity-60"
      >
        {submitting
          ? "Menyimpan…"
          : "Konfirmasi Terima di Kapal (Masuk ke Stok Kapal)"}
      </button>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Konfirmasi Terima di Kapal"
        description="Isi jumlah yang benar-benar diterima per barang. Sebagian boleh — sisanya bisa dikonfirmasi pada penerimaan berikutnya."
        footer={
          <Button
            type="submit"
            form="confirm-receipt-form"
            loading={submitting}
          >
            Konfirmasi Penerimaan
          </Button>
        }
      >
        <form
          id="confirm-receipt-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {rows && rows.length > 0 ? (
            <>
              {rows.map((row) => (
                <div key={row.itemId} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="itemId" value={row.itemId} />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium text-foreground">{row.nama}</p>
                    <p className="text-sm text-secondary dark:text-slate-400">
                      {row.kode} · sudah dikirim {row.jumlahDikirim}{" "}
                      {row.satuan} · belum diterima {row.sisaBelumDiterima}{" "}
                      {row.satuan}
                    </p>
                  </div>
                  <div className="w-32">
                    <label
                      htmlFor={`diterima-${row.itemId}`}
                      className={labelClass}
                    >
                      Diterima sekarang
                    </label>
                    <input
                      id={`diterima-${row.itemId}`}
                      name={`diterima-${row.itemId}`}
                      type="number"
                      required
                      min={0}
                      max={row.sisaBelumDiterima}
                      step={1}
                      defaultValue={row.sisaBelumDiterima}
                      className={inputClass}
                    />
                  </div>
                </div>
              ))}
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-1 text-sm font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
                <input
                  type="checkbox"
                  name="selesaikanDenganSelisih"
                  value="true"
                  className="h-5 w-5 shrink-0"
                />
                Selesaikan order ini apa adanya (selisih yang belum diterima
                dicatat dan order ditutup)
              </label>
            </>
          ) : (
            <p className="text-sm text-secondary dark:text-slate-400">
              Konfirmasi penerimaan penuh atas barang yang sudah dikirim.
            </p>
          )}
        </form>
      </Dialog>
    </div>
  );
}
