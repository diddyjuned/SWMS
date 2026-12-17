"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass, labelClass } from "./uiClasses";

function resultMessage(summary: {
  synced: number;
  conflict: number;
  failed: number;
  authRequired: boolean;
}): string {
  if (summary.synced > 0) return "Berhasil disinkronkan ke server.";
  if (summary.conflict > 0 || summary.failed > 0) {
    return "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi.";
  }
  if (summary.authRequired) {
    return "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan.";
  }
  return "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.";
}

export function CreateUserForm({
  userId,
  kapals,
  fixedKapalId,
  fixedKapalLabel,
}: {
  userId: string;
  /** Daftar kapal aktif — diisi untuk ADMIN global. */
  kapals?: { id: string; kode: string; nama: string; isPusat: boolean }[];
  /** Kapal admin terikat: pengguna baru selalu dibuat di kapal ini. */
  fixedKapalId?: string | null;
  fixedKapalLabel?: string;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [jenisPengguna, setJenisPengguna] = useState("KRU_KAPAL");
  const formRef = useRef<HTMLFormElement>(null);

  const role = jenisPengguna === "GUDANG_PUSAT"
    ? "GUDANG"
    : jenisPengguna === "APPROVER_KANTOR"
      ? "APPROVER"
      : jenisPengguna === "ADMIN"
        ? "ADMIN"
        : "PEMOHON";
  const isPenggunaKapal = jenisPengguna === "KRU_KAPAL" || jenisPengguna === "KOORDINATOR_KAPAL";
  const isKoordinator = jenisPengguna === "KOORDINATOR_KAPAL";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "USER_CREATE",
      payload: {
        nama: String(formData.get("nama") ?? ""),
        username: String(formData.get("username") ?? ""),
        password: String(formData.get("password") ?? ""),
        role,
        departemen: isPenggunaKapal ? String(formData.get("departemen") ?? "") : "",
        isKoordinator,
        kapalId: jenisPengguna === "GUDANG_PUSAT"
          ? String(formData.get("pusatKapalId") ?? "")
          : isPenggunaKapal
            ? String(formData.get("kapalId") ?? fixedKapalId ?? "")
            : "",
      },
    });
    formRef.current?.reset();
    setJenisPengguna("KRU_KAPAL");
    const summary = await syncNow(userId);
    setMessage(resultMessage(summary));
    setSubmitting(false);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4">
      {message ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}
      <div>
        <label htmlFor="nama" className={labelClass}>
          Nama
        </label>
        <input id="nama" name="nama" type="text" required minLength={2} className={inputClass} />
      </div>
      <div>
        <label htmlFor="username" className={labelClass}>
          Username
        </label>
        <input id="username" name="username" type="text" required minLength={3} autoComplete="off" className={inputClass} />
      </div>
      <div>
        <label htmlFor="password" className={labelClass}>
          Kata sandi
        </label>
        <input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" className={inputClass} />
      </div>
      <div>
        <label htmlFor="jenisPengguna" className={labelClass}>Jenis Pengguna</label>
        <select id="jenisPengguna" name="jenisPengguna" value={jenisPengguna} onChange={(event) => setJenisPengguna(event.target.value)} className={inputClass}>
          <option value="KRU_KAPAL">Kru Kapal</option>
          <option value="KOORDINATOR_KAPAL">Koordinator Kapal</option>
          <option value="GUDANG_PUSAT">Petugas Gudang Pusat (Darat)</option>
          <option value="APPROVER_KANTOR">Approver Kantor</option>
          <option value="ADMIN">Admin</option>
        </select>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sistem menentukan hak akses berdasarkan tugas yang dipilih.</p>
      </div>
      {isPenggunaKapal ? (
        <div>
          <label htmlFor="departemen" className={labelClass}>Jenis Kru</label>
          <select id="departemen" name="departemen" defaultValue="" required={!isKoordinator} className={inputClass}>
            {isKoordinator ? (
              <option value="">Lintas departemen</option>
            ) : (
              <option value="" disabled>Pilih jenis kru</option>
            )}
            <option value="PEMBORAN">Pemboran</option>
            <option value="ENGINE">Engine</option>
            <option value="DECK">Deck</option>
          </select>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {isKoordinator
              ? "Koordinator tidak harus terikat ke satu departemen."
              : "Pilih jenis kru untuk menyesuaikan tampilan awal katalog."}
          </p>
        </div>
      ) : null}
      {fixedKapalLabel && isPenggunaKapal ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Kapal: <strong>{fixedKapalLabel}</strong> (pengguna baru terikat ke kapal ini)</p>
      ) : kapals && isPenggunaKapal ? (
        <div>
          <label htmlFor="kapalId" className={labelClass}>Kapal</label>
          <select id="kapalId" name="kapalId" defaultValue="" required className={inputClass}>
            <option value="" disabled>Pilih kapal operasional</option>
            {kapals.filter((kapal) => !kapal.isPusat).map((kapal) => (
              <option key={kapal.id} value={kapal.id}>{kapal.kode} — {kapal.nama}</option>
            ))}
          </select>
        </div>
      ) : null}
      {jenisPengguna === "GUDANG_PUSAT" ? (
        <div>
          <label htmlFor="pusatKapalId" className={labelClass}>Lokasi Gudang</label>
          <select id="pusatKapalId" name="pusatKapalId" defaultValue="" required className={inputClass}>
            <option value="" disabled>Pilih Gudang Pusat</option>
            {kapals?.filter((kapal) => kapal.isPusat).map((kapal) => (
              <option key={kapal.id} value={kapal.id}>{kapal.kode} — {kapal.nama}</option>
            ))}
          </select>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Petugas ini mengelola penerimaan dan pengiriman dari Gudang Pusat di darat.</p>
        </div>
      ) : null}
      {isKoordinator ? (
        <p className="rounded-xl bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100">Koordinator bertanggung jawab mencatat stok dan aktivitas barang di kapal, memfinalkan usulan menjadi order, serta mengonfirmasi penerimaan barang.</p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Tambah Pengguna"}
      </button>
    </form>
  );
}

export function ToggleUserButton({
  userId,
  targetUserId,
  aktif,
}: {
  userId: string;
  targetUserId: string;
  aktif: boolean;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "USER_TOGGLE_ACTIVE",
      payload: { id: targetUserId },
    });
    const summary = await syncNow(userId);
    setMessage(resultMessage(summary));
    setBusy(false);
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      {message ? (
        <span className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
          {message}
        </span>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleClick()}
        className={
          aktif
            ? "min-h-11 rounded-lg border border-red-300 px-4 font-medium text-red-700 disabled:opacity-60 dark:border-red-800 dark:text-red-300"
            : "min-h-11 rounded-lg border border-emerald-300 px-4 font-medium text-emerald-700 disabled:opacity-60 dark:border-emerald-800 dark:text-emerald-300"
        }
      >
        {aktif ? "Nonaktifkan" : "Aktifkan"}
      </button>
    </span>
  );
}
