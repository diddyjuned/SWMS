import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { ArrowLeft } from "lucide-react";
import RequestForm from "@/components/RequestForm";
import Alert from "@/components/ui/Alert";
import Card, { CardContent } from "@/components/ui/Card";

type PageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali keperluan permintaan Anda.",
  item: "Periksa daftar barang: pilih barang dari master dan jumlah harus lebih dari 0.",
};

export default function TambahPermintaanPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <TambahPermintaanContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahPermintaanContent({ searchParams }: PageProps) {
  const user = await requireRole("PEMINTA");
  await io();
  const clientUuid = randomUUID();
  const { error } = await searchParams;

  const masterItems = await db.item.findMany({
    where: {
      aktif: true,
      ...(user.kapalId ? { kapalId: user.kapalId } : {}),
    },
    orderBy: [{ nama: "asc" }, { kode: "asc" }],
    select: {
      id: true,
      kode: true,
      nama: true,
      satuan: true,
      kapal: { select: { kode: true } },
      location: { select: { kode: true } },
    },
  });
  const stocks = await getStockMap(masterItems.map((item) => item.id));
  const items = masterItems.map((item) => ({
    id: item.id,
    label: `${item.kode} — ${item.nama} (${item.location?.kode ?? "Tanpa lokasi"}, stok ${stocks.get(item.id) ?? 0} ${item.satuan}${!user.kapalId ? `, ${item.kapal.kode}` : ""})`,
  }));

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/permintaan"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Permintaan Saya
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Buat Permintaan
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Pilih barang yang dibutuhkan beserta keperluan dan mesin/aset tujuan.
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      <Card>
        <CardContent className="p-6">
          {items.length === 0 ? (
            <p className="py-6 text-center text-sm text-secondary dark:text-slate-400">
              Belum ada barang aktif di master. Hubungi petugas gudang/admin.
            </p>
          ) : (
            <RequestForm userId={user.id} items={items} clientUuid={clientUuid} />
          )}
        </CardContent>
      </Card>
    </main>
  );
}
