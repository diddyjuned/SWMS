import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { calculateStock, type StockMovementLike } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { inputClass } from "@/components/uiClasses";

type PageProps = {
  searchParams: Promise<{
    q?: string | string[];
    lokasi?: string | string[];
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Barang tidak ditemukan.",
};

const SUCCESS_MESSAGES: Record<string, string> = {
  dihapus: "Barang berhasil dihapus.",
  "status-diubah": "Status barang berhasil diperbarui.",
};

export default function BarangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <BarangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function BarangContent({ searchParams }: PageProps) {
  await requireRole("ADMIN", "GUDANG");
  const params = await searchParams;

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const lokasi =
    typeof params.lokasi === "string" ? params.lokasi.trim() : "";

  const locations = await db.location.findMany({
    orderBy: { kode: "asc" },
    select: { id: true, kode: true, nama: true },
  });

  const where: Prisma.ItemWhereInput = {};
  if (q) {
    where.OR = [
      { nama: { contains: q, mode: "insensitive" } },
      { kode: { contains: q, mode: "insensitive" } },
      { spesifikasi: { contains: q, mode: "insensitive" } },
    ];
  }
  if (lokasi) {
    where.locationId = lokasi;
  }

  const items = await db.item.findMany({
    where,
    orderBy: [{ nama: "asc" }, { kode: "asc" }],
    take: 200,
    select: {
      id: true,
      kode: true,
      nama: true,
      spesifikasi: true,
      satuan: true,
      kategori: true,
      stokMinimum: true,
      aktif: true,
      location: { select: { kode: true, nama: true } },
    },
  });

  const grouped = items.length
    ? await db.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: { itemId: { in: items.map((item) => item.id) } },
        _sum: { jumlah: true },
      })
    : [];

  const movementsByItem = new Map<string, StockMovementLike[]>();
  for (const row of grouped) {
    const list = movementsByItem.get(row.itemId) ?? [];
    list.push({ tipe: row.tipe, jumlah: row._sum.jumlah ?? 0 });
    movementsByItem.set(row.itemId, list);
  }

  const errorMessage =
    typeof params.error === "string"
      ? ERROR_MESSAGES[params.error]
      : undefined;
  const successMessage =
    typeof params.sukses === "string"
      ? SUCCESS_MESSAGES[params.sukses]
      : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Daftar Barang
        </h1>
        <Link
          href="/barang/tambah"
          className="ml-auto inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Tambah Barang
        </Link>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      {successMessage ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {successMessage}
        </p>
      ) : null}

      <form method="get" action="/barang" className="flex flex-col gap-3">
        <div>
          <label htmlFor="q" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Cari barang
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Nama, kode, atau spesifikasi…"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="lokasi" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Filter lokasi
          </label>
          <select id="lokasi" name="lokasi" defaultValue={lokasi} className={inputClass}>
            <option value="">Semua lokasi</option>
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.kode} — {location.nama}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-3">
          <button
            type="submit"
            className="min-h-12 flex-1 rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Cari
          </button>
          <Link
            href="/barang"
            className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-5 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
          >
            Atur ulang
          </Link>
        </div>
      </form>

      <p className="text-sm text-slate-500 dark:text-slate-400">
        Menampilkan {items.length} barang
        {q ? (
          <>
            {" "}untuk pencarian “<strong>{q}</strong>”
          </>
        ) : null}
        .
      </p>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Tidak ada barang yang cocok. Coba kata kunci atau filter lokasi lain.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) => {
            const stock = calculateStock(movementsByItem.get(item.id) ?? []);
            const belowMinimum = stock < item.stokMinimum;
            return (
              <li
                key={item.id}
                className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/barang/${item.id}`}
                    className="font-semibold text-slate-900 hover:underline dark:text-slate-50"
                  >
                    {item.nama}
                  </Link>
                  {!item.aktif ? (
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      Nonaktif
                    </span>
                  ) : null}
                  {belowMinimum ? (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                      Di bawah stok minimum
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {item.kode}
                  {item.kategori ? ` · ${item.kategori}` : ""}
                  {item.spesifikasi ? ` · ${item.spesifikasi}` : ""}
                </p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Lokasi:{" "}
                  <strong>
                    {item.location
                      ? `${item.location.kode} (${item.location.nama})`
                      : "Tanpa lokasi"}
                  </strong>
                </p>
                <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                  Stok:{" "}
                  <strong>
                    {stock} {item.satuan}
                  </strong>{" "}
                  · minimum {item.stokMinimum} {item.satuan}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
