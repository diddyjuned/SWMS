"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Minus, Plus, Search, ShoppingCart, X } from "lucide-react";
import { enqueueOperation, syncNow } from "@/offline/sync";
import { getLocalDb } from "@/offline/dexie";
import Button from "@/components/ui/Button";
import Dialog from "@/components/ui/Dialog";
import ProductCard, {
  type CatalogProduct,
} from "@/components/business/ProductCard";
import ProductImage from "@/components/business/ProductImage";
import { cn } from "./ui/utils";

export type CatalogMode = "order" | "usulan";

interface FreeLineDraft {
  nama: string;
  ukuran: string;
  satuan: string;
  jumlah: number;
}

interface CatalogOrderFormProps {
  userId: string;
  products: CatalogProduct[];
  categories: string[];
  userDepartemen?: string | null;
  kapalId?: string | null;
  pusatKapalId?: string | null;
  mode?: CatalogMode;
}

const FREE_SATUAN_SUGGESTIONS = [
  "pcs",
  "set",
  "pack",
  "kg",
  "liter",
  "meter",
  "roll",
  "kaleng",
  "box",
];

export default function CatalogOrderForm({
  userId,
  products,
  categories,
  userDepartemen,
  kapalId,
  pusatKapalId,
  mode = "order",
}: CatalogOrderFormProps) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [freeLines, setFreeLines] = useState<FreeLineDraft[]>([]);
  const [freeDraft, setFreeDraft] = useState<FreeLineDraft>({
    nama: "",
    ukuran: "",
    satuan: "pcs",
    jumlah: 1,
  });
  const [detail, setDetail] = useState<CatalogProduct | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [deptFilter, setDeptFilter] = useState<string>(
    userDepartemen ? "SAYA" : "SEMUA",
  );
  const [sortFEFO, setSortFEFO] = useState(false);
  const [localProducts, setLocalProducts] = useState<CatalogProduct[] | null>(
    null,
  );
  const draftLoadedRef = useRef(false);
  const draftKey = mode;

  // Katalog lokal Dexie: sumber filter offline (Fase 4). Bila terisi, dipakai
  // menggantikan snapshot server yang mungkin basi dari cache SW.
  useEffect(() => {
    let cancelled = false;
    async function loadLocal() {
      try {
        const db = getLocalDb(userId);
        const [items, stocks] = await Promise.all([
          db.items.toArray(),
          db.stocksByKapal.toArray(),
        ]);
        if (cancelled || items.length === 0) return;
        const pusatMap = new Map<string, number>();
        const shipMap = new Map<string, number>();
        for (const row of stocks) {
          if (pusatKapalId && row.kapalId === pusatKapalId) {
            pusatMap.set(row.itemId, row.stock);
          }
          if (kapalId && row.kapalId === kapalId) {
            shipMap.set(row.itemId, row.stock);
          }
        }
        setLocalProducts(
          items
            .filter((item) => item.aktif)
            .map((item) => ({
              id: item.id,
              kode: item.kode,
              nama: item.nama,
              spesifikasi: item.spesifikasi,
              satuan: item.satuan,
              kategori: item.kategori,
              kodeImpa: item.kodeImpa,
              partNumber: item.partNumber,
              fotoUrl: item.fotoUrl,
              tanggalKedaluwarsa: item.tanggalKedaluwarsa,
              stokPusat: pusatMap.get(item.id) ?? 0,
              stokKapalSaya: shipMap.get(item.id) ?? 0,
            })),
        );
      } catch {
        // Gagal membaca cache lokal: tetap pakai snapshot server.
      }
    }
    void loadLocal();
    return () => {
      cancelled = true;
    };
  }, [userId, kapalId, pusatKapalId]);

  // Keranjang persisten per akun+mode (orderDraft Dexie).
  useEffect(() => {
    let cancelled = false;
    async function loadDraft() {
      try {
        const db = getLocalDb(userId);
        const row = await db.orderDrafts.get(draftKey);
        if (!cancelled && row) {
          const parsed = JSON.parse(row.payload) as {
            cart?: Record<string, number>;
            freeLines?: FreeLineDraft[];
          };
          if (parsed.cart) setCart(parsed.cart);
          if (parsed.freeLines) setFreeLines(parsed.freeLines);
        }
      } catch {
        // Draf korup/diabaikan.
      } finally {
        if (!cancelled) draftLoadedRef.current = true;
      }
    }
    void loadDraft();
    return () => {
      cancelled = true;
    };
  }, [userId, draftKey]);

  useEffect(() => {
    if (!draftLoadedRef.current) return;
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const db = getLocalDb(userId);
          await db.orderDrafts.put({
            key: draftKey,
            payload: JSON.stringify({ cart, freeLines }),
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Penyimpanan draf best-effort.
        }
      })();
    }, 300);
    return () => clearTimeout(timer);
  }, [userId, draftKey, cart, freeLines]);

  const effectiveProducts = useMemo(
    () => (localProducts && localProducts.length > 0 ? localProducts : products),
    [localProducts, products],
  );

  const visibleProducts = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = effectiveProducts.filter((product) => {
      const dept = product.departemen ?? "UMUM";
      if (deptFilter === "SAYA") {
        if (
          userDepartemen &&
          dept !== "UMUM" &&
          dept !== userDepartemen
        ) {
          return false;
        }
      } else if (deptFilter !== "SEMUA" && dept !== deptFilter) {
        return false;
      }
      if (category && product.kategori !== category) return false;
      if (tokens.length > 0) {
        const haystack =
          `${product.nama} ${product.kode} ${product.spesifikasi ?? ""} ${product.kodeImpa ?? ""} ${product.partNumber ?? ""}`.toLowerCase();
        if (!tokens.every((token) => haystack.includes(token))) return false;
      }
      return true;
    });
    if (!sortFEFO) return filtered;
    return [...filtered].sort((a, b) => {
      const ea = a.tanggalKedaluwarsa;
      const eb = b.tanggalKedaluwarsa;
      if (ea && eb) return ea.localeCompare(eb);
      if (ea) return -1;
      if (eb) return 1;
      return a.nama.localeCompare(b.nama);
    });
  }, [effectiveProducts, query, category, deptFilter, userDepartemen, sortFEFO]);

  const effectiveCategories = useMemo(() => {
    const fromLocal = [
      ...new Set(
        effectiveProducts
          .map((product) => product.kategori)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort();
    return categories.length > 0 ? categories : fromLocal;
  }, [categories, effectiveProducts]);

  const selected = useMemo(
    () =>
      effectiveProducts
        .filter((product) => (cart[product.id] ?? 0) > 0)
        .map((product) => ({ product, qty: cart[product.id] ?? 0 })),
    [effectiveProducts, cart],
  );
  const totalQty =
    selected.reduce((sum, row) => sum + row.qty, 0) +
    freeLines.reduce((sum, row) => sum + row.jumlah, 0);
  const selectedCount = selected.length + freeLines.length;

  function setQty(itemId: string, qty: number) {
    setCart((current) => ({ ...current, [itemId]: qty }));
  }

  function addFreeLine() {
    if (freeDraft.nama.trim().length < 2 || freeDraft.jumlah < 1) return;
    setFreeLines((current) => [
      ...current,
      { ...freeDraft, nama: freeDraft.nama.trim(), ukuran: freeDraft.ukuran.trim() },
    ]);
    setFreeDraft({ nama: "", ukuran: "", satuan: "pcs", jumlah: 1 });
  }

  function removeFreeLine(index: number) {
    setFreeLines((current) => current.filter((_, i) => i !== index));
  }

  async function clearDraft() {
    try {
      await getLocalDb(userId).orderDrafts.delete(draftKey);
    } catch {
      // abaikan
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || selectedCount === 0) return;
    setSubmitting(true);
    setMessage(null);
    const formData = new FormData(event.currentTarget);

    const payloadItems = [
      ...selected.map((row) => ({
        item_id: row.product.id,
        jumlah: row.qty,
      })),
      ...freeLines.map((line) => ({
        nama_bebas: line.nama,
        ukuran_bebas: line.ukuran || null,
        satuan_bebas: line.satuan,
        jumlah: line.jumlah,
      })),
    ];

    await enqueueOperation(userId, {
      operationType: mode === "usulan" ? "PROPOSAL_CREATE" : "REQUEST_CREATE",
      payload: {
        keperluan: String(formData.get("keperluan") ?? ""),
        nama_mesin: String(formData.get("namaMesin") ?? "").trim() || null,
        ...(mode === "usulan"
          ? { mendesak: formData.get("mendesak") === "true" }
          : {}),
        items: payloadItems,
      },
    });
    const summary = await syncNow(userId);
    if (summary.synced > 0) {
      setCart({});
      setFreeLines([]);
      await clearDraft();
      setSummaryOpen(false);
      router.refresh();
    }
    setMessage(
      summary.synced > 0
        ? mode === "usulan"
          ? "Usulan berhasil dikirim ke koordinator kapal."
          : "Order berhasil disinkronkan ke Gudang Pusat."
        : summary.conflict > 0 || summary.failed > 0
          ? "Tersimpan di perangkat, tetapi ada operasi yang gagal/konflik. Lihat halaman Sinkronisasi."
          : summary.authRequired
            ? "Tersimpan di perangkat. Sesi berakhir, masuk kembali untuk menyinkronkan."
            : "Tersimpan di perangkat dan akan dikirim otomatis saat koneksi tersedia.",
    );
    setSubmitting(false);
  }

  const deptChips = [
    ...(userDepartemen ? [{ value: "SAYA", label: `Untuk saya (${userDepartemen})` }] : []),
    { value: "SEMUA", label: "Semua departemen" },
    { value: "PEMBORAN", label: "Pemboran" },
    { value: "ENGINE", label: "Engine" },
    { value: "DECK", label: "Deck" },
    { value: "UMUM", label: "Umum" },
  ];

  return (
    <div className="flex flex-col gap-4 pb-24">
      <div className="flex flex-wrap items-end gap-2">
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
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari baut M12, kunci pas, seal…"
              className="min-h-11 w-full rounded-lg border border-border bg-surface pr-3 pl-9 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSortFEFO((value) => !value)}
          aria-pressed={sortFEFO}
          className={cn(
            "min-h-11 rounded-full px-3.5 py-1.5 text-sm font-medium",
            sortFEFO
              ? "bg-primary font-semibold text-primary-foreground"
              : "border border-border bg-surface text-foreground hover:bg-slate-50 dark:hover:bg-slate-800",
          )}
        >
          Paling cepat kedaluwarsa (FEFO)
        </button>
      </div>

      <ChipScroller label="Departemen">
        {deptChips.map((chip) => (
          <button
            key={chip.value}
            type="button"
            aria-pressed={deptFilter === chip.value}
            onClick={() => setDeptFilter(chip.value)}
            className={cn(
              "min-h-11 shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap",
              deptFilter === chip.value
                ? "bg-primary font-semibold text-primary-foreground"
                : "border border-border bg-surface text-foreground hover:bg-slate-50 dark:hover:bg-slate-800",
            )}
          >
            {chip.label}
          </button>
        ))}
      </ChipScroller>

      {effectiveCategories.length > 0 ? (
        <ChipScroller label="Kategori">
          <CategoryChip
            label="Semua"
            active={!category}
            onClick={() => setCategory("")}
          />
          {effectiveCategories.map((cat) => (
            <CategoryChip
              key={cat}
              label={cat}
              active={category === cat}
              onClick={() => setCategory(cat)}
            />
          ))}
        </ChipScroller>
      ) : null}

      {message ? (
        <p
          role="status"
          className="rounded-lg bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {message}
        </p>
      ) : null}

      {visibleProducts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-secondary">
          Tidak ada barang Gudang Pusat yang cocok. Coba kata kunci atau
          kategori lain — atau tambahkan sebagai barang bebas di bawah.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product) => (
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

      <section
        aria-labelledby="barang-bebas-title"
        className="flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface p-4"
      >
        <div>
          <h2 id="barang-bebas-title" className="text-base font-semibold text-foreground">
            Barang belum ada di katalog?
          </h2>
          <p className="text-sm text-secondary">
            Tulis nama dan ukurannya — Gudang Pusat akan membuatkan master
            barangnya saat mengecek order.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_120px_96px_auto]">
          <label className="text-sm">
            Nama barang
            <input
              value={freeDraft.nama}
              onChange={(e) => setFreeDraft({ ...freeDraft, nama: e.target.value })}
              placeholder="Baut set"
              className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </label>
          <label className="text-sm">
            Ukuran
            <input
              value={freeDraft.ukuran}
              onChange={(e) => setFreeDraft({ ...freeDraft, ukuran: e.target.value })}
              placeholder="M12 x 50"
              className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </label>
          <label className="text-sm">
            Satuan
            <input
              value={freeDraft.satuan}
              list="satuan-bebas-list"
              onChange={(e) => setFreeDraft({ ...freeDraft, satuan: e.target.value })}
              className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
            <datalist id="satuan-bebas-list">
              {FREE_SATUAN_SUGGESTIONS.map((satuan) => (
                <option key={satuan} value={satuan} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            Jumlah
            <input
              type="number"
              min={1}
              step={1}
              value={freeDraft.jumlah}
              onChange={(e) =>
                setFreeDraft({ ...freeDraft, jumlah: Number(e.target.value) || 0 })
              }
              className="mt-1 min-h-11 w-full rounded-lg border border-border bg-surface px-3 text-center text-sm focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
            />
          </label>
          <Button
            type="button"
            variant="secondary"
            onClick={addFreeLine}
            disabled={freeDraft.nama.trim().length < 2 || freeDraft.jumlah < 1}
            className="self-end"
          >
            Tambah Baris
          </Button>
        </div>
        {freeLines.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-sm">
            {freeLines.map((line, index) => (
              <li
                key={`${line.nama}-${line.ukuran}-${index}`}
                className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-900"
              >
                <span className="min-w-0 line-clamp-2 break-words">
                  {line.nama} {line.ukuran ? `· ${line.ukuran}` : ""}{" "}
                  <span className="text-secondary">
                    ×{line.jumlah} {line.satuan}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Hapus baris bebas ${line.nama}`}
                  onClick={() => removeFreeLine(index)}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {selectedCount > 0 ? (
        <div className="fixed inset-x-0 bottom-16 z-40 border-t border-border bg-surface shadow-popover md:bottom-0">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:flex-nowrap sm:gap-3 sm:px-6 lg:px-8">
            <p className="min-w-0 flex-1 text-sm leading-tight font-semibold text-foreground">
              {selectedCount} barang dipilih · total {totalQty}
            </p>
            <Button
              type="button"
              onClick={() => setSummaryOpen(true)}
              className="shrink-0 gap-2 whitespace-nowrap"
            >
              <ShoppingCart className="h-4 w-4" aria-hidden="true" />
              {mode === "usulan" ? "Kirim Usulan" : "Buat Order"}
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
            <dl className="flex flex-col gap-2.5 text-sm text-foreground sm:gap-1.5">
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                <dt className="shrink-0 font-medium text-secondary sm:w-36">Spesifikasi / Ukuran</dt>
                <dd className="min-w-0 break-words">{detail.spesifikasi ?? "-"}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                <dt className="shrink-0 font-medium text-secondary sm:w-36">Satuan</dt>
                <dd className="min-w-0 break-words">{detail.satuan}</dd>
              </div>
              <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                <dt className="shrink-0 font-medium text-secondary sm:w-36">Stok Gudang Pusat</dt>
                <dd className="min-w-0 break-words">{detail.stokPusat} {detail.satuan}</dd>
              </div>
              {detail.tanggalKedaluwarsa ? (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                  <dt className="shrink-0 font-medium text-secondary sm:w-36">Kedaluwarsa</dt>
                  <dd className="min-w-0 break-words">{detail.tanggalKedaluwarsa}</dd>
                </div>
              ) : null}
              {detail.stokKapalSaya !== undefined ? (
                <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-2">
                  <dt className="shrink-0 font-medium text-secondary sm:w-36">Stok di Kapal Saya</dt>
                  <dd className="min-w-0 break-words">{detail.stokKapalSaya} {detail.satuan}</dd>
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
                  setQty(detail.id, Math.max(0, Math.min(9999, Number(event.target.value) || 0)))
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
        title={
          mode === "usulan"
            ? "Kirim Usulan ke Koordinator"
            : "Buat Order ke Gudang Pusat"
        }
        description={
          mode === "usulan"
            ? "Usulan hanya untuk kapal ini. Koordinator akan memeriksa stok kapal dan pusat sebelum memfinalkannya menjadi order."
            : "Periksa daftar barang, lalu ajukan. Gudang pusat akan mengecek stok sebelum approval kantor."
        }
        footer={
          <Button
            type="submit"
            form="catalog-order-summary"
            loading={submitting}
            disabled={selectedCount === 0}
          >
            {mode === "usulan" ? "Kirim Usulan" : "Ajukan Order"}
          </Button>
        }
      >
        <form
          id="catalog-order-summary"
          onSubmit={handleSubmit}
          className="flex flex-col gap-4"
        >
          {selected.length > 0 ? (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold text-foreground">
                Dari katalog
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {selected.map((row) => (
                  <li key={row.product.id} className="flex items-start justify-between gap-3">
                    <span className="min-w-0 line-clamp-2 break-words">
                      {row.product.nama}{" "}
                      <span className="text-secondary">({row.product.kode})</span>
                    </span>
                    <span className="shrink-0 font-semibold">
                      ×{row.qty} {row.product.satuan}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {freeLines.length > 0 ? (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold text-foreground">
                Barang baru (belum di katalog)
              </h3>
              <ul className="flex flex-col gap-1.5 text-sm">
                {freeLines.map((line, index) => (
                  <li
                    key={`${line.nama}-${line.ukuran}-${index}`}
                    className="flex items-start justify-between gap-3"
                  >
                    <span className="min-w-0 line-clamp-2 break-words">
                      {line.nama}
                      {line.ukuran ? (
                        <span className="text-secondary"> · {line.ukuran}</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-semibold">
                      ×{line.jumlah} {line.satuan}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {mode === "usulan" ? (
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border px-4 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                name="mendesak"
                value="true"
                className="h-5 w-5 shrink-0"
              />
              Mendesak — utamakan oleh koordinator
            </label>
          ) : null}
          <div>
            <label
              htmlFor="namaMesin"
              className="mb-1 block text-sm font-medium text-foreground"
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
              className="mb-1 block text-sm font-medium text-foreground"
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

/**
 * Baris chip yang bisa digeser horizontal tanpa scrollbar native yang
 * mengganggu (Windows menampilkan scrollbar tebal). Ujung kanan diberi
 * fade lembut sebagai petunjuk visual bahwa baris bisa digeser; scroll
 * tetap berfungsi lewat sentuhan/trackpad/mouse-wheel geser.
 */
function ChipScroller({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <div
        aria-label={label}
        className="flex gap-2 overflow-x-auto scroll-smooth pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-background via-background/80 to-transparent"
      />
    </div>
  );
}

function CategoryChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "min-h-11 shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap",
        active
          ? "bg-primary font-semibold text-primary-foreground"
          : "border border-border bg-surface text-foreground hover:bg-slate-50 dark:hover:bg-slate-800",
      )}
    >
      {label}
    </button>
  );
}
