import { Suspense } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import Badge from "@/components/ui/Badge";
import Alert from "@/components/ui/Alert";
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
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
};

export default function PermintaanGudangPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat permintaan masuk…
        </main>
      }
    >
      <PermintaanGudangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PermintaanGudangContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  const { error } = await searchParams;

  // Gudang Pusat melihat order semua kapal operasional; gudang terikat
  // lain (legacy) hanya kapalnya sendiri.
  const pusat = await getPusatKapal(db).catch(() => null);
  const where =
    user.kapalId && pusat && user.kapalId === pusat.id
      ? { kapalId: { not: pusat.id } }
      : user.kapalId
        ? { kapalId: user.kapalId }
        : {};
  const requests = await db.goodsRequest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      keperluan: true,
      namaMesin: true,
      status: true,
      isEmergency: true,
      perluPengadaan: true,
      pengadaanStatus: true,
      createdAt: true,
      kapal: { select: { kode: true, nama: true } },
      pemohon: { select: { nama: true, username: true } },
      items: { select: { jumlahDiminta: true } },
    },
  });
  const sorted = [...requests].sort((a, b) => {
    const rank = (status: string) =>
      status === "DIAJUKAN" ? 0 : status === "DISETUJUI" ? 1 : 2;
    return rank(a.status) - rank(b.status);
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Order Masuk dari Kapal
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Cek ketersediaan stok Gudang Pusat, tandai Perlu Pengadaan bila
          kurang, lalu kirim setelah disetujui kantor.
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      {sorted.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title="Belum ada permintaan masuk"
              description="Permintaan barang yang diajukan oleh kru teknik akan muncul di sini."
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nomor & Keperluan</TableHead>
              <TableHead className="hidden md:table-cell">Pemohon</TableHead>
              <TableHead className="hidden sm:table-cell">Item</TableHead>
              <TableHead className="text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((request) => {
              const totalQty = request.items.reduce(
                (total, item) => total + item.jumlahDiminta,
                0,
              );
              return (
                <TableRow key={request.id}>
                  <TableCell>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Link
                        href={`/permintaan-gudang/${request.id}`}
                        className="inline-flex min-h-11 items-center font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                      >
                        {request.nomor}
                      </Link>
                      <Badge variant="outline">{request.kapal.kode}</Badge>
                    </span>
                    <p className="mt-0.5 text-sm break-words text-foreground">
                      {request.keperluan}
                    </p>
                    <p className="text-xs text-secondary dark:text-slate-400">
                      {request.createdAt.toISOString().slice(0, 10)}
                      {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                    <span className="font-medium text-foreground">
                      {request.pemohon.nama}
                    </span>
                    <span className="block text-xs">
                      @{request.pemohon.username}
                    </span>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm text-secondary sm:table-cell dark:text-slate-400">
                    {request.items.length} jenis · {totalQty} unit
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      <RequestStatusBadge
                        status={request.status}
                        isEmergency={request.isEmergency}
                        perluPengadaan={request.perluPengadaan}
                        pengadaanStatus={request.pengadaanStatus}
                      />
                    </div>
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
