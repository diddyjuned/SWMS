import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { KAPAL_STOK_BATAS, getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { canAccessKapal, getPusatKapal } from "@/lib/kapal";
import {
  getRequestDetail,
  requestItemDisplay,
} from "@/lib/requestDetail";
import { ArrowLeft } from "lucide-react";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import ApprovalDecisionForm from "@/components/ApprovalDecisionForm";
import PengadaanProgress from "@/components/PengadaanProgress";
import PengadaanUpdateForm from "@/components/PengadaanUpdateForm";
import ApprovalStatusBadge from "@/components/business/ApprovalStatusBadge";
import Alert from "@/components/ui/Alert";
import Card, {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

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
  const user = await requireRole("APPROVER");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail || !canAccessKapal(user, detail.request.kapalId)) {
    redirect("/persetujuan?error=tidak-ditemukan");
  }
  const { request } = detail;

  const { error, sukses } = await searchParams;
  const pusat = await getPusatKapal(db);
  const catalogItemIds = request.items
    .map((row) => row.itemId)
    .filter((id): id is string => Boolean(id));
  const [stocks, shipStocks] = await Promise.all([
    getStockMap(catalogItemIds, pusat.id),
    getStockMap(catalogItemIds, request.kapalId),
  ]);
  const latestApproval = request.approvals[0] ?? null;
  // Fase 5: peringatan preventif anti-menumpuk pada kapal pemesan.
  const kapalBerlebih = request.items
    .filter(
      (row) =>
        row.itemId !== null &&
        (shipStocks.get(row.itemId) ?? 0) >= KAPAL_STOK_BATAS,
    )
    .map((row) => {
      const display = requestItemDisplay(row);
      return `${display.nama} (${shipStocks.get(row.itemId ?? "") ?? 0} ${display.satuan} di kapal)`;
    });
  const pengadaanEfektif =
    request.pengadaanStatus ?? (request.perluPengadaan ? "PENGAJUAN" : null);
  const pengadaanDapatDiubah =
    !user.kapalId &&
    request.perluPengadaan &&
    pengadaanEfektif !== null &&
    pengadaanEfektif !== "TERSEDIA_DI_GUDANG" &&
    (request.status === "DIAJUKAN" ||
      request.status === "DISETUJUI" ||
      request.status === "DIKELUARKAN");

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    sukses === "disetujui"
      ? "Permintaan berhasil disetujui. Pemohon dan gudang telah diberi notifikasi."
      : sukses === "ditolak"
        ? "Permintaan berhasil ditolak. Pemohon dan gudang telah diberi notifikasi."
        : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/persetujuan"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Menunggu Persetujuan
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
          Pemohon: <strong className="text-foreground">{request.pemohon.nama}</strong> ({request.pemohon.username}) ·{" "}
          {request.createdAt.toISOString().slice(0, 10)}
          {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
        </p>
        <p className="mt-1 text-sm break-words text-foreground">
          Keperluan: {request.keperluan}
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}
      {request.catatanGudang ? (
        <Alert variant="warning">
          Catatan gudang{request.perluPengadaan ? " (Perlu Pengadaan)" : ""}:{" "}
          {request.catatanGudang}
        </Alert>
      ) : null}
      {kapalBerlebih.length > 0 ? (
        <Alert variant="warning">
          Stok di kapal pemesan sudah mencapai batas {KAPAL_STOK_BATAS}+ untuk{" "}
          {kapalBerlebih.join(", ")}. Pertimbangkan mengurangi atau menunda
          persetujuan agar stok tidak menumpuk di gudang kapal.
        </Alert>
      ) : null}

      <section aria-labelledby="stok-vs-diminta" className="flex flex-col gap-3">
        <h2 id="stok-vs-diminta" className="text-lg font-semibold text-foreground">
          Stok Tersedia vs Diminta
        </h2>
        <RequestItemsTable
          stocks={stocks}
          shipStocks={shipStocks}
          showIssued
          items={request.items.map((row) => ({
            ...requestItemDisplay(row),
            jumlahDiminta: row.jumlahDiminta,
            jumlahDikeluarkan: row.jumlahDikeluarkan,
          }))}
        />
      </section>

      {request.perluPengadaan ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">
              Pengadaan — Pengajuan, Purchasing, Pengiriman ke Gudang
            </CardTitle>
            <CardDescription>
              Order ini ditandai Perlu Pengadaan karena stok Gudang Pusat
              kurang. Approver kantor dan gudang pusat sama-sama dapat
              menggerakkan tahapnya; menyetujui order ini juga membuka tahap
              Purchasing.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5 p-5">
            <PengadaanProgress
              pengadaanStatus={request.pengadaanStatus}
              perluPengadaan={request.perluPengadaan}
              nomorPo={request.nomorPo}
              catatanPengadaan={request.catatanPengadaan}
              estimasiTersediaPada={request.estimasiTersediaPada}
            />
            {pengadaanDapatDiubah && pengadaanEfektif ? (
              <PengadaanUpdateForm
                userId={user.id}
                requestId={request.id}
                currentStatus={pengadaanEfektif}
                nomorPoDefault={request.nomorPo}
                catatanDefault={request.catatanPengadaan}
                estimasiDefault={
                  request.estimasiTersediaPada
                    ? request.estimasiTersediaPada.toISOString().slice(0, 10)
                    : null
                }
              />
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {request.status === "DIAJUKAN" && !request.gudangCheckedAt ? (
        <Alert variant="warning">
          Permintaan ini belum diperiksa stoknya oleh Gudang Pusat. Tunggu
          pengecekan gudang sebelum dapat diputuskan.
        </Alert>
      ) : request.status === "DIAJUKAN" && user.kapalId ? (
        <Alert variant="warning">
          Order hanya dapat diputuskan approver kantor (global). Akun
          approver terikat kapal tidak berwenang memutus order distribusi.
        </Alert>
      ) : request.status === "DIAJUKAN" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="border-emerald-200 dark:border-emerald-900">
            <CardHeader className="border-b border-border p-5">
              <CardTitle className="text-base text-emerald-800 dark:text-emerald-300">
                Setujui Permintaan
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <ApprovalDecisionForm
                userId={user.id}
                requestId={request.id}
                keputusan="DISETUJUI"
                labelCatatan="Catatan persetujuan"
                labelTombol="Setujui Permintaan"
                idPrefix="setuju"
                buttonClassName="bg-emerald-700 hover:bg-emerald-800"
              />
            </CardContent>
          </Card>

          <Card className="border-red-200 dark:border-red-900">
            <CardHeader className="border-b border-border p-5">
              <CardTitle className="text-base text-red-800 dark:text-red-300">
                Tolak Permintaan
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <ApprovalDecisionForm
                userId={user.id}
                requestId={request.id}
                keputusan="DITOLAK"
                labelCatatan="Alasan penolakan"
                labelTombol="Tolak Permintaan"
                idPrefix="tolak"
                buttonClassName="bg-red-700 hover:bg-red-800"
              />
            </CardContent>
          </Card>
        </div>
      ) : latestApproval ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">
              Keputusan: <ApprovalStatusBadge status={latestApproval.keputusan} />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 p-5 text-sm text-secondary dark:text-slate-400">
            <p>
              oleh <strong className="text-foreground">{latestApproval.approver.nama}</strong> (
              {latestApproval.approver.username}) ·{" "}
              {latestApproval.waktu.toISOString().slice(0, 16).replace("T", " ")}
            </p>
            {latestApproval.catatan ? (
              <p className="text-foreground">Catatan: {latestApproval.catatan}</p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
