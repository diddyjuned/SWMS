import { Suspense } from "react";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";
import Badge from "@/components/ui/Badge";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    tampilan?: string | string[];
  }>;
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
  const user = await requireRole("APPROVER");
  const { error, tampilan } = await searchParams;
  const isGlobal = !user.kapalId;
  const showAll = isGlobal && tampilan === "semua";

  // Permintaan baru masuk antrean approval setelah gudang selesai mengecek stok
  // (mencegah bypass aturan Perlu Pengadaan).
  let where: Prisma.GoodsRequestWhereInput = {
    status: "DIAJUKAN",
    gudangCheckedAt: { not: null },
  };

  if (user.kapalId) {
    // Approver onboard hanya melihat permintaan kapalnya sendiri yang bukan Perlu Pengadaan.
    where = {
      ...where,
      kapalId: user.kapalId,
      perluPengadaan: false,
    };
  } else if (!showAll) {
    // Default inbox approver darat (global): fokus pada Perlu Pengadaan ATAU
    // permintaan dari kapal yang tidak memiliki approver onboard aktif (fallback).
    const onboardApproverKapals = await db.user.findMany({
      where: {
        role: "APPROVER",
        aktif: true,
        kapalId: { not: null },
      },
      distinct: ["kapalId"],
      select: { kapalId: true },
    });
    const kapalIdsWithOnboard = onboardApproverKapals
      .map((row) => row.kapalId)
      .filter((id): id is string => Boolean(id));

    where = {
      ...where,
      OR: [
        { perluPengadaan: true },
        ...(kapalIdsWithOnboard.length > 0
          ? [{ kapalId: { notIn: kapalIdsWithOnboard } }]
          : [{}]),
      ],
    };
  }

  const requests = await db.goodsRequest.findMany({
    where,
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
      kapal: { select: { kode: true, nama: true } },
      peminta: { select: { nama: true, username: true } },
      items: { select: { jumlahDiminta: true } },
    },
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Menunggu Persetujuan
        </h1>
        {isGlobal ? (
          <div className="flex items-center gap-2 text-sm">
            <Link
              href="/persetujuan"
              className={`rounded-lg px-3 py-1.5 font-medium ${
                !showAll
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              Prioritas Darat
            </Link>
            <Link
              href="/persetujuan?tampilan=semua"
              className={`rounded-lg px-3 py-1.5 font-medium ${
                showAll
                  ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                  : "border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              Semua Kapal
            </Link>
          </div>
        ) : null}
      </div>

      {isGlobal && !showAll ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Menampilkan permintaan yang sudah dicek gudang dengan tanda Perlu
          Pengadaan atau dari kapal tanpa approver onboard.
        </p>
      ) : null}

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
                  {isGlobal ? (
                    <Badge variant="outline">{request.kapal.kode}</Badge>
                  ) : null}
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
