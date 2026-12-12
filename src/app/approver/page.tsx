import { Suspense } from "react";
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
        description="Setujui atau tolak permintaan barang. Fitur approval dibangun pada tahap berikutnya."
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
