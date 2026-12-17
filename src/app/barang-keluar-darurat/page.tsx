import { Suspense } from "react";
import Link from "next/link";
import { Plus, TriangleAlert } from "lucide-react";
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
  searchParams: Promise<{ sukses?: string | string[] }>;
};

export default function BarangKeluarDaruratPage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat catatan darurat…
        </main>
      }
    >
      <BarangKeluarDaruratContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function BarangKeluarDaruratContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  const { sukses } = await searchParams;

  const records = await db.goodsRequest.findMany({
    where: {
      isEmergency: true,
      pemohonId: user.id,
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
      items: {
        select: {
          jumlahDikeluarkan: true,
          item: { select: { kode: true, nama: true, satuan: true } },
        },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Barang Keluar Darurat
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Khusus kebutuhan mendesak: stok langsung terpotong dan muncul di
            daftar Perlu Ditinjau approver/admin.
          </p>
        </div>
        <Link
          href="/barang-keluar-darurat/tambah"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-danger px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Catat Darurat
        </Link>
      </div>

      {sukses === "darurat-dibuat" ? (
        <Alert variant="success">
          Barang keluar darurat berhasil dicatat dan stok sudah berkurang.
          Catatan ini menunggu ditinjau approver/admin.
        </Alert>
      ) : null}

      {records.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={TriangleAlert}
              title="Belum ada barang keluar darurat"
              description="Pengeluaran mendesak di luar permintaan normal akan tercatat di sini."
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nomor &amp; Barang</TableHead>
              <TableHead className="hidden md:table-cell">Alasan &amp; Pemakai</TableHead>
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
                    <span className="font-mono text-sm font-semibold text-foreground">
                      {record.nomor}
                    </span>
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
                    Dipakai: {record.dipakaiOleh ?? "—"}
                  </p>
                </TableCell>
                <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                  <p className="break-words text-foreground">{record.alasanDarurat ?? "—"}</p>
                  <p className="text-xs">Dipakai: {record.dipakaiOleh ?? "—"}</p>
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-xs tabular-nums text-secondary sm:table-cell dark:text-slate-400">
                  {record.createdAt.toISOString().slice(0, 10)}
                </TableCell>
                <TableCell className="text-right align-top">
                  {record.ditinjauPada ? (
                    <>
                      <Badge variant="success">Ditinjau</Badge>
                      {record.ditinjauOleh?.nama ? (
                        <span className="mt-0.5 block max-w-32 truncate text-xs text-secondary dark:text-slate-400">
                          {record.ditinjauOleh.nama}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <Badge variant="warning">Belum ditinjau</Badge>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </main>
  );
}
