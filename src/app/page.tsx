import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Warehouse } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/dal";
import Card, { CardContent } from "@/components/ui/Card";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
      <Card className="w-full text-center">
        <CardContent className="flex flex-col items-center gap-5 p-5 sm:p-8">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-teal-400 shadow-sm">
            <Warehouse className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              SWMS Kapal
            </h1>
            <p className="text-sm text-secondary dark:text-slate-400">
              Smart Warehouse Management System untuk kapal eksplorasi.
            </p>
          </div>
          <Suspense
            fallback={<p className="text-sm text-secondary">Memuat…</p>}
          >
            <HomeUserSection />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}

async function HomeUserSection() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent px-6 text-base font-semibold text-white transition-colors hover:bg-teal-700"
      >
        Masuk ke Aplikasi
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <p className="rounded-lg bg-background px-3.5 py-2 text-sm text-secondary dark:text-slate-300">
        Masuk sebagai <strong className="text-foreground">{user.nama}</strong> (
        {user.role}
        {user.kapal ? ` · ${user.kapal.kode}` : " · Global"})
      </p>
      <Link
        href="/dashboard"
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-accent px-6 text-base font-semibold text-white transition-colors hover:bg-teal-700"
      >
        Buka Dashboard
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
