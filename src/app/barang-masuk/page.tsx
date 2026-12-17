import { Suspense } from "react";
import Link from "next/link";
import { Image as ImageIcon, PackagePlus, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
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

export default function BarangMasukPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat riwayat barang masuk…
        </main>
      }
    >
      <BarangMasukContent />
    </Suspense>
  );
}

async function BarangMasukContent() {
  await requireRole("GUDANG");

  const pusat = await getPusatKapal(db);
  const receipts = await db.goodsReceipt.findMany({
    where: { kapalId: pusat.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomorSurat: true,
      tanggal: true,
      pengirim: true,
      fotoUrl: true,
      createdAt: true,
      creator: { select: { nama: true, username: true } },
      items: { select: { jumlah: true } },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Riwayat Barang Masuk
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Catatan penerimaan barang dari surat pengantar beserta bukti foto.
          </p>
        </div>
        <Link
          href="/barang-masuk/tambah"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Input Barang Masuk
        </Link>
      </div>

      {receipts.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={PackagePlus}
              title="Belum ada barang masuk"
              description="Catat surat pengantar barang pertama untuk menambah stok ke ledger gudang."
              action={
                <Link
                  href="/barang-masuk/tambah"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Input Barang Masuk
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <span className="sm:hidden">Surat</span>
                <span className="hidden sm:inline">Nomor Surat &amp; Pengirim</span>
              </TableHead>
              <TableHead className="hidden sm:table-cell">Tanggal</TableHead>
              <TableHead className="hidden md:table-cell">Dicatat Oleh</TableHead>
              <TableHead className="text-right">Jumlah</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receipts.map((receipt) => {
              const totalQty = receipt.items.reduce(
                (total, item) => total + item.jumlah,
                0,
              );
              return (
                <TableRow key={receipt.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/barang-masuk/${receipt.id}`}
                        className="font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                      >
                        {receipt.nomorSurat}
                      </Link>
                      {receipt.fotoUrl ? (
                        <Badge variant="info">
                          <ImageIcon className="h-3 w-3" aria-hidden="true" />
                          Foto
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm break-words text-secondary dark:text-slate-400">
                      Pengirim: {receipt.pengirim}
                    </p>
                    <p className="mt-0.5 text-xs text-secondary sm:hidden dark:text-slate-400">
                      {receipt.tanggal.toISOString().slice(0, 10)} ·{" "}
                      {receipt.creator.nama}
                    </p>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs tabular-nums text-secondary sm:table-cell dark:text-slate-400">
                    {receipt.tanggal.toISOString().slice(0, 10)}
                  </TableCell>
                  <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                    {receipt.creator.nama}
                  </TableCell>
                  <TableCell className="text-right">
                    <span className="font-semibold whitespace-nowrap tabular-nums text-foreground">
                      {receipt.items.length} jenis
                    </span>
                    <span className="block text-xs whitespace-nowrap tabular-nums text-secondary dark:text-slate-400">
                      total {totalQty} unit
                    </span>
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
