import { Suspense } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";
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

  const requests = await db.goodsRequest.findMany({
    where: user.kapalId ? { kapalId: user.kapalId } : {},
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
      createdAt: true,
      peminta: { select: { nama: true, username: true } },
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
          Permintaan Masuk
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Cek ketersediaan stok, keluarkan langsung stok rutin, atau tandai
          Perlu Pengadaan.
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
              <TableHead className="hidden md:table-cell">Peminta</TableHead>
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
                    <Link
                      href={`/permintaan-gudang/${request.id}`}
                      className="font-mono text-sm font-semibold text-foreground hover:text-accent hover:underline"
                    >
                      {request.nomor}
                    </Link>
                    <p className="mt-0.5 text-sm text-foreground">
                      {request.keperluan}
                    </p>
                    <p className="text-xs text-secondary dark:text-slate-400">
                      {request.createdAt.toISOString().slice(0, 10)}
                      {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
                    </p>
                  </TableCell>
                  <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                    <span className="font-medium text-foreground">
                      {request.peminta.nama}
                    </span>
                    <span className="block text-xs">
                      @{request.peminta.username}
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
