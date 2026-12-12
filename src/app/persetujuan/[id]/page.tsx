import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getRequestDetail } from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import { decideRequestAction } from "@/app/persetujuan/actions";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "catatan-wajib": "Catatan keputusan wajib diisi.",
  status: "Permintaan ini sudah diputuskan.",
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
};

export default function DetailPersetujuanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailPersetujuanContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailPersetujuanContent({ params, searchParams }: PageProps) {
  await requireRole("APPROVER");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }
  const { request } = detail;

  const { error, sukses } = await searchParams;
  const stocks = await getStockMap(request.items.map((row) => row.item.id));
  const latestApproval = request.approvals[0] ?? null;

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    sukses === "disetujui"
      ? "Permintaan berhasil disetujui. Peminta dan gudang telah diberi notifikasi."
      : sukses === "ditolak"
        ? "Permintaan berhasil ditolak. Peminta dan gudang telah diberi notifikasi."
        : undefined;

  const textareaClass =
    "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50";

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/persetujuan"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Menunggu Persetujuan
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {request.nomor}
          </h1>
          <RequestStatusBadge
            status={request.status}
            isEmergency={request.isEmergency}
            perluPengadaan={request.perluPengadaan}
          />
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Peminta: {request.peminta.nama} ({request.peminta.username}) ·{" "}
          {request.createdAt.toISOString().slice(0, 10)}
        </p>
        <p className="mt-1 text-slate-700 dark:text-slate-200">
          Keperluan: {request.keperluan}
        </p>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      {successMessage ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {successMessage}
        </p>
      ) : null}

      {request.catatanGudang ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Catatan gudang{request.perluPengadaan ? " (Perlu Pengadaan)" : ""}:{" "}
          {request.catatanGudang}
        </p>
      ) : null}

      <section aria-labelledby="stok-vs-diminta" className="flex flex-col gap-3">
        <h2 id="stok-vs-diminta" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Stok Tersedia vs Diminta
        </h2>
        <RequestItemsTable
          stocks={stocks}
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

      {request.status === "DIAJUKAN" ? (
        <section aria-labelledby="keputusan" className="flex flex-col gap-4">
          <h2 id="keputusan" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Keputusan Approver
          </h2>
          <form action={decideRequestAction} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={request.id} />
            <input type="hidden" name="keputusan" value="DISETUJUI" />
            <div>
              <label htmlFor="catatan-setuju" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
                Catatan persetujuan
              </label>
              <textarea
                id="catatan-setuju"
                name="catatan"
                required
                rows={2}
                placeholder="Catatan untuk peminta dan gudang"
                className={textareaClass}
              />
            </div>
            <button
              type="submit"
              className="min-h-13 rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white"
            >
              Setujui Permintaan
            </button>
          </form>
          <form action={decideRequestAction} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={request.id} />
            <input type="hidden" name="keputusan" value="DITOLAK" />
            <div>
              <label htmlFor="catatan-tolak" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
                Alasan penolakan
              </label>
              <textarea
                id="catatan-tolak"
                name="catatan"
                required
                rows={2}
                placeholder="Alasan wajib diisi"
                className={textareaClass}
              />
            </div>
            <button
              type="submit"
              className="min-h-13 rounded-xl bg-red-700 px-6 py-3 font-semibold text-white"
            >
              Tolak Permintaan
            </button>
          </form>
        </section>
      ) : latestApproval ? (
        <section
          aria-labelledby="hasil-keputusan"
          className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
        >
          <h2 id="hasil-keputusan" className="font-semibold text-slate-900 dark:text-slate-50">
            Keputusan: {latestApproval.keputusan}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            oleh {latestApproval.approver.nama} (
            {latestApproval.approver.username}) ·{" "}
            {latestApproval.waktu.toISOString().slice(0, 16).replace("T", " ")}
          </p>
          {latestApproval.catatan ? (
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Catatan: {latestApproval.catatan}
            </p>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
