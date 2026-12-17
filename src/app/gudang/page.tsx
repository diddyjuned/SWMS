import { Suspense } from "react";
import Link from "next/link";
import RoleHomeContent from "@/components/RoleHomeContent";

type PageProps = {
  searchParams: Promise<{ akses?: string | string[] }>;
};

export default function GudangPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <RoleHomeContent
        role="GUDANG"
        title="Beranda Gudang"
        description="Cari barang beserta rak Gudang Pusat dan stoknya, atau kelola master barang dan rak."
        searchParams={props.searchParams}
      >
        <Link
          href="/barang"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-6 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Daftar Barang
        </Link>
        <Link
          href="/barang-masuk/tambah"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-6 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100"
        >
          Input Barang Masuk
        </Link>
        <Link
          href="/barang-keluar-darurat/tambah"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-red-300 px-6 font-semibold text-red-700 dark:border-red-800 dark:text-red-300"
        >
          Barang Keluar Darurat
        </Link>
        <Link
          href="/stok-opname"
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-6 font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100"
        >
          Stok Opname
        </Link>
      </RoleHomeContent>
    </Suspense>
  );
}
