import { Suspense } from "react";
import { MovementType } from "@prisma/client";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { getCurrentUser } from "@/lib/auth/dal";
import LocalStockSnapshot from "@/components/LocalStockSnapshot";
import DashboardStatCard from "@/components/business/DashboardStatCard";
import { Boxes, ClipboardCheck, PackageCheck, TriangleAlert } from "lucide-react";

function signedAmount(tipe: MovementType, jumlah: number): string {
  if (tipe === MovementType.KELUAR) return `-${jumlah}`;
  return jumlah >= 0 ? `+${jumlah}` : `${jumlah}`;
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const user = await getCurrentUser();
  if (!user) {
    // Proxy untuk /dashboard mengalihkan yang belum masuk ke /login.
    return null;
  }

  // Pengguna terikat hanya melihat dashboard kapalnya; pengguna global
  // (APPROVER/ADMIN darat) melihat gabungan semua kapal.
  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};

  const [totalItems, waitingApproval, waitingIssued, activeItems, latest] =
    await Promise.all([
      db.item.count({ where: { aktif: true, ...kapalScope } }),
      db.goodsRequest.count({
        where: {
          status: "DIAJUKAN",
          gudangCheckedAt: { not: null },
          ...kapalScope,
          ...(user.role === "APPROVER" && user.kapalId
            ? { perluPengadaan: false }
            : {}),
        },
      }),
      db.goodsRequest.count({
        where: { status: "DISETUJUI", ...kapalScope },
      }),
      db.item.findMany({
        where: { aktif: true, ...kapalScope },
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
        where: kapalScope,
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
    ]);

  const stocks = await getStockMap(activeItems.map((item) => item.id));
  const belowMinimum = activeItems
    .filter((item) => (stocks.get(item.id) ?? 0) < item.stokMinimum)
    .map((item) => ({
      ...item,
      stock: stocks.get(item.id) ?? 0,
    }))
    .sort((a, b) => a.stock - a.stokMinimum - (b.stock - b.stokMinimum));

  const refIds = [
    ...new Set(
      latest
        .map((movement) => movement.refId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [refRequests, refReceipts] = refIds.length
    ? await Promise.all([
        db.goodsRequest.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomor: true },
        }),
        db.goodsReceipt.findMany({
          where: { id: { in: refIds } },
          select: { id: true, nomorSurat: true },
        }),
      ])
    : [[], []];
  const refNomor = new Map<string, string>([
    ...refRequests.map((row) => [row.id, row.nomor] as const),
    ...refReceipts.map((row) => [row.id, row.nomorSurat] as const),
  ]);

  const canExport = user.role === "ADMIN" || user.role === "GUDANG";

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Selamat datang, {user.nama} ({user.role})
            {user.kapal
              ? ` · ${user.kapal.kode} — ${user.kapal.nama}`
              : " · Semua Kapal"}
          </p>
        </div>
        {canExport ? (
          <a
            href="/api/ekspor-mutasi"
            className="ml-auto inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Ekspor Mutasi CSV
          </a>
        ) : null}
      </div>

      <section aria-label="Ringkasan" className="grid grid-cols-2 gap-3">
        <DashboardStatCard
          label="Total Jenis Barang"
          value={totalItems}
          href="/barang"
          icon={Boxes}
        />
        <DashboardStatCard
          label="Di Bawah Stok Minimum"
          value={belowMinimum.length}
          href="/barang"
          icon={TriangleAlert}
          accent={belowMinimum.length > 0 ? "danger" : undefined}
        />
        <DashboardStatCard
          label="Menunggu Approval"
          value={waitingApproval}
          href="/persetujuan"
          icon={ClipboardCheck}
        />
        <DashboardStatCard
          label="Menunggu Dikeluarkan"
          value={waitingIssued}
          href="/permintaan-gudang"
          icon={PackageCheck}
        />
      </section>

      <section aria-labelledby="di-bawah-minimum" className="flex flex-col gap-3">
        <h2 id="di-bawah-minimum" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Barang di Bawah Stok Minimum ({belowMinimum.length})
        </h2>
        {belowMinimum.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Semua barang aktif berada di atas atau tepat pada stok minimum.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {belowMinimum.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 px-4 py-3 dark:border-red-900"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-slate-900 dark:text-slate-50">
                    {item.nama}
                  </span>{" "}
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    {item.kode} ·{" "}
                    {item.location
                      ? `${item.location.kode} (${item.location.nama})`
                      : "Tanpa lokasi"}
                    {!user.kapal ? ` · ${item.kapal.kode}` : ""}
                  </span>
                  <span className="block text-sm text-slate-600 dark:text-slate-300">
                    Stok {item.stock} {item.satuan} · minimum{" "}
                    {item.stokMinimum} {item.satuan}
                  </span>
                </span>
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {`Kurang ${item.stokMinimum - item.stock}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="mutasi-terbaru" className="flex flex-col gap-3">
        <h2 id="mutasi-terbaru" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          10 Mutasi Terbaru
        </h2>
        {latest.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Belum ada mutasi stok.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {latest.map((movement) => (
              <li
                key={movement.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {signedAmount(movement.tipe, movement.jumlah)}{" "}
                  {movement.item.satuan}
                </span>
                <span className="min-w-0 flex-1 text-slate-700 dark:text-slate-200">
                  {movement.item.nama}{" "}
                  <span className="text-slate-500 dark:text-slate-400">
                    ({movement.item.kode}) · {movement.tipe}
                    {!user.kapal ? ` · ${movement.kapal.kode}` : ""}
                    {movement.refId
                      ? ` · ${refNomor.get(movement.refId) ?? movement.refType ?? ""}`
                      : ""}
                  </span>
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {movement.waktu.toISOString().slice(0, 16).replace("T", " ")} ·{" "}
                  {movement.user.nama}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <LocalStockSnapshot userId={user.id} kapalId={user.kapalId} />
    </main>
  );
}
