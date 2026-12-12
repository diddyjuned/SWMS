import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import LocationForm from "@/components/LocationForm";
import LocationDeleteButton from "@/components/LocationDeleteButton";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali kode dan nama lokasi.",
  dipakai: "Lokasi tidak dapat dihapus karena masih dipakai barang. Pindahkan barangnya dulu.",
  "tidak-ditemukan": "Lokasi tidak ditemukan.",
};

const SUCCESS_MESSAGES: Record<string, string> = {
  ditambah: "Lokasi berhasil ditambahkan.",
  diubah: "Perubahan lokasi berhasil disimpan.",
  dihapus: "Lokasi berhasil dihapus.",
};

export default function LokasiPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <LokasiContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LokasiContent({ searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");
  const { error, sukses } = await searchParams;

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
        kapal: { select: { kode: true, nama: true } },
        _count: { select: { items: true } },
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

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    typeof sukses === "string" ? SUCCESS_MESSAGES[sukses] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Lokasi Rak/Bin
      </h1>

      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      {successMessage ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          {successMessage}
        </p>
      ) : null}

      <section aria-labelledby="tambah-lokasi" className="flex max-w-md flex-col gap-4">
        <h2 id="tambah-lokasi" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Tambah Lokasi
        </h2>
        <LocationForm userId={user.id} kapals={kapals} />
      </section>

      <section aria-labelledby="daftar-lokasi" className="flex flex-col gap-3">
        <h2 id="daftar-lokasi" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Daftar Lokasi ({locations.length})
        </h2>
        {locations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
            Belum ada lokasi. Tambahkan lokasi rak/bin pertama di atas.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {locations.map((location) => (
              <li
                key={location.id}
                className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-50">
                    {location.kode} — {location.nama}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Dipakai {location._count.items} barang
                    {!user.kapalId ? ` · ${location.kapal.kode}` : ""}
                  </p>
                </div>
                <Link
                  href={`/lokasi/${location.id}/edit`}
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
                >
                  Ubah
                </Link>
                <LocationDeleteButton
                  userId={user.id}
                  locationId={location.id}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
