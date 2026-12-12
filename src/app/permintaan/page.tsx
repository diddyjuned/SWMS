import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";

export default function PermintaanPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PermintaanContent />
    </Suspense>
  );
}

async function PermintaanContent() {
  const user = await requireRole("PEMINTA");

  const requests = await db.goodsRequest.findMany({
    where: {
      pemintaId: user.id,
      ...(user.kapalId ? { kapalId: user.kapalId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      keperluan: true,
      status: true,
      isEmergency: true,
      perluPengadaan: true,
      createdAt: true,
      items: { select: { jumlahDiminta: true } },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Permintaan Saya
        </h1>
        <Link
          href="/permintaan/tambah"
          className="ml-auto inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Buat Permintaan
        </Link>
      </div>

      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada permintaan. Tekan “Buat Permintaan” untuk mengajukan
          permintaan barang pertama.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => {
            const totalQty = request.items.reduce(
              (total, item) => total + item.jumlahDiminta,
              0,
            );
            return (
              <li
                key={request.id}
                className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/permintaan/${request.id}`}
                    className="font-semibold text-slate-900 hover:underline dark:text-slate-50"
                  >
                    {request.nomor}
                  </Link>
                  <RequestStatusBadge
                    status={request.status}
                    isEmergency={request.isEmergency}
                    perluPengadaan={request.perluPengadaan}
                  />
                </div>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {request.keperluan}
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {request.createdAt.toISOString().slice(0, 10)} ·{" "}
                  {request.items.length} jenis barang · total {totalQty} pcs
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
