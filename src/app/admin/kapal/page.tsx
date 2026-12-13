import { Suspense } from "react";
import { Ship } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { CreateKapalForm, ToggleKapalButton } from "@/components/KapalForms";
import Alert from "@/components/ui/Alert";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";

export default function AdminKapalPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-7xl px-4 py-8 text-center text-sm text-secondary sm:px-6 lg:px-8">
          Memuat daftar kapal…
        </main>
      }
    >
      <AdminKapalContent />
    </Suspense>
  );
}

async function AdminKapalContent() {
  const admin = await requireRole("ADMIN");
  const isGlobalAdmin = !admin.kapalId;

  const kapals = await db.kapal.findMany({
    where: admin.kapalId ? { id: admin.kapalId } : {},
    orderBy: { kode: "asc" },
    take: 100,
    select: {
      id: true,
      kode: true,
      nama: true,
      isPusat: true,
      aktif: true,
      _count: {
        select: { users: true, items: true, goodsRequests: true },
      },
    },
  });

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Kelola Kapal
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Gudang Pusat (darat) adalah pemilik katalog dan stok pengiriman;
          kapal operasional adalah pemesan dengan saldo stoknya sendiri.
        </p>
      </div>

      {!isGlobalAdmin ? (
        <Alert variant="info">
          Anda admin untuk {kapals[0]?.kode} — {kapals[0]?.nama}. Penambahan
          dan penonaktifan kapal hanya dilakukan ADMIN global (darat).
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {isGlobalAdmin ? (
          <Card className="h-fit lg:col-span-4">
            <CardHeader className="border-b border-border p-5">
              <CardTitle className="text-base">Tambah Kapal Baru</CardTitle>
            </CardHeader>
            <CardContent className="p-5">
              <CreateKapalForm userId={admin.id} />
            </CardContent>
          </Card>
        ) : null}

        <Card className={isGlobalAdmin ? "lg:col-span-8" : "lg:col-span-12"}>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="text-base">
              Daftar Kapal ({kapals.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {kapals.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Ship}
                  title="Belum ada kapal"
                  description="Tambahkan kapal pertama menggunakan form di samping."
                />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {kapals.map((kapal) => (
                  <div
                    key={kapal.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-foreground">
                          {kapal.kode}
                        </span>
                        <span className="font-semibold text-foreground">
                          {kapal.nama}
                        </span>
                        {kapal.isPusat ? (
                          <Badge variant="accent">Gudang Pusat</Badge>
                        ) : null}
                        <Badge variant={kapal.aktif ? "success" : "secondary"}>
                          {kapal.aktif ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-secondary dark:text-slate-400">
                        {kapal._count.users} pengguna · {kapal._count.items}{" "}
                        jenis barang · {kapal._count.goodsRequests}{" "}
                        permintaan/darurat
                      </p>
                    </div>
                    {isGlobalAdmin && !kapal.isPusat ? (
                      <ToggleKapalButton
                        userId={admin.id}
                        kapalId={kapal.id}
                        aktif={kapal.aktif}
                      />
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
