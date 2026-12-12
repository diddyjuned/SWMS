"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

interface EmergencyOutboundFormProps {
  userId: string;
  items: { id: string; label: string }[];
  clientUuid: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function EmergencyOutboundForm({
  userId,
  items,
  clientUuid,
}: EmergencyOutboundFormProps) {
  const [currentUuid, setCurrentUuid] = useState(clientUuid);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "EMERGENCY_OUTBOUND",
      payload: {
        item_id: String(formData.get("itemId") ?? ""),
        jumlah: Number(formData.get("jumlah") ?? 0),
        alasan: String(formData.get("alasan") ?? ""),
        dipakai_oleh: String(formData.get("dipakaiOleh") ?? ""),
        nama_mesin: String(formData.get("namaMesin") ?? "").trim() || null,
      },
    });
    setCurrentUuid(crypto.randomUUID());
    formRef.current?.reset();

    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Barang keluar darurat berhasil disinkronkan dan menunggu ditinjau."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server (mis. stok kurang). Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4">
      <input type="hidden" name="clientUuid" value={currentUuid} required />
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}
      <div>
        <label htmlFor="itemId" className={labelClass}>
          Barang
        </label>
        <select id="itemId" name="itemId" required defaultValue="" className={inputClass}>
          <option value="">— Pilih barang —</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="jumlah" className={labelClass}>
          Jumlah
        </label>
        <input
          id="jumlah"
          name="jumlah"
          type="number"
          required
          min={1}
          step={1}
          defaultValue={1}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="alasan" className={labelClass}>
          Alasan (wajib)
        </label>
        <textarea
          id="alasan"
          name="alasan"
          required
          minLength={3}
          rows={3}
          placeholder="Contoh: mesin utama berhenti, perlu segera."
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="namaMesin" className={labelClass}>
          Mesin / aset tujuan (opsional)
        </label>
        <input
          id="namaMesin"
          name="namaMesin"
          type="text"
          maxLength={100}
          placeholder="Main Engine No. 1, Aux Gen 2, dst."
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="dipakaiOleh" className={labelClass}>
          Siapa yang memakai
        </label>
        <input
          id="dipakaiOleh"
          name="dipakaiOleh"
          type="text"
          required
          minLength={2}
          placeholder="Nama orang yang memakai barang"
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-red-700 px-6 py-3 font-semibold text-white disabled:opacity-60"
      >
        {submitting ? "Menyimpan…" : "Catat & Potong Stok"}
      </button>
    </form>
  );
}
