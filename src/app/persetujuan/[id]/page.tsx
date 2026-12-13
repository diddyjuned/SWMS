import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { canAccessKapal, getPusatKapal } from "@/lib/kapal";
import { getRequestDetail } from "@/lib/requestDetail";
import { ArrowLeft } from "lucide-react";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import ApprovalDecisionForm from "@/components/ApprovalDecisionForm";
import ApprovalStatusBadge from "@/components/business/ApprovalStatusBadge";
import Alert from "@/components/ui/Alert";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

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
  const stocks = await getStockMap(
    request.items.map((row) => row.item.id),
    pusat.id,
  );
  const latestApproval = request.approvals[0] ?? null;

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    sukses === "disetujui"
      ? "Permintaan berhasil disetujui. Peminta dan gudang telah diberi notifikasi."
      : sukses === "ditolak"
        ? "Permintaan berhasil ditolak. Peminta dan gudang telah diberi notifikasi."
        : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/persetujuan"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Menunggu Persetujuan
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-2xl font-bold tracking-tight text-foreground">
            {request.nomor}
          </h1>
          <RequestStatusBadge
            status={request.status}
            isEmergency={request.isEmergency}
            perluPengadaan={request.perluPengadaan}
          />
        </div>
        <p className="mt-1 text-sm text-secondary dark:text-slate-400">
          Peminta: <strong className="text-foreground">{request.peminta.nama}</strong> ({request.peminta.username}) ·{" "}
          {request.createdAt.toISOString().slice(0, 10)}
          {request.namaMesin ? ` · Mesin: ${request.namaMesin}` : ""}
        </p>
        <p className="mt-1 text-sm text-foreground">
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

      <section aria-labelledby="stok-vs-diminta" className="flex flex-col gap-3">
        <h2 id="stok-vs-diminta" className="text-lg font-semibold text-foreground">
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

      {request.status === "DIAJUKAN" && !request.gudangCheckedAt ? (
        <Alert variant="warning">
          Permintaan ini belum diperiksa stoknya oleh gudang kapal. Tunggu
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
