"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Input, { Field } from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import ProductImage from "@/components/business/ProductImage";
import { ITEM_SATUAN_OPTIONS } from "@/lib/items";

export interface ItemFormValues {
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  kodeImpa: string | null;
  partNumber: string | null;
  fotoUrl: string | null;
  departemen: string;
  tanggalKedaluwarsa: string | null;
  stokMinimum: number;
  locationId: string | null;
}

interface ItemFormProps {
  userId: string;
  locations: { id: string; kode: string; nama: string }[];
  /** Daftar kapal aktif — hanya diisi untuk pengguna global saat membuat barang baru. */
  kapals?: { id: string; kode: string; nama: string }[];
  /** Bila diisi, form beroperasi sebagai edit untuk barang tersebut. */
  itemId?: string;
  values?: ItemFormValues;
}

export default function ItemForm({
  userId,
  locations,
  kapals,
  itemId,
  values,
}: ItemFormProps) {
  const isEdit = Boolean(itemId);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  function handlePhotoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(file);
    setPhotoPreview(file ? URL.createObjectURL(file) : null);
  }

  function clearPhoto() {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoFile(null);
    setPhotoPreview(null);
    if (formRef.current) {
      const input = formRef.current.querySelector<HTMLInputElement>(
        'input[name="foto"]',
      );
      if (input) input.value = "";
    }
  }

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
      spesifikasi: String(formData.get("spesifikasi") ?? ""),
      satuan: String(formData.get("satuan") ?? ""),
      kategori: String(formData.get("kategori") ?? ""),
      kodeImpa: String(formData.get("kodeImpa") ?? ""),
      partNumber: String(formData.get("partNumber") ?? ""),
      departemen: String(formData.get("departemen") ?? "UMUM"),
      tanggalKedaluwarsa: String(formData.get("tanggalKedaluwarsa") ?? ""),
      stokMinimum: Number(formData.get("stokMinimum") ?? 0),
      locationId: String(formData.get("locationId") ?? ""),
    };
    if (isEdit && itemId) {
      payload.id = itemId;
    }

    await enqueueOperation(userId, {
      operationType: isEdit ? "ITEM_UPDATE" : "ITEM_CREATE",
      payload,
      file: photoFile,
    });
    if (!isEdit) {
      formRef.current?.reset();
      clearPhoto();
    }
    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Barang berhasil disinkronkan ke server."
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
        <p
          role="status"
          className="rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100"
        >
          {message}
        </p>
      ) : null}

      {!isEdit && kapals && kapals.length === 1 ? (
        <Field
          label="Milik"
          htmlFor={undefined}
          hint="Katalog hanya milik Gudang Pusat — barang ini otomatis masuk katalog pusat."
        >
          <input type="hidden" name="kapalId" value={kapals[0].id} />
          <p className="text-sm font-medium text-foreground">
            {kapals[0].kode} — {kapals[0].nama}
          </p>
        </Field>
      ) : !isEdit && kapals && kapals.length > 0 ? (
        <Field label="Kapal" htmlFor="kapalId" hint="Barang ini milik kapal yang dipilih.">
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

      {isEdit ? (
        <Field label="Kode barang" htmlFor="kode" hint="Diterbitkan sistem — tidak dapat diubah.">
          <Input
            id="kode"
            name="kode"
            type="text"
            readOnly
            defaultValue={values?.kode ?? ""}
          />
        </Field>
      ) : (
        <p className="text-sm text-secondary dark:text-slate-400">
          Kode barang diterbitkan otomatis oleh sistem (BRG-…) setelah barang
          disimpan — tidak perlu diisi.
        </p>
      )}

      <Field label="Nama barang" htmlFor="nama">
        <Input
          id="nama"
          name="nama"
          type="text"
          required
          minLength={2}
          defaultValue={values?.nama ?? ""}
        />
      </Field>

      <Field label="Ukuran / Spesifikasi" htmlFor="spesifikasi" hint="Tulis ukuran di sini, contoh: M12 x 50, 1/2 inci, 0-10 bar.">
        <Input
          id="spesifikasi"
          name="spesifikasi"
          type="text"
          placeholder="Contoh: M12 x 50"
          defaultValue={values?.spesifikasi ?? ""}
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Satuan" htmlFor="satuan" hint="Satuan baku agar barang yang sama tidak terbelah.">
          <Select
            id="satuan"
            name="satuan"
            required
            defaultValue={values?.satuan ?? "pcs"}
          >
            {!ITEM_SATUAN_OPTIONS.includes(
              (values?.satuan ?? "pcs") as (typeof ITEM_SATUAN_OPTIONS)[number],
            ) && values?.satuan ? (
              <option value={values.satuan}>{values.satuan}</option>
            ) : null}
            {ITEM_SATUAN_OPTIONS.map((satuan) => (
              <option key={satuan} value={satuan}>
                {satuan}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Stok minimum" htmlFor="stokMinimum">
          <Input
            id="stokMinimum"
            name="stokMinimum"
            type="number"
            required
            min={0}
            step={1}
            defaultValue={values?.stokMinimum ?? 0}
          />
        </Field>
      </div>

      <Field label="Kategori" htmlFor="kategori">
        <Input
          id="kategori"
          name="kategori"
          type="text"
          defaultValue={values?.kategori ?? ""}
        />
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Kode IMPA" htmlFor="kodeImpa" hint="6 digit untuk stores (opsional)">
          <Input
            id="kodeImpa"
            name="kodeImpa"
            type="text"
            inputMode="numeric"
            maxLength={6}
            defaultValue={values?.kodeImpa ?? ""}
            placeholder="Contoh: 123456"
          />
        </Field>
        <Field label="Maker Part Number" htmlFor="partNumber" hint="Untuk spare mesin (opsional)">
          <Input
            id="partNumber"
            name="partNumber"
            type="text"
            maxLength={60}
            defaultValue={values?.partNumber ?? ""}
            placeholder="Nomor part maker"
          />
        </Field>
      </div>

      <Field label="Foto produk" htmlFor="foto" hint="JPG/PNG/WebP maks 2 MB (opsional). Tanpa foto, katalog menampilkan placeholder.">
        <div className="flex flex-wrap items-center gap-3">
          <Input
            id="foto"
            name="foto"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePhotoChange}
            className="min-h-11 w-auto flex-1 basis-56"
          />
          <ProductImage
            fotoUrl={photoPreview ?? values?.fotoUrl ?? null}
            alt={values?.nama ?? "Foto produk"}
            kode={values?.kode || undefined}
            className="h-20 w-20 shrink-0 rounded-lg"
          />
          {photoFile ? (
            <button
              type="button"
              onClick={clearPhoto}
              className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Hapus pilihan
            </button>
          ) : null}
        </div>
      </Field>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Departemen" htmlFor="departemen" hint="Hanya filter tampilan katalog kapal — bukan batas izin order.">
          <Select
            id="departemen"
            name="departemen"
            defaultValue={values?.departemen ?? "UMUM"}
          >
            <option value="UMUM">Umum (semua)</option>
            <option value="PEMBORAN">Pemboran</option>
            <option value="ENGINE">Engine</option>
            <option value="DECK">Deck</option>
          </Select>
        </Field>
        <Field label="Tanggal kedaluwarsa" htmlFor="tanggalKedaluwarsa" hint="Stok saat ini (opsional)">
          <Input
            id="tanggalKedaluwarsa"
            name="tanggalKedaluwarsa"
            type="date"
            defaultValue={values?.tanggalKedaluwarsa ?? ""}
          />
        </Field>
      </div>

      <Field label="Rak di Gudang Pusat" htmlFor="locationId">
        <Select
          id="locationId"
          name="locationId"
          defaultValue={values?.locationId ?? ""}
        >
          <option value="">Tanpa lokasi</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.kode} — {location.nama}
            </option>
          ))}
        </Select>
      </Field>

      <Button type="submit" size="lg" loading={submitting} className="w-full">
        {isEdit ? "Simpan Perubahan" : "Tambah Barang"}
      </Button>
    </form>
  );
}
