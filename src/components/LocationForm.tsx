"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass, labelClass } from "./uiClasses";

interface LocationFormProps {
  userId: string;
  /** Daftar kapal aktif — hanya diisi untuk pengguna global saat membuat lokasi baru. */
  kapals?: { id: string; kode: string; nama: string }[];
  locationId?: string;
  values?: { kode: string; nama: string };
}

export default function LocationForm({
  userId,
  kapals,
  locationId,
  values,
}: LocationFormProps) {
  const isEdit = Boolean(locationId);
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
      kapalId: String(formData.get("kapalId") ?? ""),
      kode: String(formData.get("kode") ?? ""),
      nama: String(formData.get("nama") ?? ""),
    };
    if (isEdit && locationId) {
      payload.id = locationId;
    }

    await enqueueOperation(userId, {
      operationType: isEdit ? "LOCATION_UPDATE" : "LOCATION_CREATE",
      payload,
    });
    if (!isEdit) {
      formRef.current?.reset();
    }
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Rak berhasil disinkronkan ke server."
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
      {!isEdit && kapals && kapals.length === 1 ? (
        <div>
          <span className={labelClass}>Gudang Pusat</span>
          <input type="hidden" name="kapalId" value={kapals[0].id} />
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <strong>
              {kapals[0].kode} — {kapals[0].nama}
            </strong>{" "}
            (rak hanya milik Gudang Pusat)
          </p>
        </div>
      ) : !isEdit && kapals && kapals.length > 0 ? (
        <div>
          <label htmlFor="kapalId" className={labelClass}>
            Kapal
          </label>
          <select id="kapalId" name="kapalId" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Pilih kapal…
            </option>
            {kapals.map((kapal) => (
              <option key={kapal.id} value={kapal.id}>
                {kapal.kode} — {kapal.nama}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div>
        <label htmlFor="kode" className={labelClass}>
          Kode rak/bin
        </label>
        <input
          id="kode"
          name="kode"
          type="text"
          required
          maxLength={20}
          defaultValue={values?.kode ?? ""}
          placeholder="Contoh: RAK-A01"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="nama" className={labelClass}>
          Nama rak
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
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Tambah Rak"}
      </button>
    </form>
  );
}
