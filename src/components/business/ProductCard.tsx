"use client";

import { Minus, Plus } from "lucide-react";
import Badge from "@/components/ui/Badge";
import { KAPAL_STOK_BATAS } from "@/lib/stockThresholds";
import ProductImage from "./ProductImage";
import { cn } from "@/components/ui/utils";

export interface CatalogProduct {
  id: string;
  kode: string;
  nama: string;
  spesifikasi: string | null;
  satuan: string;
  kategori: string | null;
  kodeImpa: string | null;
  partNumber: string | null;
  departemen?: string;
  fotoUrl: string | null;
  tanggalKedaluwarsa?: string | null;
  stokPusat: number;
  stokKapalSaya?: number;
}

interface ProductCardProps {
  product: CatalogProduct;
  qty: number;
  onQtyChange: (itemId: string, qty: number) => void;
  onOpenDetail: (product: CatalogProduct) => void;
}

function clampQty(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(9999, Math.floor(value));
}

/**
 * Kartu produk katalog order ala e-commerce (tanpa harga/pembayaran):
 * foto 1:1, badge stok pusat, stepper jumlah. Jumlah boleh melebihi stok
 * pusat — ditandai "Perlu Pengadaan" agar kapal tetap bisa mengorder
 * barang kosong/kurang untuk diproses pengadaannya oleh gudang & kantor.
 */
export default function ProductCard({
  product,
  qty,
  onQtyChange,
  onOpenDetail,
}: ProductCardProps) {
  const selected = qty > 0;
  const exceedsStock = qty > product.stokPusat;

  return (
    <article
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-card",
        selected && "ring-2 ring-accent",
      )}
    >
      <button
        type="button"
        onClick={() => onOpenDetail(product)}
        aria-label={`Detail ${product.nama}`}
        className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <ProductImage
          fotoUrl={product.fotoUrl}
          alt={product.nama}
          kode={product.kode}
          className="aspect-square w-full"
        />
      </button>

      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <button
          type="button"
          onClick={() => onOpenDetail(product)}
          className="min-h-11 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <span className="line-clamp-2 text-sm font-semibold text-foreground">
            {product.nama}
          </span>
        </button>
        {product.spesifikasi ? (
          <p className="truncate text-xs font-medium text-secondary dark:text-slate-400">
            {product.spesifikasi}
          </p>
        ) : null}
        <p className="truncate font-mono text-[11px] text-secondary dark:text-slate-400">
          {product.kode}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          <Badge variant={product.stokPusat > 0 ? "success" : "danger"}>
            Stok Pusat {product.stokPusat}
          </Badge>
          {exceedsStock ? (
            <Badge variant="warning">Perlu Pengadaan</Badge>
          ) : null}
          {product.stokKapalSaya !== undefined &&
          product.stokKapalSaya >= KAPAL_STOK_BATAS ? (
            <Badge variant="warning">
              Di Kapal Saya: {product.stokKapalSaya} (sudah ≥{KAPAL_STOK_BATAS})
            </Badge>
          ) : null}
        </div>

        <div className="mt-auto flex items-center gap-1.5 pt-1">
          <button
            type="button"
            aria-label={`Kurangi jumlah ${product.nama}`}
            disabled={qty === 0}
            onClick={() => onQtyChange(product.id, clampQty(qty - 1))}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-surface text-foreground disabled:opacity-40"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <label className="sr-only" htmlFor={`qty-${product.id}`}>
            Jumlah order {product.nama}
          </label>
          <input
            id={`qty-${product.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={9999}
            step={1}
            value={qty}
            onChange={(event) =>
              onQtyChange(product.id, clampQty(Number(event.target.value)))
            }
            className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-1 text-center text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <button
            type="button"
            aria-label={`Tambah jumlah ${product.nama}`}
            onClick={() => onQtyChange(product.id, clampQty(qty + 1))}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-accent text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <p className="sr-only">Satuan {product.satuan}</p>
      </div>
    </article>
  );
}
