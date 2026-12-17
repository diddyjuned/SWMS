"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Card, { CardContent, CardHeader, CardTitle } from "@/components/ui/Card";

export interface InitialStockCatalogItem {
  id: string;
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
}

interface VesselInitialStockFormProps {
  userId: string;
  items: InitialStockCatalogItem[];
}

/**
 * Pencatatan stok awal kapal saat go-live (Fase 4, koordinator saja):
 * hanya untuk barang yang belum pernah bermutasi di kapal ini.
 */
export default function VesselInitialStockForm({
  userId,
  items,
}: VesselInitialStockFormProps) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const visible = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    return items
      .filter((item) => {
        if (tokens.length === 0) return true;
        const haystack =
          `${item.nama} ${item.kode} ${item.spesifikasi ?? ""}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 12);
  }, [items, query]);

  const selected = Object.entries(quantities).filter(([, qty]) => qty > 0);

  async function handleSubmit() {
    if (submitting || selected.length === 0) return;
    setSubmitting(true);
    setMessage(null);
    await enqueueOperation(userId, {
      operationType: "VESSEL_STOCK_INITIAL",
      payload: {
        items: selected.map(([itemId, jumlah]) => ({
          item_id: itemId,
          jumlah,
        })),
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setQuantities({});
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Stok awal berhasil dicatat di kapal."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  if (items.length === 0) return null;

  return (
    <Card>
      <CardHeader className="border-b border-border p-5">
        <CardTitle className="text-base">Input Stok Awal Kapal</CardTitle>
        <p className="text-sm text-secondary dark:text-slate-400">
          Untuk barang yang sudah ada fisik di kapal sebelum aplikasi jalan.
          Hanya barang yang belum pernah tercatat di kapal ini.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 p-5">
        {message ? (
          <p
            role="status"
            className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
          >
            {message}
          </p>
        ) : null}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari barang katalog…"
            aria-label="Cari barang stok awal"
            className="min-h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
          />
        </div>
        <ul className="flex flex-col divide-y divide-border">
          {visible.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">
                  {item.nama}
                </span>
                <span className="block truncate text-xs text-secondary">
                  {item.kode}
                  {item.spesifikasi ? ` · ${item.spesifikasi}` : ""} · {item.satuan}
                </span>
              </span>
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                aria-label={`Jumlah awal ${item.nama}`}
                value={quantities[item.id] ?? ""}
                onChange={(event) =>
                  setQuantities((current) => ({
                    ...current,
                    [item.id]: Number(event.target.value) || 0,
                  }))
                }
                className="min-h-11 w-24 shrink-0 rounded-lg border border-border bg-surface px-2 text-center text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              />
            </li>
          ))}
        </ul>
        <Button
          type="button"
          size="lg"
          onClick={() => void handleSubmit()}
          loading={submitting}
          disabled={selected.length === 0}
          className="w-full"
        >
          Catat Stok Awal ({selected.length} barang)
        </Button>
      </CardContent>
    </Card>
  );
}
