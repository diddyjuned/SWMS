import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MovementType } from "@prisma/client";
import { db } from "@/lib/db";
import { getStock, movementRefLabel } from "@/lib/stock";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal, getPusatKapal } from "@/lib/kapal";
import ProductImage from "@/components/business/ProductImage";
import { ArrowLeft, Download, Pencil } from "lucide-react";
import ItemActions from "@/components/ItemActions";
import StockMovementTable from "@/components/business/StockMovementTable";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian barang Anda.",
  kode: "Kode barang sudah dipakai.",
  terkunci:
    "Barang tidak dapat dihapus karena sudah memiliki riwayat mutasi atau dipakai di transaksi. Gunakan Nonaktifkan.",
  "tidak-ditemukan": "Barang tidak ditemukan.",
};

const SUCCESS_MESSAGES: Record<string, string> = {
  ditambah: "Barang berhasil ditambahkan.",
  diubah: "Perubahan berhasil disimpan.",
  "status-diubah": "Status barang berhasil diperbarui.",
};

function formatSignedAmount(tipe: MovementType, jumlah: number): string {
  if (tipe === MovementType.KELUAR) {
    return `-${jumlah}`;
  }
  return jumlah >= 0 ? `+${jumlah}` : `${jumlah}`;
}

export default function DetailBarangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailBarangContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}

async function DetailBarangContent({ params, searchParams }: PageProps) {
  const user = await requireRole("ADMIN", "GUDANG");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const pusat = await getPusatKapal(db);
  const item = await db.item.findUnique({
    where: { id: parsedId.data },
    select: {
      id: true,
      kapalId: true,
      kapal: { select: { kode: true, nama: true } },
      kode: true,
      nama: true,
      spesifikasi: true,
      satuan: true,
      kategori: true,
      kodeImpa: true,
      partNumber: true,
      fotoUrl: true,
      stokMinimum: true,
      aktif: true,
      location: { select: { kode: true, nama: true } },
      movements: {
        where: { kapalId: pusat.id },
        orderBy: { waktu: "desc" },
        take: 50,
        select: {
          id: true,
          tipe: true,
          jumlah: true,
          refType: true,
          refId: true,
          waktu: true,
          user: { select: { nama: true, username: true } },
        },
      },
    },
  });
  if (!item || !canAccessKapal(user, item.kapalId)) {
    redirect("/barang?error=tidak-ditemukan");
  }

  const { error, sukses } = await searchParams;
  const stock = await getStock(item.id, item.kapalId);
  const belowMinimum = stock < item.stokMinimum;

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    typeof sukses === "string" ? SUCCESS_MESSAGES[sukses] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/barang"
            className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Daftar Barang
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold break-words tracking-tight text-foreground">
              {item.nama}
            </h1>
            {!item.aktif ? <Badge variant="secondary">Nonaktif</Badge> : null}
            {belowMinimum ? (
              <Badge variant="danger">Di bawah stok minimum</Badge>
            ) : (
              <Badge variant="success">Stok cukup</Badge>
            )}
          </div>
          <p className="mt-0.5 font-mono text-sm text-secondary dark:text-slate-400">
            {item.kode} · {item.kapal.kode} — {item.kapal.nama}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/barang/${item.id}/edit`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-teal-700"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Ubah Barang
          </Link>
          <a
            href={`/api/ekspor-mutasi?itemId=${item.id}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-surface px-4 text-sm font-semibold text-foreground transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Ekspor CSV
          </a>
          <ItemActions userId={user.id} itemId={item.id} aktif={item.aktif} />
        </div>
      </div>

      {errorMessage ? <Alert variant="error">{errorMessage}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <ProductImage
        fotoUrl={item.fotoUrl}
        alt={item.nama}
        kode={item.kode}
        className="aspect-[4/3] max-h-96 w-full rounded-xl"
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card
          className={
            belowMinimum
              ? "border-red-200 bg-red-50/40 lg:col-span-4 dark:border-red-900 dark:bg-red-950/30"
              : "lg:col-span-4"
          }
        >
          <CardHeader className="p-5 pb-2">
            <CardTitle className="text-xs font-semibold tracking-wide text-secondary uppercase dark:text-slate-400">
              Stok Saat Ini
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-1">
            <p className="text-4xl font-bold tracking-tight tabular-nums text-foreground">
              {stock}{" "}
              <span className="text-lg font-semibold text-secondary dark:text-slate-400">
                {item.satuan}
              </span>
            </p>
            <p className="mt-2 text-sm text-secondary dark:text-slate-400">
              Stok minimum:{" "}
              <strong className="text-foreground">
                {item.stokMinimum} {item.satuan}
              </strong>
              {belowMinimum
                ? " — di bawah batas minimum, perlu pesan ulang."
                : " — kondisi aman."}
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Informasi Barang</CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-secondary dark:text-slate-400">
                  Rak Gudang Pusat
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {item.location
                    ? `${item.location.kode} (${item.location.nama})`
                    : "Tanpa lokasi"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-secondary dark:text-slate-400">
                  Kategori
                </dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {item.kategori ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-secondary dark:text-slate-400">
                  Kode IMPA
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-foreground">
                  {item.kodeImpa ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-secondary dark:text-slate-400">
                  Maker Part Number
                </dt>
                <dd className="mt-0.5 font-mono font-medium text-foreground">
                  {item.partNumber ?? "—"}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-secondary dark:text-slate-400">
                  Spesifikasi
                </dt>
                <dd className="mt-0.5 text-foreground">
                  {item.spesifikasi ?? "—"}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="riwayat-mutasi" className="flex flex-col gap-3">
        <h2
          id="riwayat-mutasi"
          className="text-lg font-semibold text-foreground"
        >
          Riwayat Mutasi (50 Terakhir)
        </h2>
        <StockMovementTable
          emptyTitle="Belum ada mutasi stok untuk barang ini."
          movements={item.movements.map((movement) => ({
            id: movement.id,
            waktuLabel: movement.waktu
              .toISOString()
              .slice(0, 16)
              .replace("T", " "),
            tipeLabel: movement.tipe,
            jumlahLabel: `${formatSignedAmount(movement.tipe, movement.jumlah)} ${item.satuan}`,
            refLabel: `${movementRefLabel(movement.refType) || "-"}${movement.refId ? ` · ${movement.refId.slice(0, 8)}` : ""}`,
            userLabel: `${movement.user.nama} (${movement.user.username})`,
          }))}
        />
      </section>
    </main>
  );
}
