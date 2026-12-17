"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { PengadaanStatus } from "@prisma/client";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";
import {
  PENGADAAN_LABELS,
  PENGADAAN_MANUAL_STAGES,
  pengadaanStageIndex,
} from "@/lib/requests";

export interface PengadaanUpdateFormProps {
  userId: string;
  requestId: string;
  /** Tahap efektif saat ini (server sudah menormalkan null -> PENGAJUAN). */
  currentStatus: PengadaanStatus;
  nomorPoDefault?: string | null;
  catatanDefault?: string | null;
  estimasiDefault?: string | null;
}

/**
 * Form perpindahan tahap pengadaan (Fase 5) untuk GUDANG pusat / APPROVER
 * kantor: pilih tahap yang sama (perbarui PO/catatan/estimasi) atau tahap
 * berikutnya. "Tersedia di Gudang" tidak dipilih manual — otomatis dari
 * Barang Masuk supplier.
 */
export default function PengadaanUpdateForm({
  userId,
  requestId,
  currentStatus,
  nomorPoDefault,
  catatanDefault,
  estimasiDefault,
}: PengadaanUpdateFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const currentIndex = pengadaanStageIndex(currentStatus);
  const nextStage =
    currentIndex < PENGADAAN_MANUAL_STAGES.length - 1
      ? PENGADAAN_MANUAL_STAGES[currentIndex + 1]
      : null;
  const [tahap, setTahap] = useState<PengadaanStatus>(
    nextStage ?? currentStatus,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const nomorPo = String(formData.get("nomorPo") ?? "").trim();
    const catatan = String(formData.get("catatanPengadaan") ?? "").trim();
    const estimasi = String(formData.get("estimasiTersedia") ?? "").trim();

    await enqueueOperation(userId, {
      operationType: "REQUEST_PENGADAAN_UPDATE",
      payload: {
        request_id: requestId,
        tahap,
        nomor_po: nomorPo || null,
        catatan_pengadaan: catatan || null,
        estimasi_tersedia_pada: estimasi || null,
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Tahap pengadaan berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {message ? (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {message}
        </p>
      ) : null}
      <div>
        <label htmlFor="pengadaan-tahap" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
          Tandai tahap
        </label>
        <select
          id="pengadaan-tahap"
          value={tahap}
          onChange={(event) => setTahap(event.target.value as PengadaanStatus)}
          className={inputClass}
        >
          <option value={currentStatus}>
            Tetap di {PENGADAAN_LABELS[currentStatus]} (perbarui catatan)
          </option>
          {nextStage ? (
            <option value={nextStage}>
              {PENGADAAN_LABELS[nextStage]} (tahap berikutnya)
            </option>
          ) : null}
        </select>
        <p className="mt-1 text-xs text-secondary dark:text-slate-400">
          Tahap terakhir “Tersedia di Gudang” terisi otomatis saat GUDANG
          mencatat Barang Masuk dari supplier.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="pengadaan-nomor-po" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Nomor PO / vendor (opsional)
          </label>
          <input
            id="pengadaan-nomor-po"
            name="nomorPo"
            defaultValue={nomorPoDefault ?? ""}
            placeholder="Contoh: PO-2026-014 / PT Sumber Jaya"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="pengadaan-estimasi" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Estimasi tersedia (opsional)
          </label>
          <input
            id="pengadaan-estimasi"
            name="estimasiTersedia"
            type="date"
            defaultValue={estimasiDefault ?? ""}
            className={inputClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="pengadaan-catatan" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
          Catatan pengadaan (opsional)
        </label>
        <textarea
          id="pengadaan-catatan"
          name="catatanPengadaan"
          rows={2}
          defaultValue={catatanDefault ?? ""}
          placeholder="Contoh: sudah pesan ke vendor, barang dalam perjalanan ke gudang darat."
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : `Simpan — ${PENGADAAN_LABELS[tahap]}`}
      </button>
    </form>
  );
}
