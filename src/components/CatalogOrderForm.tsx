"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Search, ShoppingCart } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import ProductCard, {
  type CatalogProduct,
} from "@/components/business/ProductCard";
import ProductImage from "@/components/business/ProductImage";
import { cn } from "./ui/utils";

interface CatalogOrderFormProps {
  userId: string;
  products: CatalogProduct[];
  categories: string[];
  initialQuery: string;
  initialCategory: string;
  initialSortKedaluwarsa?: boolean;
}

export default function CatalogOrderForm({
  userId,
  products,
  categories,
  initialQuery,
  initialCategory,
  initialSortKedaluwarsa = false,
}: CatalogOrderFormProps) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [detail, setDetail] = useState<CatalogProduct | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selected = useMemo(
    () =>
      products
        .filter((product) => (cart[product.id] ?? 0) > 0)
        .map((product) => ({ product, qty: cart[product.id] ?? 0 })),
    [products, cart],
  );
  const totalQty = selected.reduce((sum, row) => sum + row.qty, 0);

  function setQty(itemId: string, qty: number) {
    setCart((current) => ({ ...current, [itemId]: qty }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || selected.length === 0) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    await enqueueOperation(userId, {
      operationType: "REQUEST_CREATE",
      payload: {
        keperluan: String(formData.get("keperluan") ?? ""),
        nama_mesin: String(formData.get("namaMesin") ?? "").trim() || null,
        items: selected.map((row) => ({
          item_id: row.product.id,
          jumlah: row.qty,
        })),
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setCart({});
      setSummaryOpen(false);
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? "Order berhasil disinkronkan ke Gudang Pusat."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi ada operasi yang gagal/konflik. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  return (
    <div className="flex flex-col gap-4 pb-24">
      <form
        method="get"
        action="/permintaan/tambah"
        className="flex flex-wrap items-end gap-2"
      >
        <div className="min-w-0 flex-1 basis-56">
          <label
            htmlFor="q"
            className="mb-1 block text-sm font-medium text-foreground"
          >
            Cari barang di Gudang Pusat
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-secondary"
              aria-hidden="true"
            />
            <input
              id="q"
              name="q"
              type="search"
              defaultValue={initialQuery}
              placeholder="Nama, kode, IMPA, atau part number…"
              className="min-h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </div>
        </div>
        {initialCategory ? (
          <input type="hidden" name="kategori" value={initialCategory} />
        ) : null}
        {initialSortKedaluwarsa ? (
          <input type="hidden" name="urut" value="kedaluwarsa" />
        ) : null}
        <Button type="submit" variant="secondary">
          Cari
        </Button>
        {initialQuery || initialCategory ? (
          <Link
            href="/permintaan/tambah"
            className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-sm font-medium text-foreground hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Atur ulang
          </Link>
        ) : null}
      </form>

      {categories.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Kategori">
          <CategoryChip
            href={
              initialQuery || initialSortKedaluwarsa
                ? `/permintaan/tambah?${initialSortKedaluwarsa ? "urut=kedaluwarsa" : ""}${initialSortKedaluwarsa && initialQuery ? "&" : ""}${initialQuery ? `q=${encodeURIComponent(initialQuery)}` : ""}`
                : "/permintaan/tambah"
            }
            label="Semua"
            active={!initialCategory}
          />
          {categories.map((category) => (
            <CategoryChip
              key={category}
              href={`/permintaan/tambah?kategori=${encodeURIComponent(category)}${initialQuery ? `&q=${encodeURIComponent(initialQuery)}` : ""}${initialSortKedaluwarsa ? "&urut=kedaluwarsa" : ""}`}
              label={category}
              active={initialCategory === category}
            />
          ))}
        </div>
      ) : null}

      {message ? (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {message}
        </p>
      ) : null}

      {products.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-secondary">
          Tidak ada barang Gudang Pusat yang cocok. Coba kata kunci atau
          kategori lain.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              qty={cart[product.id] ?? 0}
              onQtyChange={setQty}
              onOpenDetail={setDetail}
            />
          ))}
        </div>
      )}

      {selected.length > 0 ? (
        <div className="fixed inset-x-0 bottom-16 z-40 border-t border-border bg-surface shadow-popover md:bottom-0">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <p className="text-sm font-semibold text-foreground">
              {selected.length} barang dipilih · total {totalQty}
            </p>
            <Button
              type="button"
              onClick={() => setSummaryOpen(true)}
              className="gap-2"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              Buat Order
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
        title={detail?.nama ?? "Detail Produk"}
        description={detail?.kode}
      >
        {detail ? (
          <div className="flex flex-col gap-4">
            <ProductImage
              fotoUrl={detail.fotoUrl}
              alt={detail.nama}
              kode={detail.kode}
              className="aspect-square w-full rounded-lg"
            />
            <dl className="flex flex-col gap-1.5 text-sm text-foreground">
              <div className="flex gap-2">
                <dt className="w-36 shrink-0 font-medium text-secondary">Spesifikasi</dt>
                <dd>{detail.spesifikasi ?? "-"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-36 shrink-0 font-medium text-secondary">Satuan</dt>
                <dd>{detail.satuan}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-36 shrink-0 font-medium text-secondary">Kode IMPA</dt>
                <dd>{detail.kodeImpa ?? "-"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-36 shrink-0 font-medium text-secondary">Maker Part No.</dt>
                <dd>{detail.partNumber ?? "-"}</dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-36 shrink-0 font-medium text-secondary">Stok Gudang Pusat</dt>
                <dd>{detail.stokPusat} {detail.satuan}</dd>
              </div>
              {detail.tanggalKedaluwarsa ? (
                <div className="flex gap-2">
                  <dt className="w-36 shrink-0 font-medium text-secondary">Kedaluwarsa</dt>
                  <dd>{detail.tanggalKedaluwarsa}</dd>
                </div>
              ) : null}
              {detail.stokKapalSaya !== undefined ? (
                <div className="flex gap-2">
                  <dt className="w-36 shrink-0 font-medium text-secondary">Stok di Kapal Saya</dt>
                  <dd>{detail.stokKapalSaya} {detail.satuan}</dd>
                </div>
              ) : null}
            </dl>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Kurangi jumlah"
                disabled={(cart[detail.id] ?? 0) === 0}
                onClick={() =>
                  setQty(detail.id, Math.max(0, (cart[detail.id] ?? 0) - 1))
                }
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <input
                aria-label={`Jumlah order ${detail.nama}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                step={1}
                value={cart[detail.id] ?? 0}
                onChange={(event) =>
                  setQty(
                    detail.id,
                    Math.max(0, Math.min(9999, Number(event.target.value) || 0)),
                  )
                }
                className="min-h-11 w-full min-w-0 rounded-lg border border-border bg-surface px-2 text-center font-semibold focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
              />
              <button
                type="button"
                aria-label="Tambah jumlah"
                onClick={() =>
                  setQty(detail.id, Math.min(9999, (cart[detail.id] ?? 0) + 1))
                }
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-accent text-white"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={summaryOpen}
        onOpenChange={setSummaryOpen}
        title="Buat Order ke Gudang Pusat"
        description="Periksa daftar barang, lalu ajukan. Gudang pusat akan mengecek stok sebelum approval kantor."
        footer={
          <Button
            type="submit"
            form="catalog-order-summary"
            loading={submitting}
            disabled={selected.length === 0}
          >
            Ajukan Order
          </Button>
        }
      >
        <form
          id="catalog-order-summary"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          <ul className="flex flex-col gap-1.5 text-sm">
            {selected.map((row) => (
              <li key={row.product.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {row.product.nama}{" "}
                  <span className="text-secondary">({row.product.kode})</span>
                </span>
                <span className="shrink-0 font-semibold">
                  ×{row.qty} {row.product.satuan}
                </span>
              </li>
            ))}
          </ul>
          <div>
            <label
              htmlFor="namaMesin"
              className="mb-1 block text-sm font-medium"
            >
              Mesin / aset tujuan (opsional)
            </label>
            <input
              id="namaMesin"
              name="namaMesin"
              type="text"
              maxLength={100}
              placeholder="Main Engine No. 1, Aux Gen 2, dst."
              className="min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="keperluan"
              className="mb-1 block text-sm font-medium"
            >
              Keperluan
            </label>
            <textarea
              id="keperluan"
              name="keperluan"
              required
              minLength={3}
              rows={3}
              placeholder="Untuk apa barang ini digunakan?"
              className="min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function CategoryChip({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap",
        active
          ? "border-accent bg-accent text-white"
          : "border-border bg-surface text-foreground hover:bg-slate-50 dark:hover:bg-slate-800",
      )}
    >
      {label}
    </Link>
  );
}
