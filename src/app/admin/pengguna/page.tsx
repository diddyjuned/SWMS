import { Suspense } from "react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import {
  CreateUserForm,
  ToggleUserButton,
} from "@/components/AdminUserForms";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat daftar pengguna…
        </main>
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}

async function AdminUsersContent() {
  const admin = await requireRole("ADMIN");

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
        departemen: true,
        isKoordinator: true,
        aktif: true,
        createdAt: true,
        kapal: { select: { kode: true, nama: true } },
      },
    }),
    admin.kapalId
      ? Promise.resolve([])
      : db.kapal.findMany({
          where: { aktif: true },
          orderBy: { kode: "asc" },
          select: { id: true, kode: true, nama: true, isPusat: true },
        }),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Kelola Pengguna
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Pilih tugas pengguna; sistem akan menetapkan akses dan cakupan kapalnya.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="h-fit lg:col-span-4">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">Tambah Pengguna</CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <CreateUserForm
              userId={admin.id}
              kapals={kapals}
              fixedKapalId={admin.kapalId}
              fixedKapalLabel={
                admin.kapal
                  ? `${admin.kapal.kode} — ${admin.kapal.nama}`
                  : undefined
              }
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">
              Daftar Pengguna ({users.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border">
              {users.map((user) => (
                <div
                  key={user.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {user.nama}
                      </span>
                      <Badge variant="outline">
                        {user.role === "PEMOHON"
                          ? user.isKoordinator ? "Koordinator Kapal" : "Kru Kapal"
                          : user.role === "GUDANG" ? "Gudang Pusat"
                            : user.role === "APPROVER" ? "Approver Kantor" : "Admin"}
                      </Badge>
                      <Badge variant={user.aktif ? "success" : "secondary"}>
                        {user.aktif ? "Aktif" : "Nonaktif"}
                      </Badge>
                      {user.id === admin.id ? (
                        <Badge variant="primary">Akun Anda</Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-secondary dark:text-slate-400">
                      <span className="font-mono">@{user.username}</span> ·{" "}
                      {user.kapal
                        ? `${user.kapal.kode} — ${user.kapal.nama}`
                        : "Semua Kapal (Global)"}
                      {user.departemen ? ` · ${user.departemen === "PEMBORAN" ? "Pemboran" : user.departemen === "ENGINE" ? "Engine" : user.departemen === "DECK" ? "Deck" : user.departemen}` : ""}{" "}
                      · dibuat {user.createdAt.toISOString().slice(0, 10)}
                    </p>
                  </div>
                  {user.id !== admin.id ? (
                    <ToggleUserButton
                      userId={admin.id}
                      targetUserId={user.id}
                      aktif={user.aktif}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
