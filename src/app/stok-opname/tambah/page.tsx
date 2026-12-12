import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import StocktakeCreateForm from "@/components/StocktakeCreateForm";

export default function TambahStokOpnamePage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahStokOpnameContent />
    </Suspense>
  );
}

async function TambahStokOpnameContent() {
  const user = await requireRole("GUDANG");

  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};
  const [locations, kapals] = await Promise.all([
    db.location.findMany({
      where: kapalScope,
      orderBy: { kode: "asc" },
      take: 500,
      select: {
        id: true,
        kode: true,
        nama: true,
        kapal: { select: { kode: true } },
      },
    }),
    user.kapalId
      ? Promise.resolve([])
      : db.kapal.findMany({
          where: { aktif: true },
          orderBy: { kode: "asc" },
          select: { id: true, kode: true, nama: true },
        }),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/stok-opname"
          className="text-sm font-medium text-secondary hover:underline dark:text-slate-300"
        >
          ← Stok Opname
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Buat Sesi Stok Opname
        </h1>
        <p className="mt-1 text-sm text-secondary dark:text-slate-400">
          Snapshot stok sistem diambil saat sesi dibuat. Perubahan stok
          setelah itu akan terdeteksi saat pengajuan/posting.
        </p>
      </div>
      <StocktakeCreateForm
        userId={user.id}
        locations={locations.map((location) => ({
          id: location.id,
          kode: location.kode,
          nama: user.kapalId
            ? location.nama
            : `${location.nama} (${location.kapal.kode})`,
        }))}
        kapals={kapals}
      />
    </main>
  );
}
