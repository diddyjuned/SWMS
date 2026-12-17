import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import { ArrowLeft, Search } from "lucide-react";
import ItemForm from "@/components/ItemForm";
import ProductImage from "@/components/business/ProductImage";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import Input from "@/components/ui/Input";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    cari?: string | string[];
    item?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian barang Anda.",
  kode: "Kode barang sudah dipakai. Kode kini diterbitkan otomatis — kosongkan kolom kode.",
};

export default function TambahBarangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <TambahBarangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahBarangContent({ searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");
  const params = await searchParams;
  const { error } = params;
  const cari =
    typeof params.cari === "string" ? params.cari.trim().slice(0, 100) : "";

  const pusat = await getPusatKapal(db);
  const [locations, kapals, searchResults] = await Promise.all([
    db.location.findMany({
      where: { kapalId: pusat.id },
      orderBy: { kode: "asc" },
      select: {
        id: true,
        kode: true,
        nama: true,
        kapal: { select: { kode: true } },
      },
    }),
    // Katalog hanya milik Gudang Pusat: pengguna global memilih pusat,
    // gudang pusat terikat otomatis oleh server.
    user.kapalId
      ? Promise.resolve([])
      : Promise.resolve([{ id: pusat.id, kode: pusat.kode, nama: pusat.nama }]),
    cari
      ? db.item.findMany({
          where: {
            kapalId: pusat.id,
            OR: [
              { nama: { contains: cari, mode: "insensitive" } },
              { kode: { contains: cari, mode: "insensitive" } },
              { spesifikasi: { contains: cari, mode: "insensitive" } },
              { kodeImpa: { contains: cari, mode: "insensitive" } },
              { partNumber: { contains: cari, mode: "insensitive" } },
            ],
          },
          orderBy: [{ nama: "asc" }, { kode: "asc" }],
          take: 20,
          select: {
            id: true,
            kode: true,
            nama: true,
            spesifikasi: true,
            satuan: true,
            fotoUrl: true,
            aktif: true,
            location: { select: { kode: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const resultStocks = searchResults.length
    ? await getStockMap(
        searchResults.map((item) => item.id),
        pusat.id,
      )
    : new Map<string, number>();

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/barang"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Inventaris Barang
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          Cek &amp; Tambah Barang Baru
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Cari dulu — restock barang yang sudah ada lewat Barang Masuk.
          Buat master baru hanya bila barang benar-benar belum ada.
        </p>
      </div>
      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      <Card>
        <CardHeader className="border-b border-border p-5">
          <CardTitle className="text-base">1. Cari di katalog Gudang Pusat</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 p-5">
          <form method="get" action="/barang/tambah" className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
                aria-hidden="true"
              />
              <Input
                id="cari"
                name="cari"
                type="search"
                defaultValue={cari}
                placeholder="Nama, ukuran, kode, IMPA, part number…"
                className="pl-9"
              />
            </div>
            <Button type="submit" variant="secondary">
              Cari
            </Button>
          </form>
          {cari ? (
            searchResults.length === 0 ? (
              <p className="text-sm break-words text-secondary dark:text-slate-400">
                Tidak ditemukan yang cocok untuk “{cari}”. Bila yakin barang
                ini baru, lanjutkan ke formulir di bawah.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {searchResults.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                    <ProductImage
                      fotoUrl={item.fotoUrl}
                      alt={item.nama}
                      kode={item.kode}
                      className="h-12 w-12 shrink-0 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-semibold break-words text-foreground">
                          {item.nama}
                          {item.spesifikasi ? ` · ${item.spesifikasi}` : ""}
                        </p>
                        {!item.aktif ? (
                          <Badge variant="outline">Nonaktif</Badge>
                        ) : null}
                      </div>
                      <p className="text-xs break-words text-secondary">
                        {item.kode} · stok pusat {resultStocks.get(item.id) ?? 0}{" "}
                        {item.satuan} · {item.location?.kode ?? "Tanpa rak"}
                      </p>
                    </div>
                    <div className="flex w-full shrink-0 flex-col gap-1.5 sm:w-auto sm:flex-row">
                      {item.aktif ? (
                        <Link
                          href={`/barang-masuk/tambah?item=${item.id}`}
                          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground"
                        >
                          Pakai (Barang Masuk)
                        </Link>
                      ) : null}
                      <Link
                        href={`/barang/${item.id}`}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {item.aktif ? "Ubah" : "Lihat & Aktifkan"}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="text-sm break-words text-secondary dark:text-slate-400">
              Ketik nama atau ukuran barang. Bila barang yang sama sudah ada,
              pakai yang itu — jangan buat baru.
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b border-border p-5">
          <CardTitle className="text-base">2. Barang benar-benar baru</CardTitle>
        </CardHeader>
        <CardContent className="p-4 sm:p-6">
          <ItemForm
            userId={user.id}
            locations={locations.map((location) => ({
              id: location.id,
              kode: location.kode,
              nama: location.nama,
            }))}
            kapals={kapals}
          />
        </CardContent>
      </Card>
    </main>
  );
}
