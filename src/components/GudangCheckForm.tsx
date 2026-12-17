"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { inputClass } from "./uiClasses";

export interface GudangCheckFreeLine {
  id: string;
  namaBebas: string | null;
  ukuranBebas: string | null;
  satuanBebas: string | null;
  jumlahDiminta: number;
}

export interface GudangCheckCatalogItem {
  id: string;
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
}

interface GudangCheckFormProps {
  userId: string;
  requestId: string;
  perluPengadaanDefault: boolean;
  catatanDefault: string;
  estimasiDefault?: string | null;
  freeLines?: GudangCheckFreeLine[];
  catalogItems?: GudangCheckCatalogItem[];
  locations?: { id: string; kode: string; nama: string }[];
}

interface LinkDraft {
  mode: "existing" | "baru";
  itemId: string;
  nama: string;
  ukuran: string;
  satuan: string;
  kategori: string;
  stokMinimum: string;
  locationId: string;
}

export default function GudangCheckForm({
  userId,
  requestId,
  perluPengadaanDefault,
  catatanDefault,
  estimasiDefault,
  freeLines = [],
  catalogItems = [],
  locations = [],
}: GudangCheckFormProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, LinkDraft>>(() => {
    const initial: Record<string, LinkDraft> = {};
    for (const line of freeLines) {
      initial[line.id] = {
        mode: "existing",
        itemId: "",
        nama: line.namaBebas ?? "",
        ukuran: line.ukuranBebas ?? "",
        satuan: line.satuanBebas ?? "pcs",
        kategori: "",
        stokMinimum: "1",
        locationId: "",
      };
    }
    return initial;
  });

  const candidateIdsByLine = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const line of freeLines) {
      const needle = `${line.namaBebas ?? ""} ${line.ukuranBebas ?? ""}`
        .toLowerCase()
        .trim();
      const tokens = needle.split(/\s+/).filter((t) => t.length >= 2);
      const matched = catalogItems
        .filter((item) => {
          const haystack =
            `${item.nama} ${item.spesifikasi ?? ""} ${item.kode}`.toLowerCase();
          return tokens.some((token) => haystack.includes(token));
        })
        .slice(0, 8)
        .map((item) => item.id);
      map.set(line.id, matched);
    }
    return map;
  }, [freeLines, catalogItems]);

  function updateDraft(lineId: string, patch: Partial<LinkDraft>) {
    setDrafts((current) => ({
      ...current,
      [lineId]: { ...current[lineId], ...patch },
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);
    const catatan = String(formData.get("catatanGudang") ?? "").trim();
    const estimasi = String(formData.get("estimasiTersedia") ?? "").trim();

    const links: Record<string, unknown>[] = [];
    for (const line of freeLines) {
      const draft = drafts[line.id];
      if (!draft) continue;
      if (draft.mode === "existing") {
        if (!draft.itemId) {
          setMessage(
            `Pilih barang katalog untuk baris bebas “${line.namaBebas ?? ""}”, atau buat master baru.`,
          );
          setSubmitting(false);
          return;
        }
        links.push({
          request_item_id: line.id,
          item_id: draft.itemId,
        });
      } else {
        links.push({
          request_item_id: line.id,
          item_baru: {
            nama: draft.nama.trim(),
            spesifikasi: draft.ukuran.trim() || null,
            satuan: draft.satuan.trim() || "pcs",
            kategori: draft.kategori.trim() || null,
            stokMinimum: Number(draft.stokMinimum) || 0,
            locationId: draft.locationId || null,
          },
        });
      }
    }

    await enqueueOperation(userId, {
      operationType: "REQUEST_GUDANG_CHECK",
      payload: {
        request_id: requestId,
        perlu_pengadaan: formData.get("perluPengadaan") === "true",
        catatan_gudang: catatan || null,
        estimasi_tersedia_pada: estimasi || null,
        ...(links.length > 0 ? { links } : {}),
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Pengecekan berhasil disinkronkan ke server."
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
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {message}
        </p>
      ) : null}

      {freeLines.length > 0 ? (
        <fieldset className="flex flex-col gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-4 dark:border-amber-800 dark:bg-amber-950">
          <legend className="px-1 font-semibold text-amber-900 dark:text-amber-200">
            Baris bebas — tautkan ke katalog dulu
          </legend>
          {freeLines.map((line) => {
            const draft = drafts[line.id];
            const candidates = (candidateIdsByLine.get(line.id) ?? [])
              .map((id) => catalogItems.find((item) => item.id === id))
              .filter((item): item is GudangCheckCatalogItem => Boolean(item));
            return (
              <div key={line.id} className="flex flex-col gap-2 rounded-lg bg-surface p-3">
                <p className="text-sm font-semibold text-foreground">
                  {line.namaBebas} {line.ukuranBebas ? `· ${line.ukuranBebas}` : ""}{" "}
                  <span className="font-normal text-secondary">
                    ×{line.jumlahDiminta} {line.satuanBebas ?? ""}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateDraft(line.id, { mode: "existing" })}
                    className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold ${
                      draft.mode === "existing"
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-surface text-foreground"
                    }`}
                  >
                    Pakai barang yang sudah ada
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft(line.id, { mode: "baru" })}
                    className={`min-h-11 rounded-lg px-3 py-2 text-sm font-semibold ${
                      draft.mode === "baru"
                        ? "bg-primary text-primary-foreground"
                        : "border border-border bg-surface text-foreground"
                    }`}
                  >
                    Buat master baru
                  </button>
                </div>
                {draft.mode === "existing" ? (
                  <select
                    aria-label={`Barang katalog untuk ${line.namaBebas ?? "baris bebas"}`}
                    value={draft.itemId}
                    onChange={(e) => updateDraft(line.id, { itemId: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">— Pilih barang katalog —</option>
                    {candidates.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.kode} — {item.nama}
                        {item.spesifikasi ? ` (${item.spesifikasi})` : ""} · {item.satuan}
                      </option>
                    ))}
                    {catalogItems
                      .filter((item) => !candidates.some((c) => c.id === item.id))
                      .slice(0, 200)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.kode} — {item.nama}
                          {item.spesifikasi ? ` (${item.spesifikasi})` : ""} · {item.satuan}
                        </option>
                      ))}
                  </select>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-sm">
                      Nama barang
                      <input
                        value={draft.nama}
                        onChange={(e) => updateDraft(line.id, { nama: e.target.value })}
                        className={inputClass}
                        required
                      />
                    </label>
                    <label className="text-sm">
                      Ukuran / spesifikasi
                      <input
                        value={draft.ukuran}
                        onChange={(e) => updateDraft(line.id, { ukuran: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                    <label className="text-sm">
                      Satuan
                      <input
                        value={draft.satuan}
                        onChange={(e) => updateDraft(line.id, { satuan: e.target.value })}
                        className={inputClass}
                        required
                      />
                    </label>
                    <label className="text-sm">
                      Kategori (opsional)
                      <input
                        value={draft.kategori}
                        onChange={(e) => updateDraft(line.id, { kategori: e.target.value })}
                        className={inputClass}
                      />
                    </label>
                    <label className="text-sm">
                      Stok minimum
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={draft.stokMinimum}
                        onChange={(e) =>
                          updateDraft(line.id, { stokMinimum: e.target.value })
                        }
                        className={inputClass}
                      />
                    </label>
                    <label className="text-sm">
                      Rak Gudang Pusat
                      <select
                        value={draft.locationId}
                        onChange={(e) =>
                          updateDraft(line.id, { locationId: e.target.value })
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
                )}
              </div>
            );
          })}
        </fieldset>
      ) : null}

      <label className="flex min-h-12 items-center gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200">
        <input
          type="checkbox"
          name="perluPengadaan"
          value="true"
          defaultChecked={perluPengadaanDefault}
          className="h-5 w-5 shrink-0"
        />
        Perlu Pengadaan (stok tidak mencukupi)
      </label>
      <div>
        <label htmlFor="estimasiTersedia" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
          Estimasi barang tersedia (opsional)
        </label>
        <input
          id="estimasiTersedia"
          name="estimasiTersedia"
          type="date"
          defaultValue={estimasiDefault ?? ""}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="catatanGudang" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
          Catatan gudang
        </label>
        <textarea
          id="catatanGudang"
          name="catatanGudang"
          rows={3}
          defaultValue={catatanDefault}
          placeholder="Contoh: stok hanya 3, perlu pesan 20 pcs dulu."
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
      >
        {submitting ? "Menyimpan…" : "Simpan Pengecekan"}
      </button>
    </form>
  );
}
