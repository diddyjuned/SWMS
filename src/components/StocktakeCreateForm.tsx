"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import { Field } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import Textarea from "@/components/ui/Textarea";

interface StocktakeCreateFormProps {
  userId: string;
  locations: { id: string; kode: string; nama: string }[];
  /** Daftar kapal aktif — hanya diisi untuk pengguna global (wajib memilih kapal). */
  kapals?: { id: string; kode: string; nama: string }[];
}

export default function StocktakeCreateForm({
  userId,
  locations,
  kapals,
}: StocktakeCreateFormProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const locationId = String(formData.get("locationId") ?? "");
    const kapalId = String(formData.get("kapalId") ?? "");
    const notes = String(formData.get("notes") ?? "").trim();

    await enqueueOperation(userId, {
      operationType: "STOCKTAKE_CREATE",
      payload: {
        location_id: locationId || null,
        kapal_id: kapalId || null,
        notes: notes || null,
      },
    });
    formRef.current?.reset();
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Sesi stok opname berhasil dibuat dan tersinkronisasi."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="flex flex-col gap-4">
      {message ? (
        <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          {message}
        </p>
      ) : null}
      {kapals && kapals.length > 0 ? (
        <Field label="Kapal" htmlFor="kapalId" hint="Sesi opname hanya menghitung barang kapal ini.">
          <Select id="kapalId" name="kapalId" required defaultValue="">
            <option value="" disabled>
              Pilih kapal…
            </option>
            {kapals.map((kapal) => (
              <option key={kapal.id} value={kapal.id}>
                {kapal.kode} — {kapal.nama}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <Field
        label="Rak Gudang Pusat/bin"
        htmlFor="locationId"
        hint="Pilih lokasi untuk membatasi hitungan, atau kosongkan untuk seluruh lokasi."
      >
        <Select id="locationId" name="locationId" defaultValue="">
          <option value="">Seluruh lokasi</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.kode} — {location.nama}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Catatan sesi (opsional)" htmlFor="notes">
        <Textarea id="notes" name="notes" rows={2} />
      </Field>
      <Button type="submit" size="lg" loading={submitting}>
        Buat Sesi Stok Opname
      </Button>
    </form>
  );
}
