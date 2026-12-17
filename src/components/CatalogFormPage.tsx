import Link from "next/link";
import { db } from "@/lib/db";
import { getStockMap } from "@/lib/stock";
import { getPusatKapal } from "@/lib/kapal";
import { requireRole } from "@/lib/auth/dal";
import { ArrowLeft } from "lucide-react";
import CatalogOrderForm from "@/components/CatalogOrderForm";

export default async function CatalogFormPage({
  forcedMode,
}: { forcedMode?: "order" | "usulan" } = {}) {
  const user = await requireRole("PEMOHON");
  const mode = forcedMode ?? (user.isKoordinator ? "order" : "usulan");
  const pusat = await getPusatKapal(db);

  // Fase 4: katalog lengkap dikirim sekali; pencarian/kategori/departemen
  // difilter client-side di CatalogOrderForm (fallback Dexie saat offline).
  const [masterItems, categoryRows] = await Promise.all([
    db.item.findMany({
      where: { aktif: true, kapalId: pusat.id },
      orderBy: [{ nama: "asc" }, { kode: "asc" }],
      select: {
        id: true,
        kode: true,
        nama: true,
        spesifikasi: true,
        satuan: true,
        kategori: true,
        kodeImpa: true,
        partNumber: true,
        departemen: true,
        fotoUrl: true,
        tanggalKedaluwarsa: true,
      },
    }),
    db.item.findMany({
      where: { aktif: true, kapalId: pusat.id, kategori: { not: null } },
      distinct: ["kategori"],
      orderBy: { kategori: "asc" },
      take: 100,
      select: { kategori: true },
    }),
  ]);

  const itemIds = masterItems.map((item) => item.id);
  const [pusatStocks, shipStocks] = await Promise.all([
    getStockMap(itemIds, pusat.id),
    user.kapalId
      ? getStockMap(itemIds, user.kapalId)
      : Promise.resolve(new Map<string, number>()),
  ]);

  const products = masterItems.map((item) => ({
    id: item.id,
    kode: item.kode,
    nama: item.nama,
    spesifikasi: item.spesifikasi,
    satuan: item.satuan,
    kategori: item.kategori,
    kodeImpa: item.kodeImpa,
    partNumber: item.partNumber,
    departemen: item.departemen,
    fotoUrl: item.fotoUrl,
    tanggalKedaluwarsa: item.tanggalKedaluwarsa
      ? item.tanggalKedaluwarsa.toISOString().slice(0, 10)
      : null,
    stokPusat: pusatStocks.get(item.id) ?? 0,
    stokKapalSaya: shipStocks.get(item.id) ?? 0,
  }));

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <Link
          href={mode === "usulan" ? "/usulan" : "/permintaan"}
          className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-secondary hover:text-foreground dark:text-slate-400"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {mode === "usulan" ? "Usulan Saya" : "Riwayat Order Saya"}
        </Link>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          {mode === "usulan"
            ? "Buat Usulan untuk Koordinator"
            : "Order Barang ke Gudang Pusat"}
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          {mode === "usulan"
            ? "Pilih barang dari katalog Gudang Pusat beserta jumlahnya, lalu kirim sebagai usulan. Koordinator akan memeriksa stok kapal dan pusat sebelum memfinalkan order."
            : "Pilih barang dari katalog Gudang Pusat beserta jumlahnya. Gudang akan mengecek stok, lalu kantor menyetujui sebelum pengiriman."}
        </p>
      </div>

      <CatalogOrderForm
        userId={user.id}
        products={products}
        categories={categoryRows
          .map((row) => row.kategori)
          .filter((value): value is string => Boolean(value))}
        userDepartemen={user.departemen}
        kapalId={user.kapalId}
        pusatKapalId={pusat.id}
        mode={mode}
      />
    </main>
  );
}
