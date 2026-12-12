import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { getRequestDetail } from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import RequestTimeline from "@/components/RequestTimeline";
import { markEmergencyReviewedAction } from "@/app/perlu-ditinjau/actions";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sukses?: string | string[] }>;
};

export default function DetailPerluDitinjauPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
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
  await requireRole("APPROVER", "ADMIN");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail || !detail.request.isEmergency) {
    redirect("/perlu-ditinjau?error=tidak-ditemukan");
  }
  const { request, timeline } = detail;
  const { sukses } = await searchParams;

  const alreadyReviewed = Boolean(request.ditinjauPada);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/perlu-ditinjau"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Perlu Ditinjau
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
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
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Dicatat {request.peminta.nama} ({request.peminta.username}) pada{" "}
          {request.createdAt.toISOString().slice(0, 16).replace("T", " ")}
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

      <dl className="flex flex-col gap-2 rounded-xl border border-slate-200 px-4 py-4 text-slate-700 dark:border-slate-800 dark:text-slate-200">
        <div className="flex gap-2">
          <dt className="w-36 shrink-0 font-medium text-slate-500 dark:text-slate-400">Alasan</dt>
          <dd>{request.alasanDarurat ?? request.keperluan}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-36 shrink-0 font-medium text-slate-500 dark:text-slate-400">Dipakai oleh</dt>
          <dd>{request.dipakaiOleh ?? "-"}</dd>
        </div>
      </dl>

      <section aria-labelledby="item-darurat" className="flex flex-col gap-3">
        <h2 id="item-darurat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Barang yang Dikeluarkan
        </h2>
        <RequestItemsTable
          showIssued
          items={request.items.map((row) => ({
            itemId: row.item.id,
            kode: row.item.kode,
            nama: row.item.nama,
            satuan: row.item.satuan,
            jumlahDiminta: row.jumlahDiminta,
            jumlahDikeluarkan: row.jumlahDikeluarkan,
          }))}
        />
      </section>

      {!alreadyReviewed ? (
        <form action={markEmergencyReviewedAction}>
          <input type="hidden" name="id" value={request.id} />
          <button
            type="submit"
            className="min-h-13 w-full rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Tandai Sudah Ditinjau
          </button>
        </form>
      ) : null}

      <section aria-labelledby="timeline-darurat" className="flex flex-col gap-3">
        <h2 id="timeline-darurat" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Timeline
        </h2>
        <RequestTimeline events={timeline} />
      </section>
    </main>
  );
}
