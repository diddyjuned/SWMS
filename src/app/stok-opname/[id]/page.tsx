import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { StocktakeStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { getCurrentUser } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import Badge, { type BadgeVariant } from "@/components/ui/Badge";
import Table, {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import AuditTimeline, {
  type AuditTimelineEvent,
} from "@/components/business/AuditTimeline";
import StockMovementTable from "@/components/business/StockMovementTable";
import ItemLocation from "@/components/business/ItemLocation";
import StocktakeCountForm from "@/components/StocktakeCountForm";
import StocktakeDecisionForm from "@/components/StocktakeDecisionForm";
import StocktakePostButton from "@/components/StocktakePostButton";
import StocktakeCancelButton from "@/components/StocktakeCancelButton";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sukses?: string | string[] }>;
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

const AUDIT_LABELS: Record<string, string> = {
  STOCKTAKE_CREATED: "Sesi dibuat",
  STOCKTAKE_COUNT_SAVED: "Hasil hitung disimpan",
  STOCKTAKE_SUBMITTED: "Diajukan untuk ditinjau",
  STOCKTAKE_APPROVED: "Disetujui",
  STOCKTAKE_REJECTED: "Ditolak",
  STOCKTAKE_POSTED: "Diposting ke ledger",
  STOCKTAKE_CANCELLED: "Sesi dibatalkan",
  STOCKTAKE_RECOUNT_NEEDED: "Perlu hitung ulang",
  STOCKTAKE_CONFLICT_RECOUNT: "Konflik snapshot — perlu hitung ulang",
};

function formatWaktu(date: Date): string {
  return date.toISOString().slice(0, 16).replace("T", " ");
}

function differenceBadge(difference: number | null, needsRecount: boolean) {
  if (needsRecount) {
    return <Badge variant="purple">Perlu dihitung ulang</Badge>;
  }
  if (difference === null) {
    return <Badge variant="outline">Belum dihitung</Badge>;
  }
  if (difference < 0) {
    return <Badge variant="danger">{`Kurang ${Math.abs(difference)}`}</Badge>;
  }
  if (difference > 0) {
    return <Badge variant="warning">{`Lebih ${difference}`}</Badge>;
  }
  return <Badge variant="success">Sesuai</Badge>;
}

export default function DetailStokOpnamePage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <DetailStokOpnameContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailStokOpnameContent({ params, searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/stok-opname?error=tidak-ditemukan");
  }

  const session = await db.stocktakeSession.findUnique({
    where: { id: parsedId.data },
    select: {
      id: true,
      kapalId: true,
      nomor: true,
      status: true,
      notes: true,
      reviewNotes: true,
      submittedAt: true,
      approvedAt: true,
      createdAt: true,
      location: { select: { kode: true, nama: true } },
      creator: { select: { id: true, nama: true, username: true } },
      approvedBy: { select: { nama: true, username: true } },
      items: {
        orderBy: { item: { nama: "asc" } },
        select: {
          id: true,
          itemId: true,
          systemQtySnapshot: true,
          countedQty: true,
          difference: true,
          needsRecount: true,
          countNotes: true,
          countedAt: true,
          countedBy: { select: { nama: true } },
          item: {
            select: {
              kode: true,
              nama: true,
              satuan: true,
              location: { select: { kode: true, nama: true } },
            },
          },
        },
      },
    },
  });
  if (!session || !canAccessKapal(user, session.kapalId)) {
    redirect("/stok-opname?error=tidak-ditemukan");
  }

  const isOwnerGudang =
    (user.role === "GUDANG" || user.role === "PEMOHON") &&
    session.creator.id === user.id;
  const isAdmin = user.role === "ADMIN";
  const isApprover = user.role === "APPROVER";
  const approverVisibleStatuses: StocktakeStatus[] = [
    "SUBMITTED",
    "APPROVED",
    "REJECTED",
    "POSTED",
  ];
  if (
    !isAdmin &&
    !isOwnerGudang &&
    !(isApprover && approverVisibleStatuses.includes(session.status))
  ) {
    redirect("/stok-opname?error=tidak-ditemukan");
  }

  const { sukses } = await searchParams;
  const countedCount = session.items.filter(
    (item) => item.countedQty !== null,
  ).length;
  const recountCount = session.items.filter((item) => item.needsRecount).length;

  const [auditLogs, movements] = await Promise.all([
    db.auditLog.findMany({
      where: { entityType: "STOCKTAKE", entityId: session.id },
      orderBy: { createdAt: "asc" },
      take: 100,
      select: {
        id: true,
        action: true,
        metadata: true,
        createdAt: true,
        user: { select: { nama: true } },
      },
    }),
    db.stockMovement.findMany({
      where: { refType: "STOCKTAKE", refId: session.id },
      orderBy: { waktu: "asc" },
      take: 200,
      select: {
        id: true,
        tipe: true,
        jumlah: true,
        waktu: true,
        item: { select: { kode: true, nama: true, satuan: true } },
        user: { select: { nama: true, username: true } },
      },
    }),
  ]);

  const timeline: AuditTimelineEvent[] = auditLogs
    .map((log) => {
      const label = AUDIT_LABELS[log.action];
      if (!label) return null;
      const meta =
        typeof log.metadata === "object" && log.metadata !== null
          ? (log.metadata as Record<string, unknown>)
          : {};
      const detail =
        (typeof meta.catatan === "string" && meta.catatan) ||
        (typeof meta.message === "string" && meta.message) ||
        (log.user ? `oleh ${log.user.nama}` : null);
      return {
        id: log.id,
        label,
        detail: typeof detail === "string" ? detail : null,
        waktuLabel: formatWaktu(log.createdAt),
      };
    })
    .filter((event): event is AuditTimelineEvent => event !== null);

  const canCount =
    isOwnerGudang &&
    (session.status === "DRAFT" || session.status === "COUNTING");

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div>
        <Link
          href="/stok-opname"
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-secondary hover:underline dark:text-slate-300"
        >
          ← Stok Opname
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold break-all text-slate-900 dark:text-slate-50">
            {session.nomor}
          </h1>
          <Badge variant={STATUS_VARIANTS[session.status]}>
            {session.status}
          </Badge>
          {recountCount > 0 ? (
            <Badge variant="purple">{`${recountCount} perlu hitung ulang`}</Badge>
          ) : null}
        </div>
        <p className="text-sm break-words text-secondary dark:text-slate-400">
          Dibuat {session.creator.nama} ({session.creator.username}) ·{" "}
          {formatWaktu(session.createdAt)} ·{" "}
          {session.location
            ? `${session.location.kode} (${session.location.nama})`
            : "Seluruh lokasi"}
        </p>
        {session.notes ? (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Catatan sesi: {session.notes}
          </p>
        ) : null}
        {session.submittedAt ? (
          <p className="text-sm text-secondary dark:text-slate-400">
            Diajukan {formatWaktu(session.submittedAt)}
          </p>
        ) : null}
        {session.reviewNotes ? (
          <p className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Catatan peninjau: {session.reviewNotes}
            {session.approvedBy
              ? ` — ${session.approvedBy.nama} (${session.approvedBy.username})`
              : ""}
            {session.approvedAt ? ` · ${formatWaktu(session.approvedAt)}` : ""}
          </p>
        ) : null}
      </div>

      {sukses === "diajukan" ? (
        <p role="status" className="rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-900 dark:bg-green-950 dark:text-green-100">
          Sesi berhasil diajukan untuk ditinjau.
        </p>
      ) : null}

      <p className="text-sm text-secondary dark:text-slate-300">
        Terhitung {countedCount} dari {session.items.length} barang.
      </p>

      <section aria-labelledby="ringkasan-opname" className="flex flex-col gap-3">
        <h2 id="ringkasan-opname" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Ringkasan Selisih
        </h2>
        {/* Mobile: kartu ringkasan per barang */}
        <ul className="flex flex-col gap-3 md:hidden">
          {session.items.map((item) => (
            <li
              key={item.id}
              className="rounded-xl border border-border bg-surface p-4 shadow-card"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium break-words text-foreground">
                    {item.item.nama}
                  </p>
                  <p className="font-mono text-xs text-secondary dark:text-slate-400">
                    {item.item.kode}
                  </p>
                </div>
                {differenceBadge(item.difference, item.needsRecount)}
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                <div>
                  <dt className="text-secondary dark:text-slate-400">
                    Stok sistem
                  </dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {item.systemQtySnapshot} {item.item.satuan}
                  </dd>
                </div>
                <div>
                  <dt className="text-secondary dark:text-slate-400">
                    Jumlah fisik
                  </dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {item.countedQty === null
                      ? "Belum dihitung"
                      : `${item.countedQty} ${item.item.satuan}`}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-secondary dark:text-slate-400">Lokasi</dt>
                  <dd className="text-foreground">
                    <ItemLocation location={item.item.location} prefix="" />
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-secondary dark:text-slate-400">
                    Catatan
                  </dt>
                  <dd className="break-words text-foreground">
                    {item.countNotes ??
                      (item.countedBy ? `oleh ${item.countedBy.nama}` : "-")}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>

        {/* Desktop: tabel lengkap */}
        <div className="hidden md:block">
          <Table className="table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="w-[24%]">Barang</TableHead>
                <TableHead className="w-[16%]">Lokasi</TableHead>
                <TableHead className="w-[11%]">Stok sistem</TableHead>
                <TableHead className="w-[12%]">Jumlah fisik</TableHead>
                <TableHead className="w-[15%]">Selisih</TableHead>
                <TableHead className="w-[22%]">Catatan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {session.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="break-words">
                    <span className="font-medium text-foreground">
                      {item.item.nama}
                    </span>
                    <span className="block text-xs">{item.item.kode}</span>
                  </TableCell>
                  <TableCell>
                    <ItemLocation location={item.item.location} prefix="" />
                  </TableCell>
                  <TableCell>
                    {item.systemQtySnapshot} {item.item.satuan}
                  </TableCell>
                  <TableCell>
                    {item.countedQty === null
                      ? "Belum dihitung"
                      : `${item.countedQty} ${item.item.satuan}`}
                  </TableCell>
                  <TableCell>
                    {differenceBadge(item.difference, item.needsRecount)}
                  </TableCell>
                  <TableCell className="break-words">
                    {item.countNotes ??
                      (item.countedBy
                        ? `oleh ${item.countedBy.nama}`
                        : "-")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      {canCount ? (
        <section aria-labelledby="hitung-fisik" className="flex flex-col gap-3">
          <h2 id="hitung-fisik" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Penghitungan Fisik
          </h2>
          <StocktakeCountForm
            userId={user.id}
            sessionId={session.id}
            rows={session.items.map((item) => ({
              itemId: item.itemId,
              kode: item.item.kode,
              nama: item.item.nama,
              satuan: item.item.satuan,
              locationLabel: item.item.location
                ? `${item.item.location.kode} (${item.item.location.nama})`
                : "Tanpa lokasi",
              systemQty: item.systemQtySnapshot,
              countedQty: item.countedQty,
              countNotes: item.countNotes,
              needsRecount: item.needsRecount,
            }))}
          />
        </section>
      ) : null}

      {isApprover && session.status === "SUBMITTED" ? (
        <section aria-labelledby="keputusan-opname" className="flex flex-col gap-4">
          <h2 id="keputusan-opname" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Keputusan Approver
          </h2>
          <StocktakeDecisionForm
            userId={user.id}
            sessionId={session.id}
            keputusan="DISETUJUI"
            labelCatatan="Catatan persetujuan"
            labelTombol="Setujui Hasil Opname"
            idPrefix="opname-setuju"
            buttonVariant="accent"
          />
          <StocktakeDecisionForm
            userId={user.id}
            sessionId={session.id}
            keputusan="DITOLAK"
            labelCatatan="Alasan penolakan"
            labelTombol="Tolak Hasil Opname"
            idPrefix="opname-tolak"
            buttonVariant="danger"
          />
        </section>
      ) : null}

      {isOwnerGudang && session.status === "APPROVED" ? (
        <section aria-labelledby="posting-opname" className="flex flex-col gap-3">
          <h2 id="posting-opname" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Posting Penyesuaian
          </h2>
          <p className="text-sm text-secondary dark:text-slate-300">
            Selisih yang disetujui akan dicatat sebagai movement PENYESUAIAN
            ke ledger. Posting hanya berjalan bila tidak ada perubahan stok
            sejak snapshot.
          </p>
          <StocktakePostButton userId={user.id} sessionId={session.id} />
        </section>
      ) : null}

      {(isOwnerGudang || isAdmin) &&
      (session.status === "DRAFT" || session.status === "COUNTING") ? (
        <section aria-labelledby="batalkan-opname">
          <StocktakeCancelButton userId={user.id} sessionId={session.id} />
        </section>
      ) : null}

      {movements.length > 0 ? (
        <section aria-labelledby="riwayat-penyesuaian" className="flex flex-col gap-3">
          <h2 id="riwayat-penyesuaian" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Riwayat Penyesuaian (Ledger)
          </h2>
          <StockMovementTable
            movements={movements.map((movement) => ({
              id: movement.id,
              waktuLabel: formatWaktu(movement.waktu),
              tipeLabel: movement.tipe,
              jumlahLabel: `${movement.jumlah > 0 ? "+" : ""}${movement.jumlah} ${movement.item.satuan}`,
              refLabel: session.nomor,
              userLabel: `${movement.user.nama} (${movement.user.username})`,
              itemLabel: `${movement.item.nama} (${movement.item.kode})`,
            }))}
          />
        </section>
      ) : null}

      <section aria-labelledby="timeline-opname" className="flex flex-col gap-3">
        <h2 id="timeline-opname" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Timeline
        </h2>
        <AuditTimeline events={timeline} />
      </section>
    </main>
  );
}
