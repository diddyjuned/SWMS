import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import LocationForm from "@/components/LocationForm";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali kode dan nama lokasi.",
  kode: "Kode lokasi sudah dipakai lokasi lain.",
};

export default function EditLokasiPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <EditLokasiContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function EditLokasiContent({ params, searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/lokasi?error=tidak-ditemukan");
  }

  const location = await db.location.findUnique({
    where: { id: parsedId.data },
    select: { id: true, kapalId: true, kode: true, nama: true },
  });
  if (!location || !canAccessKapal(user, location.kapalId)) {
    redirect("/lokasi?error=tidak-ditemukan");
  }

  const { error } = await searchParams;
  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link href="/lokasi" className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300">
          ← Daftar Lokasi
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          Ubah Lokasi
        </h1>
      </div>
      {errorMessage ? (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200">
          {errorMessage}
        </p>
      ) : null}
      <LocationForm
        userId={user.id}
        locationId={location.id}
        values={{ kode: location.kode, nama: location.nama }}
      />
    </main>
  );
}
