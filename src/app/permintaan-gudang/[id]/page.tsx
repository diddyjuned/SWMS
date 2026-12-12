import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getRequestDetail } from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import {
  checkRequestAction,
  issueRequestAction,
} from "@/app/permintaan-gudang/actions";
import { inputClass } from "@/components/ItemForm";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
    item?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian Anda.",
  "catatan-wajib": "Catatan wajib diisi bila menandai Perlu Pengadaan.",
  status: "Permintaan ini sudah tidak dapat diproses pada statusnya sekarang.",
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
  kosong: "Jumlah yang dikeluarkan masih kosong. Isi minimal satu item lebih dari 0.",
  stok: "Jumlah yang dikeluarkan melebihi stok tersedia. Stok tidak boleh menjadi negatif.",
  diminta:
    "Jumlah yang dikeluarkan melebihi jumlah yang disetujui pada permintaan ini.",
};

export default function DetailPermintaanGudangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailPermintaanGudangContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailPermintaanGudangContent({
  params,
  searchParams,
}: PageProps) {
  await requireRole("GUDANG");
  await io();
  const issueClientUuid = randomUUID();

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const { request } = detail;

  const { error, sukses, item } = await searchParams;
  const stocks = await getStockMap(request.items.map((row) => row.item.id));
  const anyKurang = request.items.some(
    (row) => (stocks.get(row.item.id) ?? 0) < row.jumlahDiminta,
  );

  const errorMessage =
    typeof error === "string"
      ? ERROR_MESSAGES[error] +
        (typeof item === "string" && item ? ` Item bermasalah: ${item}.` : "")
      : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/permintaan-gudang"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Permintaan Masuk
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {request.nomor}
          </h1>
          <RequestStatusBadge
            status={request.status}
            isEmergency={request.isEmergency}
            perluPengadaan={request.perluPengadaan}
          />
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Peminta: {request.peminta.nama} ({request.peminta.username}) ·{" "}
          {request.createdAt.toISOString().slice(0, 10)}
        </p>
        <p className="mt-1 text-slate-700 dark:text-slate-200">
          Keperluan: {request.keperluan}
        </p>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      {sukses === "diperiksa" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Pengecekan stok berhasil disimpan.
        </p>
      ) : null}
      {sukses === "dikeluarkan" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Barang berhasil dikeluarkan dan stok sudah berkurang. Menunggu
          konfirmasi terima dari peminta.
        </p>
      ) : null}

      {anyKurang ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          Stok tersedia kurang untuk sebagian item. Tandai Perlu Pengadaan
          bila barang perlu dipesan dulu.
        </p>
      ) : null}

      <section aria-labelledby="stok-vs-diminta" className="flex flex-col gap-3">
        <h2 id="stok-vs-diminta" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Stok Tersedia vs Diminta
        </h2>
        <RequestItemsTable
          stocks={stocks}
          showIssued
          items={request.items.map((row) => ({
            itemId: row.item.id,
            kode: row.item.kode,
            nama: row.item.nama,
            satuan: row.item.satuan,
            jumlahDiminta: row.jumlahDiminta,
            jumlahDikeluarkan: row.jumlahDikeluarkan,
          }))}
        />
      </section>

      {request.status === "DIAJUKAN" ? (
        <section aria-labelledby="pengecekan-gudang" className="flex flex-col gap-3">
          <h2 id="pengecekan-gudang" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Pengecekan Gudang
          </h2>
          <form action={checkRequestAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={request.id} />
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-orange-300 bg-orange-50 px-4 font-medium text-orange-900 dark:border-orange-800 dark:bg-orange-950 dark:text-orange-200">
              <input
                type="checkbox"
                name="perluPengadaan"
                value="true"
                defaultChecked={request.perluPengadaan || anyKurang}
                className="h-5 w-5 shrink-0"
              />
              Perlu Pengadaan (stok tidak mencukupi)
            </label>
            <div>
              <label htmlFor="catatanGudang" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
                Catatan gudang
              </label>
              <textarea
                id="catatanGudang"
                name="catatanGudang"
                rows={3}
                defaultValue={request.catatanGudang ?? ""}
                placeholder="Contoh: stok hanya 3, perlu pesan 20 pcs dulu."
                className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50"
              />
            </div>
            <button
              type="submit"
              className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              Simpan Pengecekan
            </button>
          </form>
        </section>
      ) : request.status === "DISETUJUI" ? (
        <section aria-labelledby="keluarkan-barang" className="flex flex-col gap-3">
          <h2 id="keluarkan-barang" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Keluarkan Barang
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Boleh dikeluarkan sebagian: jumlah tidak boleh melebihi yang
            disetujui maupun stok tersedia. Isi 0 untuk item yang tidak
            dikeluarkan sekarang.
          </p>
          {request.catatanGudang ? (
            <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Catatan gudang: {request.catatanGudang}
            </p>
          ) : null}
          <form action={issueRequestAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={request.id} />
            <input type="hidden" name="issueClientUuid" value={issueClientUuid} />
            {request.items.map((row) => {
              const stock = stocks.get(row.item.id) ?? 0;
              const sisa = row.jumlahDiminta - row.jumlahDikeluarkan;
              const defaultJumlah = Math.max(0, Math.min(sisa, stock));
              const maxJumlah = Math.max(0, Math.min(sisa, stock));
              return (
                <div key={row.item.id} className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="itemId" value={row.item.id} />
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium text-slate-900 dark:text-slate-50">
                      {row.item.nama}
                    </p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {row.item.kode} · disetujui {row.jumlahDiminta}{" "}
                      {row.item.satuan} · stok tersedia {stock}{" "}
                      {row.item.satuan}
                    </p>
                  </div>
                  <div className="w-32">
                    <label
                      htmlFor={`jumlah-${row.item.id}`}
                      className="mb-1 block font-medium text-slate-800 dark:text-slate-100"
                    >
                      Jumlah dikeluarkan
                    </label>
                    <input
                      id={`jumlah-${row.item.id}`}
                      name="jumlah"
                      type="number"
                      required
                      min={0}
                      max={maxJumlah}
                      step={1}
                      defaultValue={defaultJumlah}
                      className={inputClass}
                    />
                  </div>
                </div>
              );
            })}
            <button
              type="submit"
              className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
            >
              Keluarkan Barang
            </button>
          </form>
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 px-4 py-3 text-slate-600 dark:border-slate-800 dark:text-slate-300">
          Permintaan sudah berstatus {request.status}; pengecekan dan
          pengeluaran tidak dapat diubah lagi.
          {request.catatanGudang
            ? ` Catatan gudang terakhir: ${request.catatanGudang}`
            : ""}
        </p>
      )}
    </main>
  );
}
