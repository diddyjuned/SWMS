import { Suspense } from "react";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { ArrowLeft } from "lucide-react";
import ItemForm from "@/components/ItemForm";
import Alert from "@/components/ui/Alert";
import Card, { CardContent } from "@/components/ui/Card";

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
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/barang"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Inventaris Barang
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Tambah Barang
        </h1>
      </div>
      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      <Card>
        <CardContent className="p-6">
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
        </CardContent>
      </Card>
    </main>
  );
}
