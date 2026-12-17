import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { ClipboardList, Plus } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Card, { CardContent } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";

const STATUS_LABELS: Record<string, string> = {
  MENUNGGU_KOORDINATOR: "Menunggu Koordinator",
  DIFINALKAN: "Sudah Jadi Order",
  DITOLAK: "Ditolak Koordinator",
  DITARIK: "Ditarik",
};

const STATUS_VARIANTS: Record<
  string,
  "warning" | "success" | "danger" | "outline"
> = {
  MENUNGGU_KOORDINATOR: "warning",
  DIFINALKAN: "success",
  DITOLAK: "danger",
  DITARIK: "outline",
};

export default function UsulanPage() {
  return (
    <Suspense
      fallback={<main className="px-6 py-10 text-center">Memuat…</main>}
    >
      <UsulanContent />
    </Suspense>
  );
}

async function UsulanContent() {
  const user = await requireRole("PEMOHON");
  const proposals =
    user.kapalId === null
      ? []
      : await db.shipProposal.findMany({
          where: {
            kapalId: user.kapalId,
            ...(user.isKoordinator ? {} : { pengusulId: user.id }),
          },
          orderBy: [{ mendesak: "desc" }, { createdAt: "desc" }],
          take: 200,
          select: {
            id: true,
            keperluan: true,
            namaMesin: true,
            status: true,
            mendesak: true,
            createdAt: true,
            pengusul: { select: { nama: true } },
            finalRequest: { select: { nomor: true } },
            items: {
              select: {
                jumlah: true,
                namaBebas: true,
                ukuranBebas: true,
                item: { select: { nama: true, satuan: true } },
              },
            },
          },
        });

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {user.isKoordinator ? "Usulan Masuk dari Kru" : "Usulan Saya"}
          </h1>
          <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
            {user.isKoordinator
              ? "Usulan kebutuhan dari kru kapal. Periksa stok kapal, ubah jumlah bila perlu, lalu finalkan menjadi order resmi."
              : "Kebutuhan yang Anda kirim ke koordinator kapal. Koordinator akan memeriksa dan memfinalkannya menjadi order ke Gudang Pusat."}
          </p>
        </div>
        {user.isKoordinator ? null : (
          <Link
            href="/usulan/tambah"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Buat Usulan
          </Link>
        )}
      </div>

      {proposals.length === 0 ? (
        <Card>
          <CardContent className="p-6">
            <EmptyState
              icon={ClipboardList}
              title="Belum ada usulan"
              description="Pilih barang dari katalog atau tambahkan barang bebas, lalu kirim sebagai usulan ke koordinator kapal."
            />
          </CardContent>
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {proposals.map((proposal) => (
            <li key={proposal.id}>
              <Link
                href={`/usulan/${proposal.id}`}
                className="block rounded-xl border border-border bg-surface p-4 shadow-card transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 text-sm font-semibold break-words text-foreground">
                    {proposal.keperluan}
                  </span>
                  <Badge variant={STATUS_VARIANTS[proposal.status] ?? "outline"}>
                    {STATUS_LABELS[proposal.status] ?? proposal.status}
                    {proposal.finalRequest
                      ? ` · ${proposal.finalRequest.nomor}`
                      : ""}
                  </Badge>
                  {proposal.mendesak ? (
                    <Badge variant="danger">Mendesak</Badge>
                  ) : null}
                </div>
                <p className="mt-1 line-clamp-3 text-sm break-words text-secondary dark:text-slate-400">
                  {proposal.items
                    .map((row) =>
                      row.item
                        ? `${row.item.nama} x${row.jumlah} ${row.item.satuan}`
                        : `${row.namaBebas ?? "Barang bebas"}${row.ukuranBebas ? ` ${row.ukuranBebas}` : ""} x${row.jumlah}`,
                    )
                    .join(", ")}
                </p>
                <p className="mt-1 text-xs text-secondary dark:text-slate-500">
                  {proposal.pengusul.nama} ·{" "}
                  {proposal.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                  {proposal.namaMesin ? ` · ${proposal.namaMesin}` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
