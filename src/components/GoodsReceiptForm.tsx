"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

interface GoodsReceiptFormProps {
  userId: string;
  items: { id: string; label: string }[];
  clientUuid: string;
  defaultTanggal: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function GoodsReceiptForm({
  userId,
  items,
  clientUuid,
  defaultTanggal,
}: GoodsReceiptFormProps) {
  const [rows, setRows] = useState<string[]>([""]);
  const [currentUuid, setCurrentUuid] = useState(clientUuid);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function updateRow(index: number, itemId: string) {
    setRows((current) =>
      current.map((row, i) => (i === index ? itemId : row)),
    );
  }

  function removeRow(index: number) {
    setRows((current) =>
      current.length > 1 ? current.filter((_, i) => i !== index) : current,
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);

    const formData = new FormData(event.currentTarget);
    const itemIds = formData.getAll("itemId").map(String);
    const quantities = formData.getAll("jumlah").map(String);
    const batches = formData.getAll("nomorBatch").map(String);
    const expiries = formData.getAll("tanggalKedaluwarsa").map(String);
    const foto = formData.get("foto");
    const file =
      foto instanceof File && foto.size > 0 ? foto : null;

    await enqueueOperation(userId, {
      operationType: "GOODS_RECEIPT_CREATE",
      payload: {
        nomor_surat: String(formData.get("nomorSurat") ?? ""),
        tanggal: String(formData.get("tanggal") ?? ""),
        pengirim: String(formData.get("pengirim") ?? ""),
        catatan: String(formData.get("catatan") ?? "") || null,
        items: itemIds.map((itemId, index) => ({
          item_id: itemId,
          jumlah: Number(quantities[index] ?? 0),
          nomor_batch: batches[index]?.trim() || null,
          tanggal_kedaluwarsa: expiries[index]?.trim() || null,
        })),
      },
      file,
    });
    // client_uuid adalah milik operasi ini; operasi berikutnya wajib baru.
    setCurrentUuid(crypto.randomUUID());
    setRows([""]);
    formRef.current?.reset();

    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Barang masuk berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi ada operasi yang gagal/konflik. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="clientUuid" value={currentUuid} required />

      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}

      <div>
        <label htmlFor="nomorSurat" className={labelClass}>
          Nomor surat pengantar
        </label>
        <input
          id="nomorSurat"
          name="nomorSurat"
          type="text"
          maxLength={30}
          placeholder="Kosongkan untuk nomor otomatis BM-…"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="tanggal" className={labelClass}>
          Tanggal terima
        </label>
        <input
          id="tanggal"
          name="tanggal"
          type="date"
          required
          defaultValue={defaultTanggal}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="pengirim" className={labelClass}>
          Pengirim
        </label>
        <input
          id="pengirim"
          name="pengirim"
          type="text"
          required
          minLength={2}
          placeholder="Nama perusahaan / orang pengirim"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="catatan" className={labelClass}>
          Catatan (opsional)
        </label>
        <textarea
          id="catatan"
          name="catatan"
          rows={2}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="foto" className={labelClass}>
          Foto surat pengantar (opsional, maks. 5 MB)
        </label>
        <input
          id="foto"
          name="foto"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={inputClass}
        />
      </div>

      <fieldset className="flex flex-col gap-3 rounded-xl border border-slate-200 px-4 py-4 dark:border-slate-800">
        <legend className="px-1 font-semibold text-slate-900 dark:text-slate-50">
          Daftar item masuk
        </legend>
        {rows.map((value, index) => (
          <div key={index} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <label htmlFor={`itemId-${index}`} className={labelClass}>
                Barang {index + 1}
              </label>
              <select
                id={`itemId-${index}`}
                name="itemId"
                required
                value={value}
                onChange={(event) => updateRow(index, event.target.value)}
                className={inputClass}
              >
                <option value="">— Pilih barang —</option>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="w-24">
              <label htmlFor={`jumlah-${index}`} className={labelClass}>
                Jumlah
              </label>
              <input
                id={`jumlah-${index}`}
                name="jumlah"
                type="number"
                required
                min={1}
                step={1}
                defaultValue={1}
                className={inputClass}
              />
            </div>
            <div className="w-36">
              <label htmlFor={`nomorBatch-${index}`} className={labelClass}>
                No. batch (ops.)
              </label>
              <input
                id={`nomorBatch-${index}`}
                name="nomorBatch"
                type="text"
                maxLength={40}
                placeholder="Lot/batch"
                className={inputClass}
              />
            </div>
            <div className="w-40">
              <label htmlFor={`tanggalKedaluwarsa-${index}`} className={labelClass}>
                Kedaluwarsa (ops.)
              </label>
              <input
                id={`tanggalKedaluwarsa-${index}`}
                name="tanggalKedaluwarsa"
                type="date"
                className={inputClass}
              />
            </div>
            <button
              type="button"
              onClick={() => removeRow(index)}
              disabled={rows.length === 1}
              className="min-h-12 rounded-lg border border-slate-300 px-3 font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Hapus
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setRows((current) => [...current, ""])}
          className="min-h-12 rounded-xl border border-dashed border-slate-400 px-4 font-medium text-slate-800 dark:border-slate-600 dark:text-slate-100"
        >
          Tambah baris item
        </button>
      </fieldset>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Simpan Barang Masuk"}
      </button>
    </form>
  );
}
