import { Suspense } from "react";
import RoleHomeContent from "@/components/RoleHomeContent";

type PageProps = {
  searchParams: Promise<{ akses?: string | string[] }>;
};

export default function PemintaPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <RoleHomeContent
        role="PEMINTA"
        title="Beranda Peminta"
        description="Kelola permintaan barang Anda. Fitur permintaan dibangun pada tahap berikutnya."
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
