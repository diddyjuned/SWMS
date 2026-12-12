import { Suspense } from "react";
import { redirect } from "next/navigation";
import { loginAction } from "./actions";
import { getCurrentUser } from "@/lib/auth/dal";
import { roleHomePath } from "@/lib/auth";

type LoginPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

const inputClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50";

export default function LoginPage(props: LoginPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-10">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          Masuk ke SWMS Kapal
        </h1>
      </div>
      <Suspense fallback={<p className="text-center text-sm text-slate-500">Memuat…</p>}>
        <LoginSection searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginSection({ searchParams }: LoginPageProps) {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    redirect(roleHomePath(currentUser.role));
  }

  const { error } = await searchParams;

  return (
    <>
      {error ? (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200"
        >
          Username atau kata sandi salah, atau akun sedang nonaktif.
        </p>
      ) : null}

      <form action={loginAction} className="flex flex-col gap-4">
        <div>
          <label htmlFor="username" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
            Kata sandi
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            className={inputClass}
          />
        </div>
        <button
          type="submit"
          className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 text-base font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
        >
          Masuk
        </button>
      </form>

      <p className="text-center text-sm text-slate-500 dark:text-slate-400">
        Akun demo (kata sandi <code>demo1234</code>): peminta1, peminta2,
        gudang, approver, admin.
      </p>
    </>
  );
}
