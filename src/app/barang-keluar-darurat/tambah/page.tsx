import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { inputClass } from "@/components/ItemForm";
import { createEmergencyOutboundAction } from "@/app/barang-keluar-darurat/actions";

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

const labelClass =
  "mb-1 block font-medium text-slate-800 dark:text-slate-100";

export default function TambahDaruratPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahDaruratContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahDaruratContent({ searchParams }: PageProps) {
  await requireRole("GUDANG");
  await io();
  const clientUuid = randomUUID();
  const { error, item } = await searchParams;

  const masterItems = await db.item.findMany({
    where: { aktif: true },
    orderBy: [{ nama: "asc" }, { kode: "asc" }],
    select: {
      id: true,
      kode: true,
      nama: true,
      satuan: true,
      location: { select: { kode: true } },
    },
  });
  const stocks = await getStockMap(masterItems.map((row) => row.id));

  const errorMessage =
    typeof error === "string"
      ? ERROR_MESSAGES[error] +
        (typeof item === "string" && item ? ` Item bermasalah: ${item}.` : "")
      : undefined;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/barang-keluar-darurat"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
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

      {masterItems.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada barang aktif di master.
        </p>
      ) : (
        <form action={createEmergencyOutboundAction} className="flex flex-col gap-4">
          <input type="hidden" name="clientUuid" value={clientUuid} />
          <div>
            <label htmlFor="itemId" className={labelClass}>
              Barang
            </label>
            <select id="itemId" name="itemId" required defaultValue="" className={inputClass}>
              <option value="">— Pilih barang —</option>
              {masterItems.map((itemRow) => (
                <option key={itemRow.id} value={itemRow.id}>
                  {`${itemRow.kode} — ${itemRow.nama} (${itemRow.location?.kode ?? "Tanpa lokasi"}, stok ${stocks.get(itemRow.id) ?? 0} ${itemRow.satuan})`}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="jumlah" className={labelClass}>
              Jumlah
            </label>
            <input
              id="jumlah"
              name="jumlah"
              type="number"
              required
              min={1}
              step={1}
              defaultValue={1}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="alasan" className={labelClass}>
              Alasan (wajib)
            </label>
            <textarea
              id="alasan"
              name="alasan"
              required
              minLength={3}
              rows={3}
              placeholder="Contoh: mesin utama berhenti, perlu segera."
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="dipakaiOleh" className={labelClass}>
              Siapa yang memakai
            </label>
            <input
              id="dipakaiOleh"
              name="dipakaiOleh"
              type="text"
              required
              minLength={2}
              placeholder="Nama orang yang memakai barang"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            className="min-h-13 rounded-xl bg-red-700 px-6 py-3 font-semibold text-white"
          >
            Catat & Potong Stok
          </button>
        </form>
      )}
    </main>
  );
}
