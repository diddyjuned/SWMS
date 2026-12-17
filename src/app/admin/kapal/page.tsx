import { Suspense } from "react";
import { Ship, Warehouse } from "lucide-react";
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

  const allKapals = await db.kapal.findMany({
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
        select: { users: true, items: true, locations: true, goodsRequests: true },
      },
    },
  });

  // Gudang Pusat dipisahkan tegas dari kapal operasional (Model B):
  // pusat adalah pemilik katalog + rak; kapal adalah pemesan bersaldo sendiri.
  const pusat = allKapals.find((kapal) => kapal.isPusat) ?? null;
  const ships = allKapals.filter((kapal) => !kapal.isPusat);

  // Jenis barang pada saldo tiap kapal = item katalog yang pernah bermutasi
  // di kapal itu (bukan item milik kapal — katalog hanya milik pusat).
  const shipStockCounts = new Map<string, number>();
  if (ships.length > 0) {
    const groups = await db.stockMovement.groupBy({
      by: ["kapalId", "itemId"],
      where: { kapalId: { in: ships.map((ship) => ship.id) } },
      orderBy: [{ kapalId: "asc" }, { itemId: "asc" }],
      take: 5000,
    });
    for (const group of groups) {
      shipStockCounts.set(
        group.kapalId,
        (shipStockCounts.get(group.kapalId) ?? 0) + 1,
      );
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Kelola Gudang Pusat &amp; Kapal
        </h1>
        <p className="mt-0.5 text-sm text-secondary dark:text-slate-400">
          Gudang Pusat (darat) adalah pemilik katalog dan stok pengiriman;
          kapal operasional adalah pemesan dengan saldo stoknya sendiri.
        </p>
      </div>

      {!isGlobalAdmin ? (
        <Alert variant="info">
          Anda admin untuk {allKapals[0]?.kode} — {allKapals[0]?.nama}.
          Penambahan dan penonaktifan kapal hanya dilakukan ADMIN global
          (darat).
        </Alert>
      ) : null}

      {pusat ? (
        <Card>
          <CardHeader className="border-b border-border p-5">
            <CardTitle className="flex items-center gap-2 text-base">
              <Warehouse className="h-5 w-5" aria-hidden="true" />
              Gudang Pusat (Darat)
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-semibold text-foreground">
                  {pusat.kode}
                </span>
                <span className="font-semibold text-foreground">{pusat.nama}</span>
                <Badge variant="accent">Gudang Pusat</Badge>
                <Badge variant={pusat.aktif ? "success" : "secondary"}>
                  {pusat.aktif ? "Aktif" : "Nonaktif"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-secondary dark:text-slate-400">
                {pusat._count.users} pengguna · {pusat._count.items} jenis
                barang katalog · {pusat._count.locations} rak/bin · pemilik
                stok pengiriman ke semua kapal
              </p>
            </div>
            <p className="text-xs leading-relaxed text-secondary sm:max-w-xs dark:text-slate-500">
              Satu-satunya gudang fisik dalam aplikasi. Tidak dapat
              dinonaktifkan — hanya akun GUDANG yang terikat ke sini.
            </p>
          </CardContent>
        </Card>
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
              Kapal Operasional ({ships.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {ships.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={Ship}
                  title="Belum ada kapal operasional"
                  description="Tambahkan kapal pertama menggunakan form di samping."
                />
              </div>
            ) : (
              <div className="divide-y divide-border">
                {ships.map((kapal) => (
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
                        <Badge variant={kapal.aktif ? "success" : "secondary"}>
                          {kapal.aktif ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-secondary dark:text-slate-400">
                        {kapal._count.users} pengguna ·{" "}
                        {shipStockCounts.get(kapal.id) ?? 0} jenis barang pada
                        saldo kapal · {kapal._count.goodsRequests}{" "}
                        permintaan/darurat
                      </p>
                    </div>
                    {isGlobalAdmin ? (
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
