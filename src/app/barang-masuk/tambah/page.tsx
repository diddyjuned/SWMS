import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { requireRole } from "@/lib/auth/dal";
import { getPusatKapal } from "@/lib/kapal";
import { ArrowLeft } from "lucide-react";
import GoodsReceiptForm from "@/components/GoodsReceiptForm";
import Alert from "@/components/ui/Alert";
import Card, { CardContent } from "@/components/ui/Card";

type PageProps = {
  searchParams: Promise<{ error?: string | string[]; item?: string | string[] }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali nomor surat, tanggal, dan pengirim.",
  nomor: "Nomor surat sudah pernah digunakan. Periksa nomor surat pengantar atau kosongkan untuk nomor otomatis.",
  item: "Periksa daftar item: pilih barang dari master dan jumlah harus lebih dari 0.",
  foto: "Foto harus berformat JPG, PNG, atau WebP dan berukuran maksimal 5 MB.",
};

export default function TambahBarangMasukPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-4 py-8 text-center">Memuat…</main>}>
      <TambahBarangMasukContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function TambahBarangMasukContent({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG");
  await io();
  const clientUuid = randomUUID();
  const defaultTanggal = new Date().toISOString().slice(0, 10);
  const { error, item } = await searchParams;
  const initialItemId = typeof item === "string" ? item : undefined;

  const pusat = await getPusatKapal(db);
  const locations = await db.location.findMany({
    where: { kapalId: pusat.id },
    orderBy: { kode: "asc" },
    select: { id: true, kode: true, nama: true },
  });
  const masterItems = await db.item.findMany({
    where: {
      aktif: true,
      kapalId: pusat.id,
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
  const stocks = await getStockMap(
    masterItems.map((item) => item.id),
    pusat.id,
  );

  const items = masterItems.map((item) => ({
    id: item.id,
    label: `${item.kode} — ${item.nama} (${item.location?.kode ?? "Tanpa lokasi"}, stok ${stocks.get(item.id) ?? 0} ${item.satuan})`,
  }));

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href="/barang-masuk"
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Riwayat Barang Masuk
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground">
          Input Barang Masuk
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Catat barang berdasarkan surat pengantar. Stok bertambah otomatis
          setelah disimpan.
        </p>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}

      <Card>
        <CardContent className="p-6">
          <GoodsReceiptForm
            userId={user.id}
            items={items}
            clientUuid={clientUuid}
            defaultTanggal={defaultTanggal}
            locations={locations}
            initialItemId={initialItemId}
          />
        </CardContent>
      </Card>
    </main>
  );
}
