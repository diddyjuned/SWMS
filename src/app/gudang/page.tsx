import { Suspense } from "react";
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
        description="Barang masuk, cek stok, dan pengeluaran barang. Fitur gudang dibangun pada tahap berikutnya."
        searchParams={props.searchParams}
      />
    </Suspense>
  );
}
