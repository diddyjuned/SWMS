import { Suspense } from "react";
import CatalogFormPage from "@/components/CatalogFormPage";

export default function TambahUsulanPage() {
  return (
    <Suspense
      fallback={<main className="px-6 py-10 text-center">Memuat…</main>}
    >
      <CatalogFormPage forcedMode="usulan" />
    </Suspense>
  );
}
