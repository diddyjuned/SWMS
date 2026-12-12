"use client";

import { useState } from "react";
import { createGoodsReceiptAction } from "@/app/barang-masuk/actions";
import { inputClass } from "./ItemForm";

interface GoodsReceiptFormProps {
  items: { id: string; label: string }[];
  /** client_uuid untuk submit ini, dibuat server agar idempotent. */
  clientUuid: string;
  defaultTanggal: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function GoodsReceiptForm({
  items,
  clientUuid,
  defaultTanggal,
}: GoodsReceiptFormProps) {
  const [rows, setRows] = useState<string[]>([""]);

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

  return (
    <form action={createGoodsReceiptAction} className="flex flex-col gap-4">
      <input type="hidden" name="clientUuid" value={clientUuid} required />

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
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        Simpan Barang Masuk
      </button>
    </form>
  );
}
