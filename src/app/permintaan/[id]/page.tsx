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
import { ArrowLeft } from "lucide-react";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import AuditTimeline from "@/components/business/AuditTimeline";
import ConfirmReceiptButton from "@/components/ConfirmReceiptButton";
import PengadaanProgress from "@/components/PengadaanProgress";
import Alert from "@/components/ui/Alert";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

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
  const user = await requireRole("PEMOHON");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/permintaan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail || !canAccessKapal(user, detail.request.kapalId)) {
    redirect("/permintaan");
  }
  const { request, timeline } = detail;

  const { sukses, error } = await searchParams;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/permintaan"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Order Kapal Saya
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-2xl font-bold break-all tracking-tight text-foreground">
            {request.nomor}
          </h1>
          <RequestStatusBadge
            status={request.status}
            isEmergency={request.isEmergency}
            perluPengadaan={request.perluPengadaan}
            pengadaanStatus={request.pengadaanStatus}
          />
        </div>
        <p className="mt-1 text-sm break-words text-secondary dark:text-slate-400">
          Diajukan {request.createdAt.toISOString().slice(0, 16).replace("T", " ")} oleh{" "}
          <strong className="text-foreground">{request.pemohon.nama}</strong>
          {request.namaMesin ? ` · Mesin/aset: ${request.namaMesin}` : ""}
        </p>
      </div>

      {sukses === "ditambah" ? (
        <Alert variant="success">
          Order berhasil diajukan dan menunggu pengecekan Gudang Pusat.
        </Alert>
      ) : null}
      {sukses === "diterima" ? (
        <Alert variant="success">
          Terima kasih, penerimaan barang berhasil dikonfirmasi.
        </Alert>
      ) : null}
      {error === "status" ? (
        <Alert variant="error">
          Order ini belum dikirim Gudang Pusat, jadi belum dapat dikonfirmasi
          terima.
        </Alert>
      ) : null}

      {request.dikirimPada ? (
        <Alert variant="info">
          Dikirim dari Gudang Pusat pada{" "}
          {request.dikirimPada.toISOString().slice(0, 16).replace("T", " ")}
          {request.nomorPengiriman
            ? ` · Surat pengantar ${request.nomorPengiriman}`
            : ""}
          {request.catatanPengiriman
            ? ` · ${request.catatanPengiriman}`
            : ""}
          {request.diterimaPada
            ? ` · Diterima ${request.diterimaPada.toISOString().slice(0, 16).replace("T", " ")} oleh ${request.diterimaOleh?.nama ?? "-"}`
            : ""}
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="border-b border-border p-5">
          <CardTitle className="text-base">Keperluan & Catatan</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 p-5">
          <p className="text-sm break-words text-foreground">{request.keperluan}</p>
          {request.catatanGudang ? (
            <Alert variant="warning">
              Catatan gudang
              {request.perluPengadaan ? " (Perlu Pengadaan)" : ""}:{" "}
              {request.catatanGudang}
            </Alert>
          ) : null}
        </CardContent>
      </Card>

      {request.perluPengadaan ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">
              Pengadaan di Gudang Pusat
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <p className="mb-4 text-sm text-secondary dark:text-slate-400">
              Stok di Gudang Pusat kurang saat order ini dicek, jadi barang
              sedang diadakan lewat tiga tahap berikut. Kapal akan menerima
              notifikasi setiap tahap berubah.
            </p>
            <PengadaanProgress
              pengadaanStatus={request.pengadaanStatus}
              perluPengadaan={request.perluPengadaan}
              nomorPo={request.nomorPo}
              catatanPengadaan={request.catatanPengadaan}
              estimasiTersediaPada={request.estimasiTersediaPada}
            />
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="item-diminta" className="flex flex-col gap-3">
        <h2 id="item-diminta" className="text-lg font-semibold text-foreground">
          Barang yang Diminta
        </h2>
        <RequestItemsTable
          showIssued
          items={request.items.map((row) => ({
            ...requestItemDisplay(row),
            jumlahDiminta: row.jumlahDiminta,
            jumlahDikeluarkan: row.jumlahDikeluarkan,
          }))}
        />
      </section>

      {request.items.some(
        (row) => row.jumlahDikeluarkan - row.jumlahDiterima > 0,
      ) ? (
        <Card className="border-emerald-200 dark:border-emerald-900">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Konfirmasi Penerimaan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            <p className="text-sm text-secondary dark:text-slate-400">
              Sebagian atau seluruh barang sudah dikirim Gudang Pusat.
              Periksa yang benar-benar tiba di kapal, lalu konfirmasi —
              stok kapal akan bertambah sesuai jumlah diterima.
            </p>
            {user.isKoordinator ? (
              <ConfirmReceiptButton
                userId={user.id}
                requestId={request.id}
                rows={request.items
                  .filter((row) => row.itemId !== null)
                  .map((row) => {
                    const display = requestItemDisplay(row);
                    return {
                      itemId: display.itemId ?? "",
                      nama: display.nama,
                      kode: display.kode,
                      satuan: display.satuan,
                      sisaBelumDiterima:
                        row.jumlahDikeluarkan - row.jumlahDiterima,
                      jumlahDikirim: row.jumlahDikeluarkan,
                    };
                  })}
              />
            ) : (
              <p className="text-sm text-secondary dark:text-slate-400">
                Menunggu konfirmasi terima oleh koordinator kapal.
              </p>
            )}
          </CardContent>
        </Card>
      ) : request.status === "DISETUJUI" ? (
        <Alert variant="info">
          {request.perluPengadaan
            ? `Order disetujui kantor — menunggu pengadaan Gudang Pusat${
                request.estimasiTersediaPada
                  ? ` (estimasi tersedia ${request.estimasiTersediaPada.toISOString().slice(0, 10)})`
                  : ""
              }.`
            : "Order sudah disetujui kantor dan menunggu Gudang Pusat mengirim barang ke kapal."}
        </Alert>
      ) : null}

      <Card>
        <CardHeader className="border-b border-border p-5">
          <CardTitle className="text-base">Timeline Status</CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <AuditTimeline events={timeline} />
        </CardContent>
      </Card>
    </main>
  );
}
