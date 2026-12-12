import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Permintaan tidak ditemukan.",
};

export default function PersetujuanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PersetujuanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PersetujuanContent({ searchParams }: PageProps) {
  await requireRole("APPROVER");
  const { error } = await searchParams;

  const requests = await db.goodsRequest.findMany({
    where: { status: "DIAJUKAN" },
    orderBy: { createdAt: "asc" },
    take: 50,
    select: {
      id: true,
      nomor: true,
      keperluan: true,
      status: true,
      isEmergency: true,
      perluPengadaan: true,
      catatanGudang: true,
      createdAt: true,
      peminta: { select: { nama: true, username: true } },
      items: { select: { jumlahDiminta: true } },
    },
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Menunggu Persetujuan
      </h1>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}

      {requests.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Tidak ada permintaan yang menunggu persetujuan.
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
                    href={`/persetujuan/${request.id}`}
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
                  {request.createdAt.toISOString().slice(0, 10)} · Peminta:{" "}
                  {request.peminta.nama} ({request.peminta.username}) ·{" "}
                  {request.items.length} jenis · total {totalQty} pcs
                </p>
                {request.catatanGudang ? (
                  <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">
                    Catatan gudang: {request.catatanGudang}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
