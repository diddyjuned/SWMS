"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PackagePlus, Search } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Alert, { type AlertVariant } from "@/components/ui/Alert";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";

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

interface Feedback {
  text: string;
  variant: AlertVariant;
}

const MAX_VISIBLE = 12;

/**
 * Pencatatan stok awal kapal saat go-live (Fase 4, koordinator saja):
 * hanya untuk barang yang belum pernah bermutasi di kapal ini.
 * Dipicu tombol → Dialog agar daftar stok kapal tidak tertutup form panjang.
 */
export default function VesselInitialStockForm({
  userId,
  items,
}: VesselInitialStockFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((item) => {
      if (tokens.length === 0) return true;
      const haystack =
        `${item.nama} ${item.kode} ${item.spesifikasi ?? ""}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [items, query]);

  const visible = filtered.slice(0, MAX_VISIBLE);
  const selected = Object.entries(quantities).filter(([, qty]) => qty > 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || selected.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    await enqueueOperation(userId, {
      operationType: "VESSEL_STOCK_INITIAL",
      payload: {
        items: selected.map(([itemId, jumlah]) => ({
          item_id: itemId,
          jumlah,
        })),
      },
    });
    // Operasi sudah aman di outbox: kosongkan pilihan agar tidak terkirim ganda.
    setQuantities({});
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setQuery("");
      setOpen(false);
    }
    if (summary.synced > 0 || summary.conflict > 0 || summary.failed > 0) {
      router.refresh();
    }
    if (summary.synced === 0) {
      setFeedback(
        summary.conflict > 0 || summary.failed > 0
          ? {
              text: "Tersimpan di perangkat, tetapi gagal/konflik di server. Lihat halaman Sinkronisasi.",
              variant: "error",
            }
          : summary.authRequired
            ? {
                text: "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan.",
                variant: "error",
              }
            : {
                text: "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
                variant: "warning",
              },
      );
    }
    setSubmitting(false);
  }

  if (items.length === 0) return null;

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setFeedback(null);
          setOpen(true);
        }}
        className="flex-1 px-3 whitespace-nowrap sm:flex-none sm:px-4"
      >
        <PackagePlus className="h-4 w-4" aria-hidden="true" />
        Input Stok Awal
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setFeedback(null);
        }}
        title="Input Stok Awal Kapal"
        description="Untuk barang yang sudah ada fisik di kapal sebelum aplikasi jalan. Hanya barang yang belum pernah tercatat di kapal ini; koreksi berikutnya lewat stok opname."
        footer={
          <div className="flex w-full flex-col gap-3">
            {feedback ? (
              <Alert variant={feedback.variant}>{feedback.text}</Alert>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-secondary dark:text-slate-400">
                {selected.length > 0
                  ? `${selected.length} barang siap dicatat`
                  : "Isi jumlah minimal satu barang."}
              </p>
              <Button
                type="submit"
                form="vessel-initial-stock-form"
                loading={submitting}
                disabled={selected.length === 0}
                className="w-full sm:w-auto"
              >
                Catat Stok Awal
                {selected.length > 0 ? ` (${selected.length})` : ""}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="vessel-initial-stock-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-3"
        >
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
              className="min-h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-base text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:text-sm"
            />
          </div>

          {visible.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-secondary dark:text-slate-400">
              Tidak ada barang yang cocok dengan pencarian.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
              {visible.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-foreground">
                      {item.nama}
                    </span>
                    <span className="block truncate text-xs text-secondary dark:text-slate-400">
                      {item.kode}
                      {item.spesifikasi ? ` · ${item.spesifikasi}` : ""} ·{" "}
                      {item.satuan}
                    </span>
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    placeholder="0"
                    aria-label={`Jumlah awal ${item.nama}`}
                    value={quantities[item.id] ?? ""}
                    onChange={(event) =>
                      setQuantities((current) => ({
                        ...current,
                        [item.id]: Number(event.target.value) || 0,
                      }))
                    }
                    className="min-h-11 w-20 shrink-0 rounded-lg border border-border bg-surface px-2 text-center text-base focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none sm:w-24 sm:text-sm"
                  />
                </li>
              ))}
            </ul>
          )}

          {filtered.length > MAX_VISIBLE ? (
            <p className="text-xs text-secondary dark:text-slate-400">
              Menampilkan {visible.length} dari {filtered.length} barang — ketik
              untuk mempersempit pencarian.
            </p>
          ) : null}
        </form>
      </Dialog>
    </>
  );
}
