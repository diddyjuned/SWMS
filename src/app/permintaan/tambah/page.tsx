import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import RequestForm from "@/components/RequestForm";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali keperluan permintaan Anda.",
  item: "Periksa daftar barang: pilih barang dari master dan jumlah harus lebih dari 0.",
};

export default function TambahPermintaanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahPermintaanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahPermintaanContent({ searchParams }: PageProps) {
  const user = await requireRole("PEMINTA");
  await io();
  const clientUuid = randomUUID();
  const { error } = await searchParams;

  const masterItems = await db.item.findMany({
    where: {
      aktif: true,
      ...(user.kapalId ? { kapalId: user.kapalId } : {}),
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
  const stocks = await getStockMap(masterItems.map((item) => item.id));
  const items = masterItems.map((item) => ({
    id: item.id,
    label: `${item.kode} — ${item.nama} (${item.location?.kode ?? "Tanpa lokasi"}, stok ${stocks.get(item.id) ?? 0} ${item.satuan}${!user.kapalId ? `, ${item.kapal.kode}` : ""})`,
  }));

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/permintaan"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Permintaan Saya
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Buat Permintaan
        </h1>
      </div>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang aktif di master. Hubungi petugas gudang/admin.
        </p>
      ) : (
        <RequestForm userId={user.id} items={items} clientUuid={clientUuid} />
      )}
    </main>
  );
}
