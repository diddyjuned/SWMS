"use client";

import { useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import { Field } from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";

interface StocktakeDecisionFormProps {
  userId: string;
  sessionId: string;
  keputusan: "DISETUJUI" | "DITOLAK";
  labelCatatan: string;
  labelTombol: string;
  idPrefix: string;
  buttonVariant: "accent" | "danger";
}

export default function StocktakeDecisionForm({
  userId,
  sessionId,
  keputusan,
  labelCatatan,
  labelTombol,
  idPrefix,
  buttonVariant,
}: StocktakeDecisionFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "STOCKTAKE_APPROVE",
      payload: {
        session_id: sessionId,
        keputusan,
        catatan: String(formData.get("catatan") ?? ""),
      },
    });
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Keputusan berhasil disinkronkan ke server."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      {message ? (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          {message}
        </p>
      ) : null}
      <Field label={labelCatatan} htmlFor={`${idPrefix}-catatan`}>
        <Textarea
          id={`${idPrefix}-catatan`}
          name="catatan"
          required
          rows={2}
          placeholder="Catatan untuk petugas gudang"
        />
      </Field>
      <Button
        type="submit"
        size="lg"
        variant={buttonVariant}
        loading={submitting}
      >
        {labelTombol}
      </Button>
    </form>
  );
}
