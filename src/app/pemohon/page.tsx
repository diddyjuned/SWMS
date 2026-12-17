import { Suspense } from "react";
import Link from "next/link";
import RoleHomeContent from "@/components/RoleHomeContent";
import { getCurrentUser } from "@/lib/auth/dal";

type PageProps = {
  searchParams: Promise<{ akses?: string | string[] }>;
};

export default function PemohonPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <PemohonContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function PemohonContent({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  const isKoordinator = user?.isKoordinator ?? false;
  return (
    <RoleHomeContent
      role="PEMOHON"
      title="Beranda Pemohon"
      description="Ajukan permintaan barang dan pantau statusnya sampai disetujui atau ditolak."
      searchParams={searchParams}
    >
      {isKoordinator ? (
        <>
          <Link
            href="/permintaan/tambah"
            className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-6 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Buat Order
          </Link>
          <Link
            href="/usulan"
            className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border px-6 font-semibold text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Usulan Masuk dari Kru
          </Link>
        </>
      ) : (
        <Link
          href="/usulan/tambah"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-6 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Buat Usulan
        </Link>
      )}
    </RoleHomeContent>
  );
}
