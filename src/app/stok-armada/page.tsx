import Link from "next/link";
import { notFound } from "next/navigation";
import { Package, RefreshCw, Search, Ship } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/dal";
import { getKapalStockList } from "@/lib/stock";
import { getPusatKapal } from "@/lib/kapal";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import { inputClass, labelClass } from "@/components/uiClasses";

type PageProps = {
  searchParams: Promise<{
    kapalId?: string | string[];
    q?: string | string[];
    status?: string | string[];
  }>;
};

const STATUS_OPTIONS = ["SEMUA", "TERSEDIA", "MENIPIS", "HABIS"] as const;
type StockStatus = (typeof STATUS_OPTIONS)[number];

function singleParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function stockStatus(stock: number, minimum: number): StockStatus {
  if (stock <= 0) return "HABIS";
  if (stock < minimum) return "MENIPIS";
  return "TERSEDIA";
}

function statusLabel(status: StockStatus): string {
  if (status === "HABIS") return "Habis";
  if (status === "MENIPIS") return "Menipis";
  if (status === "TERSEDIA") return "Tersedia";
  return "Semua status";
}

function statusVariant(status: StockStatus): "danger" | "warning" | "success" {
  if (status === "HABIS") return "danger";
  if (status === "MENIPIS") return "warning";
  return "success";
}

