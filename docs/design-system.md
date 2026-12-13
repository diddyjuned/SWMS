# SWMS Kapal — Design System & UI/UX Foundation

Konsep: **Modern Industrial Dashboard** — profesional, bersih, minimalis, fungsional, mobile-first. Fondasi ini dibangun bertahap: token + komponen reusable + shell aplikasi + penerapan pada Dashboard, Daftar Barang, Detail Barang (tabel mutasi), dan Form Barang sebagai halaman referensi. Halaman transaksi lain menyusul pada Tahap 10 (final polish) tanpa perubahan logika bisnis.

## 1. Design tokens

Token didefinisikan satu kali di `src/app/globals.css` (Tailwind CSS v4 `@theme`). Komponen memakai nama token (`bg-primary`, `text-danger`, `border-border`, `shadow-card`), bukan angka warna yang tersebar.

| Token | Nilai | Penggunaan |
|---|---|---|
| `--color-primary` | `#1E293B` (Navy) | Sidebar, tombol utama, judul |
| `--color-secondary` | `#475569` (Slate) | Teks sekunder, ikon |
| `--color-accent` | `#0D9488` (Emerald/teal) | Aksi aktif, focus ring, indikator terpilih |
| `--color-background` | `#F8FAFC` (gelap: `#020617`) | Latar halaman |
| `--color-surface` | `#FFFFFF` (gelap: `#0F172A`) | Card, input, tabel, dialog |
| `--color-border` | `#E2E8F0` (gelap: `#334155`) | Garis batas semua komponen |
| `--color-success` | `#16A34A` | Status berhasil/stok cukup |
| `--color-warning` | `#D97706` | Peringatan/perlu pengadaan |
| `--color-danger` | `#DC2626` | Bahaya/hapus/di bawah minimum |
| `--color-sidebar` / `--color-sidebar-active` | `#1E293B` / `#0D9488` | Sidebar desktop & drawer mobile |

- **Radius**: `sm` .375rem, `md` .5rem, `lg` .75rem (default komponen), `xl` 1rem.
- **Shadow**: `shadow-card` (tipis, untuk card/tabel) dan `shadow-popover` (dialog/dropdown/toast). Hindari shadow dekoratif berlebih.
- **Tipografi**: Geist Sans (`--font-sans`, variabel font Next). Skala memakai Tailwind default: judul halaman `text-2xl font-bold`, judul seksi `text-lg font-semibold`, isi `text-base`, sekunder `text-sm`, keterangan `text-xs`.
- **Focus**: `:focus-visible` global memakai outline accent 2px; komponen interaktif juga memakai ring accent. Status tidak pernah hanya dibedakan warna — selalu ada teks/ikon pendamping.
- **Dark mode**: `prefers-color-scheme` — `surface`/`border`/`background`/`foreground` adalah CSS variables yang ikut berubah; nilai aksen pada kartu status memakai varian terang khusus gelap (mis. `dark:text-red-300`).
- **Sentuh**: kontrol utama minimum 44px (`min-h-11`), tombol besar `min-h-13` (52px) untuk aksi form utama.

## 2. Komponen fondasi (`src/components/ui/`)

Semua komponen memakai token di atas dan dapat diimpor langsung: `import Button from "@/components/ui/Button"`. Pola API meniru shadcn/ui (variant/size), diimplementasikan di codebase sendiri agar tidak menumpuk library UI kedua di samping Tailwind 4 yang sudah ada; ikon memakai **Lucide** (`lucide-react`) di seluruh aplikasi.

| Komponen | Catatan penggunaan |
|---|---|
| `Button` | Variant `primary/accent/secondary/outline/success/danger/ghost`, size `sm/md/lg`, prop `loading` (spinner + disabled) |
| `Input` + `Field` | Input teks/search/number/password; `Field` membungkus label + kontrol + hint/error |
| `Textarea` | Multi-baris dengan gaya sama |
| `Select` | Select native dengan ikon chevron; aksesibel & mudah di mobile |
| `Checkbox`, `Radio` | 20px, `accent-accent`, label sebagai bagian kontrol |
| `Badge` | Variant semantik `primary/secondary/accent/success/warning/danger/info/purple/outline`, mendukung ikon |
| `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter` | Kontainer permukaan standar |
| `Table`, `TableHeader/Body/Row/Head/Cell/Caption` | Selalu dalam wrapper scroll horizontal — aman di layar kecil |
| `Dialog` | Client component: overlay, judul/deskripsi ber-`aria-labelledby`, tombol tutup, **Escape** untuk menutup, fokus awal ke tombol tutup |
| `ConfirmationDialog` | Dialog konfirmasi (batal/ya) dengan variant destruktif opsional, dibangun di atas `Dialog` + `Button` |
| `Dropdown` | Menu profil/menu kecil: tutup saat klik luar / Escape, `aria-haspopup/expanded` |
| `Toast` | Pemberitahuan melayang (success/error/warning/info), dapat ditutup otomatis sesuai `durationMs` |
| `Tooltip` | Muncul saat hover/fokus (`group-focus-within`) |
| `Tabs` | Keyboard: panah kiri/kanan, Home/End; `role=tablist/tab/tabpanel` |
| `Pagination` | Tautan halaman server-friendly dengan aria-label; tidak tampil bila hanya 1 halaman |
| `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonTable` | Keadaan memuat |
| `EmptyState` | Ikon + judul + deskripsi + aksi opsional (ganti pola teks kosong manual) |
| `ErrorState` | Kotak `alert` ikon + pesan + aksi opsional |
| `StatusIndicator` | Dot + label teks (online/offline/syncing/success/warning/error) |

