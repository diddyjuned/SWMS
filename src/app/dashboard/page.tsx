import { Suspense } from "react";
import Link from "next/link";
import { MovementType } from "@prisma/client";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  ClipboardCheck,
  Download,
  ListChecks,
  PackageCheck,
  PackagePlus,
  Plus,
  Search,
  Ship,
  SlidersHorizontal,
  TriangleAlert,
  Users,
} from "lucide-react";
import { db } from "@/lib/db";
import {
  KAPAL_STOK_BATAS,
  PUSAT_STOK_KRITIS,
  expiryHorizon,
  getKapalStockList,
  getStockMap,
  movementRefLabel,
} from "@/lib/stock";
import { getPusatKapal } from "@/lib/kapal";
import { getCurrentUser } from "@/lib/auth/dal";
import LocalStockSnapshot from "@/components/LocalStockSnapshot";
import DashboardStatCard from "@/components/business/DashboardStatCard";
import Badge from "@/components/ui/Badge";
import Card, {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/Card";

function signedAmount(tipe: MovementType, jumlah: number): string {
  if (tipe === MovementType.KELUAR) return `-${jumlah}`;
  return jumlah >= 0 ? `+${jumlah}` : `${jumlah}`;
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat dashboard…
        </main>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const user = await getCurrentUser();
  if (!user) {
    return null;
  }

  // Model B: konteks dashboard per actor.
  // - PEMOHON kapal: saldo & order kapalnya sendiri, katalog dari pusat.
  // - GUDANG (pusat): saldo pusat + order semua kapal operasional.
  // - APPROVER/ADMIN global: fleet (pusat untuk katalog/saldo katalog).
  const pusat = await getPusatKapal(db);
  const isShipPemohon = user.role === "PEMOHON" && Boolean(user.kapalId);
  const stockKapalId = isShipPemohon
    ? (user.kapalId as string)
    : pusat.id;
  const orderScope = isShipPemohon
    ? { kapalId: user.kapalId as string }
    : user.role === "GUDANG"
      ? { kapalId: { not: pusat.id } }
      : {};
  const movementScope = isShipPemohon
    ? { kapalId: user.kapalId as string }
    : user.role === "GUDANG"
      ? { kapalId: pusat.id }
      : {};

  const expiryHorizonDate = expiryHorizon(30);

  const [catalogCount, waitingApproval, waitingIssued, activeItems, latest, inTransitCount, activeOrderCount, shipStockList, expiryItems] =
    await Promise.all([
      db.item.count({ where: { aktif: true, kapalId: pusat.id } }),
      db.goodsRequest.count({
        where: {
          status: "DIAJUKAN",
          gudangCheckedAt: { not: null },
          ...orderScope,
          ...(user.role === "APPROVER" && user.kapalId
            ? { perluPengadaan: false }
            : {}),
        },
      }),
      db.goodsRequest.count({
        where: { status: "DISETUJUI", ...orderScope },
      }),
      isShipPemohon
        ? Promise.resolve([])
        : db.item.findMany({
            where: { aktif: true, kapalId: pusat.id },
            take: 1000,
            orderBy: [{ nama: "asc" }, { kode: "asc" }],
            select: {
              id: true,
              kode: true,
              nama: true,
              satuan: true,
              stokMinimum: true,
              location: { select: { kode: true, nama: true } },
              kapal: { select: { kode: true, nama: true } },
            },
          }),
      db.stockMovement.findMany({
        where: movementScope,
        orderBy: { waktu: "desc" },
        take: 10,
        select: {
          id: true,
          tipe: true,
          jumlah: true,
          refType: true,
          refId: true,
          waktu: true,
          item: { select: { id: true, kode: true, nama: true, satuan: true } },
          kapal: { select: { kode: true, nama: true } },
          user: { select: { nama: true, username: true } },
        },
      }),
      isShipPemohon
        ? db.goodsRequest.count({
            where: { status: "DIKELUARKAN", kapalId: stockKapalId },
          })
        : Promise.resolve(0),
      isShipPemohon
        ? db.goodsRequest.count({
            where: {
              kapalId: stockKapalId,
              status: { in: ["DIAJUKAN", "DISETUJUI"] },
            },
          })
        : Promise.resolve(0),
      // Daftar stok kapal & item kedaluwarsa ikut batch paralel yang sama
      // (sebelumnya dua query berurutan menambah waktu muat dashboard).
      isShipPemohon ? getKapalStockList(stockKapalId) : Promise.resolve(null),
      isShipPemohon
        ? Promise.resolve([])
        : db.item.findMany({
            where: {
              aktif: true,
              kapalId: pusat.id,
              tanggalKedaluwarsa: { not: null, lte: expiryHorizonDate },
            },
            orderBy: { tanggalKedaluwarsa: "asc" },
            take: 10,
            select: {
              id: true,
              kode: true,
              nama: true,
              satuan: true,
              tanggalKedaluwarsa: true,
            },
          }),
    ]);

  const totalItems = isShipPemohon
    ? shipStockList!.length
    : catalogCount;
  const stocks = isShipPemohon
    ? new Map<string, number>()
    : await getStockMap(
        activeItems.map((item) => item.id),
        pusat.id,
      );
  const belowMinimum = shipStockList
    ? shipStockList
        .filter((row) => row.stock < row.stokMinimum)
        .map((row) => ({
          id: row.itemId,
          kode: row.kode,
          nama: row.nama,
          satuan: row.satuan,
          stokMinimum: row.stokMinimum,
          stock: row.stock,
          location: null,
          kapal: { kode: user.kapal?.kode ?? "", nama: user.kapal?.nama ?? "" },
        }))
        .sort((a, b) => a.stock - a.stokMinimum - (b.stock - b.stokMinimum))
    : activeItems
        .filter((item) => (stocks.get(item.id) ?? 0) < item.stokMinimum)
        .map((item) => ({
          ...item,
          stock: stocks.get(item.id) ?? 0,
        }))
        .sort((a, b) => a.stock - a.stokMinimum - (b.stock - b.stokMinimum));

  // Fase 5: ambang tetap atasan — Gudang Pusat sisa <=1 kritis; stok kapal
  // mencapai >=4 mulai menumpuk. Di samping stokMinimum di kartu bawah.
  const pusatKritis = isShipPemohon
    ? []
    : activeItems
        .filter((item) => (stocks.get(item.id) ?? 0) <= PUSAT_STOK_KRITIS)
        .map((item) => ({
          id: item.id,
          kode: item.kode,
          nama: item.nama,
          satuan: item.satuan,
          stock: stocks.get(item.id) ?? 0,
        }))
        .sort((a, b) => a.stock - b.stock)
        .slice(0, 10);
  const kapalBerlebih = !isShipPemohon || !shipStockList
    ? []
    : shipStockList
        .filter((row) => row.stock >= KAPAL_STOK_BATAS)
        .sort((a, b) => b.stock - a.stock)
        .slice(0, 10)
        .map((row) => ({
          id: row.itemId,
          kode: row.kode,
          nama: row.nama,
          satuan: row.satuan,
          stock: row.stock,
        }));

  // Peringatan kedaluwarsa (Fase 3, level item — bukan alokasi batch):
  // item pada konteks saldo actor yang kedaluwarsanya ≤30 hari lagi.
  const upcomingExpiry = shipStockList
    ? shipStockList
        .filter(
          (row) =>
            row.tanggalKedaluwarsa !== null &&
            row.tanggalKedaluwarsa <= expiryHorizonDate,
        )
        .sort(
          (a, b) =>
            (a.tanggalKedaluwarsa?.getTime() ?? 0) -
            (b.tanggalKedaluwarsa?.getTime() ?? 0),
        )
        .slice(0, 10)
        .map((row) => ({
          id: row.itemId,
          kode: row.kode,
          nama: row.nama,
          satuan: row.satuan,
          stock: row.stock,
          tanggalKedaluwarsa: row.tanggalKedaluwarsa as Date,
        }))
    : expiryItems.map((item) => ({
        id: item.id,
        kode: item.kode,
        nama: item.nama,
        satuan: item.satuan,
        stock: stocks.get(item.id) ?? 0,
        tanggalKedaluwarsa: item.tanggalKedaluwarsa as Date,
      }));

  const refIds = [
    ...new Set(
      latest
        .map((movement) => movement.refId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [refRequests, refReceipts, refStocktakes] = refIds.length
    ? await Promise.all([
        db.goodsRequest.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
        db.goodsReceipt.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomorSurat: true },
        }),
        db.stocktakeSession.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
      ])
    : [[], [], []];
  const refNomor = new Map<string, string>([
    ...refRequests.map((row) => [row.id, row.nomor] as const),
    ...refReceipts.map((row) => [row.id, row.nomorSurat] as const),
    ...refStocktakes.map((row) => [row.id, row.nomor] as const),
  ]);

  const canExport = user.role === "ADMIN" || user.role === "GUDANG";
  const canOpenItemDetail = user.role === "ADMIN" || user.role === "GUDANG";

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Header & Aksi Cepat per Role */}
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 shadow-card sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">
              <Ship className="h-3 w-3" aria-hidden="true" />
              {user.kapal
                ? `${user.kapal.kode} — ${user.kapal.nama}`
                : "Semua Kapal (Global)"}
            </Badge>
            <Badge variant="outline">{user.role}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Selamat datang, {user.nama}
          </h1>
          <p className="text-sm text-secondary dark:text-slate-400">
            Ringkasan stok gudang, status permintaan, dan aktivitas mutasi terbaru.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user.role === "PEMOHON" ? (
            <>
              {user.isKoordinator ? (
                <>
                  <Link
                    href="/permintaan/tambah"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Order ke Gudang
                  </Link>
                  <Link
                    href="/usulan"
                    className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                    Usulan Masuk
                  </Link>
                </>
              ) : (
                <Link
                  href="/usulan/tambah"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Buat Usulan
                </Link>
              )}
              <Link
                href="/stok-kapal"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Boxes className="h-4 w-4" aria-hidden="true" />
                Stok &amp; Catat Pemakaian
              </Link>
              <Link
                href="/pelacakan"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                Pelacakan
              </Link>
            </>
          ) : null}

          {user.role === "GUDANG" ? (
            <>
              <Link
                href="/barang-masuk/tambah"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                <PackagePlus className="h-4 w-4" aria-hidden="true" />
                Barang Masuk
              </Link>
              <Link
                href="/permintaan-gudang"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Permintaan
              </Link>
              <Link
                href="/barang-keluar-darurat/tambah"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
              >
                <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                Darurat
              </Link>
            </>
          ) : null}

          {user.role === "APPROVER" ? (
            <>
              <Link
                href="/persetujuan"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                Persetujuan
              </Link>
              <Link
                href="/perlu-ditinjau"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <TriangleAlert className="h-4 w-4" aria-hidden="true" />
                Darurat
              </Link>
              <Link
                href="/stok-opname"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ListChecks className="h-4 w-4" aria-hidden="true" />
                Opname
              </Link>
            </>
          ) : null}

          {user.role === "ADMIN" ? (
            <>
              <Link
                href="/admin/kapal"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
              >
                <Ship className="h-4 w-4" aria-hidden="true" />
                Kapal
              </Link>
              <Link
                href="/admin/pengguna"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Pengguna
              </Link>
            </>
          ) : null}

          {canExport ? (
            <a
              href="/api/ekspor-mutasi"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Ekspor CSV
            </a>
          ) : null}
        </div>
      </div>

      {/* 4 KPI Cards */}
      <section
        aria-label="Ringkasan"
        className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2 min-[390px]:gap-4 lg:grid-cols-4"
      >
        <DashboardStatCard
          label={isShipPemohon ? "Jenis Barang di Kapal" : "Total Jenis Barang"}
          value={totalItems}
          href={isShipPemohon ? "/stok-kapal" : canOpenItemDetail ? "/barang" : "/pelacakan"}
          icon={Boxes}
          accent="accent"
          hint={isShipPemohon ? "Pernah diterima di kapal ini" : "Item aktif di katalog pusat"}
        />
        <DashboardStatCard
          label="Di Bawah Minimum"
          value={belowMinimum.length}
          href={isShipPemohon ? "/stok-kapal" : canOpenItemDetail ? "/barang" : "/pelacakan"}
          icon={TriangleAlert}
          accent={belowMinimum.length > 0 ? "danger" : undefined}
          hint={
            belowMinimum.length > 0
              ? "Perlu segera pesan ulang"
              : "Semua stok aman"
          }
        />
        <DashboardStatCard
          label={isShipPemohon ? "Order Berjalan" : "Menunggu Approval"}
          value={isShipPemohon ? activeOrderCount : waitingApproval}
          href={
            isShipPemohon
              ? "/permintaan"
              : user.role === "APPROVER"
                ? "/persetujuan"
                : "/permintaan-gudang"
          }
          icon={ClipboardCheck}
          accent={waitingApproval > 0 ? "warning" : undefined}
          hint={isShipPemohon ? "Diajukan + disetujui kantor" : "Sudah dicek gudang"}
        />
        <DashboardStatCard
          label={isShipPemohon ? "Dalam Pengiriman" : "Siap Dikeluarkan"}
          value={isShipPemohon ? inTransitCount : waitingIssued}
          href={
            isShipPemohon
              ? "/permintaan"
              : user.role === "GUDANG"
                ? "/permintaan-gudang"
                : "/permintaan"
          }
          icon={PackageCheck}
          hint={isShipPemohon ? "Siap dikonfirmasi terima" : "Disetujui, tunggu keluar"}
        />
      </section>

      {upcomingExpiry.length > 0 ? (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <TriangleAlert className="h-5 w-5 text-warning" aria-hidden="true" />
              Mendekati Kedaluwarsa (≤30 hari)
              <Badge variant="warning">{upcomingExpiry.length}</Badge>
            </CardTitle>
            <CardDescription>
              Periksa stok ini lebih dulu sebelum memesan yang baru.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {upcomingExpiry.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.nama}
                    </p>
                    <p className="font-mono text-xs text-secondary dark:text-slate-400">
                      {item.kode} · kedaluwarsa{" "}
                      {item.tanggalKedaluwarsa.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-warning">
                    {item.stock} {item.satuan}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {isShipPemohon && kapalBerlebih.length > 0 ? (
        <Card className="border-amber-200 dark:border-amber-900">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <TriangleAlert className="h-5 w-5 text-warning" aria-hidden="true" />
              Stok Kapal Berlebih (≥{KAPAL_STOK_BATAS})
              <Badge variant="warning">{kapalBerlebih.length}</Badge>
            </CardTitle>
            <CardDescription>
              Barang berikut stoknya di kapal sudah mencapai batas{" "}
              {KAPAL_STOK_BATAS}+. Pertimbangkan tidak meng-order lagi dulu
              agar stok tidak menumpuk di gudang kapal.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {kapalBerlebih.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.nama}
                    </p>
                    <p className="font-mono text-xs text-secondary dark:text-slate-400">
                      {item.kode}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-warning">
                    {item.stock} {item.satuan}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!isShipPemohon && pusatKritis.length > 0 ? (
        <Card className="border-red-200 dark:border-red-900">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <TriangleAlert className="h-5 w-5 text-danger" aria-hidden="true" />
              Gudang Pusat Kritis (sisa ≤{PUSAT_STOK_KRITIS})
              <Badge variant="danger">{pusatKritis.length}</Badge>
            </CardTitle>
            <CardDescription>
              Barang berikut sisa stok Gudang Pusatnya sudah ≤{" "}
              {PUSAT_STOK_KRITIS}. Perlu segera pengadaan sebelum kosong.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {pusatKritis.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3"
                >
                  <div className="min-w-0">
                    {canOpenItemDetail ? (
                      <Link
                        href={`/barang/${item.id}`}
                        className="truncate text-sm font-semibold text-foreground hover:text-accent hover:underline"
                      >
                        {item.nama}
                      </Link>
                    ) : (
                      <p className="truncate text-sm font-semibold text-foreground">
                        {item.nama}
                      </p>
                    )}
                    <p className="font-mono text-xs text-secondary dark:text-slate-400">
                      {item.kode}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-bold tabular-nums text-danger dark:text-red-300">
                    {item.stock} {item.satuan}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Grid 2 Kolom: 10 Mutasi Terbaru + Barang Di Bawah Minimum */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Kiri: 10 Mutasi Terbaru */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex-col items-start gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-5">
            <div>
              <CardTitle className="text-base">10 Mutasi Terbaru</CardTitle>
              <CardDescription>
                Riwayat arus keluar, masuk, dan penyesuaian stok terakhir.
              </CardDescription>
            </div>
            <Link
              href="/pelacakan"
              className="-mx-1 inline-flex min-h-11 shrink-0 items-center px-1 text-xs font-semibold text-accent hover:underline"
            >
              Lacak semua →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {latest.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-secondary dark:text-slate-400">
                Belum ada mutasi stok tercatat.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {latest.map((movement) => {
                  const isMasuk = movement.tipe === MovementType.MASUK;
                  const isKeluar = movement.tipe === MovementType.KELUAR;
                  const refLabel = movement.refId
                    ? (refNomor.get(movement.refId) ??
                      movementRefLabel(movement.refType))
                    : movementRefLabel(movement.refType);

                  return (
                    <div
                      key={movement.id}
                      className="flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-slate-50/80 sm:gap-3.5 sm:px-5 dark:hover:bg-slate-800/40"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isMasuk
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : isKeluar
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                              : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                        }`}
                      >
                        {isMasuk ? (
                          <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
                        ) : isKeluar ? (
                          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <SlidersHorizontal
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {canOpenItemDetail ? (
                            <Link
                              href={`/barang/${movement.item.id}`}
                              className="text-sm font-semibold break-words text-foreground hover:text-accent hover:underline"
                            >
                              {movement.item.nama}
                            </Link>
                          ) : (
                            <span className="text-sm font-semibold break-words text-foreground">
                              {movement.item.nama}
                            </span>
                          )}
                          {!user.kapal ? (
                            <Badge variant="outline">{movement.kapal.kode}</Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-secondary dark:text-slate-400">
                          <span className="font-mono">{movement.item.kode}</span>
                          {refLabel ? ` · ${refLabel}` : ""} ·{" "}
                          {movement.user.nama}
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span
                          className={`block text-sm font-bold tabular-nums ${
                            isMasuk
                              ? "text-emerald-700 dark:text-emerald-400"
                              : isKeluar
                                ? "text-rose-700 dark:text-rose-400"
                                : "text-amber-700 dark:text-amber-400"
                          }`}
                        >
                          {signedAmount(movement.tipe, movement.jumlah)}{" "}
                          {movement.item.satuan}
                        </span>
                        <span className="block text-[11px] tabular-nums text-secondary dark:text-slate-400">
                          {movement.waktu.toISOString().slice(0, 16).replace("T", " ")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Kanan: Barang di Bawah Stok Minimum */}
        <Card className="lg:col-span-5">
          <CardHeader className="flex-col items-start gap-2 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:p-5">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                Stok di Bawah Minimum
                {belowMinimum.length > 0 ? (
                  <Badge variant="danger">{belowMinimum.length}</Badge>
                ) : null}
              </CardTitle>
              <CardDescription>
                Barang yang perlu dipantau untuk pemesanan ulang.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {belowMinimum.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                  <PackageCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-medium text-foreground">
                  Semua stok aman
                </p>
                <p className="mt-0.5 text-xs text-secondary dark:text-slate-400">
                  Tidak ada barang aktif yang berada di bawah batas minimum.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border sm:max-h-[460px] sm:overflow-y-auto">
                {belowMinimum.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-3 py-3.5 transition-colors hover:bg-red-50/40 sm:px-5 dark:hover:bg-red-950/20"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {canOpenItemDetail ? (
                          <Link
                            href={`/barang/${item.id}`}
                            className="truncate text-sm font-semibold text-foreground hover:text-accent hover:underline"
                          >
                            {item.nama}
                          </Link>
                        ) : (
                          <span className="truncate text-sm font-semibold text-foreground">
                            {item.nama}
                          </span>
                        )}
                        {!user.kapal ? (
                          <Badge variant="outline">{item.kapal.kode}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-secondary dark:text-slate-400">
                        <span className="font-mono">{item.kode}</span> ·{" "}
                        {item.location ? item.location.kode : "Tanpa lokasi"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-bold tabular-nums text-danger dark:text-red-300">
                        {item.stock} / {item.stokMinimum} {item.satuan}
                      </p>
                      <Badge variant="danger" className="mt-0.5">
                        Kurang {item.stokMinimum - item.stock}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Snapshot lokal offline (collapsible agar dashboard tetap ringkas) */}
      <LocalStockSnapshot
        userId={user.id}
        kapalId={stockKapalId}
        showLocation={!isShipPemohon}
      />
    </main>
  );
}
