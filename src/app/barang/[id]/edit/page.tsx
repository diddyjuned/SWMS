import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import ItemForm from "@/components/ItemForm";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian barang Anda.",
  kode: "Kode barang sudah dipakai barang lain.",
};

export default function EditBarangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <EditBarangContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function EditBarangContent({ params, searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const item = await db.item.findUnique({
    where: { id: parsedId.data },
    select: {
      id: true,
      kapalId: true,
      kode: true,
      nama: true,
      spesifikasi: true,
      satuan: true,
      kategori: true,
      kodeImpa: true,
      partNumber: true,
      fotoUrl: true,
      departemen: true,
      tanggalKedaluwarsa: true,
      stokMinimum: true,
      locationId: true,
    },
  });
  if (!item || !canAccessKapal(user, item.kapalId)) {
    redirect("/barang?error=tidak-ditemukan");
  }
  const locations = await db.location.findMany({
    where: { kapalId: item.kapalId },
    orderBy: { kode: "asc" },
    select: { id: true, kode: true, nama: true },
  });

  const { error } = await searchParams;
  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href={`/barang/${item.id}`}
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Detail Barang
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Ubah Barang
        </h1>
      </div>
      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      <ItemForm
        userId={user.id}
        locations={locations}
        itemId={item.id}
        values={{
          kode: item.kode,
          nama: item.nama,
          spesifikasi: item.spesifikasi,
          satuan: item.satuan,
          kategori: item.kategori,
          kodeImpa: item.kodeImpa,
          partNumber: item.partNumber,
          fotoUrl: item.fotoUrl,
          departemen: item.departemen,
          tanggalKedaluwarsa: item.tanggalKedaluwarsa
            ? item.tanggalKedaluwarsa.toISOString().slice(0, 10)
            : null,
          stokMinimum: item.stokMinimum,
          locationId: item.locationId,
        }}
      />
    </main>
  );
}
