import { Suspense } from "react";
import Link from "next/link";
import RoleHomeContent from "@/components/RoleHomeContent";

type PageProps = {
  searchParams: Promise<{ akses?: string | string[] }>;
};

export default function ApproverPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <RoleHomeContent
        role="APPROVER"
        title="Beranda Approver"
        description="Periksa permintaan yang menunggu dan setujui atau tolak dengan catatan."
        searchParams={props.searchParams}
      >
        <Link
          href="/persetujuan"
          className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-900 px-6 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Menunggu Persetujuan
        </Link>
      </RoleHomeContent>
    </Suspense>
  );
}
