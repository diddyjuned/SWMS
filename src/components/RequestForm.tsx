"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

interface RequestFormProps {
  userId: string;
  items: { id: string; label: string }[];
  clientUuid: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function RequestForm({
  userId,
  items,
  clientUuid,
}: RequestFormProps) {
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

    await enqueueOperation(userId, {
      operationType: "REQUEST_CREATE",
      payload: {
        keperluan: String(formData.get("keperluan") ?? ""),
        nama_mesin: String(formData.get("namaMesin") ?? "").trim() || null,
        items: itemIds.map((itemId, index) => ({
          item_id: itemId,
          jumlah: Number(quantities[index] ?? 0),
        })),
      },
    });
    setCurrentUuid(crypto.randomUUID());
    setRows([""]);
    formRef.current?.reset();

    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Permintaan berhasil disinkronkan ke server."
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
        <label htmlFor="namaMesin" className={labelClass}>
          Mesin / aset tujuan (opsional)
        </label>
        <input
          id="namaMesin"
          name="namaMesin"
          type="text"
          maxLength={100}
          placeholder='Contoh: Main Engine No. 1, Aux Gen 2, Crane Hidrolik'
          className={inputClass}
        />
      </div>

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
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Ajukan Permintaan"}
      </button>
    </form>
  );
}
