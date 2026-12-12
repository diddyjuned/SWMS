import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MovementType } from "@prisma/client";
import { db } from "@/lib/db";
import { getStock } from "@/lib/stock";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";
import ItemActions from "@/components/ItemActions";
import StockMovementTable from "@/components/business/StockMovementTable";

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
      stokMinimum: true,
      aktif: true,
      location: { select: { kode: true, nama: true } },
      movements: {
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
  const stock = await getStock(item.id);
  const belowMinimum = stock < item.stokMinimum;

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    typeof sukses === "string" ? SUCCESS_MESSAGES[sukses] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link href="/barang" className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300">
          ← Daftar Barang
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {item.nama}
          </h1>
          {!item.aktif ? (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Nonaktif
            </span>
          ) : null}
          {belowMinimum ? (
            <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
              Di bawah stok minimum
            </span>
          ) : null}
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">{item.kode}</p>
      </div>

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

      <section
        aria-label="Stok saat ini"
        className="rounded-xl border border-slate-200 px-4 py-4 dark:border-slate-800"
      >
        <p className="text-sm text-slate-500 dark:text-slate-400">Stok saat ini</p>
        <p className="text-3xl font-bold text-slate-900 dark:text-slate-50">
          {stock} <span className="text-lg font-semibold">{item.satuan}</span>
        </p>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Stok minimum: {item.stokMinimum} {item.satuan}
          {belowMinimum
            ? " — di bawah stok minimum, perlu pesan ulang."
            : ""}
        </p>
      </section>

      <dl className="flex flex-col gap-2 rounded-xl border border-slate-200 px-4 py-4 text-slate-700 dark:border-slate-800 dark:text-slate-200">
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Kode</dt>
          <dd>{item.kode}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Kapal</dt>
          <dd>
            {item.kapal.kode} — {item.kapal.nama}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Spesifikasi</dt>
          <dd>{item.spesifikasi ?? "-"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Kategori</dt>
          <dd>{item.kategori ?? "-"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Satuan</dt>
          <dd>{item.satuan}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Kode IMPA</dt>
          <dd>{item.kodeImpa ?? "-"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Maker Part No.</dt>
          <dd>{item.partNumber ?? "-"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Lokasi rak</dt>
          <dd>
            {item.location
              ? `${item.location.kode} (${item.location.nama})`
              : "Tanpa lokasi"}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-32 shrink-0 font-medium text-slate-500 dark:text-slate-400">Status</dt>
          <dd>{item.aktif ? "Aktif" : "Nonaktif"}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-3">
        <Link
          href={`/barang/${item.id}/edit`}
          className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-5 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Ubah Barang
        </Link>
        <a
          href={`/api/ekspor-mutasi?itemId=${item.id}`}
          className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-5 font-medium text-slate-800 dark:border-slate-700 dark:text-slate-100"
        >
          Ekspor Mutasi CSV
        </a>
        <ItemActions userId={user.id} itemId={item.id} aktif={item.aktif} />
      </div>

      <section aria-labelledby="riwayat-mutasi" className="flex flex-col gap-3">
        <h2 id="riwayat-mutasi" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Riwayat Mutasi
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
            refLabel: `${movement.refType ?? "-"}${movement.refId ? ` · ${movement.refId.slice(0, 8)}` : ""}`,
            userLabel: `${movement.user.nama} (${movement.user.username})`,
          }))}
        />
      </section>
    </main>
  );
}
