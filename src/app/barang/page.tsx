import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { calculateStock, type StockMovementLike } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import ProductImage from "@/components/business/ProductImage";
import { Plus, Package } from "lucide-react";
import ItemSearch from "@/components/business/ItemSearch";
import ItemLocation from "@/components/business/ItemLocation";
import StockStatusBadge from "@/components/business/StockStatusBadge";
import Alert from "@/components/ui/Alert";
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
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <BarangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function BarangContent({ searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");
  const params = await searchParams;

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const lokasi =
    typeof params.lokasi === "string" ? params.lokasi.trim() : "";
  const pusat = await getPusatKapal(db);

  const locations = await db.location.findMany({
    where: { kapalId: pusat.id },
    orderBy: { kode: "asc" },
    select: { id: true, kode: true, nama: true },
  });

  const where: Prisma.ItemWhereInput = { kapalId: pusat.id };
  if (q) {
    where.OR = [
      { nama: { contains: q, mode: "insensitive" } },
      { kode: { contains: q, mode: "insensitive" } },
      { spesifikasi: { contains: q, mode: "insensitive" } },
      { kodeImpa: { contains: q, mode: "insensitive" } },
      { partNumber: { contains: q, mode: "insensitive" } },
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
      kodeImpa: true,
      partNumber: true,
      fotoUrl: true,
      departemen: true,
      tanggalKedaluwarsa: true,
      stokMinimum: true,
      aktif: true,
      location: { select: { kode: true, nama: true } },
      kapal: { select: { kode: true, nama: true } },
    },
  });

  const grouped = items.length
    ? await db.stockMovement.groupBy({
        by: ["itemId", "tipe"],
        where: {
          itemId: { in: items.map((item) => item.id) },
          kapalId: pusat.id,
        },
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
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Inventaris Barang
          </h1>
          <p className="mt-0.5 text-sm break-words text-secondary dark:text-slate-400">
            Menampilkan {items.length} barang
            {q ? (
              <>
                {" "}untuk pencarian “<strong>{q}</strong>”
              </>
            ) : null}
            .
          </p>
        </div>
        <Link
          href="/barang/tambah"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Tambah Barang
        </Link>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <Card>
        <CardContent className="p-4">
          <ItemSearch
            action="/barang"
            query={q}
            locationId={lokasi}
            locations={locations}
            resetHref="/barang"
          />
        </CardContent>
      </Card>

      {items.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={Package}
              title="Tidak ada barang yang cocok"
              description="Coba ubah kata kunci pencarian atau pilih filter rak Gudang Pusat lain."
            />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile: kartu daftar barang tanpa scroll horizontal */}
          <ul className="flex flex-col gap-3 md:hidden">
            {items.map((item) => {
              const stock = calculateStock(movementsByItem.get(item.id) ?? []);
              const belowMinimum = stock < item.stokMinimum;
              return (
                <li
                  key={item.id}
                  className="rounded-xl border border-border bg-surface p-3.5 shadow-card"
                >
                  <div className="flex items-start gap-3">
                    <ProductImage
                      fotoUrl={item.fotoUrl}
                      alt={item.nama}
                      kode={item.kode}
                      className="h-14 w-14 shrink-0 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/barang/${item.id}`}
                          className="-my-1 inline-flex min-h-11 items-center text-sm font-semibold break-words text-foreground hover:text-accent hover:underline"
                        >
                          {item.nama}
                        </Link>
                        {!user.kapalId ? (
                          <Badge variant="outline">{item.kapal.kode}</Badge>
                        ) : null}
                        {!item.aktif ? (
                          <Badge variant="secondary">Nonaktif</Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 text-xs break-words text-secondary dark:text-slate-400">
                        <span className="font-mono">{item.kode}</span>
                        {item.kodeImpa ? ` · IMPA ${item.kodeImpa}` : ""}
                        {item.partNumber ? ` · PN ${item.partNumber}` : ""}
                        {item.spesifikasi ? ` · ${item.spesifikasi}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs break-words text-secondary dark:text-slate-400">
                        Departemen: {item.departemen}
                        {item.tanggalKedaluwarsa
                          ? ` · Kedaluwarsa ${item.tanggalKedaluwarsa.toISOString().slice(0, 10)}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                    <ItemLocation location={item.location} />
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-sm font-bold tabular-nums whitespace-nowrap text-foreground">
                        {stock} {item.satuan}
                      </span>
                      {belowMinimum ? (
                        <StockStatusBadge
                          stock={stock}
                          stokMinimum={item.stokMinimum}
                        />
                      ) : (
                        <Badge variant="success">Stok cukup</Badge>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Tablet/desktop: tabel */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Barang</TableHead>
                  <TableHead>Rak Gudang Pusat</TableHead>
                  <TableHead className="hidden lg:table-cell">Kategori</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const stock = calculateStock(
                    movementsByItem.get(item.id) ?? [],
                  );
                  const belowMinimum = stock < item.stokMinimum;
                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <ProductImage
                            fotoUrl={item.fotoUrl}
                            alt={item.nama}
                            kode={item.kode}
                            className="h-12 w-12 shrink-0 rounded-lg"
                          />
                          <Link
                            href={`/barang/${item.id}`}
                            className="font-semibold break-words text-foreground hover:text-accent hover:underline"
                          >
                            {item.nama}
                          </Link>
                          {!user.kapalId ? (
                            <Badge variant="outline">{item.kapal.kode}</Badge>
                          ) : null}
                          {!item.aktif ? (
                            <Badge variant="secondary">Nonaktif</Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 text-xs break-words text-secondary dark:text-slate-400">
                          <span className="font-mono">{item.kode}</span>
                          {item.kodeImpa ? ` · IMPA ${item.kodeImpa}` : ""}
                          {item.partNumber ? ` · PN ${item.partNumber}` : ""}
                          {item.spesifikasi ? ` · ${item.spesifikasi}` : ""}
                        </p>
                        <p className="mt-0.5 text-xs text-secondary dark:text-slate-400">
                          Departemen: {item.departemen}
                          {item.tanggalKedaluwarsa
                            ? ` · Kedaluwarsa ${item.tanggalKedaluwarsa.toISOString().slice(0, 10)}`
                            : ""}
                        </p>
                      </TableCell>
                      <TableCell>
                        <ItemLocation location={item.location} />
                      </TableCell>
                      <TableCell className="hidden text-xs text-secondary lg:table-cell dark:text-slate-400">
                        {item.kategori ?? "—"}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <span className="font-bold tabular-nums text-foreground">
                          {stock} {item.satuan}
                        </span>
                        <span className="block text-xs tabular-nums text-secondary dark:text-slate-400">
                          min {item.stokMinimum}
                        </span>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {belowMinimum ? (
                          <StockStatusBadge
                            stock={stock}
                            stokMinimum={item.stokMinimum}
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
          </div>
        </>
      )}
    </main>
  );
}
