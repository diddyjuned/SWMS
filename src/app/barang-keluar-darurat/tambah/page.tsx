import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import EmergencyOutboundForm from "@/components/EmergencyOutboundForm";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    item?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali barang, jumlah, alasan, dan nama pemakai.",
  item: "Barang tidak ditemukan atau sedang nonaktif.",
  stok: "Jumlah yang diminta melebihi stok tersedia. Stok tidak boleh menjadi negatif.",
};

export default function TambahDaruratPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <TambahDaruratContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahDaruratContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  await io();
  const clientUuid = randomUUID();
  const { error, item } = await searchParams;

  const pusat = await getPusatKapal(db);
  const masterItems = await db.item.findMany({
    where: {
      aktif: true,
      kapalId: pusat.id,
    },
    orderBy: [{ nama: "asc" }, { kode: "asc" }],
    select: {
      id: true,
      kode: true,
      nama: true,
      satuan: true,
      kapal: { select: { kode: true } },
      location: { select: { kode: true } },
    },
  });
  const stocks = await getStockMap(
    masterItems.map((row) => row.id),
    pusat.id,
  );
  const items = masterItems.map((itemRow) => ({
    id: itemRow.id,
    label: `${itemRow.kode} — ${itemRow.nama} (${itemRow.location?.kode ?? "Tanpa lokasi"}, stok ${stocks.get(itemRow.id) ?? 0} ${itemRow.satuan})`,
  }));

  const errorMessage =
    typeof error === "string"
      ? ERROR_MESSAGES[error] +
        (typeof item === "string" && item ? ` Item bermasalah: ${item}.` : "")
      : undefined;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div>
        <Link
          href="/barang-keluar-darurat"
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Barang Keluar Darurat
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Catat Barang Keluar Darurat
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Stok langsung terpotong. Catatan wajib ditandai untuk ditinjau
          approver/admin.
        </p>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang aktif di master.
        </p>
      ) : (
        <EmergencyOutboundForm
          userId={user.id}
          items={items}
          clientUuid={clientUuid}
        />
      )}
    </main>
  );
}
