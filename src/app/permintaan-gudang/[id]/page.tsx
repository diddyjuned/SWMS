import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import { getRequestDetail } from "@/lib/requestDetail";
import { ArrowLeft } from "lucide-react";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import GudangCheckForm from "@/components/GudangCheckForm";
import IssueRequestForm from "@/components/IssueRequestForm";
import Alert from "@/components/ui/Alert";
import Card, { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
    item?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian Anda.",
  "catatan-wajib": "Catatan wajib diisi bila menandai Perlu Pengadaan.",
  status: "Permintaan ini sudah tidak dapat diproses pada statusnya sekarang.",
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
  kosong: "Jumlah yang dikeluarkan masih kosong. Isi minimal satu item lebih dari 0.",
  stok: "Jumlah yang dikeluarkan melebihi stok tersedia. Stok tidak boleh menjadi negatif.",
  diminta:
    "Jumlah yang dikeluarkan melebihi jumlah yang disetujui pada permintaan ini.",
};

export default function DetailPermintaanGudangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailPermintaanGudangContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailPermintaanGudangContent({
  params,
  searchParams,
}: PageProps) {
  const user = await requireRole("GUDANG");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }

  const detail = await getRequestDetail(parsedId.data);
  if (!detail || !canAccessKapal(user, detail.request.kapalId)) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const { request } = detail;

  const { error, sukses, item } = await searchParams;
  const stocks = await getStockMap(request.items.map((row) => row.item.id));
  const anyKurang = request.items.some(
    (row) => (stocks.get(row.item.id) ?? 0) < row.jumlahDiminta,
  );
  // Jalur langsung (hybrid): 1-klik (dan jalan offline) untuk konsumsi rutin
  // stok penuh selama belum ditandai Perlu Pengadaan.
  const canDirectIssue =
    request.status === "DIAJUKAN" && !request.perluPengadaan && !anyKurang;

  const errorMessage =
    typeof error === "string"
      ? ERROR_MESSAGES[error] +
        (typeof item === "string" && item ? ` Item bermasalah: ${item}.` : "")
      : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/permintaan-gudang"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Permintaan Masuk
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
      {sukses === "diperiksa" ? (
        <Alert variant="success">Pengecekan stok berhasil disimpan.</Alert>
      ) : null}
      {sukses === "dikeluarkan" ? (
        <Alert variant="success">
          Barang berhasil dikeluarkan dan stok sudah berkurang. Menunggu
          konfirmasi terima dari peminta.
        </Alert>
      ) : null}
      {anyKurang ? (
        <Alert variant="error">
          Stok tersedia kurang untuk sebagian item. Tandai Perlu Pengadaan
          bila barang perlu dipesan dulu.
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

      {request.status === "DIAJUKAN" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className={canDirectIssue ? "border-teal-200 dark:border-teal-900" : undefined}>
            <CardHeader className="border-b border-border p-5">
              <CardTitle className="text-base">
                Keluarkan Langsung (Stok Rutin)
              </CardTitle>
              <CardDescription>
                Jalur cepat 1-klik untuk stok onboard yang cukup penuh.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              {canDirectIssue ? (
                <>
                  <p className="text-sm text-secondary dark:text-slate-400">
                    Stok cukup penuh dan tidak ditandai Perlu Pengadaan. Barang
                    dapat langsung dikeluarkan dalam 1 klik (termasuk saat
                    offline) tanpa menunggu approval — jumlah penuh sesuai
                    permintaan.
                  </p>
                  <IssueRequestForm
                    direct
                    userId={user.id}
                    requestId={request.id}
                    rows={request.items.map((row) => ({
                      itemId: row.item.id,
                      nama: row.item.nama,
                      kode: row.item.kode,
                      satuan: row.item.satuan,
                      sisaDisetujui:
                        row.jumlahDiminta - row.jumlahDikeluarkan,
                      stock: stocks.get(row.item.id) ?? 0,
                    }))}
                  />
                </>
              ) : request.perluPengadaan ? (
                <Alert variant="warning">
                  Ditandai Perlu Pengadaan — menunggu keputusan approver darat
                  (global). Pengeluaran langsung tidak berlaku.
                </Alert>
              ) : (
                <Alert variant="warning">
                  Stok belum cukup penuh. Simpan Pengecekan Gudang di samping
                  dulu agar approver (onboard kapal ini atau darat bila Perlu
                  Pengadaan) dapat memutuskannya.
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-border p-5">
              <CardTitle className="text-base">Pengecekan Gudang</CardTitle>
              <CardDescription>
                Gunakan jika stok kurang, butuh keputusan sebagian, atau Perlu Pengadaan.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5">
              <GudangCheckForm
                userId={user.id}
                requestId={request.id}
                perluPengadaanDefault={request.perluPengadaan || anyKurang}
                catatanDefault={request.catatanGudang ?? ""}
              />
            </CardContent>
          </Card>
        </div>
      ) : request.status === "DISETUJUI" ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Keluarkan Barang</CardTitle>
            <CardDescription>
              Boleh dikeluarkan sebagian: jumlah tidak boleh melebihi yang
              disetujui maupun stok tersedia. Isi 0 untuk item yang tidak
              dikeluarkan sekarang.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            {request.catatanGudang ? (
              <Alert variant="warning">
                Catatan gudang: {request.catatanGudang}
              </Alert>
            ) : null}
            <IssueRequestForm
              userId={user.id}
              requestId={request.id}
              rows={request.items.map((row) => ({
                itemId: row.item.id,
                nama: row.item.nama,
                kode: row.item.kode,
                satuan: row.item.satuan,
                sisaDisetujui: row.jumlahDiminta - row.jumlahDikeluarkan,
                stock: stocks.get(row.item.id) ?? 0,
              }))}
            />
          </CardContent>
        </Card>
      ) : (
        <Alert variant="info">
          Permintaan sudah berstatus {request.status}; pengecekan dan
          pengeluaran tidak dapat diubah lagi.
          {request.catatanGudang
            ? ` Catatan gudang terakhir: ${request.catatanGudang}`
            : ""}
        </Alert>
      )}
    </main>
  );
}
