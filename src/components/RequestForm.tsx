"use client";

import { useState } from "react";
import { createRequestAction } from "@/app/permintaan/actions";
import { inputClass } from "./ItemForm";

interface RequestFormProps {
  items: { id: string; label: string }[];
  clientUuid: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function RequestForm({
  items,
  clientUuid,
}: RequestFormProps) {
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
    <form action={createRequestAction} className="flex flex-col gap-4">
      <input type="hidden" name="clientUuid" value={clientUuid} required />

      <fieldset className="flex flex-col gap-3 rounded-xl border border-slate-200 px-4 py-4 dark:border-slate-800">
        <legend className="px-1 font-semibold text-slate-900 dark:text-slate-50">
          Barang yang diminta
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

      <div>
        <label htmlFor="keperluan" className={labelClass}>
          Keperluan
        </label>
        <textarea
          id="keperluan"
          name="keperluan"
          required
          minLength={3}
          rows={3}
          placeholder="Untuk apa barang ini digunakan?"
          className={inputClass}
        />
      </div>

      <button
        type="submit"
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        Ajukan Permintaan
      </button>
    </form>
  );
}
