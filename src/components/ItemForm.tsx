"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass, labelClass } from "./uiClasses";

export interface ItemFormValues {
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  stokMinimum: number;
  locationId: string | null;
}

interface ItemFormProps {
  userId: string;
  locations: { id: string; kode: string; nama: string }[];
  /** Bila diisi, form beroperasi sebagai edit untuk barang tersebut. */
  itemId?: string;
  values?: ItemFormValues;
}

export default function ItemForm({
  userId,
  locations,
  itemId,
  values,
}: ItemFormProps) {
  const isEdit = Boolean(itemId);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const payload: Record<string, unknown> = {
      kode: String(formData.get("kode") ?? ""),
      nama: String(formData.get("nama") ?? ""),
      spesifikasi: String(formData.get("spesifikasi") ?? ""),
      satuan: String(formData.get("satuan") ?? ""),
      kategori: String(formData.get("kategori") ?? ""),
      stokMinimum: Number(formData.get("stokMinimum") ?? 0),
      locationId: String(formData.get("locationId") ?? ""),
    };
    if (isEdit && itemId) {
      payload.id = itemId;
    }

    await enqueueOperation(userId, {
      operationType: isEdit ? "ITEM_UPDATE" : "ITEM_CREATE",
      payload,
    });
    if (!isEdit) {
      formRef.current?.reset();
    }
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Barang berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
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
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}

      <div>
        <label htmlFor="kode" className={labelClass}>
          Kode barang
        </label>
        <input
          id="kode"
          name="kode"
          type="text"
          defaultValue={values?.kode ?? ""}
          placeholder="Kosongkan untuk BRG-0001 otomatis"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="nama" className={labelClass}>
          Nama barang
        </label>
        <input
          id="nama"
          name="nama"
          type="text"
          required
          minLength={2}
          defaultValue={values?.nama ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="spesifikasi" className={labelClass}>
          Spesifikasi
        </label>
        <input
          id="spesifikasi"
          name="spesifikasi"
          type="text"
          defaultValue={values?.spesifikasi ?? ""}
          className={inputClass}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="satuan" className={labelClass}>
            Satuan
          </label>
          <input
            id="satuan"
            name="satuan"
            type="text"
            required
            defaultValue={values?.satuan ?? "pcs"}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="stokMinimum" className={labelClass}>
            Stok minimum
          </label>
          <input
            id="stokMinimum"
            name="stokMinimum"
            type="number"
            required
            min={0}
            step={1}
            defaultValue={values?.stokMinimum ?? 0}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="kategori" className={labelClass}>
          Kategori
        </label>
        <input
          id="kategori"
          name="kategori"
          type="text"
          defaultValue={values?.kategori ?? ""}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="locationId" className={labelClass}>
          Lokasi rak
        </label>
        <select
          id="locationId"
          name="locationId"
          defaultValue={values?.locationId ?? ""}
          className={inputClass}
        >
          <option value="">Tanpa lokasi</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.kode} — {location.nama}
            </option>
          ))}
        </select>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting
          ? "Menyimpan…"
          : isEdit
            ? "Simpan Perubahan"
            : "Tambah Barang"}
      </button>
    </form>
  );
}