Utilitas `cn()` ada di `src/components/ui/utils.ts`; kelas input/label bersama ada di `src/components/uiClasses.ts` untuk halaman lama yang belum dimigrasi pada tahap ini.

## 3. Komponen bisnis (`src/components/business/`)

Komponen presentasional yang memakai data aktual dari server (bukan dummy):

- `StockStatusBadge` — “Di bawah stok minimum (kurang N)” / “Stok cukup”.
- `ConnectionStatus` — indikator Online/Offline/Menyinkronkan (terkontrol dari `SyncStatusBar`, atau mandiri via event browser).
- `SyncQueueIndicator` — jumlah antrean/gagal/konflik + tombol **Sinkron Sekarang**.
- `StockMovementTable` — tabel mutasi ledger (dipakai di detail barang).
- `ProductImage` — satu-satunya komponen foto produk: `<img loading="lazy">` dengan placeholder berikon `Package` bila foto kosong/gagal/offline (Model B Fase 1B).
- `ProductCard` — kartu katalog order ala e-commerce (foto 1:1, badge stok pusat, stepper jumlah) dipakai `CatalogOrderForm` di halaman Order Barang; tanpa harga/pembayaran.
- `ItemSearch` — form pencarian GET (kata kunci + filter lokasi), dipakai Daftar Barang.
- `ItemLocation` — ikon pin + kode/nama rak.
- `ApprovalStatusBadge` — Disetujui/Ditolak/Menunggu dengan ikon + teks.
- `AuditTimeline` — timeline siapa/kapan/status (menggantikan `RequestTimeline` lama).
- `DashboardStatCard` — kartu angka dashboard dengan ikon dan aksen bahaya/peringatan.
- `RequestStatusBadge` (root `src/components/`) tetap menjadi komponen status permintaan (DIAJUKAN…SELESAI + Darurat + Perlu Pengadaan) di atas `Badge` fondasi.

Pemisahan tanggung jawab: komponen bisnis menerima data terformat (label waktu, label jumlah bertanda, dst.) dari Server Components; logika pengambilan data tetap di halaman/server actions/sync handlers.

## 4. Application layout

`src/components/AppShell.tsx` (client) menerima pengguna dari server (`src/app/layout.tsx`, di balik `Suspense` agar cache shell tidak terblokir sesi):

- **Desktop (≥ md)**: sidebar navy 256px (brand, menu per role, kartu pengguna + Keluar di kaki) dan topbar sticky berisi **breadcrumb** berdasarkan path, ikon **lonceng** notifikasi dengan badge jumlah belum dibaca, serta nama/role pengguna. Di bawah topbar ada bar status sinkronisasi. Sidebar dan topbar menampilkan label kapal pengguna terikat (mis. `KPL-A — Kapal A`) atau `Semua Kapal` untuk pengguna global (multi-kapal, lihat `docs/multi-kapal.md`); daftar untuk pengguna global menampilkan kode kapal pada barisnya.
- **Mobile (< md)**: topbar ringkas (tombol menu → **drawer** dari kiri dengan menu lengkap, brand, lonceng) dan **navigasi bawah** tetap berisi maksimal 4 menu utama per role (target sentuh ≥ 64px). Konten diberi padding bawah agar tidak tertutup navigasi bawah; tidak ada overflow horizontal (tabel memakai scroll internal).
- **Belum login**: shell sederhana (header brand saja) untuk halaman login.

Menu mengikuti fitur yang **sudah ada** (menu yang belum diimplementasikan tidak ditampilkan sebagai fitur aktif):

| Role | Menu sidebar |
|---|---|
| PEMINTA | Dashboard, Order Saya, Stok Kapal Saya, Pelacakan |
| GUDANG | Dashboard, Inventaris, Barang Masuk, Permintaan, Darurat, Lokasi |
| APPROVER | Dashboard, Persetujuan, Pelacakan, Peninjauan Darurat |
| ADMIN | Dashboard, Kapal, Pengguna, Master Barang, Lokasi, Perlu Ditinjau |

Item **Sinkronisasi** (halaman antrean) tersedia untuk semua role login di sidebar/drawer, dan lonceng selalu menuju **Notifikasi**.

## 5. Status adopsi

- **Sudah memakai fondasi**: shell aplikasi global (semua halaman), Dashboard (stat card), Daftar Barang (pencarian, lokasi, badge stok, badge status), Detail Barang (tabel mutasi, badge), Form Barang tambah/edit (Field/Input/Select/Button), timeline (AuditTimeline di Pelacakan, Permintaan, Perlu Ditinjau), badge keputusan (Persetujuan), bar sinkronisasi (ConnectionStatus + SyncQueueIndicator).
- **Belum dimigrasi (final polish Tahap 10)**: halaman-halaman transaksi lain masih memakai kelas Tailwind manual yang konsisten warnanya dengan token (slate/emerald/red) — migrasi dilakukan bertahap tanpa mengubah logika bisnis.
- **Tidak dipakai library UI kedua**: tidak ada MUI/Chakra/dsb.; komponen `ui/` adalah satu-satunya fondasi dan ikon semuanya Lucide.
