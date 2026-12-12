import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import { getRequestDetail } from "@/lib/requestDetail";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import AuditTimeline from "@/components/business/AuditTimeline";
import ConfirmReceiptButton from "@/components/ConfirmReceiptButton";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    sukses?: string | string[];
    error?: string | string[];
  }>;
};

export default function DetailPermintaanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailPermintaanContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailPermintaanContent({ params, searchParams }: PageProps) {
  const user = await requireRole("PEMINTA");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/permintaan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (
    !detail ||
    detail.request.peminta.id !== user.id ||
    !canAccessKapal(user, detail.request.kapalId)
  ) {
    redirect("/permintaan");
  }
  const { request, timeline } = detail;

  const { sukses, error } = await searchParams;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/permintaan"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Permintaan Saya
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
          Diajukan {request.createdAt.toISOString().slice(0, 16).replace("T", " ")} oleh{" "}
          {request.peminta.nama}
          {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
        </p>
        <p className="mt-1 text-slate-700 dark:text-slate-200">
          Keperluan: {request.keperluan}
        </p>
      </div>

      {sukses === "ditambah" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Permintaan berhasil diajukan dan menunggu pengecekan gudang.
        </p>
      ) : null}
      {sukses === "diterima" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Terima kasih, penerimaan barang berhasil dikonfirmasi.
        </p>
      ) : null}
      {error === "status" ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          Permintaan ini belum dikeluarkan gudang, jadi belum dapat
          dikonfirmasi.
        </p>
      ) : null}

      <section aria-labelledby="keperluan" className="flex flex-col gap-2">
        <h2 id="keperluan" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Keperluan
        </h2>
        <p className="rounded-xl border border-slate-200 px-4 py-3 text-slate-700 dark:border-slate-800 dark:text-slate-200">
          {request.keperluan}
        </p>
      </section>

      {request.catatanGudang ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Catatan gudang
          {request.perluPengadaan ? " (Perlu Pengadaan)" : ""}:{" "}
          {request.catatanGudang}
        </p>
      ) : null}

      <section aria-labelledby="item-diminta" className="flex flex-col gap-3">
        <h2 id="item-diminta" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Barang yang Diminta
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

      {request.status === "DIKELUARKAN" ? (
        <section aria-labelledby="konfirmasi-terima" className="flex flex-col gap-3">
          <h2 id="konfirmasi-terima" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Konfirmasi Penerimaan
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Barang sudah dikeluarkan gudang. Periksa barang yang diterima,
            lalu konfirmasi di bawah ini.
          </p>
          <ConfirmReceiptButton userId={user.id} requestId={request.id} />
        </section>
      ) : request.status === "DISETUJUI" ? (
        <p className="rounded-xl border border-slate-200 px-4 py-3 text-slate-600 dark:border-slate-800 dark:text-slate-300">
          Permintaan sudah disetujui dan menunggu gudang mengeluarkan barang.
        </p>
      ) : null}

      <section aria-labelledby="timeline-status" className="flex flex-col gap-3">
        <h2 id="timeline-status" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Timeline Status
        </h2>
        <AuditTimeline events={timeline} />
      </section>
    </main>
  );
}
