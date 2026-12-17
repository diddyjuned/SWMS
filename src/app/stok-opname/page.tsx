import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ListChecks, Plus } from "lucide-react";
import type { Prisma, StocktakeStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/dal";
import Alert from "@/components/ui/Alert";
import Badge, { type BadgeVariant } from "@/components/ui/Badge";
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

const STATUS_VARIANTS: Record<StocktakeStatus, BadgeVariant> = {
  DRAFT: "secondary",
  COUNTING: "info",
  SUBMITTED: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  POSTED: "primary",
  CANCELLED: "secondary",
};

export default function StokOpnamePage(props: PageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat sesi stok opname…
        </main>
      }
    >
      <StokOpnameContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function StokOpnameContent({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  const { error } = await searchParams;

  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};
  const where: Prisma.StocktakeSessionWhereInput =
    user.role === "GUDANG" || user.role === "PEMOHON"
      ? { createdBy: user.id, ...kapalScope }
      : user.role === "APPROVER"
        ? {
            status: { in: ["SUBMITTED", "APPROVED", "REJECTED", "POSTED"] },
            ...kapalScope,
          }
        : { ...kapalScope };

  const sessions = await db.stocktakeSession.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      status: true,
      createdAt: true,
      kapal: { select: { kode: true } },
      location: { select: { kode: true, nama: true } },
      creator: { select: { nama: true, username: true } },
      items: {
        select: { countedQty: true, difference: true, needsRecount: true },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Stok Opname
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Hitung fisik barang di rak dan rekonsiliasi dengan saldo ledger sistem.
          </p>
        </div>
        {user.role === "GUDANG" ||
        (user.role === "PEMOHON" && user.isKoordinator) ? (
          <Link
            href="/stok-opname/tambah"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Sesi Opname
          </Link>
        ) : null}
      </div>

      {error === "tidak-ditemukan" ? (
        <Alert variant="error">
          Sesi stok opname tidak ditemukan atau tidak dapat diakses akun ini.
        </Alert>
      ) : null}

      {sessions.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ListChecks}
              title="Belum ada sesi stok opname"
              description={
                user.role === "GUDANG" || user.role === "PEMOHON"
                  ? "Buat sesi baru untuk mulai menghitung barang fisik (rak pusat / seluruh stok kapal)."
                  : "Belum ada sesi yang menunggu atau sudah diputuskan."
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <span className="sm:hidden">Sesi &amp; Lokasi</span>
                <span className="hidden sm:inline">Nomor Sesi &amp; Lokasi</span>
              </TableHead>
              <TableHead className="hidden md:table-cell">Pelaksana</TableHead>
              <TableHead className="hidden sm:table-cell">Progres</TableHead>
              <TableHead className="text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((session) => {
              const countedCount = session.items.filter(
                (item) => item.countedQty !== null,
              ).length;
              const recountCount = session.items.filter(
                (item) => item.needsRecount,
              ).length;
              return (
                <TableRow key={session.id}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/stok-opname/${session.id}`}
                        className="font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                      >
                        {session.nomor}
                      </Link>
                      {!user.kapalId ? (
                        <Badge variant="outline">{session.kapal.kode}</Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-sm break-words text-secondary dark:text-slate-400">
                      {session.location
                        ? `${session.location.kode} (${session.location.nama})`
                        : "Seluruh lokasi"}
                    </p>
                    <p className="mt-0.5 text-xs text-secondary md:hidden dark:text-slate-400">
                      <span className="sm:hidden">
                        {countedCount}/{session.items.length} barang ·{" "}
                      </span>
                      {session.creator.nama} ·{" "}
                      {session.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </TableCell>
                  <TableCell className="hidden text-sm text-secondary md:table-cell dark:text-slate-400">
                    <span className="font-medium text-foreground">
                      {session.creator.nama}
                    </span>
                    <span className="block text-xs">
                      {session.createdAt.toISOString().slice(0, 10)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm tabular-nums text-secondary sm:table-cell dark:text-slate-400">
                    {countedCount} / {session.items.length} barang
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1">
                      <Badge variant={STATUS_VARIANTS[session.status]}>
                        {session.status}
                      </Badge>
                      {recountCount > 0 ? (
                        <Badge variant="purple">
                          {recountCount} hitung ulang
                        </Badge>
                      ) : null}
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
