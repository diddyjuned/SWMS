"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Database, Search } from "lucide-react";
import { getLocalDb } from "@/offline/dexie";
import Badge from "@/components/ui/Badge";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

interface SnapshotRow {
  itemId: string;
  kode: string;
  nama: string;
  satuan: string;
  stokMinimum: number;
  stock: number;
  locationLabel: string;
  updatedAt: string;
}

export default function LocalStockSnapshot({
  userId,
  kapalId,
  showLocation = true,
}: {
  userId: string;
  /** Lokasi saldo yang ditampilkan (kapal pengguna / pusat); null = semua baris snapshot. */
  kapalId?: string | null;
  /** Rak adalah milik Gudang Pusat — sembunyikan pada panel saldo kapal. */
  showLocation?: boolean;
}) {
  const [rows, setRows] = useState<SnapshotRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const db = getLocalDb(userId);
      const [items, stocks, locations] = await Promise.all([
        db.items.orderBy("nama").toArray(),
        db.stocksByKapal.toArray(),
        db.locations.toArray(),
      ]);
      if (cancelled) return;
      // Model B: items di Dexie adalah katalog Gudang Pusat untuk semua
      // role; yang membedakan panel adalah baris saldo lokasi terpilih.
      const relevantStocks = kapalId
        ? stocks.filter((row) => row.kapalId === kapalId)
        : stocks;
      const stockByItem = new Map(
        relevantStocks.map((row) => [row.itemId, row]),
      );
      const locationById = new Map(
        locations.map((location) => [location.id, location]),
      );
      const visibleItems = items;
      setRows(
        visibleItems.map((item) => {
          const stockRow = stockByItem.get(item.id);
          const location = item.locationId
            ? locationById.get(item.locationId)
            : undefined;
          return {
            itemId: item.id,
            kode: item.kode,
            nama: item.nama,
            satuan: item.satuan,
            stokMinimum: item.stokMinimum,
            stock: stockRow?.stock ?? 0,
            locationLabel: !showLocation
              ? "Stok di kapal ini"
              : location
                ? `${location.kode} (${location.nama})`
                : "Tanpa lokasi",
            updatedAt: stockRow?.updatedAt ?? "",
          };
        }),
      );
      if (!navigator.onLine) {
        setExpanded(true);
      }
      setLoaded(true);
    }

    void load();
    // Panel ini pelengkap offline; refresh utama event-driven lewat
    // swms-sync-changed di bawah, polling hanya jaring pengaman 15 dtk
    // dan dilewati saat tab tersembunyi agar tidak render ulang percuma.
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 15000);
    const onChanged = () => void load();
    window.addEventListener("swms-sync-changed", onChanged);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("swms-sync-changed", onChanged);
    };
  }, [userId, kapalId, showLocation]);

  if (!loaded) {
    return null;
  }

  const normalizedFilter = filter.trim().toLowerCase();
  const filteredRows = normalizedFilter
    ? rows.filter(
        (row) =>
          row.nama.toLowerCase().includes(normalizedFilter) ||
          row.kode.toLowerCase().includes(normalizedFilter) ||
          row.locationLabel.toLowerCase().includes(normalizedFilter),
      )
    : rows;
  const latestUpdate = rows[0]?.updatedAt
    ? rows[0].updatedAt.slice(0, 16).replace("T", " ")
    : null;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <Database className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div>
            <CardTitle className="text-base">
              Stok Terakhir Tersinkronisasi (Lokal Offline)
            </CardTitle>
            <p className="text-xs text-secondary dark:text-slate-400">
              {rows.length} barang tersimpan di perangkat
              {latestUpdate ? ` · diperbarui ${latestUpdate}` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-slate-50 sm:min-h-9 sm:w-auto dark:hover:bg-slate-800"
        >
          {expanded ? (
            <>
              Sembunyikan
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </>
          ) : (
            <>
              Lihat Cache Lokal
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </CardHeader>

      {expanded ? (
        <CardContent className="border-t border-border p-5">
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-200">
            Saat offline, angka ini adalah snapshot stok terakhir yang
            disinkronkan dari server — bukan jaminan stok aktual saat ini.
          </p>

          {rows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-secondary dark:text-slate-400">
              Belum ada data lokal. Buka aplikasi saat online satu kali agar
              master barang dan stok tersimpan di perangkat.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="relative max-w-sm">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Cari nama, kode, atau rak lokal…"
                  className="min-h-11 w-full rounded-lg border border-border bg-background py-2 pr-3 pl-9 text-sm text-foreground placeholder:text-slate-400 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                />
              </div>

              <div className="max-h-96 overflow-x-auto overflow-y-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 border-b border-border bg-slate-50 text-xs font-semibold text-secondary uppercase dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Barang</th>
                      <th className="hidden px-4 py-2.5 sm:table-cell">Lokasi</th>
                      <th className="px-4 py-2.5 text-right">Stok Lokal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-surface">
                    {filteredRows.map((row) => (
                      <tr
                        key={row.itemId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-2.5">
                          <p className="font-medium break-words text-foreground">
                            {row.nama}
                          </p>
                          <p className="text-xs break-words text-secondary dark:text-slate-400">
                            {row.kode}
                          </p>
                        </td>
                        <td className="hidden px-4 py-2.5 text-xs text-secondary sm:table-cell dark:text-slate-400">
                          {row.locationLabel}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex flex-col items-end gap-1">
                            <span className="font-semibold tabular-nums text-foreground">
                              {row.stock} {row.satuan}
                            </span>
                            {row.stock < row.stokMinimum ? (
                              <Badge variant="danger">Di bawah min ({row.stokMinimum})</Badge>
                            ) : (
                              <span className="text-[11px] text-secondary dark:text-slate-400">
                                min {row.stokMinimum}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
