import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { ROLES } from "@/lib/auth";
import { createUserAction, toggleUserActiveAction } from "./actions";

type PageProps = {
  searchParams: Promise<{
    error?: string | string[];
    sukses?: string | string[];
  }>;
};

const inputClass =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50";

const ERROR_MESSAGES: Record<string, string> = {
  format: "Periksa kembali isian: nama minimal 2 karakter, username minimal 3 karakter, kata sandi minimal 6 karakter.",
  username: "Username sudah dipakai pengguna lain.",
  "diri-sendiri": "Anda tidak dapat menonaktifkan akun Anda sendiri.",
  "tidak-ditemukan": "Pengguna tidak ditemukan.",
};

const SUCCESS_MESSAGES: Record<string, string> = {
  ditambah: "Pengguna baru berhasil ditambahkan.",
  diubah: "Status pengguna berhasil diperbarui.",
};

export default function AdminUsersPage(props: PageProps) {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <AdminUsersContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function AdminUsersContent({ searchParams }: PageProps) {
  const admin = await requireRole("ADMIN");
  const { error, sukses } = await searchParams;

  const users = await db.user.findMany({
    orderBy: [{ role: "asc" }, { nama: "asc" }],
    select: {
      id: true,
      nama: true,
      username: true,
      role: true,
      aktif: true,
      createdAt: true,
    },
  });

  const errorMessage =
    typeof error === "string" ? ERROR_MESSAGES[error] : undefined;
  const successMessage =
    typeof sukses === "string" ? SUCCESS_MESSAGES[sukses] : undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Kelola Pengguna
      </h1>

      {errorMessage ? (
        <p
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200"
        >
          {errorMessage}
        </p>
      ) : null}
      {successMessage ? (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {successMessage}
        </p>
      ) : null}

      <section aria-labelledby="tambah-pengguna" className="flex flex-col gap-4">
        <h2 id="tambah-pengguna" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Tambah Pengguna
        </h2>
        <form action={createUserAction} className="flex flex-col gap-4">
          <div>
            <label htmlFor="nama" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
              Nama
            </label>
            <input id="nama" name="nama" type="text" required minLength={2} className={inputClass} />
          </div>
          <div>
            <label htmlFor="username" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
              Username
            </label>
            <input id="username" name="username" type="text" required minLength={3} autoComplete="off" className={inputClass} />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
              Kata sandi
            </label>
            <input id="password" name="password" type="password" required minLength={6} autoComplete="new-password" className={inputClass} />
          </div>
          <div>
            <label htmlFor="role" className="mb-1 block font-medium text-slate-800 dark:text-slate-100">
              Role
            </label>
            <select id="role" name="role" defaultValue="PEMINTA" className={inputClass}>
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="min-h-13 rounded-xl bg-slate-900 px-6 py-3 font-semibold text-white dark:bg-slate-100 dark:text-slate-900"
          >
            Tambah Pengguna
          </button>
        </form>
      </section>

      <section aria-labelledby="daftar-pengguna" className="flex flex-col gap-3">
        <h2 id="daftar-pengguna" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Daftar Pengguna ({users.length})
        </h2>
        <ul className="flex flex-col gap-3">
          {users.map((user) => (
            <li
              key={user.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
            >
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900 dark:text-slate-50">
                  {user.nama}
                  {user.id === admin.id ? (
                    <span className="ml-2 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                      Akun Anda
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  @{user.username} · {user.role} ·{" "}
                  {user.aktif ? "Aktif" : "Nonaktif"} ·{" "}
                  {user.createdAt.toISOString().slice(0, 10)}
                </p>
              </div>
              {user.id !== admin.id ? (
                <form action={toggleUserActiveAction}>
                  <input type="hidden" name="id" value={user.id} />
                  <button
                    type="submit"
                    className={
                      user.aktif
                        ? "min-h-11 rounded-lg border border-red-300 px-4 font-medium text-red-700 dark:border-red-800 dark:text-red-300"
                        : "min-h-11 rounded-lg border border-emerald-300 px-4 font-medium text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
                    }
                  >
                    {user.aktif ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
