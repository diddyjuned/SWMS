"use client";

import { useRef, useState, type FormEvent } from "react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { getLocalDb } from "@/offline/dexie";
import { ITEM_SATUAN_OPTIONS } from "@/lib/items";
import { inputClass } from "./uiClasses";

interface GoodsReceiptFormProps {
  userId: string;
  items: { id: string; label: string }[];
  clientUuid: string;
  defaultTanggal: string;
  locations?: { id: string; kode: string; nama: string }[];
  initialItemId?: string;
}

interface NewItemDraft {
  nama: string;
  ukuran: string;
  satuan: string;
  kategori: string;
  stokMinimum: string;
  locationId: string;
}

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function GoodsReceiptForm({
  userId,
  items: initialItems,
  clientUuid,
  defaultTanggal,
  locations = [],
  initialItemId,
}: GoodsReceiptFormProps) {
  const [items, setItems] = useState(initialItems);
  const [rows, setRows] = useState<string[]>([
    initialItemId && initialItems.some((item) => item.id === initialItemId)
      ? initialItemId
      : "",
  ]);
  const [rowSearch, setRowSearch] = useState<string[]>([""]);
  const [openNewFor, setOpenNewFor] = useState<number | null>(null);
  const [newDraft, setNewDraft] = useState<NewItemDraft>({
    nama: "",
    ukuran: "",
    satuan: "pcs",
    kategori: "",
    stokMinimum: "1",
    locationId: "",
  });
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
    setRowSearch((current) =>
      current.length > 1 ? current.filter((_, i) => i !== index) : current,
    );
  }

  function addRow() {
    setRows((current) => [...current, ""]);
    setRowSearch((current) => [...current, ""]);
  }

  async function handleCreateItem(rowIndex: number) {
    if (newDraft.nama.trim().length < 2) return;
    setSubmitting(true);
    setMessage(null);
    const op = await enqueueOperation(userId, {
      operationType: "ITEM_CREATE",
      payload: {
        kapalId: "",
        kode: "",
        nama: newDraft.nama.trim(),
        spesifikasi: newDraft.ukuran.trim(),
        satuan: newDraft.satuan,
        kategori: newDraft.kategori.trim(),
        kodeImpa: "",
        partNumber: "",
        departemen: "UMUM",
        stokMinimum: Number(newDraft.stokMinimum) || 0,
        locationId: newDraft.locationId || "",
      },
    });
    const summary = await syncNow(userId);
    setSubmitting(false);
    if (summary.synced === 0) {
      setMessage(
        summary.conflict > 0 || summary.failed > 0
          ? "Master baru gagal/konflik di server (mungkin barang yang sama sudah ada). Lihat halaman Sinkronisasi."
          : "Master baru tersimpan di antrean. Sambungkan internet lalu coba lagi agar bisa dipilih di penerimaan ini.",
      );
      return;
    }
    const saved = await getLocalDb(userId).outbox.get(op.clientUuid);
    const newId = saved?.resultId ?? null;
    if (!newId) {
      setMessage("Master dibuat, tetapi ID barang belum terbaca. Muat ulang halaman.");
      return;
    }
    const label = `${saved?.resultNomor ?? "BARU"} — ${newDraft.nama.trim()}${newDraft.ukuran ? ` (${newDraft.ukuran.trim()})` : ""}, stok 0 ${newDraft.satuan}`;
    setItems((current) =>
      current.some((item) => item.id === newId)
        ? current
        : [...current, { id: newId, label }],
    );
    updateRow(rowIndex, newId);
    setOpenNewFor(null);
    setMessage("Master barang baru dibuat dan terpilih di baris penerimaan.");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);

    const formData = new FormData(event.currentTarget);
    const itemIds = formData.getAll("itemId").map(String);
    const quantities = formData.getAll("jumlah").map(String);
    const batches = formData.getAll("nomorBatch").map(String);
    const expiries = formData.getAll("tanggalKedaluwarsa").map(String);
    const foto = formData.get("foto");
    const file =
      foto instanceof File && foto.size > 0 ? foto : null;

    await enqueueOperation(userId, {
      operationType: "GOODS_RECEIPT_CREATE",
      payload: {
        nomor_surat: String(formData.get("nomorSurat") ?? ""),
        tanggal: String(formData.get("tanggal") ?? ""),
        pengirim: String(formData.get("pengirim") ?? ""),
        catatan: String(formData.get("catatan") ?? "") || null,
        items: itemIds.map((itemId, index) => ({
          item_id: itemId,
          jumlah: Number(quantities[index] ?? 0),
          nomor_batch: batches[index]?.trim() || null,
          tanggal_kedaluwarsa: expiries[index]?.trim() || null,
        })),
      },
      file,
    });
    // client_uuid adalah milik operasi ini; operasi berikutnya wajib baru.
    setCurrentUuid(crypto.randomUUID());
    setRows([""]);
    setRowSearch([""]);
    formRef.current?.reset();

    const summary = await syncNow(userId);
    setMessage(
      summary.synced > 0
        ? "Barang masuk berhasil disinkronkan ke server."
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

      <div>
        <label htmlFor="nomorSurat" className={labelClass}>
          Nomor surat pengantar
        </label>
        <input
          id="nomorSurat"
          name="nomorSurat"
          type="text"
          maxLength={30}
          placeholder="Kosongkan untuk nomor otomatis BM-…"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="tanggal" className={labelClass}>
          Tanggal terima
        </label>
        <input
          id="tanggal"
          name="tanggal"
          type="date"
          required
          defaultValue={defaultTanggal}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="pengirim" className={labelClass}>
          Pengirim
        </label>
        <input
          id="pengirim"
          name="pengirim"
          type="text"
          required
          minLength={2}
          placeholder="Nama perusahaan / orang pengirim"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="catatan" className={labelClass}>
          Catatan (opsional)
        </label>
        <textarea
          id="catatan"
          name="catatan"
          rows={2}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="foto" className={labelClass}>
          Foto surat pengantar (opsional, maks. 5 MB)
        </label>
        <input
          id="foto"
          name="foto"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className={inputClass}
        />
      </div>

      <fieldset className="flex flex-col gap-3 rounded-xl border border-slate-200 px-3 py-4 sm:px-4 dark:border-slate-800">
        <legend className="px-1 font-semibold text-slate-900 dark:text-slate-50">
          Daftar item masuk
        </legend>
        {rows.map((value, index) => {
          const search = (rowSearch[index] ?? "").toLowerCase();
          const options = items.filter(
            (item) =>
              item.id === value ||
              !search ||
              item.label.toLowerCase().includes(search),
          );
          return (
          <div key={index} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 items-end gap-2 sm:flex sm:flex-wrap">
            <div className="col-span-2 min-w-0 sm:flex-1 sm:basis-56">
              <label htmlFor={`itemSearch-${index}`} className={labelClass}>
                Cari barang {index + 1}
              </label>
              <input
                id={`itemSearch-${index}`}
                type="search"
                value={rowSearch[index] ?? ""}
                onChange={(event) =>
                  setRowSearch((current) =>
                    current.map((row, i) =>
                      i === index ? event.target.value : row,
                    ),
                  )
                }
                placeholder="Ketik nama / ukuran / kode…"
                className={inputClass}
              />
              <select
                id={`itemId-${index}`}
                name="itemId"
                required
                value={value}
                onChange={(event) => updateRow(index, event.target.value)}
                className={`${inputClass} mt-2`}
              >
                <option value="">— Pilih barang —</option>
                {options.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  setOpenNewFor(openNewFor === index ? null : index);
                  setNewDraft((draft) => ({
                    ...draft,
                    nama: draft.nama || (rowSearch[index] ?? ""),
                  }));
                }}
                className="mt-1 inline-flex min-h-11 items-center text-left text-sm font-medium text-accent hover:underline"
              >
                Belum ada di katalog? Buat master baru
              </button>
            </div>
            <div className="min-w-0 sm:w-24">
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
            <div className="min-w-0 sm:w-36">
              <label htmlFor={`nomorBatch-${index}`} className={labelClass}>
                No. batch (ops.)
              </label>
              <input
                id={`nomorBatch-${index}`}
                name="nomorBatch"
                type="text"
                maxLength={40}
                placeholder="Lot/batch"
                className={inputClass}
              />
            </div>
            <div className="col-span-2 min-w-0 sm:w-40">
              <label htmlFor={`tanggalKedaluwarsa-${index}`} className={labelClass}>
                Kedaluwarsa (ops.)
              </label>
              <input
                id={`tanggalKedaluwarsa-${index}`}
                name="tanggalKedaluwarsa"
                type="date"
                className={inputClass}
              />
            </div>
            <button
              type="button"
              onClick={() => removeRow(index)}
              disabled={rows.length === 1}
              className="col-span-2 min-h-12 rounded-lg border border-slate-300 px-3 font-medium text-slate-700 disabled:opacity-40 sm:col-span-1 dark:border-slate-700 dark:text-slate-200"
            >
              Hapus
            </button>
          </div>
          {openNewFor === index ? (
            <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border p-3">
              <p className="text-sm font-semibold text-foreground">
                Master barang baru — cek duplikat otomatis di server
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="text-sm">
                  Nama barang
                  <input
                    value={newDraft.nama}
                    onChange={(e) => setNewDraft({ ...newDraft, nama: e.target.value })}
                    className={inputClass}
                    required
                  />
                </label>
                <label className="text-sm">
                  Ukuran / spesifikasi
                  <input
                    value={newDraft.ukuran}
                    onChange={(e) => setNewDraft({ ...newDraft, ukuran: e.target.value })}
                    placeholder="Contoh: M12 x 50"
                    className={inputClass}
                  />
                </label>
                <label className="text-sm">
                  Satuan
                  <select
                    value={newDraft.satuan}
                    onChange={(e) => setNewDraft({ ...newDraft, satuan: e.target.value })}
                    className={inputClass}
                  >
                    {ITEM_SATUAN_OPTIONS.map((satuan) => (
                      <option key={satuan} value={satuan}>
                        {satuan}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  Kategori (opsional)
                  <input
                    value={newDraft.kategori}
                    onChange={(e) => setNewDraft({ ...newDraft, kategori: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="text-sm">
                  Stok minimum
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={newDraft.stokMinimum}
                    onChange={(e) =>
                      setNewDraft({ ...newDraft, stokMinimum: e.target.value })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="text-sm">
                  Rak Gudang Pusat
                  <select
                    value={newDraft.locationId}
                    onChange={(e) =>
                      setNewDraft({ ...newDraft, locationId: e.target.value })
                    }
                    className={inputClass}
                  >
                    <option value="">Tanpa lokasi</option>
                    {locations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.kode} — {location.nama}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="button"
                disabled={submitting || newDraft.nama.trim().length < 2}
                onClick={() => void handleCreateItem(index)}
                className="min-h-11 self-start rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                Buat Master &amp; Pakai di Baris Ini
              </button>
            </div>
          ) : null}
          </div>
          );
        })}
        <button
          type="button"
          onClick={addRow}
          className="min-h-12 rounded-xl border border-dashed border-slate-400 px-4 font-medium text-slate-800 dark:border-slate-600 dark:text-slate-100"
        >
          Tambah baris item
        </button>
      </fieldset>

      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Simpan Barang Masuk"}
      </button>
    </form>
  );
}
