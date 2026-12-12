import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";

type PageProps = {
  searchParams: Promise<{ sukses?: string | string[] }>;
};

export default function BarangKeluarDaruratPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <BarangKeluarDaruratContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function BarangKeluarDaruratContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  const { sukses } = await searchParams;

  const records = await db.goodsRequest.findMany({
    where: {
      isEmergency: true,
      pemintaId: user.id,
      ...(user.kapalId ? { kapalId: user.kapalId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      status: true,
      isEmergency: true,
      alasanDarurat: true,
      dipakaiOleh: true,
      ditinjauPada: true,
      ditinjauOleh: { select: { nama: true, username: true } },
      createdAt: true,
      items: {
        select: {
          jumlahDikeluarkan: true,
          item: { select: { kode: true, nama: true, satuan: true } },
        },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Barang Keluar Darurat
        </h1>
        <Link
          href="/barang-keluar-darurat/tambah"
          className="ml-auto inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Catat Darurat
        </Link>
      </div>

      {sukses === "darurat-dibuat" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Barang keluar darurat berhasil dicatat dan stok sudah berkurang.
          Catatan ini menunggu ditinjau approver/admin.
        </p>
      ) : null}

      <p className="text-sm text-slate-600 dark:text-slate-300">
        Form ini hanya untuk kebutuhan mendesak. Stok langsung terpotong dan
        catatan muncul di daftar <strong>Perlu Ditinjau</strong> untuk
        approver/admin.
      </p>

      {records.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang keluar darurat yang Anda catat.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {records.map((record) => (
            <li
              key={record.id}
              className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {record.nomor}
                </span>
                <RequestStatusBadge
                  status={record.status}
                  isEmergency={record.isEmergency}
                />
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    record.ditinjauPada
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                      : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  }`}
                >
                  {record.ditinjauPada
                    ? `Ditinjau ${record.ditinjauOleh?.nama ?? ""}`
                    : "Belum ditinjau"}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {record.items
                  .map(
                    (row) =>
                      `${row.item.nama} (${row.item.kode}) x${row.jumlahDikeluarkan} ${row.item.satuan}`,
                  )
                  .join(", ")}
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {record.createdAt.toISOString().slice(0, 10)} · Alasan:{" "}
                {record.alasanDarurat ?? "-"} · Dipakai oleh:{" "}
                {record.dipakaiOleh ?? "-"}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
