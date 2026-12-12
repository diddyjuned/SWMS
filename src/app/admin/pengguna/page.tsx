import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import {
  CreateUserForm,
  ToggleUserButton,
} from "@/components/AdminUserForms";

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<main className="px-6 py-10 text-center">Memuat…</main>}>
      <AdminUsersContent />
    </Suspense>
  );
}

async function AdminUsersContent() {
  const admin = await requireRole("ADMIN");

  // Admin terikat hanya melihat pengguna kapalnya; admin global melihat semua.
  const [users, kapals] = await Promise.all([
    db.user.findMany({
      where: admin.kapalId ? { kapalId: admin.kapalId } : {},
      orderBy: [{ role: "asc" }, { nama: "asc" }],
      take: 200,
      select: {
        id: true,
        nama: true,
        username: true,
        role: true,
        kapalId: true,
        aktif: true,
        createdAt: true,
        kapal: { select: { kode: true, nama: true } },
      },
    }),
    admin.kapalId
      ? Promise.resolve([])
      : db.kapal.findMany({
          orderBy: { kode: "asc" },
          select: { id: true, kode: true, nama: true },
        }),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
        Kelola Pengguna
      </h1>

      <section aria-labelledby="tambah-pengguna" className="flex flex-col gap-4">
        <h2 id="tambah-pengguna" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
          Tambah Pengguna
        </h2>
        <CreateUserForm
          userId={admin.id}
          kapals={kapals}
          fixedKapalId={admin.kapalId}
          fixedKapalLabel={
            admin.kapal ? `${admin.kapal.kode} — ${admin.kapal.nama}` : undefined
          }
        />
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
                  {user.kapal
                    ? `${user.kapal.kode} — ${user.kapal.nama}`
                    : "Semua Kapal (global)"}{" "}
                  · {user.aktif ? "Aktif" : "Nonaktif"} ·{" "}
                  {user.createdAt.toISOString().slice(0, 10)}
                </p>
              </div>
              {user.id !== admin.id ? (
                <ToggleUserButton
                  userId={admin.id}
                  targetUserId={user.id}
                  aktif={user.aktif}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
