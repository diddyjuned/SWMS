import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { getPusatKapal } from "@/lib/kapal";
import { requireRole } from "@/lib/auth/dal";
import { ArrowLeft } from "lucide-react";
import CatalogOrderForm from "@/components/CatalogOrderForm";
import Alert from "@/components/ui/Alert";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    q?: string | string[];
    kategori?: string | string[];
    urut?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali keperluan permintaan Anda.",
  item: "Periksa daftar barang: pilih barang dari master dan jumlah harus lebih dari 0.",
};

export default function TambahPermintaanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahPermintaanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahPermintaanContent({ searchParams }: PageProps) {
  const user = await requireRole("PEMINTA");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const kategori =
    typeof params.kategori === "string" ? params.kategori.trim() : "";
  const urutKedaluwarsa = params.urut === "kedaluwarsa";
  const errorMessage =
    typeof params.error === "string"
      ? ERROR_MESSAGES[params.error]
      : undefined;

  const pusat = await getPusatKapal(db);

  const where: Prisma.ItemWhereInput = {
    aktif: true,
    kapalId: pusat.id,
    ...(kategori ? { kategori } : {}),
    // Peminta terikat departemen hanya melihat departemennya + UMUM.
    ...(user.departemen
      ? {
          AND: [
            {
              OR: [
                { departemen: "UMUM" },
                { departemen: user.departemen },
              ],
            },
          ],
        }
      : {}),
  };
  if (q) {
    where.OR = [
      { nama: { contains: q, mode: "insensitive" } },
      { kode: { contains: q, mode: "insensitive" } },
      { spesifikasi: { contains: q, mode: "insensitive" } },
      { kodeImpa: { contains: q, mode: "insensitive" } },
      { partNumber: { contains: q, mode: "insensitive" } },
    ];
  }

  const [masterItems, categoryRows] = await Promise.all([
    db.item.findMany({
      where,
      orderBy: urutKedaluwarsa
        ? [
            { tanggalKedaluwarsa: { sort: "asc", nulls: "last" } },
            { nama: "asc" },
            { kode: "asc" },
          ]
        : [{ nama: "asc" }, { kode: "asc" }],
      select: {
        id: true,
        kode: true,
        nama: true,
        spesifikasi: true,
        satuan: true,
        kategori: true,
        kodeImpa: true,
        partNumber: true,
        fotoUrl: true,
        tanggalKedaluwarsa: true,
      },
    }),
    db.item.findMany({
      where: { aktif: true, kapalId: pusat.id, kategori: { not: null } },
      distinct: ["kategori"],
      orderBy: { kategori: "asc" },
      take: 100,
      select: { kategori: true },
    }),
  ]);

  const itemIds = masterItems.map((item) => item.id);
  const [pusatStocks, shipStocks] = await Promise.all([
    getStockMap(itemIds, pusat.id),
    user.kapalId
      ? getStockMap(itemIds, user.kapalId)
      : Promise.resolve(new Map<string, number>()),
  ]);

  const products = masterItems.map((item) => ({
    id: item.id,
    kode: item.kode,
    nama: item.nama,
    spesifikasi: item.spesifikasi,
    satuan: item.satuan,
    kategori: item.kategori,
    kodeImpa: item.kodeImpa,
    partNumber: item.partNumber,
    fotoUrl: item.fotoUrl,
    tanggalKedaluwarsa: item.tanggalKedaluwarsa
      ? item.tanggalKedaluwarsa.toISOString().slice(0, 10)
      : null,
    stokPusat: pusatStocks.get(item.id) ?? 0,
    stokKapalSaya: shipStocks.get(item.id) ?? 0,
  }));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/permintaan"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Riwayat Order Saya
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Order Barang ke Gudang Pusat
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Pilih barang dari katalog Gudang Pusat beserta jumlahnya. Gudang
          akan mengecek stok, lalu kantor menyetujui sebelum pengiriman.
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium text-secondary dark:text-slate-400">
          Urutan:
        </span>
        <Link
          href={`/permintaan/tambah${kategori ? `?kategori=${encodeURIComponent(kategori)}` : ""}${q ? `${kategori ? "&" : "?"}q=${encodeURIComponent(q)}` : ""}`}
          aria-current={!urutKedaluwarsa ? "true" : undefined}
          className={
            !urutKedaluwarsa
              ? "rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
              : "rounded-full border border-border px-3 py-1.5 font-medium text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
          }
        >
          Nama A–Z
        </Link>
        <Link
          href={`/permintaan/tambah?urut=kedaluwarsa${kategori ? `&kategori=${encodeURIComponent(kategori)}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
          aria-current={urutKedaluwarsa ? "true" : undefined}
          className={
            urutKedaluwarsa
              ? "rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
              : "rounded-full border border-border px-3 py-1.5 font-medium text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
          }
        >
          Paling cepat kedaluwarsa (FEFO)
        </Link>
      </div>

      <CatalogOrderForm
        userId={user.id}
        products={products}
        categories={categoryRows
          .map((row) => row.kategori)
          .filter((value): value is string => Boolean(value))}
        initialQuery={q}
        initialCategory={kategori}
        initialSortKedaluwarsa={urutKedaluwarsa}
      />
    </main>
  );
}
