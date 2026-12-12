import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";

export default function BarangMasukPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <BarangMasukContent />
    </Suspense>
  );
}

async function BarangMasukContent() {
  const user = await requireRole("GUDANG");

  const receipts = await db.goodsReceipt.findMany({
    where: user.kapalId ? { kapalId: user.kapalId } : {},
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      nomorSurat: true,
      tanggal: true,
      pengirim: true,
      fotoUrl: true,
      createdAt: true,
      creator: { select: { nama: true, username: true } },
      items: { select: { jumlah: true } },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Riwayat Barang Masuk
        </h1>
        <Link
          href="/barang-masuk/tambah"
          className="ml-auto inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Input Barang Masuk
        </Link>
      </div>

      {receipts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang masuk. Tekan “Input Barang Masuk” untuk mencatat
          surat pengantar pertama.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {receipts.map((receipt) => {
            const totalQty = receipt.items.reduce(
              (total, item) => total + item.jumlah,
              0,
            );
            return (
              <li
                key={receipt.id}
                className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <Link
                  href={`/barang-masuk/${receipt.id}`}
                  className="font-semibold text-slate-900 hover:underline dark:text-slate-50"
                >
                  {receipt.nomorSurat}
                </Link>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {receipt.tanggal.toISOString().slice(0, 10)} · Pengirim:{" "}
                  {receipt.pengirim}
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {receipt.items.length} jenis barang · total {totalQty} pcs · oleh{" "}
                  {receipt.creator.nama} ({receipt.creator.username})
                  {receipt.fotoUrl ? " · ada foto surat" : ""}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
