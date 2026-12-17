import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { ClipboardCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";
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
    error?: string | string[];
    tampilan?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
};

export default function PersetujuanPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat antrean persetujuan…
        </main>
      }
    >
      <PersetujuanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PersetujuanContent({ searchParams }: PageProps) {
  const user = await requireRole("APPROVER");
  const { error } = await searchParams;
  const isGlobal = !user.kapalId;

  // Model B: semua order yang sudah dicek Gudang Pusat adalah urusan
  // approver kantor (global). Akun approver terikat hanya akun legacy —
  // ia dibatasi kapalnya sendiri dan tidak dapat memutuskan Perlu
  // Pengadaan (ditegakkan juga di server).
  const where: Prisma.GoodsRequestWhereInput = {
    status: "DIAJUKAN",
    gudangCheckedAt: { not: null },
    ...(user.kapalId
      ? { kapalId: user.kapalId, perluPengadaan: false }
      : {}),
  };

  const requests = await db.goodsRequest.findMany({
    where,
    orderBy: { createdAt: "asc" },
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
      catatanGudang: true,
      createdAt: true,
      kapal: { select: { kode: true, nama: true } },
      pemohon: { select: { nama: true, username: true } },
      items: { select: { jumlahDiminta: true } },
    },
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Menunggu Persetujuan
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Order kapal yang sudah dicek stoknya oleh Gudang Pusat.
          </p>
        </div>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      {requests.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardCheck}
              title="Tidak ada antrean persetujuan"
              description="Semua permintaan yang sudah diperiksa gudang telah selesai diputuskan."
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
            {requests.map((request) => {
              const totalQty = request.items.reduce(
                (total, item) => total + item.jumlahDiminta,
                0,
              );
              return (
                <TableRow key={request.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/persetujuan/${request.id}`}
                        className="inline-flex min-h-11 items-center font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                      >
                        {request.nomor}
                      </Link>
                      {isGlobal ? (
                        <Badge variant="outline">{request.kapal.kode}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm break-words text-foreground">
                      {request.keperluan}
                    </p>
                    {request.catatanGudang ? (
                      <p className="mt-1 text-xs font-medium break-words text-amber-700 dark:text-amber-300">
                        Catatan gudang: {request.catatanGudang}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                    <span className="font-medium text-foreground">
                      {request.pemohon.nama}
                    </span>
                    <span className="block text-xs">
                      {request.createdAt.toISOString().slice(0, 10)}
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
