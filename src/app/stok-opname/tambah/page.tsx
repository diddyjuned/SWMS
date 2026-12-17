import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import StocktakeCreateForm from "@/components/StocktakeCreateForm";
import Alert from "@/components/ui/Alert";

export default function TambahStokOpnamePage() {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <TambahStokOpnameContent />
    </Suspense>
  );
}

async function TambahStokOpnameContent() {
  const user = await requireRole("GUDANG", "PEMOHON");

  const pusat = await getPusatKapal(db);
  // Pemohon menghitung seluruh stok kapalnya (tidak ada rak pusat);
  // gudang pusat memilih rak pusat seperti sebelumnya.
  const locations =
    user.role === "PEMOHON"
      ? []
      : await db.location.findMany({
          where: { kapalId: pusat.id },
          orderBy: { kode: "asc" },
          take: 500,
          select: {
            id: true,
            kode: true,
            nama: true,
            kapal: { select: { kode: true } },
          },
        });

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
      <div>
        <Link
          href="/stok-opname"
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm font-medium text-secondary hover:underline dark:text-slate-300"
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
      {user.role === "PEMOHON" && !user.isKoordinator ? (
        <Alert variant="warning">
          Sesi opname kapal hanya dapat dibuat oleh koordinator kapal. Kru
          tetap dapat membantu menghitung pada sesi yang dibuat koordinator.
        </Alert>
      ) : (
        <StocktakeCreateForm
          userId={user.id}
          locations={locations.map((location) => ({
            id: location.id,
            kode: location.kode,
            nama: location.nama,
          }))}
        />
      )}
    </main>
  );
}
