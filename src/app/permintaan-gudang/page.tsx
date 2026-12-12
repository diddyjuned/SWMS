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

export default function PermintaanGudangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PermintaanGudangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PermintaanGudangContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  const { error } = await searchParams;

  const requests = await db.goodsRequest.findMany({
    where: user.kapalId ? { kapalId: user.kapalId } : {},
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
      peminta: { select: { nama: true, username: true } },
      items: { select: { jumlahDiminta: true } },
    },
  });
  // DIAJUKAN selalu di atas agar cepat dicek.
  const sorted = [...requests].sort((a, b) => {
    const rank = (status: string) => (status === "DIAJUKAN" ? 0 : 1);
    return rank(a.status) - rank(b.status);
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Permintaan Masuk
      </h1>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}

      {sorted.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada permintaan dari peminta.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((request) => {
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
                    href={`/permintaan-gudang/${request.id}`}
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
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
