import { Suspense } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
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
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Catatan darurat tidak ditemukan.",
};

export default function PerluDitinjauPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat daftar peninjauan…
        </main>
      }
    >
      <PerluDitinjauContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PerluDitinjauContent({ searchParams }: PageProps) {
  const user = await requireRole("APPROVER", "ADMIN");
  const { error } = await searchParams;

  const records = await db.goodsRequest.findMany({
    where: {
      isEmergency: true,
      ...(user.kapalId ? { kapalId: user.kapalId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      status: true,
      isEmergency: true,
      alasanDarurat: true,
      dipakaiOleh: true,
      ditinjauPada: true,
      ditinjauOleh: { select: { nama: true, username: true } },
      createdAt: true,
      kapal: { select: { kode: true } },
      pemohon: { select: { nama: true, username: true } },
      items: {
        select: {
          jumlahDikeluarkan: true,
          item: { select: { kode: true, nama: true, satuan: true } },
        },
      },
    },
  });
  const pending = records.filter((record) => !record.ditinjauPada);

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Peninjauan Barang Keluar Darurat
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Menunggu ditinjau:{" "}
            <strong className="text-foreground">{pending.length}</strong>{" "}
            catatan dari {records.length} total.
          </p>
        </div>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      {records.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={TriangleAlert}
              title="Belum ada barang keluar darurat"
              description="Seluruh catatan pengeluaran darurat dari kapal akan muncul di sini untuk ditinjau."
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nomor &amp; Barang</TableHead>
              <TableHead className="hidden md:table-cell">Alasan &amp; Pelaksana</TableHead>
              <TableHead className="hidden sm:table-cell">Tanggal</TableHead>
              <TableHead className="text-right">
                <span className="sm:hidden">Status</span>
                <span className="hidden sm:inline">Status Tinjauan</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((record) => (
              <TableRow key={record.id}>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/perlu-ditinjau/${record.id}`}
                      className="inline-flex min-h-11 items-center font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                    >
                      {record.nomor}
                    </Link>
                    {!user.kapalId ? (
                      <Badge variant="outline">{record.kapal.kode}</Badge>
                    ) : null}
                    <RequestStatusBadge
                      status={record.status}
                      isEmergency={record.isEmergency}
                    />
                  </div>
                  <p className="mt-1 text-sm break-words text-foreground">
                    {record.items
                      .map(
                        (row) =>
                          `${row.item?.nama ?? "Barang"} (${row.item?.kode ?? "—"}) ×${row.jumlahDikeluarkan} ${row.item?.satuan ?? ""}`,
                      )
                      .join(", ")}
                  </p>
                  <p className="mt-1 text-xs text-secondary sm:hidden dark:text-slate-400">
                    {record.createdAt.toISOString().slice(0, 10)}
                  </p>
                  <p className="mt-1 text-xs break-words text-secondary md:hidden dark:text-slate-400">
                    {record.alasanDarurat ? `Alasan: ${record.alasanDarurat} · ` : ""}
                    Dicatat: {record.pemohon.nama} · Dipakai:{" "}
                    {record.dipakaiOleh ?? "—"}
                  </p>
                </TableCell>
                <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                  <p className="break-words text-foreground">{record.alasanDarurat ?? "—"}</p>
                  <p className="text-xs">
                    Dicatat: {record.pemohon.nama} · Dipakai:{" "}
                    {record.dipakaiOleh ?? "—"}
                  </p>
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-xs tabular-nums text-secondary sm:table-cell dark:text-slate-400">
                  {record.createdAt.toISOString().slice(0, 10)}
                </TableCell>
                <TableCell className="text-right align-top">
                  <Badge variant={record.ditinjauPada ? "success" : "warning"}>
                    {record.ditinjauPada ? "Sudah ditinjau" : "Belum ditinjau"}
                  </Badge>
                  {record.ditinjauPada ? (
                    <span className="mt-1 block max-w-32 truncate text-xs text-secondary dark:text-slate-400">
                      {record.ditinjauOleh?.nama ?? "—"}
                    </span>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