function formatDate(date: Date | null): string {
  if (!date) return "Belum ada mutasi tersinkron";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export default async function StokArmadaPage({ searchParams }: PageProps) {
  const user = await requireRole("GUDANG", "APPROVER", "ADMIN");
  const pusat = await getPusatKapal(db);
  if (
    (user.role === "GUDANG" && user.kapalId !== pusat.id) ||
    ((user.role === "APPROVER" || user.role === "ADMIN") && user.kapalId !== null)
  ) {
    notFound();
  }
  const params = await searchParams;
  const kapalId = singleParam(params.kapalId);
  const q = singleParam(params.q).trim().slice(0, 100);
  const requestedStatus = singleParam(params.status);
  const status = STATUS_OPTIONS.includes(requestedStatus as StockStatus)
    ? (requestedStatus as StockStatus)
    : "SEMUA";

  const kapals = await db.kapal.findMany({
    where: { aktif: true, isPusat: false },
    orderBy: [{ nama: "asc" }, { kode: "asc" }],
    select: { id: true, kode: true, nama: true },
  });
  const kapal = kapals.find((entry) => entry.id === kapalId);

  let stockRows: Awaited<ReturnType<typeof getKapalStockList>> = [];
  let lastMovement: Date | null = null;
  if (kapal) {
    const [rows, latest] = await Promise.all([
      getKapalStockList(kapal.id),
      db.stockMovement.aggregate({
        where: { kapalId: kapal.id },
        _max: { waktu: true },
      }),
    ]);
    stockRows = rows;
    lastMovement = latest._max.waktu;
  }

  const filteredRows = stockRows.filter((row) => {
    const matchesQuery = !q || [row.kode, row.nama, row.spesifikasi, row.kategori, row.kodeImpa, row.partNumber]
      .some((value) => value?.toLocaleLowerCase("id-ID").includes(q.toLocaleLowerCase("id-ID")));
    return matchesQuery && (status === "SEMUA" || stockStatus(row.stock, row.stokMinimum) === status);
  });
  const lowStockCount = stockRows.filter((row) => row.stock > 0 && row.stock < row.stokMinimum).length;
  const outOfStockCount = stockRows.filter((row) => row.stock <= 0).length;

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <p className="text-sm font-semibold text-primary">Pusat · Pemantauan armada</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">Stok Kapal</h1>
        <p className="mt-1 max-w-2xl text-sm text-secondary dark:text-slate-400">
          Lihat barang dan saldo terakhir yang sudah tersinkron pada setiap kapal.
        </p>
      </header>

      {!kapal ? (
        kapals.length ? (
          <section aria-labelledby="pilih-kapal-heading" className="flex flex-col gap-3">
            <h2 id="pilih-kapal-heading" className="text-base font-semibold text-foreground">Pilih kapal untuk melihat stok</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {kapals.map((entry) => (
                <Link
                  key={entry.id}
                  href={`/stok-armada?kapalId=${encodeURIComponent(entry.id)}`}
                  className="group rounded-2xl border border-border bg-surface p-5 shadow-sm transition hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Ship aria-hidden="true" size={22} /></div>
                    <span className="text-sm font-semibold text-primary group-hover:underline">Lihat stok →</span>
                  </div>
                  <p className="mt-4 text-lg font-semibold text-foreground">{entry.nama}</p>
                  <p className="mt-0.5 font-mono text-sm text-secondary">{entry.kode}</p>
                </Link>
              ))}
            </div>
          </section>
        ) : (
          <EmptyState title="Belum ada kapal operasional" description="Tambahkan kapal aktif melalui menu Kapal sebelum memantau stok." />
        )
      ) : (
        <>
          <Card>
            <CardContent className="p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <form action="/stok-armada" method="get" className="flex min-w-0 flex-col gap-3 sm:max-w-md sm:flex-1 sm:flex-row sm:items-end">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="kapal-pilihan" className={labelClass}>Kapal yang dipantau</label>
                    <select id="kapal-pilihan" name="kapalId" defaultValue={kapal.id} className={inputClass}>
                      {kapals.map((entry) => <option key={entry.id} value={entry.id}>{entry.nama} · {entry.kode}</option>)}
                    </select>
                  </div>
                  <button type="submit" className="min-h-11 shrink-0 rounded-xl border border-border px-4 font-semibold text-foreground hover:bg-slate-50 dark:hover:bg-slate-800">Lihat kapal</button>
                </form>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
                  <p className="text-xs text-secondary dark:text-slate-400">
                    Mutasi terakhir tercatat di server: <span className="font-medium text-foreground">{formatDate(lastMovement)}</span>
                  </p>
                  <form action="/stok-armada" method="get">
                    <input type="hidden" name="kapalId" value={kapal.id} />
                    {q ? <input type="hidden" name="q" value={q} /> : null}
                    {status !== "SEMUA" ? <input type="hidden" name="status" value={status} /> : null}
                    <button type="submit" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-semibold text-white hover:opacity-90 sm:w-auto">
                      <RefreshCw aria-hidden="true" size={16} /> Perbarui stok
                    </button>
                  </form>
                </div>
              </div>
            </CardContent>
          </Card>

          <section aria-label="Ringkasan stok" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <SummaryCard label="Jenis barang tercatat" value={stockRows.length} tone="neutral" />
            <SummaryCard label="Stok menipis" value={lowStockCount} tone="warning" />
            <SummaryCard label="Stok habis" value={outOfStockCount} tone="danger" />
          </section>

          <Card>
            <CardHeader className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <CardTitle className="text-base">Daftar barang · {kapal.nama}</CardTitle>
                <p className="mt-1 text-sm text-secondary">Saldo dihitung dari mutasi yang sudah tersimpan di server. Perubahan saat kapal offline tampil setelah tersinkron.</p>
              </div>
              <p className="text-sm text-secondary">{filteredRows.length} dari {stockRows.length} barang</p>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <form action="/stok-armada" method="get" className="mb-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
                <input type="hidden" name="kapalId" value={kapal.id} />
                <div>
                  <label htmlFor="q" className={labelClass}>Cari barang</label>
                  <div className="relative">
                    <Search aria-hidden="true" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary" />
                    <input id="q" name="q" type="search" defaultValue={q} placeholder="Nama, kode, spesifikasi…" className={`${inputClass} pl-10`} />
                  </div>
                </div>
                <div>
                  <label htmlFor="status" className={labelClass}>Kondisi stok</label>
                  <select id="status" name="status" defaultValue={status} className={inputClass}>
                    {STATUS_OPTIONS.map((option) => <option key={option} value={option}>{statusLabel(option)}</option>)}
                  </select>
                </div>
                <button type="submit" className="min-h-11 rounded-xl bg-primary px-5 font-semibold text-white hover:opacity-90">Terapkan</button>
              </form>

              {filteredRows.length ? (
                <div className="divide-y divide-border">
                  {filteredRows.map((row) => {
                    const rowStatus = stockStatus(row.stock, row.stokMinimum);
                    return (
                      <article key={row.itemId} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><Package aria-hidden="true" size={20} /></div>
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">{row.nama}</p>
                            <p className="mt-0.5 text-xs text-secondary">
                              <span className="font-mono">{row.kode}</span>
                              {row.spesifikasi ? ` · ${row.spesifikasi}` : ""}
                              {row.departemen !== "UMUM" ? ` · ${row.departemen}` : ""}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-4 pl-[3.25rem] sm:justify-end sm:pl-0">
                          <div className="text-left sm:min-w-28 sm:text-right">
                            <p className="text-lg font-bold tabular-nums text-foreground">{row.stock} <span className="text-sm font-medium">{row.satuan}</span></p>
                            <p className="text-xs text-secondary">Minimum {row.stokMinimum} {row.satuan}</p>
                          </div>
                          <Badge variant={statusVariant(rowStatus)}>{statusLabel(rowStatus)}</Badge>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title={stockRows.length ? "Barang tidak ditemukan" : "Belum ada saldo tercatat"}
                  description={stockRows.length ? "Ubah kata pencarian atau kondisi stok." : "Barang akan muncul setelah ada penerimaan, transfer, atau pencatatan stok kapal yang tersinkron."}
                />
              )}
            </CardContent>
          </Card>
        </>
      )}
    </main>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: number; tone: "neutral" | "warning" | "danger" }) {
  const valueClass = tone === "danger"
    ? "text-red-700 dark:text-red-300"
    : tone === "warning"
      ? "text-amber-700 dark:text-amber-300"
      : "text-foreground";
  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <p className="text-sm font-medium text-secondary">{label}</p>
        <p className={`mt-2 text-3xl font-bold tabular-nums ${valueClass}`}>{value}</p>
      </CardContent>
    </Card>
  );
}
