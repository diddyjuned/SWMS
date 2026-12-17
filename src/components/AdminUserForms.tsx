"use client";

import { useRef, useState, type FormEvent } from "react";
import { ROLES } from "@/lib/auth";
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
  kapals?: { id: string; kode: string; nama: string }[];
  /** Kapal admin terikat: pengguna baru selalu dibuat di kapal ini. */
  fixedKapalId?: string | null;
  fixedKapalLabel?: string;
}) {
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
      operationType: "USER_CREATE",
      payload: {
        nama: String(formData.get("nama") ?? ""),
        username: String(formData.get("username") ?? ""),
        password: String(formData.get("password") ?? ""),
        role: String(formData.get("role") ?? "PEMINTA"),
        departemen: String(formData.get("departemen") ?? ""),
        isKoordinator: formData.get("isKoordinator") === "true",
        kapalId: fixedKapalId ?? String(formData.get("kapalId") ?? ""),
      },
    });
    formRef.current?.reset();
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
        <label htmlFor="role" className={labelClass}>
          Role
        </label>
        <select id="role" name="role" defaultValue="PEMINTA" className={inputClass}>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="departemen" className={labelClass}>
          Departemen (PEMINTA)
        </label>
        <select id="departemen" name="departemen" defaultValue="" className={inputClass}>
          <option value="">Semua departemen</option>
          <option value="ENGINE">Engine</option>
          <option value="DECK">Deck</option>
        </select>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Kosong = tampilan katalog semua departemen. Departemen hanya
          filter tampilan — bukan batas izin order/usulan.
        </p>
      </div>
      <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-4 text-sm font-medium text-foreground">
        <input
          type="checkbox"
          name="isKoordinator"
          value="true"
          className="h-5 w-5 shrink-0"
        />
        Koordinator kapal (PEMINTA) — boleh memfinalkan order &amp; menerima
        barang
      </label>
      {fixedKapalLabel ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Kapal: <strong>{fixedKapalLabel}</strong> (pengguna baru terikat ke
          kapal ini)
        </p>
      ) : kapals ? (
        <div>
          <label htmlFor="kapalId" className={labelClass}>
            Kapal
          </label>
          <select id="kapalId" name="kapalId" defaultValue="" className={inputClass}>
            <option value="">Semua kapal (global — hanya APPROVER/ADMIN)</option>
            {kapals.map((kapal) => (
              <option key={kapal.id} value={kapal.id}>
                {kapal.kode} — {kapal.nama}
              </option>
            ))}
          </select>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            PEMINTA wajib kapal operasional, GUDANG hanya Gudang Pusat
            (GDG-PUSAT), APPROVER/ADMIN harus global (Semua Kapal).
          </p>
        </div>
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
