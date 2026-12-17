import { Suspense } from "react";
import Link from "next/link";
import { Boxes, Plus } from "lucide-react";
import { requireRole } from "@/lib/auth/dal";
import { expiryHorizon, getKapalStockList } from "@/lib/stock";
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

type PageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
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
  const user = await requireRole("PEMINTA");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";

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

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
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
        <Link
          href={user.isKoordinator ? "/permintaan/tambah" : "/usulan/tambah"}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {user.isKoordinator ? "Order ke Gudang" : "Buat Usulan"}
        </Link>
      </div>

      <form method="get" action="/stok-kapal" className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor="q" className="mb-1 block text-sm font-medium text-foreground">
            Cari di stok kapal
          </label>
          <input
            id="q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder="Nama, kode, IMPA, atau part number…"
            className="min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          />
        </div>
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          Cari
        </button>
      </form>

      {user.isKoordinator ? (
        <VesselInitialStockForm userId={user.id} items={initialStockItems} />
      ) : null}

      {visible.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Boxes}
              title="Belum ada stok di kapal ini"
              description="Order barang dari katalog Gudang Pusat — setelah diterima di kapal, saldonya otomatis muncul di sini."
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Barang</TableHead>
              <TableHead className="hidden md:table-cell">Kategori</TableHead>
              <TableHead className="text-right">Stok di Kapal</TableHead>
              <TableHead className="text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => {
              const below = row.stock < row.stokMinimum;
              return (
                <TableRow key={row.itemId}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <ProductImage
                        fotoUrl={row.fotoUrl}
                        alt={row.nama}
                        kode={row.kode}
                        className="h-14 w-14 shrink-0 rounded-lg"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {row.nama}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-secondary dark:text-slate-400">
                          {row.kode}
                          {row.kodeImpa ? ` · IMPA ${row.kodeImpa}` : ""}
                          {row.partNumber ? ` · PN ${row.partNumber}` : ""}
                        </p>
                        {row.tanggalKedaluwarsa ? (
                          <p className="text-xs text-secondary dark:text-slate-400">
                            Kedaluwarsa:{" "}
                            {row.tanggalKedaluwarsa.toISOString().slice(0, 10)}
                            {row.tanggalKedaluwarsa <= expiryHorizon(30) ? (
                              <span className="font-semibold text-warning">
                                {" "}
                                (≤30 hari)
                              </span>
                            ) : null}
                          </p>
                        ) : null}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <Link
                            href={`/pelacakan?q=${encodeURIComponent(row.kode)}`}
                            className="text-xs font-medium text-accent hover:underline"
                          >
                            Riwayat mutasi →
                          </Link>
                          <VesselConsumeForm
                            userId={user.id}
                            item={{
                              id: row.itemId,
                              kode: row.kode,
                              nama: row.nama,
                              satuan: row.satuan,
                              fotoUrl: row.fotoUrl,
                              stock: row.stock,
                            }}
                          />
                          {user.isKoordinator ? (
                            <StockTransferForm
                              userId={user.id}
                              sourceKapalId={user.kapalId ?? ""}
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
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-xs text-secondary md:table-cell dark:text-slate-400">
                    {row.kategori ?? "—"}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <span className="font-bold tabular-nums text-foreground">
                      {row.stock} {row.satuan}
                    </span>
                    <span className="block text-xs tabular-nums text-secondary dark:text-slate-400">
                      min {row.stokMinimum}
                    </span>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {row.stock === 0 ? (
                      <Badge variant="danger">Habis — pesan ulang</Badge>
                    ) : below ? (
                      <StockStatusBadge
                        stock={row.stock}
                        stokMinimum={row.stokMinimum}
                      />
                    ) : (
                      <Badge variant="success">Stok cukup</Badge>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
