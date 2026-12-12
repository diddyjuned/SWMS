import { Suspense } from "react";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/dal";
import { roleHomePath } from "@/lib/auth";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
        SWMS Kapal
      </h1>
      <p className="text-base text-slate-600 dark:text-slate-300">
        Smart Warehouse Management System untuk kapal eksplorasi.
      </p>
      <Suspense fallback={<p className="text-sm text-slate-500">Memuat…</p>}>
        <HomeUserSection />
      </Suspense>
    </main>
  );
}

async function HomeUserSection() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-6 text-base font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        Masuk
      </Link>
    );
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Masuk sebagai <strong>{user.nama}</strong> ({user.role})
      </p>
      <Link
        href={roleHomePath(user.role)}
        className="inline-flex min-h-12 items-center rounded-xl bg-slate-900 px-6 text-base font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
      >
        Buka beranda {user.role.toLowerCase()}
      </Link>
      <Link
        href="/dashboard"
        className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-6 text-base font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-100"
      >
        Buka Dashboard
      </Link>
    </div>
  );
}
