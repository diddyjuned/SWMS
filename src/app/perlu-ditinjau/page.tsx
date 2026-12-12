import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import RequestStatusBadge from "@/components/RequestStatusBadge";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  "tidak-ditemukan": "Catatan darurat tidak ditemukan.",
};

export default function PerluDitinjauPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PerluDitinjauContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PerluDitinjauContent({ searchParams }: PageProps) {
  const user = await requireRole("APPROVER", "ADMIN");
  const { error } = await searchParams;

  const records = await db.goodsRequest.findMany({
    where: {
      isEmergency: true,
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
      peminta: { select: { nama: true, username: true } },
      items: {
        select: {
          jumlahDikeluarkan: true,
          item: { select: { kode: true, nama: true, satuan: true } },
        },
      },
    },
  });
  const pending = records.filter((record) => !record.ditinjauPada);

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Perlu Ditinjau — Barang Keluar Darurat
      </h1>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}

      <p className="text-sm text-slate-600 dark:text-slate-300">
        Menunggu ditinjau: <strong>{pending.length}</strong> catatan.
      </p>

      {records.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang keluar darurat yang tercatat.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {records.map((record) => (
            <li
              key={record.id}
              className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/perlu-ditinjau/${record.id}`}
                  className="font-semibold text-slate-900 hover:underline dark:text-slate-50"
                >
                  {record.nomor}
                </Link>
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
                  {record.ditinjauPada ? "Sudah ditinjau" : "Belum ditinjau"}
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
                {record.createdAt.toISOString().slice(0, 10)} · Dicatat:{" "}
                {record.peminta.nama} ({record.peminta.username}) · Alasan:{" "}
                {record.alasanDarurat ?? "-"} · Dipakai oleh:{" "}
                {record.dipakaiOleh ?? "-"}
              </p>
              {record.ditinjauPada ? (
                <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                  Ditinjau oleh {record.ditinjauOleh?.nama ?? "-"} (
                  {record.ditinjauOleh?.username ?? "-"}) pada{" "}
                  {record.ditinjauPada.toISOString().slice(0, 16).replace("T", " ")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
