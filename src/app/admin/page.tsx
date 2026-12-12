import { Suspense } from "react";
import Link from "next/link";
import RoleHomeContent from "@/components/RoleHomeContent";

type PageProps = {
  searchParams: Promise<{ akses?: string | string[] }>;
};

export default function AdminPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <RoleHomeContent
        role="ADMIN"
        title="Beranda Admin"
        description="Kelola pengguna dan master data SWMS Kapal."
        searchParams={props.searchParams}
      >
        <Link
          href="/admin/pengguna"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-6 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Kelola Pengguna
        </Link>
      </RoleHomeContent>
    </Suspense>
  );
}
