import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { clientUuidSchema } from "@/lib/validators";
import { ArrowLeft } from "lucide-react";
import Badge from "@/components/ui/Badge";
import Alert from "@/components/ui/Alert";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import ProposalActions from "@/components/ProposalActions";

type PageProps = { params: Promise<{ id: string }> };

export default function DetailUsulanPage(props: PageProps) {
  return (
    <Suspense
      fallback={<main className="px-6 py-10 text-center">Memuat…</main>}
    >
      <DetailUsulanContent {...props} />
    </Suspense>
  );
}

async function DetailUsulanContent(props: PageProps) {
  const user = await requireRole("PEMOHON");
  const { id } = await props.params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success || !user.kapalId) {
    redirect("/usulan");
  }
  const proposal = await db.shipProposal.findUnique({
    where: { id: parsedId.data },
    select: {
      id: true,
      kapalId: true,
      pengusulId: true,
      pengusul: { select: { nama: true, username: true, departemen: true } },
      keperluan: true,
      namaMesin: true,
      status: true,
      mendesak: true,
      catatanKoordinator: true,
      finalRequestId: true,
      finalRequest: { select: { nomor: true, status: true } },
      createdAt: true,
      items: {
        select: {
          id: true,
          itemId: true,
          namaBebas: true,
          ukuranBebas: true,
          satuanBebas: true,
          jumlah: true,
          catatan: true,
          item: { select: { kode: true, nama: true, satuan: true } },
        },
      },
    },
  });
  if (
    !proposal ||
    proposal.kapalId !== user.kapalId ||
    !(user.isKoordinator || proposal.pengusulId === user.id)
  ) {
    redirect("/usulan");
  }

  const catalogIds = proposal.items
    .map((row) => row.itemId)
    .filter((value): value is string => Boolean(value));
  const shipStocks = await getStockMap(catalogIds, proposal.kapalId);

  const lineLabel = (row: (typeof proposal.items)[number]) =>
    row.item
      ? `${row.item.nama} (${row.item.kode})`
      : `${row.namaBebas ?? "Barang bebas"}${row.ukuranBebas ? ` · ${row.ukuranBebas}` : ""} (belum di katalog)`;

  const waiting = proposal.status === "MENUNGGU_KOORDINATOR";

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/usulan"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {user.isKoordinator ? "Usulan Masuk" : "Usulan Saya"}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Detail Usulan
          </h1>
          {proposal.mendesak ? <Badge variant="danger">Mendesak</Badge> : null}
        </div>
        <p className="mt-1 text-sm break-words text-secondary dark:text-slate-400">
          Pengusul: <strong className="text-foreground">{proposal.pengusul.nama}</strong>{" "}
          ({proposal.pengusul.username})
          {proposal.pengusul.departemen
            ? ` · ${proposal.pengusul.departemen}`
            : ""}{" "}
          · {proposal.createdAt.toISOString().slice(0, 16).replace("T", " ")}
          {proposal.namaMesin ? ` · Mesin: ${proposal.namaMesin}` : ""}
        </p>
        <p className="mt-1 text-sm break-words text-foreground">
          Keperluan: {proposal.keperluan}
        </p>
      </div>

      {proposal.status === "DIFINALKAN" && proposal.finalRequest ? (
        <Alert variant="success">
          Usulan ini sudah difinalkan menjadi order{" "}
          <Link
            href={`/permintaan/${proposal.finalRequestId}`}
            className="font-semibold underline"
          >
            {proposal.finalRequest.nomor}
          </Link>
          .
        </Alert>
      ) : null}
      {proposal.status === "DITOLAK" ? (
        <Alert variant="warning">
          Usulan ditolak koordinator.
          {proposal.catatanKoordinator
            ? ` Catatan: ${proposal.catatanKoordinator}`
            : ""}
        </Alert>
      ) : null}
      {proposal.status === "DITARIK" ? (
        <Alert variant="info">Usulan ini ditarik kembali oleh pengusul.</Alert>
      ) : null}
      {waiting ? (
        <Alert variant="info">
          Menunggu diperiksa koordinator kapal. Koordinator dapat mengubah
          jumlah atau menolak dengan catatan.
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="border-b border-border p-5">
          <CardTitle className="text-base">Barang yang Diusulkan</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y divide-border">
            {proposal.items.map((row) => (
              <li key={row.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium break-words text-foreground">
                    {lineLabel(row)}
                  </p>
                  <p className="text-xs break-words text-secondary">
                    {row.item
                      ? `Stok di kapal ini: ${shipStocks.get(row.itemId ?? "") ?? 0} ${row.item.satuan}`
                      : "Baris bebas — akan dibuatkan master oleh Gudang Pusat bila difinalkan"}
                    {row.catatan ? ` · ${row.catatan}` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                  ×{row.jumlah} {row.item?.satuan ?? row.satuanBebas ?? ""}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {waiting ? (
        <ProposalActions
          userId={user.id}
          proposalId={proposal.id}
          canFinalize={user.isKoordinator}
          canWithdraw={proposal.pengusulId === user.id}
          lines={proposal.items.map((row) => ({
            id: row.id,
            label: lineLabel(row),
            jumlah: row.jumlah,
          }))}
        />
      ) : null}
    </main>
  );
}
