import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import {
  getRequestDetail,
  requestItemDisplay,
} from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import AuditTimeline from "@/components/business/AuditTimeline";
import ReviewButton from "@/components/ReviewButton";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sukses?: string | string[] }>;
};

export default function DetailPerluDitinjauPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <DetailPerluDitinjauContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailPerluDitinjauContent({
  params,
  searchParams,
}: PageProps) {
  const user = await requireRole("APPROVER", "ADMIN");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (
    !detail ||
    !detail.request.isEmergency ||
    !canAccessKapal(user, detail.request.kapalId)
  ) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }
  const { request, timeline } = detail;
  const { sukses } = await searchParams;

  const alreadyReviewed = Boolean(request.ditinjauPada);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div>
        <Link
          href="/perlu-ditinjau"
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Perlu Ditinjau
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold break-all text-slate-900 dark:text-slate-50">
            {request.nomor}
          </h1>
          <RequestStatusBadge
            status={request.status}
            isEmergency={request.isEmergency}
          />
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              alreadyReviewed
                ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
            }`}
          >
            {alreadyReviewed ? "Sudah ditinjau" : "Belum ditinjau"}
          </span>
        </div>
        <p className="text-sm break-words text-slate-500 dark:text-slate-400">
          Dicatat {request.pemohon.nama} ({request.pemohon.username}) pada{" "}
          {request.createdAt.toISOString().slice(0, 16).replace("T", " ")}
          {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
        </p>
        {request.ditinjauPada ? (
          <p className="text-sm text-emerald-700 dark:text-emerald-300">
            Ditinjau oleh {request.ditinjauOleh?.nama ?? "-"} (
            {request.ditinjauOleh?.username ?? "-"}) pada{" "}
            {request.ditinjauPada.toISOString().slice(0, 16).replace("T", " ")}
          </p>
        ) : null}
      </div>

      {sukses === "ditinjau" || sukses === "sudah-ditinjau" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Catatan darurat ini sudah ditandai ditinjau.
        </p>
      ) : null}

      <dl className="flex flex-col gap-3 rounded-xl border border-slate-200 px-4 py-4 text-slate-700 sm:gap-2 dark:border-slate-800 dark:text-slate-200">
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
          <dt className="shrink-0 font-medium text-slate-500 sm:w-36 dark:text-slate-400">Alasan</dt>
          <dd className="min-w-0 break-words">{request.alasanDarurat ?? request.keperluan}</dd>
        </div>
        <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
          <dt className="shrink-0 font-medium text-slate-500 sm:w-36 dark:text-slate-400">Dipakai oleh</dt>
          <dd className="min-w-0 break-words">{request.dipakaiOleh ?? "-"}</dd>
        </div>
      </dl>

      <section aria-labelledby="item-darurat" className="flex flex-col gap-3">
        <h2 id="item-darurat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Barang yang Dikeluarkan
        </h2>
        <RequestItemsTable
          showIssued
          canOpenItemDetail={user.role === "ADMIN" || user.role === "GUDANG"}
          items={request.items.map((row) => ({
            ...requestItemDisplay(row),
            jumlahDiminta: row.jumlahDiminta,
            jumlahDikeluarkan: row.jumlahDikeluarkan,
          }))}
        />
      </section>

      {!alreadyReviewed ? (
        <ReviewButton userId={user.id} requestId={request.id} />
      ) : null}

      <section aria-labelledby="timeline-darurat" className="flex flex-col gap-3">
        <h2 id="timeline-darurat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Timeline
        </h2>
        <AuditTimeline events={timeline} />
      </section>
    </main>
  );
}
