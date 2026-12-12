import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { CreateKapalForm, ToggleKapalButton } from "@/components/KapalForms";

export default function AdminKapalPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <AdminKapalContent />
    </Suspense>
  );
}

async function AdminKapalContent() {
  const admin = await requireRole("ADMIN");
  const isGlobalAdmin = !admin.kapalId;

  // Admin terikat hanya melihat kapalnya; admin global melihat semua kapal.
  const kapals = await db.kapal.findMany({
    where: admin.kapalId ? { id: admin.kapalId } : {},
    orderBy: { kode: "asc" },
    take: 100,
    select: {
      id: true,
      kode: true,
      nama: true,
      aktif: true,
      _count: {
        select: { users: true, items: true, goodsRequests: true },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Kelola Kapal
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Setiap kapal adalah gudang terpisah: stok, riwayat, dan pengguna
          kapal tidak saling terlihat. Setelah kapal dibuat, buat akun
          kapalnya lewat Admin → Pengguna (pilih kapal ini).
        </p>
      </div>

      {isGlobalAdmin ? (
        <section aria-labelledby="tambah-kapal" className="flex flex-col gap-4">
          <h2 id="tambah-kapal" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            Tambah Kapal
          </h2>
          <CreateKapalForm userId={admin.id} />
        </section>
      ) : (
        <p role="status" className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700 dark:bg-slate-900 dark:text-slate-200">
          Anda admin untuk {kapals[0]?.kode} — {kapals[0]?.nama}. Penambahan
          dan penonaktifan kapal hanya dilakukan ADMIN global (darat).
        </p>
      )}

      <section aria-labelledby="daftar-kapal" className="flex flex-col gap-3">
        <h2 id="daftar-kapal" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Daftar Kapal ({kapals.length})
        </h2>
        {kapals.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Belum ada kapal. Tambahkan kapal pertama di atas.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {kapals.map((kapal) => (
              <li
                key={kapal.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-50">
                    {kapal.kode} — {kapal.nama}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {kapal.aktif ? "Aktif" : "Nonaktif"} · {kapal._count.users}{" "}
                    pengguna · {kapal._count.items} jenis barang ·{" "}
                    {kapal._count.goodsRequests} permintaan/darurat
                  </p>
                </div>
                {isGlobalAdmin ? (
                  <ToggleKapalButton
                    userId={admin.id}
                    kapalId={kapal.id}
                    aktif={kapal.aktif}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
