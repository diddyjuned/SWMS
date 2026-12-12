"use client";

import { useEffect, useState } from "react";
import { getLocalDb } from "@/offline/dexie";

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
}: {
  userId: string;
  /** Kapal terikat pengguna; null/undefined untuk pengguna global. */
  kapalId?: string | null;
}) {
  const [rows, setRows] = useState<SnapshotRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const db = getLocalDb(userId);
      const [items, stocks, locations] = await Promise.all([
        db.items.orderBy("nama").toArray(),
        db.stocks.toArray(),
        db.locations.toArray(),
      ]);
      if (cancelled) return;
      const stockByItem = new Map(stocks.map((row) => [row.itemId, row]));
      const locationById = new Map(
        locations.map((location) => [location.id, location]),
      );
      // Snapshot lama sebelum multi-kapal tidak punya kapalId dan akan
      // tersaring keluar untuk pengguna terikat sampai pull berikutnya.
      const visibleItems = kapalId
        ? items.filter((item) => item.kapalId === kapalId)
        : items;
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
            locationLabel: location
              ? `${location.kode} (${location.nama})`
              : "Tanpa lokasi",
            updatedAt: stockRow?.updatedAt ?? "",
          };
        }),
      );
      setLoaded(true);
    }

    void load();
    const interval = window.setInterval(() => {
      void load();
    }, 4000);
    const onChanged = () => void load();
    window.addEventListener("swms-sync-changed", onChanged);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("swms-sync-changed", onChanged);
    };
  }, [userId, kapalId]);

  if (!loaded) {
    return null;
  }

  return (
    <section aria-labelledby="stok-lokal" className="flex flex-col gap-3">
      <h2 id="stok-lokal" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
        Stok Terakhir Tersinkronisasi (Lokal)
      </h2>
      <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
        Saat offline, angka ini adalah stok terakhir yang disinkronkan dari
        server — bukan jaminan stok aktual saat ini.
      </p>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Belum ada data lokal. Buka aplikasi saat online satu kali agar
          master barang dan stok tersimpan di perangkat.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.itemId}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800"
            >
              <span className="min-w-0 flex-1">
                <span className="font-semibold text-slate-900 dark:text-slate-50">
                  {row.nama}
                </span>{" "}
                <span className="text-sm text-slate-500 dark:text-slate-400">
                  {row.kode} · {row.locationLabel}
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  {row.updatedAt
                    ? `Diperbarui ${row.updatedAt.slice(0, 16).replace("T", " ")}`
                    : "Belum ada stok tersinkronisasi"}
                </span>
              </span>
              <span className="text-right">
                <span className="block text-lg font-bold text-slate-900 dark:text-slate-50">
                  {row.stock} {row.satuan}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  minimum {row.stokMinimum}
                </span>
              </span>
              {row.stock < row.stokMinimum ? (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                  Di bawah minimum
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
