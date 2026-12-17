import { Suspense } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";

export default function PermintaanPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat permintaan…
        </main>
      }
    >
      <PermintaanContent />
    </Suspense>
  );
}

async function PermintaanContent() {
  const user = await requireRole("PEMOHON");

  // Akun PEMOHON tanpa kapal (tidak seharusnya terjadi — ditegakkan di
  // USER_CREATE) tidak mengquery order sama sekali; jangan pakai filter
  // id mustahil karena Prisma menolak nilai UUID tidak valid.
  const requests = user.kapalId
    ? await db.goodsRequest.findMany({
        where: {
          // Level kapal: seluruh akun PEMOHON satu kapal melihat riwayat
          // order kapalnya bersama (Model B).
          kapalId: user.kapalId,
        },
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
          items: { select: { jumlahDiminta: true } },
        },
      })
    : [];

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Order Kapal Saya
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            Semua order kapal ini ke Gudang Pusat beserta status pengiriman
            dan penerimaan.
          </p>
        </div>
        {user.isKoordinator ? (
          <Link
            href="/permintaan/tambah"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Order Barang
          </Link>
        ) : (
          <Link
            href="/usulan/tambah"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Usulan
          </Link>
        )}
      </div>

      {requests.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardList}
              title="Belum ada order"
              description="Buat order pertama kapal ini ke Gudang Pusat dari katalog barang."
              action={
                <Link
                  href={
                    user.isKoordinator ? "/permintaan/tambah" : "/usulan/tambah"
                  }
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {user.isKoordinator ? "Order Barang" : "Buat Usulan"}
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nomor & Keperluan</TableHead>
              <TableHead className="hidden md:table-cell">Item</TableHead>
              <TableHead className="hidden sm:table-cell">Tanggal</TableHead>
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
                    <Link
                      href={`/permintaan/${request.id}`}
                      className="inline-flex min-h-11 items-center font-mono text-sm font-semibold break-all text-foreground hover:text-accent hover:underline"
                    >
                      {request.nomor}
                    </Link>
                    <p className="mt-0.5 text-sm break-words text-foreground">
                      {request.keperluan}
                    </p>
                    {request.namaMesin ? (
                      <p className="text-xs text-secondary dark:text-slate-400">
                        Mesin/aset: {request.namaMesin}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm text-secondary md:table-cell dark:text-slate-400">
                    {request.items.length} jenis · {totalQty} unit
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs tabular-nums text-secondary sm:table-cell dark:text-slate-400">
                    {request.createdAt.toISOString().slice(0, 10)}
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
