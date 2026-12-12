import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import ItemForm from "@/components/ItemForm";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian barang Anda.",
  kode: "Kode barang sudah dipakai. Gunakan kode lain atau kosongkan untuk generate otomatis.",
};

export default function TambahBarangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahBarangContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahBarangContent({ searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");
  const { error } = await searchParams;

  const kapalScope = user.kapalId ? { kapalId: user.kapalId } : {};
  const [locations, kapals] = await Promise.all([
    db.location.findMany({
      where: kapalScope,
      orderBy: { kode: "asc" },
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

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link href="/barang" className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300">
          ← Daftar Barang
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Tambah Barang
        </h1>
      </div>
      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      <ItemForm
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
