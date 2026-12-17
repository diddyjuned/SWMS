"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

export interface ProposalActionLine {
  id: string;
  label: string;
  jumlah: number;
}

interface ProposalActionsProps {
  userId: string;
  proposalId: string;
  canFinalize: boolean;
  canWithdraw: boolean;
  lines: ProposalActionLine[];
}

export default function ProposalActions({
  userId,
  proposalId,
  canFinalize,
  canWithdraw,
  lines,
}: ProposalActionsProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish(
    operationType: "PROPOSAL_FINALIZE" | "PROPOSAL_REJECT" | "PROPOSAL_WITHDRAW",
    payload: Record<string, unknown>,
    successText: string,
  ) {
    setBusy(true);
    setMessage(null);
    await enqueueOperation(userId, { operationType, payload });
    const summary = await syncNow(userId);
    if (summary.synced > 0) router.refresh();
    setMessage(
      summary.synced > 0
        ? successText
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setBusy(false);
  }

  async function handleFinalize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const adjustments = lines.map((line) => ({
      proposal_item_id: line.id,
      jumlah_final: Math.max(
        0,
        Number(formData.get(`final-${line.id}`) ?? line.jumlah) || 0,
      ),
    }));
    await finish(
      "PROPOSAL_FINALIZE",
      {
        proposal_id: proposalId,
        catatan_final:
          String(formData.get("catatanFinal") ?? "").trim() || null,
        adjustments,
      },
      "Usulan berhasil difinalkan menjadi order resmi.",
    );
  }

  async function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const catatan = String(formData.get("catatanTolak") ?? "").trim();
    if (!catatan) return;
    await finish(
      "PROPOSAL_REJECT",
      { proposal_id: proposalId, catatan },
      "Usulan ditolak dengan catatan.",
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {message ? (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {message}
        </p>
      ) : null}

      {canFinalize ? (
        <form
          onSubmit={handleFinalize}
          className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
        >
          <h3 className="font-semibold text-foreground">Finalisasi Koordinator</h3>
          <p className="text-sm text-secondary">
            Ubah jumlah bila perlu (0 = buang baris), lalu jadikan order resmi
            ke Gudang Pusat.
          </p>
          <ul className="flex flex-col gap-2">
            {lines.map((line) => (
              <li key={line.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span className="min-w-0 line-clamp-2 text-sm break-words text-foreground">
                  {line.label}
                </span>
                <input
                  aria-label={`Jumlah final ${line.label}`}
                  type="number"
                  min={0}
                  step={1}
                  name={`final-${line.id}`}
                  defaultValue={line.jumlah}
                  className="min-h-11 w-full shrink-0 rounded-lg border border-border bg-surface px-2 text-center text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:w-24"
                />
              </li>
            ))}
          </ul>
          <label className="text-sm">
            Catatan finalisasi (opsional)
            <textarea
              name="catatanFinal"
              rows={2}
              className={`${inputClass} mt-1`}
              placeholder="Contoh: digabung dengan kebutuhan deck."
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-accent px-6 py-3 font-semibold text-white disabled:opacity-60"
          >
            Jadikan Order Resmi
          </button>
        </form>
      ) : null}

      {canFinalize ? (
        <form
          onSubmit={handleReject}
          className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900 dark:bg-red-950"
        >
          <h3 className="font-semibold text-red-900 dark:text-red-200">
            Tolak Usulan
          </h3>
          <label className="text-sm text-red-900 dark:text-red-200">
            Alasan penolakan (wajib)
            <textarea
              name="catatanTolak"
              required
              rows={2}
              className={`${inputClass} mt-1`}
              placeholder="Contoh: barang masih ada di stok kapal 3 pcs."
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-red-700 px-6 py-3 font-semibold text-white disabled:opacity-60"
          >
            Tolak Usulan
          </button>
        </form>
      ) : null}

      {canWithdraw ? (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void finish(
              "PROPOSAL_WITHDRAW",
              { proposal_id: proposalId },
              "Usulan ditarik kembali.",
            )
          }
          className="min-h-12 rounded-xl border border-border bg-surface px-6 py-3 font-semibold text-foreground disabled:opacity-60"
        >
          Tarik Usulan Ini
        </button>
      ) : null}
    </div>
  );
}
