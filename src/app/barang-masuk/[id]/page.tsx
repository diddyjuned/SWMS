import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { clientUuidSchema } from "@/lib/validators";
import { requireRole } from "@/lib/auth/dal";
import { canAccessKapal } from "@/lib/kapal";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sukses?: string | string[] }>;
};

export default function DetailBarangMasukPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <DetailBarangMasukContent
        params={props.params}
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}

async function DetailBarangMasukContent({ params, searchParams }: PageProps) {
  const user = await requireRole("GUDANG");

  const { id } = await params;
  const parsedId = clientUuidSchema.safeParse(id);
  if (!parsedId.success) {
    redirect("/barang-masuk");
  }

  const receipt = await db.goodsReceipt.findUnique({
    where: { id: parsedId.data },
    select: {
      id: true,
      kapalId: true,
      nomorSurat: true,
      tanggal: true,
      pengirim: true,
      catatan: true,
      fotoUrl: true,
      createdAt: true,
      creator: { select: { nama: true, username: true } },
      items: {
        orderBy: { item: { nama: "asc" } },
        select: {
          jumlah: true,
          item: {
            select: { id: true, kode: true, nama: true, satuan: true },
          },
        },
      },
    },
  });
  if (!receipt || !canAccessKapal(user, receipt.kapalId)) {
    redirect("/barang-masuk");
  }

  const { sukses } = await searchParams;
  const stocks = await getStockMap(
    receipt.items.map((row) => row.item.id),
    receipt.kapalId,
  );

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-6 py-10">
      <div>
        <Link
          href="/barang-masuk"
          className="text-sm font-medium text-slate-600 hover:underline dark:text-slate-300"
        >
          ← Riwayat Barang Masuk
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-50">
          {receipt.nomorSurat}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Tanggal {receipt.tanggal.toISOString().slice(0, 10)} · Pengirim:{" "}
          {receipt.pengirim}
        </p>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Dicatat oleh {receipt.creator.nama} ({receipt.creator.username})
        </p>
      </div>

      {sukses === "ditambah" ? (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
          Barang masuk berhasil disimpan dan stok sudah bertambah.
        </p>
      ) : null}

      {receipt.catatan ? (
        <p className="rounded-xl border border-slate-200 px-4 py-3 text-slate-700 dark:border-slate-800 dark:text-slate-200">
          Catatan: {receipt.catatan}
        </p>
      ) : null}

      {receipt.fotoUrl ? (
        <figure className="flex flex-col gap-2">
          <figcaption className="font-medium text-slate-800 dark:text-slate-100">
            Foto surat pengantar
          </figcaption>
          <a href={receipt.fotoUrl} target="_blank" rel="noreferrer">
            {/* Foto upload pengguna, bukan aset yang dioptimalkan Next.js. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={receipt.fotoUrl}
              alt="Foto surat pengantar barang"
              className="max-h-96 w-full rounded-xl border border-slate-200 object-contain dark:border-slate-800"
            />
          </a>
        </figure>
      ) : null}

      <section aria-labelledby="item-masuk" className="flex flex-col gap-3">
        <h2 id="item-masuk" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Item yang Masuk
        </h2>
        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full min-w-150 text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th scope="col" className="px-4 py-2 font-medium">Barang</th>
                <th scope="col" className="px-4 py-2 font-medium">Jumlah masuk</th>
                <th scope="col" className="px-4 py-2 font-medium">Stok sekarang</th>
              </tr>
            </thead>
            <tbody>
              {receipt.items.map((row) => (
                <tr
                  key={row.item.id}
                  className="border-b border-slate-100 last:border-0 dark:border-slate-900"
                >
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                    <Link
                      href={`/barang/${row.item.id}`}
                      className="font-medium text-slate-900 hover:underline dark:text-slate-50"
                    >
                      {row.item.nama}
                    </Link>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {row.item.kode}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-semibold text-slate-900 dark:text-slate-50">
                    +{row.jumlah} {row.item.satuan}
                  </td>
                  <td className="px-4 py-2 text-slate-700 dark:text-slate-200">
                    {stocks.get(row.item.id) ?? 0} {row.item.satuan}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
