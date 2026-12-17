import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { clientUuidSchema } from "@/lib/validators";
import { db } from "@/lib/db";
import { KAPAL_STOK_BATAS, getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { canAccessOrder, getPusatKapal } from "@/lib/kapal";
import {
  getRequestDetail,
  requestItemDisplay,
} from "@/lib/requestDetail";
import { ArrowLeft } from "lucide-react";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import RequestItemsTable from "@/components/RequestItemsTable";
import GudangCheckForm from "@/components/GudangCheckForm";
import IssueRequestForm from "@/components/IssueRequestForm";
import PengadaanProgress from "@/components/PengadaanProgress";
import PengadaanUpdateForm from "@/components/PengadaanUpdateForm";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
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
  kosong: "Jumlah yang dikirim masih kosong. Isi minimal satu item lebih dari 0.",
  stok: "Jumlah yang dikirim melebihi stok Gudang Pusat tersedia. Stok tidak boleh menjadi negatif.",
  diminta:
    "Jumlah yang dikirim melebihi jumlah yang disetujui pada order ini.",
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

  const pusat = await getPusatKapal(db).catch(() => null);
  const detail = await getRequestDetail(parsedId.data);
  if (
    !detail ||
    !pusat ||
    !canAccessOrder(user, detail.request.kapalId, pusat.id)
  ) {
    redirect("/permintaan-gudang?error=tidak-ditemukan");
  }
  const { request } = detail;

  const { error, sukses, item } = await searchParams;
  const catalogItemIds = request.items
    .map((row) => row.itemId)
    .filter((id): id is string => Boolean(id));
  const [stocks, shipStocks] = await Promise.all([
    getStockMap(catalogItemIds, pusat.id),
    getStockMap(catalogItemIds, request.kapalId),
  ]);
  const anyKurang = request.items.some(
    (row) =>
      row.itemId === null || (stocks.get(row.itemId) ?? 0) < row.jumlahDiminta,
  );
  const freeLines = request.items
    .filter((row) => row.itemId === null)
    .map((row) => ({
      id: row.id,
      namaBebas: row.namaBebas,
      ukuranBebas: row.ukuranBebas,
      satuanBebas: row.satuanBebas,
      jumlahDiminta: row.jumlahDiminta,
    }));
  const [catalogItems, pusatLocations] =
    freeLines.length > 0
      ? await Promise.all([
          db.item.findMany({
            where: { kapalId: pusat.id, aktif: true },
            orderBy: [{ nama: "asc" }, { kode: "asc" }],
            take: 1000,
            select: {
              id: true,
              kode: true,
              nama: true,
              spesifikasi: true,
              satuan: true,
            },
          }),
          db.location.findMany({
            where: { kapalId: pusat.id },
            orderBy: { kode: "asc" },
            select: { id: true, kode: true, nama: true },
          }),
        ])
      : [[], []];
  const adaSisaKirim = request.items.some(
    (row) => row.jumlahDiminta - row.jumlahDikeluarkan > 0,
  );
  // Fase 5: peringatan preventif anti-menumpuk — stok kapal pemesan sudah
  // mencapai batas pada item yang diorder.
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
    request.perluPengadaan &&
    pengadaanEfektif !== null &&
    pengadaanEfektif !== "TERSEDIA_DI_GUDANG" &&
    (request.status === "DIAJUKAN" ||
      request.status === "DISETUJUI" ||
      request.status === "DIKELUARKAN");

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
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Order Masuk dari Kapal
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <h1 className="font-mono text-2xl font-bold break-all tracking-tight text-foreground">
            {request.nomor}
          </h1>
          <Badge variant="outline">
            {request.kapal.kode} — {request.kapal.nama}
          </Badge>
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
        {request.dikirimPada ? (
          <p className="mt-1 text-sm break-words text-secondary dark:text-slate-400">
            Dikirim {request.dikirimPada.toISOString().slice(0, 16).replace("T", " ")}
            {request.nomorPengiriman
              ? ` · Surat pengantar ${request.nomorPengiriman}`
              : ""}
            {request.diterimaPada
              ? ` · Diterima di kapal ${request.diterimaPada.toISOString().slice(0, 16).replace("T", " ")} oleh ${request.diterimaOleh?.nama ?? "-"}`
              : " · Menunggu terima di kapal"}
          </p>
        ) : null}
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {sukses === "diperiksa" ? (
        <Alert variant="success">Pengecekan stok berhasil disimpan.</Alert>
      ) : null}
      {sukses === "dikeluarkan" ? (
        <Alert variant="success">
          Barang berhasil dikirim ke kapal dan stok Gudang Pusat sudah
          berkurang. Menunggu konfirmasi terima dari kapal.
        </Alert>
      ) : null}
      {anyKurang ? (
        <Alert variant="error">
          Stok Gudang Pusat kurang untuk sebagian item. Tandai Perlu
          Pengadaan bila barang perlu dipesan dulu.
        </Alert>
      ) : null}
      {kapalBerlebih.length > 0 ? (
        <Alert variant="warning">
          Stok di kapal pemesan sudah mencapai batas {KAPAL_STOK_BATAS}+ untuk{" "}
          {kapalBerlebih.join(", ")}. Pertimbangkan mengurangi atau menunda
          pengiriman agar stok tidak menumpuk di gudang kapal.
        </Alert>
      ) : null}

      <section aria-labelledby="stok-vs-diminta" className="flex flex-col gap-3">
        <h2 id="stok-vs-diminta" className="text-lg font-semibold text-foreground">
          Stok Pusat Tersedia vs Diminta
        </h2>
        <RequestItemsTable
          stocks={stocks}
          shipStocks={shipStocks}
          showIssued
          canOpenItemDetail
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
              Stok pusat kurang untuk order ini. Gudang pusat dan approver
              kantor sama-sama dapat menggerakkan tahapnya; tahap terakhir
              “Tersedia di Gudang” terisi otomatis saat Barang Masuk dari
              supplier dicatat.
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
              <>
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
                <Link
                  href="/barang-masuk/tambah"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Catat Barang Masuk untuk Order Ini
                </Link>
              </>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {request.status === "DIAJUKAN" ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Pengecekan Stok Gudang Pusat</CardTitle>
            <CardDescription>
              Bandingkan jumlah order dengan stok Gudang Pusat. Setelah
              disimpan, order masuk antrean approval kantor.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5">
            <GudangCheckForm
              userId={user.id}
              requestId={request.id}
              perluPengadaanDefault={request.perluPengadaan || anyKurang}
              catatanDefault={request.catatanGudang ?? ""}
              estimasiDefault={
                request.estimasiTersediaPada
                  ? request.estimasiTersediaPada.toISOString().slice(0, 10)
                  : null
              }
              freeLines={freeLines}
              catalogItems={catalogItems}
              locations={pusatLocations}
            />
          </CardContent>
        </Card>
      ) : (request.status === "DISETUJUI" ||
          request.status === "DIKELUARKAN") &&
        adaSisaKirim ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Pengiriman ke Kapal</CardTitle>
            <CardDescription>
              Boleh dikirim sebagian dan bertahap: jumlah tidak boleh
              melebihi sisa disetujui maupun stok Gudang Pusat. Isi 0 untuk
              item yang tidak dikirim sekarang.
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
              rows={request.items
                .filter((row) => row.itemId !== null)
                .map((row) => {
                  const display = requestItemDisplay(row);
                  return {
                    itemId: display.itemId ?? "",
                    nama: display.nama,
                    kode: display.kode,
                    satuan: display.satuan,
                    sisaDisetujui: row.jumlahDiminta - row.jumlahDikeluarkan,
                    stock: stocks.get(display.itemId ?? "") ?? 0,
                  };
                })}
            />
          </CardContent>
        </Card>
      ) : (
        <Alert variant="info">
          Permintaan sudah berstatus {request.status}; pengecekan dan
          pengiriman tidak dapat diubah lagi.
          {request.catatanGudang
            ? ` Catatan gudang terakhir: ${request.catatanGudang}`
            : ""}
        </Alert>
      )}
    </main>
  );
}
