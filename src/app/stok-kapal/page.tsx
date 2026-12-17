import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  CalendarClock,
  Plus,
  Search,
  SearchX,
} from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import {
  expiryHorizon,
  getKapalStockList,
  type KapalStockRow,
} from "@/lib/stock";
import ProductImage from "@/components/business/ProductImage";
import VesselConsumeForm from "@/components/VesselConsumeForm";
import VesselInitialStockForm from "@/components/VesselInitialStockForm";
import StockTransferForm from "@/components/StockTransferForm";
import { getPusatKapal } from "@/lib/kapal";
import { db } from "@/lib/db";
import StockStatusBadge from "@/components/business/StockStatusBadge";
import Badge from "@/components/ui/Badge";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { cn } from "@/components/ui/utils";

type PageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
};

type Destination = {
  id: string;
  kode: string;
  nama: string;
  isPusat: boolean;
};

export default function StokKapalPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat stok kapal…
        </main>
      }
    >
      <StokKapalContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function StokKapalContent({ searchParams }: PageProps) {
  const user = await requireRole("PEMOHON");
  const params = await searchParams;
  const rawQ = typeof params.q === "string" ? params.q.trim() : "";
  const q = rawQ.toLowerCase();

  const [rows, destinations] = await Promise.all([
    user.kapalId ? getKapalStockList(user.kapalId) : Promise.resolve([]),
    db.kapal.findMany({
      where: { aktif: true },
      orderBy: { kode: "asc" },
      select: { id: true, kode: true, nama: true, isPusat: true },
    }),
  ]);
  const visible = (q
    ? rows.filter(
        (row) =>
          row.nama.toLowerCase().includes(q) ||
          row.kode.toLowerCase().includes(q) ||
          (row.kodeImpa ?? "").toLowerCase().includes(q) ||
          (row.partNumber ?? "").toLowerCase().includes(q),
      )
    : rows
  ).toSorted((a, b) => {
    // Ada stok lebih dulu; habis (0) di bawahnya sebagai riwayat.
    if (a.stock === 0 && b.stock !== 0) return 1;
    if (b.stock === 0 && a.stock !== 0) return -1;
    return a.nama.localeCompare(b.nama);
  });

  const initialStockItems =
    user.isKoordinator && user.kapalId
      ? await db.item.findMany({
          where: {
            kapalId: (await getPusatKapal(db)).id,
            aktif: true,
            id: { notIn: rows.map((row) => row.itemId) },
          },
          orderBy: [{ nama: "asc" }, { kode: "asc" }],
          take: 1000,
          select: {
            id: true,
            kode: true,
            nama: true,
            spesifikasi: true,
            satuan: true,
          },
        })
      : [];

  const actionProps = {
    userId: user.id,
    kapalId: user.kapalId,
    isKoordinator: user.isKoordinator,
    destinations,
  };

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-5 sm:gap-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Stok Kapal Saya
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Barang yang sudah diterima di{" "}
            {user.kapal
              ? `${user.kapal.kode} — ${user.kapal.nama}`
              : "kapal ini"}
            , beserta saldonya saat ini.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href={user.isKoordinator ? "/permintaan/tambah" : "/usulan/tambah"}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-teal-700 active:bg-teal-800 sm:flex-none sm:px-4"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {user.isKoordinator ? "Order ke Gudang" : "Buat Usulan"}
          </Link>
          {user.isKoordinator ? (
            <VesselInitialStockForm userId={user.id} items={initialStockItems} />
          ) : null}
        </div>
      </div>

      <form
        method="get"
        action="/stok-kapal"
        role="search"
        className="flex items-center gap-2"
      >
        <label htmlFor="q" className="sr-only">
          Cari di stok kapal
        </label>
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary dark:text-slate-400"
            aria-hidden="true"
          />
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={rawQ}
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Nama, kode, IMPA, atau part number…"
            className="min-h-11 w-full rounded-xl border border-border bg-surface pr-3 pl-9 text-base text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800 dark:active:bg-slate-700"
        >
          Cari
        </button>
      </form>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="p-4 sm:p-6">
            {rows.length === 0 ? (
              <EmptyState
                icon={Boxes}
                title="Belum ada stok di kapal ini"
                description="Order barang dari katalog Gudang Pusat — setelah diterima di kapal, saldonya otomatis muncul di sini."
              />
            ) : (
              <EmptyState
                icon={SearchX}
                title="Barang tidak ditemukan"
                description={`Tidak ada stok di kapal ini yang cocok dengan “${rawQ}”.`}
                action={
                  <Link
                    href="/stok-kapal"
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Hapus pencarian
                  </Link>
                }
              />
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile & tablet: kartu barang ala katalog (tanpa scroll horizontal). */}
          <div className="flex flex-col gap-3 xl:hidden">
            {visible.map((row) => {
              const expirySoon = row.tanggalKedaluwarsa
                ? row.tanggalKedaluwarsa <= expiryHorizon(30)
                : false;
              return (
                <article
                  key={row.itemId}
                  className="rounded-xl border border-border bg-surface p-3.5 text-foreground shadow-card"
                >
                  <div className="flex items-start gap-3">
                    <ProductImage
                      fotoUrl={row.fotoUrl}
                      alt={row.nama}
                      kode={row.kode}
                      className="h-16 w-16 shrink-0 rounded-xl"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-2 text-sm leading-snug font-semibold text-foreground">
                        {row.nama}
                      </h3>
                      <p className="mt-1 flex flex-wrap gap-x-1.5 font-mono text-[11px] leading-relaxed text-secondary dark:text-slate-400">
                        <span>{row.kode}</span>
                        {row.kodeImpa ? (
                          <span>· IMPA {row.kodeImpa}</span>
                        ) : null}
                        {row.partNumber ? (
                          <span>· PN {row.partNumber}</span>
                        ) : null}
                      </p>
                      {row.kategori ? (
                        <p className="mt-0.5 text-[11px] text-secondary dark:text-slate-400">
                          {row.kategori}
                        </p>
                      ) : null}
                      {row.tanggalKedaluwarsa ? (
                        <p
                          className={cn(
                            "mt-1 flex items-center gap-1 text-[11px]",
                            expirySoon
                              ? "font-semibold text-warning"
                              : "text-secondary dark:text-slate-400",
                          )}
                        >
                          <CalendarClock
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          ED {row.tanggalKedaluwarsa.toISOString().slice(0, 10)}
                          {expirySoon ? " (≤30 hari)" : ""}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-lg leading-none font-bold tabular-nums text-foreground">
                        {row.stock}
                        <span className="ml-1 text-xs font-medium text-secondary dark:text-slate-400">
                          {row.satuan}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] tabular-nums text-secondary dark:text-slate-400">
                        min {row.stokMinimum}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <StockStatus
                      stock={row.stock}
                      stokMinimum={row.stokMinimum}
                    />
                    <Link
                      href={`/pelacakan?q=${encodeURIComponent(row.kode)}`}
                      className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-accent hover:underline"
                    >
                      Riwayat mutasi
                      <ArrowRight
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>

                  <StockRowActions
                    {...actionProps}
                    row={row}
                    className={cn(
                      "mt-2 grid gap-2 [&>button]:w-full [&>button]:justify-center [&>button]:gap-1.5 [&>button]:px-2 [&>button]:text-xs [&>button]:whitespace-nowrap sm:[&>button]:text-sm",
                      user.isKoordinator
                        ? "grid-cols-1 min-[360px]:grid-cols-2"
                        : "grid-cols-1",
                    )}
                  />
                </article>
              );
            })}
          </div>

          {/* Desktop lebar: tabel padat. */}
          <div className="hidden xl:block">
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead>Barang</TableHead>
                  <TableHead className="w-32">Kategori</TableHead>
                  <TableHead className="w-28 text-right">
                    Stok di Kapal
                  </TableHead>
                  <TableHead className="w-48 text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((row) => (
                  <TableRow key={row.itemId}>
                    <TableCell className="align-top">
                      <div className="flex items-start gap-3">
                        <ProductImage
                          fotoUrl={row.fotoUrl}
                          alt={row.nama}
                          kode={row.kode}
                          className="h-14 w-14 shrink-0 rounded-lg"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold break-words text-foreground">
                            {row.nama}
                          </p>
                          <p className="mt-0.5 font-mono text-xs break-words text-secondary dark:text-slate-400">
                            {row.kode}
                            {row.kodeImpa ? ` · IMPA ${row.kodeImpa}` : ""}
                            {row.partNumber
                              ? ` · PN ${row.partNumber}`
                              : ""}
                          </p>
                          {row.tanggalKedaluwarsa ? (
                            <p className="text-xs text-secondary dark:text-slate-400">
                              Kedaluwarsa:{" "}
                              {row.tanggalKedaluwarsa
                                .toISOString()
                                .slice(0, 10)}
                              {row.tanggalKedaluwarsa <=
                              expiryHorizon(30) ? (
                                <span className="font-semibold text-warning">
                                  {" "}
                                  (≤30 hari)
                                </span>
                              ) : null}
                            </p>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <Link
                              href={`/pelacakan?q=${encodeURIComponent(row.kode)}`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              Riwayat mutasi →
                            </Link>
                            <StockRowActions
                              {...actionProps}
                              row={row}
                              className="flex flex-wrap items-center gap-2"
                            />
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top text-xs text-secondary dark:text-slate-400">
                      {row.kategori ?? "—"}
                    </TableCell>
                    <TableCell className="text-right align-top whitespace-nowrap">
                      <span className="font-bold tabular-nums text-foreground">
                        {row.stock} {row.satuan}
                      </span>
                      <span className="block text-xs tabular-nums text-secondary dark:text-slate-400">
                        min {row.stokMinimum}
                      </span>
                    </TableCell>
                    <TableCell className="text-right align-top">
                      <StockStatus
                        stock={row.stock}
                        stokMinimum={row.stokMinimum}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </main>
  );
}

function StockStatus({
  stock,
  stokMinimum,
}: {
  stock: number;
  stokMinimum: number;
}) {
  if (stock === 0) {
    return <Badge variant="danger">Habis — pesan ulang</Badge>;
  }
  if (stock < stokMinimum) {
    return <StockStatusBadge stock={stock} stokMinimum={stokMinimum} />;
  }
  return <Badge variant="success">Stok cukup</Badge>;
}

function StockRowActions({
  userId,
  kapalId,
  isKoordinator,
  row,
  destinations,
  className,
}: {
  userId: string;
  kapalId: string | null;
  isKoordinator: boolean;
  row: KapalStockRow;
  destinations: Destination[];
  className?: string;
}) {
  return (
    <div className={className}>
      <VesselConsumeForm
        userId={userId}
        item={{
          id: row.itemId,
          kode: row.kode,
          nama: row.nama,
          satuan: row.satuan,
          fotoUrl: row.fotoUrl,
          stock: row.stock,
        }}
      />
      {isKoordinator ? (
        <StockTransferForm
          userId={userId}
          sourceKapalId={kapalId ?? ""}
          destinations={destinations}
          item={{
            id: row.itemId,
            kode: row.kode,
            nama: row.nama,
            satuan: row.satuan,
            stock: row.stock,
          }}
        />
      ) : null}
    </div>
  );
}
