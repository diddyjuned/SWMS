import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Database, ShieldCheck, Ship, Warehouse, WifiOff } from "lucide-react";
import { loginAction } from "./actions";
import { getCurrentUser } from "@/lib/auth/dal";
import Alert from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Input, { Field } from "@/components/ui/Input";

type LoginPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default function LoginPage(props: LoginPageProps) {
  return (
    <main className="grid min-h-dvh flex-1 lg:grid-cols-12">
      {/* Panel kiri industrial maritime (desktop) */}
      <section className="relative hidden flex-col justify-between overflow-hidden bg-slate-950 p-10 text-slate-100 lg:col-span-5 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-teal-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-500/20 text-teal-400 ring-1 ring-teal-400/30">
            <Warehouse className="h-6 w-6" aria-hidden="true" />
          </span>
          <div>
            <p className="text-lg font-bold tracking-tight text-white">
              SWMS Kapal
            </p>
            <p className="text-xs text-slate-400">
              Smart Warehouse Management System
            </p>
          </div>
        </div>

        <div className="relative space-y-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 px-3 py-1 text-xs font-semibold text-teal-300 ring-1 ring-teal-400/25">
              <Ship className="h-3.5 w-3.5" aria-hidden="true" />
              Operasional Gudang Kapal Eksplorasi
            </span>
            <h1 className="text-3xl leading-tight font-bold tracking-tight text-white xl:text-4xl">
              Kontrol stok kapal lebih akurat, bahkan saat sinyal putus.
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              Catat barang masuk, pengeluaran rutin onboard, pengadaan darat,
              dan stok opname dalam satu ledger teraudit untuk seluruh armada.
            </p>
          </div>

          <ul className="space-y-3 pt-2 text-sm text-slate-300">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 text-teal-400 ring-1 ring-white/10">
                <Database className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-semibold text-white">
                  Berbasis Ledger Stok
                </strong>{" "}
                — setiap mutasi masuk, keluar, & penyesuaian tercatat permanen.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 text-teal-400 ring-1 ring-white/10">
                <WifiOff className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-semibold text-white">
                  Offline-First PWA
                </strong>{" "}
                — tetap berjalan di laut dan sinkron otomatis saat online.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 text-teal-400 ring-1 ring-white/10">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <span>
                <strong className="font-semibold text-white">
                  Isolasi Multi-Kapal
                </strong>{" "}
                — stok dan riwayat setiap kapal terpisah aman per akun.
              </span>
            </li>
          </ul>
        </div>

        <p className="relative text-xs text-slate-500">
          SWMS Kapal · Sistem Manajemen Gudang & Suku Cadang Armada
        </p>
      </section>

      {/* Panel kanan: Form login */}
      <section className="flex flex-col items-center justify-center bg-background px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md space-y-6">
          {/* Header brand khusus mobile */}
          <div className="flex items-center justify-center gap-2.5 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-teal-400">
              <Warehouse className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-lg font-bold text-foreground">SWMS Kapal</p>
              <p className="text-xs text-secondary dark:text-slate-400">
                Smart Warehouse Management System
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 shadow-card sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                Masuk ke Akun
              </h2>
              <p className="mt-1 text-sm text-secondary dark:text-slate-400">
                Gunakan username dan kata sandi kapal atau kantor darat Anda.
              </p>
            </div>

            <Suspense
              fallback={
                <p className="py-6 text-center text-sm text-secondary">
                  Memuat…
                </p>
              }
            >
              <LoginSection searchParams={props.searchParams} />
            </Suspense>
          </div>
        </div>
      </section>
    </main>
  );
}

async function LoginSection({ searchParams }: LoginPageProps) {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    redirect("/dashboard");
  }

  const { error } = await searchParams;
  const showDemoAccounts = process.env.NODE_ENV !== "production";

  return (
    <div className="flex flex-col gap-5">
      {error ? (
        <Alert variant="error">
          Username atau kata sandi salah, atau akun/kapal sedang nonaktif.
        </Alert>
      ) : null}

      <form action={loginAction} className="flex flex-col gap-4">
        <Field label="Username" htmlFor="username">
          <Input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            placeholder="Masukkan username"
            required
          />
        </Field>
        <Field label="Kata sandi" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Masukkan kata sandi"
            required
          />
        </Field>
        <Button type="submit" variant="accent" size="lg" className="mt-1 w-full">
          Masuk ke Dashboard
        </Button>
      </form>

      {showDemoAccounts ? (
        <details className="rounded-xl border border-border bg-background/70 px-3.5 py-2.5 text-xs text-secondary dark:text-slate-400">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-foreground select-none">
            Daftar akun uji coba (sandi: <code>swmskapal1</code>)
          </summary>
          <div className="mt-2.5 grid grid-cols-1 gap-x-3 gap-y-1.5 border-t border-border pt-2.5 sm:grid-cols-2">
            <div>
              <span className="font-semibold text-foreground">Kapal A:</span>{" "}
              <code>kapal-a</code> (koordinator), <code>pemohon1</code> (kru
              engine)
            </div>
            <div>
              <span className="font-semibold text-foreground">Kapal B:</span>{" "}
              <code>kapal-b</code> (koordinator), <code>pemohon3</code> (kru
              deck)
            </div>
            <div className="sm:col-span-2">
              <span className="font-semibold text-foreground">
                Gudang Pusat:
              </span>{" "}
              <code>gudang</code> ·{" "}
              <span className="font-semibold text-foreground">Kantor:</span>{" "}
              <code>approver</code>, <code>admin</code>
            </div>
          </div>
        </details>
      ) : null}
    </div>
  );
}
