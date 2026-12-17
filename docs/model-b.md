# Implementation Plan — Model B: Gudang Pusat Darat → Order & Pengiriman → Stok & Pemakaian Kapal

> **Status keputusan (2026-12-13)**: **Gudang Pusat (darat) dikonfirmasi** sebagai
> gudang dalam aplikasi. Dokumen ini adalah revisi plan Model B setelah audit
> kritis — koreksi terintegrasi langsung di tiap bagian (bukan lampiran), dan
> implementasi dilakukan **bertahap per fase** (§5), bukan big-bang.
> Target pemakaian: **pilot operasional kapal eksplorasi nyata**.
> UI katalog order dibuat **ala e-commerce** ("ky app Shopee" kata Bos):
> katalog produk bergambar + keranjang order — **tanpa** harga, pembayaran,
> ongkir, promo, atau rating (lihat §3.E.0 dan Fase 1B di §5).

Rencana ini menyelaraskan seluruh alur **SWMS Kapal** agar sesuai arahan Bos (*"ky kita order – pihak gudang cek stok – approve dr kantor – pengiriman – terima di kapal"*) **sekaligus memenuhi kebutuhan multi-kapal** (*setiap kapal login dengan akun masing-masing dan langsung melihat riwayat order + stok barang yang ada di kapalnya*).

> [!IMPORTANT]
> Seluruh prinsip wajib arsitektur tetap dipertahankan: stok 100% dihitung dari ledger `stock_movements` (anti stok negatif + row locking `FOR UPDATE`), seluruh mutasi melalui jalur tunggal `POST /api/sync` ber-`client_uuid` (offline-first & idempotent), audit trail penuh, dan migrasi database bersifat **aditif** (tidak destruktif).

---

## 0. Interpretasi & Keputusan Desain

Pesan Bos dibaca sebagai alur **distribusi barang dari darat ke kapal**: order dari kapal → gudang (pusat) cek stok → kantor approve → pengiriman → terima di kapal. Urutan "pengiriman – terima di kapal" adalah bukti terkuatnya: barang bergerak secara fisik dari gudang ke kapal.

Dua alur yang **hidup berdampingan** (jangan dicampur — ini inti revisi):

| Alur | Pemain | Approval | Contoh |
|---|---|---|---|
| **Distribusi (alur Bos)** | Kapal order → Gudang Pusat cek & kirim → Kapal terima | Kantor (global) wajib | Order filter oli dari Gudang Pusat |
| **Konsumsi onboard** | Kru kapal memakai barang yang sudah ada di kapal | Tanpa approval kantor; tercatat 1-klik offline (`VESSEL_CONSUME`) | Ganti filter oli di Main Engine |

Konsekuensi penting dari keputusan ini:

- Jalur *direct issue* pada `REQUEST_ISSUE` (hybrid sebelumnya) **dihapus untuk alur order** dan kebutuhan operasionalnya dipindah ke `VESSEL_CONSUME`. Order distribusi selalu wajib approval kantor.
- Konsep approver onboard (`approver-a/b`) **pensiun** — di Model B approver hanya kantor global (lihat §2 dan aturan `USER_CREATE`).
- Demo Model B memakai **database fresh** (lihat §3.F) — data dummy per-kapal versi lama tidak dikonversi.

### Asumsi MVP & batasan sadar (dinyatakan eksplisit, bukan luput)

1. **Pengiriman parsial bertahap** *(Fase 3, menggantikan asumsi awal "satu pengiriman per order")*: `REQUEST_ISSUE` boleh berulang selama sisa disetujui masih ada; field pengiriman di `requests` tetap tunggal (nomor/catatan/tanggal pengiriman pertama yang berlaku; audit mencatat tiap tahap via `pengirimanSebagian`). Belum ada entitas "batch pengiriman" terpisah.
2. **Terima parsial + selisih** *(Fase 3)*: konfirmasi terima membawa `jumlah_diterima` per item (kumulatif di `requestItems.jumlahDiterima`, tidak boleh melebihi `jumlahDikeluarkan`); order hanya `SELESAI` bila semua terkirim & diterima penuh, atau ditutup eksplisit dengan `selesaikan_dengan_selisih` (selisih tercatat di audit + notifikasi GUDANG pusat).
3. **Saldo kapal tanpa dimensi rak**: stok di kapal adalah saldo per item per kapal dari ledger; rak fisik di kapal belum dimodelkan (lokasi hanya milik Gudang Pusat).
4. **Opname kapal** *(Fase 3)*: PEMOHON kapal operasional menghitung seluruh saldo kapalnya sendiri (snapshot dari movement saldo kapal itu), approver global menyetujui, pembuat sesi memposting penyesuaian pada saldo kapal. Opname pusat tetap oleh GUDANG pusat per rak.
5. **Satu Gudang Pusat**: dijamin partial unique index DB + penolakan di handler (§3.A/C). Pembuatan pusat hanya lewat seed/SQL admin DB, tidak lewat UI.
6. `stokMinimum` item berlaku **per lokasi saldo** (pusat dan tiap kapal masing-masing dibandingkan ke angka yang sama) — lihat §3.B untuk semantik notifikasinya.
7. Username tetap unik global (login tanpa pilihan kapal) — akun kapal diberi nama jelas per kapal (`kapal-a`, `pemohon1`, dst).
8. **Foto produk opsional**: barang tanpa foto menampilkan placeholder ikon (bukan gambar rusak/kosong), dan foto yang belum ter-cache SW saat offline juga jatuh ke placeholder yang sama. **Tidak ada hotlink URL gambar eksternal ke database** — foto selalu salinan di bucket sendiri (upload petugas, atau seed demo terkurasi dari sumber berlisensi bebas §3.F/§3.G).

---

## 1. Gambaran Arsitektur Model B (2-Tier Warehouse)

```mermaid
flowchart TD
  SUP["Supplier / Vendor"] -->|"Barang Masuk (+)"| PUSAT["GUDANG PUSAT (DARAT)<br/>kode: GDG-PUSAT (isPusat=true)<br/>Master Katalog + Saldo Stok Pusat"]
  KAPAL_A["Akun KAPAL A (PEMOHON)<br/>Order kayak Shopee tanpa bayar"] -->|"1. Buat Order (DIAJUKAN)"| CEK["2. GUDANG DARAT Cek Stok Pusat<br/>(Cukup atau Perlu Pengadaan)"]
  CEK -->|"Notif otomatis"| APP["3. APPROVER KANTOR<br/>Setujui / Tolak Order"]
  APP -->|"DISETUJUI"| KIRIM["4. GUDANG DARAT Pengiriman<br/>Potong Stok Pusat (-)<br/>Status: Dalam Pengiriman"]
  KIRIM -->|"5. Kapal A klik Terima di Kapal"| STOK_A["STOK KAPAL A (KPL-A)<br/>Otomatis MASUK (+) ke Ledger Kapal A<br/>Status Order: SELESAI"]
  STOK_A -->|"6. Kru pakai di mesin<br/>(1-klik, jalan offline)"| PAKAI["Catat Pemakaian di Kapal<br/>Potong Stok Kapal A (-)"]
```

### Keunggulan Desain Ini
1. **Satu Katalog Master Tunggal (`items` milik `GDG-PUSAT`)**: Tidak perlu input ulang 58 barang untuk tiap kapal. Tambah 1 barang di Gudang Pusat → otomatis bisa di-order semua kapal.
2. **Satu Tabel Ledger `stock_movements` untuk 2 Level Stok**:
   - `stock_movements` **sudah memiliki kolom `kapal_id` dan `item_id`**.
   - **Stok di Gudang Pusat** = agregasi `stock_movements` dengan `kapalId = GDG-PUSAT`.
   - **Stok di Kapal A** = agregasi `stock_movements` dengan `kapalId = KPL-A`.
   - **Stok di Kapal B** = agregasi `stock_movements` dengan `kapalId = KPL-B`.
3. **Alur Approval & Offline Sama-Sama Klop**:
   - **Pengiriman dari Gudang Pusat → Kapal**: **wajib** `Order → Cek Stok Gudang → Approve Kantor → Pengiriman → Terima di Kapal` (100% persis arahan Bos).
   - **Pemakaian barang yang sudah ada di atas kapal**: kru kapal mencatat lewat **Catat Pemakaian di Kapal** (`VESSEL_CONSUME`) tanpa perlu menunggu approval kantor darat dan berjalan penuh saat offline!
4. **Katalog bergambar ala e-commerce**: halaman order memakai kartu produk (foto, nama, kode/IMPA/part number, badge stok pusat) + pemilih jumlah ala keranjang belanja. Ini murni pola UI — **tidak ada harga/pembayaran** karena barang gudang memang tidak diperjualbelikan ke kapal.

---

## 2. Pembagian Peran (Role) yang Tegas

| Role | Terikat ke | Tanggung Jawab Utama |
|---|---|---|
| **`PEMOHON` (Akun Kapal)** | 1 Kapal operasional (`KPL-A`, `KPL-B`, dst, `isPusat=false`) | 1. **Order Barang** dari katalog Gudang Pusat (lihat ketersediaan stok pusat).<br>2. Lacak **Riwayat Order & Pengiriman kapalnya** (seluruh akun kapal yang sama — bukan hanya milik individu).<br>3. Klik **Konfirmasi Terima di Kapal** (otomatis menambah stok kapal).<br>4. Lihat **Stok di Kapal Saya** + **Catat Pemakaian** di kapal (online/offline). |
| **`GUDANG` (Gudang Pusat Darat)** | **Tepat ke `GDG-PUSAT`** (bukan global) | 1. Kelola Master Barang & Lokasi Rak Gudang Pusat.<br>2. Input **Barang Masuk** dari supplier (tambah stok pusat + foto surat).<br>3. Terima & **Cek Stok** order dari **semua kapal operasional**.<br>4. Proses **Pengiriman ke Kapal** setelah disetujui kantor (potong stok pusat).<br>5. **Stok Opname & Barang Keluar Darurat Gudang Pusat** (internal pusat, bukan konsumsi kapal). |
| **`APPROVER` (Kantor Darat)** | Global (`kapalId = null`) **saja** | 1. Terima notifikasi & **Setujui / Tolak** semua order kapal yang sudah dicek gudang.<br>2. Tinjau Barang Keluar Darurat & setujui Stok Opname Gudang Pusat.<br>3. Pantau stok Gudang Pusat & seluruh kapal. |
| **`ADMIN` (Kantor Darat)** | Global (`kapalId = null`) | Kelola daftar Kapal (`GDG-PUSAT` ber-badge & dilindungi), Pengguna, Master Barang, Lokasi, dan Ekspor CSV lintas gudang/kapal. |

### Aturan pembuatan pengguna (ditegakkan server di `USER_CREATE`, bukan hanya UI)

| Role baru | `kapalId` yang sah | Dua kombinasi lain ditolak CONFLICT |
|---|---|---|
| `PEMOHON` | Kapal operasional (`isPusat=false`), wajib terisi | Tanpa kapal / kapal ≈ pusat |
| `GUDANG` | `GDG-PUSAT` saja | Kapal operasional / tanpa kapal |
| `APPROVER` | `null` (global) saja | Terikat kapal mana pun (termasuk pusat) |
| `ADMIN` | `null` (global) saja | Terikat kapal mana pun |

Implikasi yang disadari: akun lama `approver-a`, `approver-b`, `gudang` (terikat kapal), `gudang2` dari seed lama **tidak dipakai lagi** di Model B — seed fresh mendefinisikan ulang akun (§3.F), dan aturan ini mencegah akun sejenis dibuat lagi lewat UI.

---

## 3. Rencana Perubahan Per Komponen

### A. Database & Migrasi Aditif

#### [MODIFY] [schema.prisma](file:///c:/Projects/SWMS/prisma/schema.prisma)
- Pada model `Kapal`:
  - Tambah `isPusat Boolean @default(false) @map("is_pusat")`.
  - `isPusat` **tidak dapat diubah lewat aplikasi**: `KAPAL_CREATE` selalu membuat `false`, `KAPAL_TOGGLE_ACTIVE` menolak kapal pusat, dan UI menonaktifkan aksi untuk pusat. Satu-satunya jalan membuat pusat adalah seed/SQL admin DB.
- Pada model `GoodsRequest`:
  - Tambah field pengiriman & penerimaan opsional:
    - `nomorPengiriman String? @map("nomor_pengiriman")` (nomor surat pengantar/resi kirim dari Gudang Pusat ke Kapal)
    - `catatanPengiriman String? @map("catatan_pengiriman")`
    - `dikirimPada DateTime? @map("dikirim_pada")`
    - `diterimaPada DateTime? @map("diterima_pada")`
    - `diterimaOlehId String? @map("diterima_oleh") @db.Uuid` + relasi `diterimaOleh User? @relation("RequestReceiver", ...)` (dan sisi balik `receivedRequests` pada `User`)
- Pada model `StockMovement`:
  - Tambah index `@@index([itemId, kapalId, tipe])` — urutan kolom mengikuti pola query aktual (`where itemId + kapalId`, groupBy per tipe). *(Koreksi dari urutan `(kapalId, itemId, tipe)` di draft awal.)*
  - Tambah kolom opsional `catatan String?` (untuk menyimpan mesin/pemakai/keterangan pada pemakaian di kapal `VESSEL_CONSUME`); ikut tampil di CSV ekspor.
- Pada model `Item`:
  - Tambah `fotoUrl String? @map("foto_url")` — URL publik foto produk di Supabase Storage (§3.G). Nullable: katalog lama tanpa foto tetap valid dan menampilkan placeholder.

#### [NEW] Migrasi Aditif `prisma/migrations/20261213090000_gudang_pusat_model_b/migration.sql`
- Tambah kolom-kolom baru secara aditif (`ALTER TABLE ... ADD COLUMN ...`).
- Buat partial unique index `CREATE UNIQUE INDEX "kapals_single_pusat_idx" ON "kapals"("is_pusat") WHERE "is_pusat" = true;` untuk menjamin maksimal 1 Gudang Pusat. *(Catatan: partial index tidak bisa dinyatakan di `schema.prisma` — ia hidup di SQL migrasi; `prisma migrate diff` kelak mungkin melaporkannya sebagai drift, jangan di-auto-fix tanpa membaca catatan ini.)*
- Tambah index `stock_movements_item_id_kapal_id_tipe_idx` sesuai urutan di atas.
- Tambah kolom `items.foto_url TEXT` — sengaja dalam migrasi yang sama agar tidak ada migrasi kedua untuk fitur foto (Fase 1B).
- **Tidak ada backfill konversi data lama** — data dummy per-kapal versi sebelumnya tidak dimigrasikan (demo Model B memakai DB fresh, §3.F).

---

### B. Domain Helpers & Ledger Stok Per Lokasi/Kapal

#### [MODIFY] [stock.ts](file:///c:/Projects/SWMS/src/lib/stock.ts)
- Ubah signature `getStock(itemId, kapalId, client)` dan `getStockMap(itemIds, kapalId, client)` agar **selalu menyaring `where: { kapalId }`** — sehingga satu `itemId` master memiliki saldo terpisah di **Gudang Pusat** vs **Kapal A** vs **Kapal B**!
- **`kapalId` adalah argumen wajib tanpa default.** Alasan: pemanggil yang lupa memberi kapal akan diam-diam menjumlahkan semua lokasi — kesalahan diam-diam lebih berbahaya daripada error kompilasi. TypeScript yang memaksa setiap call-site memutuskan konteksnya adalah fitur keamanan di sini.
- Peta konteks saldo yang wajib dipatuhi setiap caller:

  | Konteks pemanggil | `kapalId` saldo |
  |---|---|
  | Cek stok & kirim order, barang masuk, darurat pusat, opname pusat | `pusat.id` |
  | Form order (label ketersediaan untuk pemohon) | `pusat.id` |
  | Halaman Stok Kapal Saya, Dashboard kapal, `VESSEL_CONSUME` | Kapal pengguna (`user.kapalId`) |
  | Detail barang (katalog pusat) | `item.kapalId` (selalu pusat) — query `movements` wajib difilter `kapalId: item.kapalId` agar tidak tercampur konsumsi kapal |
  | Approver/admin melihat order | `pusat.id` (stok yang akan dikirim) |
  | Pelacakan (`/pelacakan`) untuk PEMOHON | Pencarian `items` pada katalog `pusat.id`; saldo & `stockMovement` pada `user.kapalId`; `requests` pada `kapalId: user.kapalId` (level kapal); `goodsReceipts` disembunyikan |

- **Penjagaan query inline `stockMovement.groupBy` di luar `stock.ts`**: selain mengubah signature `getStock`/`getStockMap`, seluruh query `stockMovement.groupBy` inline di `src/app/barang/page.tsx` dan `src/lib/sync/handlers.ts` (`REQUEST_ISSUE`, `EMERGENCY_OUTBOUND`, serta 7 titik pada `STOCKTAKE_*` termasuk `snapshotLedgerCount`) wajib menyertakan `kapalId` (`pusat.id` atau `session.kapalId`) agar saldo pusat tidak terjumlah dengan saldo kapal dan opname pusat tidak terkena *false conflict* akibat mutasi di kapal.

- Tambah helper `getKapalStockList(kapalId)`: ambil `itemId` unik dari `stockMovements` pada kapal tersebut (dengan batas `take` wajar), gabung ke katalog pusat, hitung saldo per item via `getStockMap`. Dipakai halaman **Stok Kapal Saya** dan Dashboard Kapal. *(Item yang belum pernah bermutasi di kapal tidak muncul — memang belum ada di kapal.)*
- Sesuaikan `createLowStockNotificationsIfCrossed`:
  - Tambahkan parameter **lokasi gerakan** (`movementKapalId` + kode kapalnya) terpisah dari `item.kapalId` (yang selalu pusat).
  - Penerima: `GUDANG` aktif terikat lokasi gerakan **atau terikat pusat** atau global, plus `ADMIN` global — sehingga stok kapal yang jatuh di bawah minimum memberi sinyal replenishment ke gudang pusat **dengan konteks kapal di pesan** (mis. `[KPL-A] Stok …`).
  - Semantik minimum: `stokMinimum` katalog dipakai apa adanya per lokasi saldo (pusat dan tiap kapal dibandingkan ke angka yang sama).

#### [MODIFY] [kapal.ts](file:///c:/Projects/SWMS/src/lib/kapal.ts)
- Tambah helper server `getPusatKapal(client)` (kapal dengan `isPusat=true`; gagal eksplisit bila belum ada — jangan diam-diam fallback).
- Tambah aturan akses order pusat (dipakai handler **dan** tetap selaras dengan filter halaman):
  - `PEMOHON` kapal operasional: hanya order `kapalId` miliknya sendiri (**level kapal**, bukan level individu).
  - `GUDANG` terikat pusat: **semua order kapal operasional** (`kapalId != pusat.id`; order untuk pusat sendiri tidak pernah ada karena pemohon tidak bisa dari pusat).
  - `APPROVER`/`ADMIN` global: semua order.
  - Akun terikat lain: hanya kapalnya sendiri (perilaku seperti sebelumnya).
  Helper ini **menambah** pengecualian pusat di atas `assertKapalAccess` lama — jangan pakai `assertKapalAccess` polos untuk aktor pusat, karena ia akan menolak order kapal lain.
- Perjelas aturan role di `USER_CREATE` sesuai tabel §2 (pemohon operasional, gudang hanya pusat, approver/admin hanya global) — ditegakkan di handler dengan pesan CONFLICT yang jelas.

---

### C. Jalur Transaksi & Sinkronisasi (`POST /api/sync`)

#### [MODIFY] [schemas.ts](file:///c:/Projects/SWMS/src/lib/sync/schemas.ts)
- Tambah operation type baru: **`VESSEL_CONSUME`** (`pemakaian barang di atas kapal`).
  - Payload Zod `vesselConsumePayloadSchema`:
    - `item_id`: UUID barang dari stok kapal (katalog pusat)
    - `jumlah`: integer > 0
    - `keperluan`: string min 3 karakter
    - `nama_mesin`: string opsional (maks 100 karakter)
    - `dipakai_oleh`: string min 2 karakter (nama kru/teknisi pemakai)
- Perluas `issuePayloadSchema` dengan field pengiriman opsional:
  - `nomor_pengiriman`: string opsional (maks 40 karakter)
  - `catatan_pengiriman`: string opsional (maks 300 karakter)

#### [MODIFY] [handlers.ts](file:///c:/Projects/SWMS/src/lib/sync/handlers.ts)
1. **`REQUEST_CREATE` (Order dari Kapal ke Gudang Pusat)**:
   - Hanya `PEMOHON` (akun kapal operasional, `kapalId != null` & bukan pusat).
   - Validasi seluruh `item_id` adalah item aktif dari **katalog Gudang Pusat (`pusat.id`)**. *(Perhatian implementasi: validasi "semua item satu kapal" lama akan menemukan kapal pusat — jangan teruskan ke `assertKapalAccess(user, pusat.id)` karena akan menolak; pakai aturan akses §3.B.)*
   - `request.kapalId` = **`user.kapalId`** (kapal pemesan, mis. `KPL-A`).
   - Kirim notifikasi ke petugas **`GUDANG` terikat pusat** (query eksplisit `kapalId = pusat.id` — **bukan** `findKapalRecipients(..., kapalOrder)`, yang akan menghasilkan nol penerima): `"Order baru [KPL-A] REQ-... dari ... menunggu pengecekan stok Gudang Pusat."`
2. **`REQUEST_GUDANG_CHECK` (Pihak Gudang Darat Cek Stok Pusat)**:
   - Petugas `GUDANG` (pusat) dapat mengecek order dari **semua kapal** (aturan akses §3.B + row lock `requests` yang sudah ada).
   - Set `gudangCheckedAt = new Date()`, `perluPengadaan`, `catatanGudang`. Perbandingan stok-vs-diminta memakai saldo **pusat**.
   - Kirim notifikasi otomatis ke **`APPROVER` Kantor (global)** untuk semua order yang sudah dicek (baik stok cukup maupun `Perlu Pengadaan`, dengan label jelas di pesan notifikasi) + ke akun pemohon pembuat order.
3. **`REQUEST_APPROVE` (Approve dari Kantor)**:
   - Hanya `APPROVER` dengan `kapalId = null` (global). Akun approver terikat (bila ada di DB lama) ditolak.
   - Wajib `request.gudangCheckedAt != null` (gudang sudah cek stok).
   - Kirim notifikasi ke `GUDANG` pusat (siap proses pengiriman) dan ke pemohon kapal.
4. **`REQUEST_ISSUE` (Pengiriman dari Gudang Pusat ke Kapal)**:
   - **Wajib status `DISETUJUI`** (jalur direct-issue tanpa approval **dihapus** untuk alur order — kebutuhan "tanpa approval" pindah ke `VESSEL_CONSUME`).
   - Lock row `requests` lalu `items` (`FOR UPDATE`), hitung stok **Gudang Pusat (`pusat.id`)** pada semua agregasi (`groupBy` wajib menyertakan `kapalId`).
   - Tolak `CONFLICT` jika jumlah kirim melebihi sisa disetujui atau melebihi stok Gudang Pusat.
   - Insert `StockMovement` **`KELUAR`** dengan **`kapalId = pusat.id`** (stok Gudang Pusat berkurang!).
   - Simpan `dikirimPada = new Date()`, `nomorPengiriman`, `catatanPengiriman`, status `DIKELUARKAN`.
   - Cek reorder-point stok minimum Gudang Pusat (lokasi gerakan = pusat).
   - Kirim notifikasi ke **seluruh `PEMOHON` aktif kapal pemesan** (bukan hanya pembuat order — tim kapal yang lain yang mungkin berada di tangga kapal): `"Pengiriman order REQ-... sudah dikirim dari Gudang Pusat. Konfirmasi terima saat barang tiba di kapal."`
5. **`REQUEST_CONFIRM_RECEIPT` (Terima di Kapal → Otomatis Masuk Stok Kapal!)**:
   - Boleh dikonfirmasi oleh `PEMOHON` milik **kapal yang sama** (`user.kapalId === request.kapalId` — sehingga kru shift berbeda di kapal yang sama tetap bisa menerima barang di tangga kapal!). Perubahan kebijakan eksplisit: bukan lagi hanya `pemohonId` pembuat.
   - Lock `requests` (`FOR UPDATE`) **sebelum** membaca status (pola handler issue), pastikan status `DIKELUARKAN`. Lock + cek status berurutan mencegah konfirmasi ganda dari dua kru menghasilkan MASUK ganda.
   - Update `status = "SELESAI"`, `diterimaPada = new Date()`, `diterimaOlehId = user.id`.
   - **Otomatis buat `StockMovement` `MASUK`** pada **`kapalId = request.kapalId`** (Kapal A/B) sebesar `jumlahDikeluarkan` untuk setiap item dengan `clientUuid` deterministik `movementClientUuid(op.client_uuid, "RECEIVE:" + itemId)`, `refType = "REQUEST_RECEIVE"`, `refId = request.id`! *(Asumsi MVP: terima penuh sebesar yang dikirim; selisih qty terima ditunda — §0 butir 2.)*
   - Catat audit `REQUEST_RECEIPT_CONFIRMED` + kirim notifikasi ke `GUDANG` pusat.
6. **`VESSEL_CONSUME` (Catat Pemakaian Barang di Atas Kapal — Baru!)**:
   - Role: `PEMOHON` (kapal operasional, jalan 100% offline!).
   - Lock `items` (`FOR UPDATE`), hitung stok **Kapal tersebut (`user.kapalId`)** — semua agregasi menyertakan `kapalId` ini.
   - Tolak `CONFLICT` jika `jumlah > stok kapal` (anti stok negatif!).
   - Buat `StockMovement` **`KELUAR`** pada **`kapalId = user.kapalId`**, `refType = "PEMAKAIAN_KAPAL"`, `catatan = "[Mesin] Keperluan · Dipakai oleh ..."`.
   - Catat audit `VESSEL_ITEM_CONSUMED` (di dalam transaksi yang sama) + cek reorder-point dengan lokasi gerakan = kapal tersebut (§3.B).
7. **`GOODS_RECEIPT_CREATE` / `ITEM_*` / `LOCATION_*` / `EMERGENCY_OUTBOUND` / `STOCKTAKE_*`**:
   - Semuanya terikat ke `GDG-PUSAT` untuk role `GUDANG`: barang masuk supplier, master katalog, rak pusat, darurat internal pusat, dan opname pusat.
   - `ITEM_CREATE`/`LOCATION_CREATE` oleh ADMIN global wajib memilih pusat (handler menolak kapal operasional sebagai pemilik katalog/rak — item di luar pusat tidak akan bisa diorder dan hanya membingungkan).
   - **Darurat konsumsi di kapal bukan lewat `EMERGENCY_OUTBOUND`** (itu khusus gudang pusat) melainkan `VESSEL_CONSUME` dengan keperluan darurat — dicatat begitu adanya di dokumentasi UI.

#### Tabel penerima notifikasi per event (diperiksa satu per satu saat implementasi)

| Event | Penerima (selain aktor bila relevan) |
|---|---|
| Order baru (`REQUEST_CREATE`) | `GUDANG` terikat pusat |
| Sudah dicek (`REQUEST_GUDANG_CHECK`) | `APPROVER` global + pembuat order |
| Keputusan (`REQUEST_APPROVE`) | `GUDANG` pusat + `PEMOHON` kapal pemesan (semua aktif) |
| Sudah dikirim (`REQUEST_ISSUE`) | `PEMOHON` kapal pemesan (semua aktif) |
| Sudah diterima (`REQUEST_CONFIRM_RECEIPT`) | `GUDANG` pusat |
| Stok kritis terlewati | sesuai §3.B (lokasi gerakan + pusat + global) |

---

### D. Snapshot Offline (`/api/offline-data` + Dexie)

#### [MODIFY] Dexie — skema v4 (wajib, sering terlewat)
- `stocks` sekarang ber-PK `itemId` — tidak bisa menyimpan saldo kapal **dan** pusat untuk barang yang sama (`dexie/index.ts`). Di **versi 4**, tabel lama `stocks` dijatuhkan dan diganti tabel baru `stocksByKapal` ber-PK komposit `id = \`${kapalId}:${itemId}\`` (stores `"id, kapalId, itemId, updatedAt"`). *(Dexie tidak mendukung mengganti primary key tabel yang sudah ada di tempatnya — menaikkan PK langsung dalam tabel yang sama melempar `UpgradeError: Not yet support for changing primary key` pada browser dengan DB v3; karena itu nama tabel harus baru, bukan rename PK.)* Snapshot lama memang sengaja dibuang (selalu ditarik ulang saat online), antrean outbox tidak tersentuh.
- `LocalStockSnapshot`/panel stok menyaring by `kapalId` baris (logika yang ada tinggal menyesuaikan bentuk barisnya).
- `LocalItem` menambah `fotoUrl: string | null` (ikut `items.foto_url` dari snapshot; tidak ada perubahan PK).
- **Cache gambar produk di service worker** (`src/app/sw.ts`): tambah runtime rule khusus untuk gambar bucket `item-photos` — `CacheFirst` terbatas (`maxEntries` 200, `maxAgeSeconds` 30 hari, status `[0, 200]`). Tanpa rule ini gambar katalog bergantung pada `defaultCache` bawaan yang aturannya umum/global; dengan rule khusus ini gambar yang pernah dibuka tetap tampil offline dengan batas jumlah dan usia yang jelas, sisanya placeholder (§3.E.0).

#### [MODIFY] [route.ts](file:///c:/Projects/SWMS/src/app/api/offline-data/route.ts)
- Untuk **`PEMOHON` (Akun Kapal)**:
  - `items` & `locations`: katalog master dari `GDG-PUSAT` (agar kapal tetap bisa memilih barang saat buat Order offline!) — `items` ikut membawa `fotoUrl`.
  - `stocks`: kirim **stok di kapal user tersebut** (`getStockMap(itemIds, user.kapalId)`) + properti `pusatStock` (`getStockMap(itemIds, pusat.id)`) agar saat offline kapal tetap bisa melihat stok kapalnya sendiri sekaligus referensi stok pusat!
  - `requests`: semua order milik `user.kapalId` (**level kapal**, bukan hanya `pemohonId` tunggal — seluruh akun di Kapal A melihat riwayat order Kapal A; konsekuensi halaman `/permintaan`, detail, dan Pelacakan ikut berubah dari filter `pemohonId` menjadi `kapalId`).
- Untuk **`GUDANG` / `APPROVER` / `ADMIN`**:
  - `items`, `locations`, dan `stocks` dari `GDG-PUSAT`; `requests` dari seluruh kapal. *(Catatan skala: `take` 200 saat ini — untuk banyak kapal ini batas nyata; naikkan/paginasi hanya berdasarkan pengukuran.)*

---

### E. UI & Istilah Operasional (Jelas, Tidak Ambigu, Gaya "Order ala Shopee")

#### 0. Katalog Produk Bergambar (pola e-commerce, tanpa perdagangan)

Bos menyebutnya *"ky app Shopee"*: yang ditiru adalah **kenalan pengguna dengan pola katalog + keranjang** — bukan fitur jual-beli. Aturan mainnya:

- **Yang ditiru**: grid kartu produk (foto, nama, kode, badge stok), kolom pencarian, chip kategori, stepper jumlah (+/−), bilah keranjang lengket di bawah ("N barang dipilih → Buat Order"), dan halaman detail produk saat kartu diketuk.
- **Yang sengaja TIDAK ada**: harga, diskon/promo, ongkir, pembayaran/checkout, rating/ulasan, rekomendasi. Setiap elemen yang tidak punya padanan di gudang dibuang — memalsukannya hanya membingungkan kru.
- **Komponen baru** di `src/components/business/` (mengikuti design system yang ada — token warna/radius/shadow yang sama, target sentuh ≥44px, status selalu berteks bukan warna saja):
  - `ProductImage`: `<img>` polos (`loading="lazy"`, `width/height` eksplisit anti-layout-shift, `alt` = nama barang) dengan **placeholder bawaan** bila `fotoUrl` null/gagal dimuat: kotak `aspect-square` berikon Lucide `Package` + kode barang. Satu-satunya sumber kebenaran tampilan foto di semua halaman — tidak ada `<img>` liar di halaman.
  - `ProductCard`: foto 1:1, nama (2 baris maks), kode + IMPA/part number bila ada, badge **ketersediaan stok pusat** ("Stok Pusat 12" / "Stok Pusat 0 · Perlu Pengadaan"), dan stepper jumlah untuk konteks order. *(Tetap boleh dipilih & melebihi stok pusat dengan indikator peringatan "Perlu Pengadaan", agar kapal tetap dapat meng-order barang yang kosong/kurang di Gudang Pusat untuk diproses pengadaannya oleh gudang & kantor.)*
- **Halaman order (`/permintaan/tambah`, PEMOHON) dirancang ulang isinya** (rutenya tetap): grid 2 kolom di mobile, 3–4 kolom di desktop; pencarian + chip kategori sebagai parameter GET server-side (pola `ItemSearch` yang ada); pemilihan per kartu; bilah keranjang lengket membuka ringkasan (daftar dipilih + keperluan + nama mesin) lalu submit dengan payload `REQUEST_CREATE` yang **tidak berubah**. Komponen client khusus (`CatalogOrderForm`) menggantikan dropdown `RequestForm` untuk konteks order — payload, validasi Zod, dan jalur sync-nya identik, jadi offline tetap jalan (halaman ter-cache SW; pengiriman antre di outbox seperti sebelumnya).
- **Detail produk**: dialog existing (`Dialog`) berisi foto besar, spesifikasi, IMPA, part number, satuan, dan dua fakta stok yang berbeda konteksnya — "Di Gudang Pusat: N" dan (untuk pemohon) "Di Kapal Saya: M" — supaya tidak tertukar.
- **Pemakaian ulang**: thumbnail kecil yang sama di halaman **Stok Kapal Saya** (56px), **detail barang** (hero image), dan daftar master gudang (48px, daftar tetap padat — grid hanya untuk katalog order pemohon). Semua tampilan foto lewat `ProductImage`.
- **Kinerja & offline**: foto produk dibatasi ≤2 MB saat unggah (§3.G), tidak ada thumbnail server-side di MVP (crop tampil `object-cover`), gambar hanya dimuat dari cache SW/placeholder saat offline — tidak pernah memblokir alur order/pemakaian.

1. **Label Status yang Jelas di [RequestStatusBadge.tsx](file:///c:/Projects/SWMS/src/components/RequestStatusBadge.tsx)**:
   - `DIAJUKAN` → **"Order Diajukan"** *(label tunggal; status "sudah dicek" terlihat dari konteks halaman, bukan varian badge — menghindari plumbing prop tambahan)*
   - `DISETUJUI` → **"Disetujui Kantor"**
   - `DITOLAK` → **"Ditolak"**
   - `DIKELUARKAN` → **"Dalam Pengiriman"**
   - `SELESAI` → **"Diterima di Kapal"**
2. **Menu & Halaman Baru Khusus Kapal (`PEMOHON`)**:
   - **Dashboard Kapal (`/dashboard`)**:
     - Menampilkan **Ringkasan Kapal**: *Total Jenis Barang di Kapal* (item unik yang pernah bermutasi di kapal — `getKapalStockList`), *Order Berjalan*, *Dalam Pengiriman (Siap Diterima)*, *Selesai Diterima*.
     - Tombol Aksi Cepat: **`+ Order ke Gudang`** (katalog ala Shopee), **`Stok Kapal Saya`**, **`Catat Pemakaian`**.
     - Tabel **10 Mutasi Terbaru Kapal** (terlihat jelas `+MASUK` dari pengiriman darat & `-KELUAR` dari pemakaian di mesin!).
     - *(Konteks dashboard per-actor harus dipetakan ulang: satu halaman `/dashboard` dengan seksi berbeda untuk PEMOHON kapal / GUDANG pusat / global, bukan satu hitungan untuk semua.)*
   - **Halaman Baru `/stok-kapal` ("Stok & Pemakaian Kapal")**:
     - Daftarkan `{ prefix: "/stok-kapal", roles: ["PEMOHON"] }` di `src/proxy.ts` (`PROTECTED_PREFIXES`) agar guard route konsisten.
     - Menampilkan daftar seluruh barang yang ada di kapal beserta saldo stoknya (dari `getKapalStockList`), tombol cepat **"Catat Pemakaian"**, dan link riwayat mutasi barang di kapal tersebut.
     - **Jangan menampilkan `item.locationId`** (itu rak Gudang Pusat) sebagai lokasi di kapal — rak kapal belum dimodelkan (§0 butir 3).
   - **Halaman Order (`/permintaan` & `/permintaan/tambah`)**:
     - Judul & UX diperjelas: **"Order Barang ke Gudang Pusat"** — katalog bergambar §3.E.0 (grid produk + keranjang) beserta ketersediaan stok Gudang Pusat.
     - Daftar `/permintaan` menampilkan semua riwayat order & pengiriman milik **Kapal** tersebut (filter `kapalId`, bukan `pemohonId`).
     - Detail `/permintaan/[id]` menampilkan info pengiriman (`nomorPengiriman`, `dikirimPada`) dan tombol besar **"Konfirmasi Terima di Kapal (Masuk ke Stok Kapal)"** saat status *Dalam Pengiriman*.
3. **Menu & Halaman Gudang Pusat (`GUDANG`)**:
   - **Dashboard Gudang Pusat (`/dashboard`)**: KPI stok Gudang Pusat, order baru dari semua kapal, order disetujui (siap dikirim), stok di bawah minimum pusat, dan 10 mutasi Gudang Pusat.
   - **Order Masuk dari Kapal (`/permintaan-gudang` & `/permintaan-gudang/[id]`)**:
     - Menampilkan badge **Nama/Kode Kapal** pada setiap order (`KPL-A`, `KPL-B`).
     - Tab/filter per kapal atau status (`Perlu Cek Stok`, `Siap Dikirim`, `Dalam Pengiriman`, `Selesai`).
     - Saat status `DIAJUKAN`: form **Cek Stok Gudang Pusat** (otomatis bandingkan jumlah order vs stok Gudang Pusat). *(Bagian direct-issue di halaman ini dihapus — order distribusi selalu menunggu approval.)*
     - Saat status `DISETUJUI`: form **Pengiriman ke Kapal** (isi jumlah dikirim + nomor surat pengantar pengiriman + catatan → klik **Kirim ke Kapal**).
4. **Menu & Halaman Approver Kantor (`APPROVER`)**:
   - `/persetujuan`: menampilkan semua order kapal yang **sudah dicek Gudang Pusat**, lengkap dengan badge kapal, stok Gudang Pusat vs jumlah order, catatan gudang, dan tombol **Setujui / Tolak**. *(Tab "Prioritas Darat" versi hybrid sebelumnya tidak diperlukan lagi: semua order yang dicek memang urusan kantor.)*
5. **Admin & Ekspor CSV**:
   - [admin/kapal/page.tsx](file:///c:/Projects/SWMS/src/app/admin/kapal/page.tsx): tandai `GDG-PUSAT` dengan badge **"Gudang Pusat"**; handler `KAPAL_TOGGLE_ACTIVE` menolak pusat dan `KAPAL_CREATE` selalu `isPusat=false` (pusat hanya bisa lahir dari seed/SQL).
   - [ekspor-mutasi/route.ts](file:///c:/Projects/SWMS/src/app/api/ekspor-mutasi/route.ts): ekspor mutasi menyertakan kolom `Lokasi/Kapal` (`GDG-PUSAT`, `KPL-A`, `KPL-B`) dan mendukung filter `?kapalId=...`. *(Aktor GUDANG pusat yang terikat pusat boleh mengekspor kapal mana pun lewat filter ini — perlakukan aktor pusat seperti global untuk keperluan ekspor; validasi `kapalId` adalah UUID kapal yang ada.)*

---

### F. Data Seed Realistis ([seed.ts](file:///c:/Projects/SWMS/prisma/seed.ts))

> **Syarat keras: seed Model B hanya untuk database FRESH** (schema kosong → `migrate deploy` → `seed`).
> DB dev lama berisi katalog per-kapal (`KPL-UTAMA` legacy + item Kapal A/B berkode sama) yang **tidak dikonversi** — menjalankannya di atas DB lama menghasilkan duplikat yatim dan demo yang kotor. Data dummy lama memang boleh dibuang; jangan tulis skrip konversi destruktif untuk data dummy.

Agar saat presentasi ke Bos langsung terlihat nyata dan hidup. Daftar akun **final** (seed fresh; akun lama `approver-a`, `approver-b`, `gudang2`, `pemohon2` tidak dibuat lagi):

- **Gudang Pusat & Kapal**:
  - `GDG-PUSAT` — *Gudang Pusat (Darat)* (`isPusat: true`, satu-satunya)
  - `KPL-A` — *Kapal A*
  - `KPL-B` — *Kapal B*
- **Akun Demo (sandi `swmskapal1`)**:
  - `gudang` (`GUDANG`, `GDG-PUSAT`) — Petugas Gudang Darat
  - `approver` (`APPROVER`, global) — Kepala Bagian Perawatan (Kantor)
  - `admin` (`ADMIN`, global) — Admin Sistem
  - `kapal-a` & `pemohon1` (`PEMOHON`, `KPL-A`) — Akun Kapal A
  - `kapal-b` & `pemohon3` (`PEMOHON`, `KPL-B`) — Akun Kapal B
- **Stok & Riwayat Contoh Awal** (semua lewat ledger, `clientUuid` deterministik per rentang agar seed idempotent; `requestItems.jumlahDikeluarkan` konsisten dengan movement-nya):
  - 58 barang + 6 rak di **Gudang Pusat** dengan stok awal (`MASUK` di pusat).
  - **Foto seed terkurasi (subset hero, bukan 58)**: ±8–12 item andalan (mis. ball valve, pressure gauge, filter, flow control) mendapat foto dari sumber internet berlisensi bebas, supaya katalog langsung terlihat hidup saat demo pertama kali dibuka:
    - **Sumber yang boleh**: Openverse / Wikimedia Commons dengan lisensi **CC0 atau CC BY** (atribusi dicatat), dan foto stok gratis Pexels/Unsplash sesuai lisensinya (URL halaman sumber dicatat). Contoh yang terverifikasi ada (dikutip 2026-12-13, seleksi visual final tetap dilakukan saat implementasi): *Brass Ball Valve* CC BY 2.0 (Public Domain Photos, via Openverse/Flickr), *Duplex ball valves* CC BY 3.0 oleh Heather Smith (Wikimedia Commons), *Pressure Gauge* CC0 oleh Tim Sullivan (StockSnap via Openverse).
    - **Yang dilarang**: foto produk dari situs pabrikan (Parker/SMC/dll), foto seller marketplace (Shopee/Tokopedia/dll), dan preview ber-watermark — hak cipta pihak ketiga, tidak ada izin pakai ulang; mengambilnya (hotlink maupun unduh-tanam) adalah pelanggaran lisensi dan rapuh (URL bisa mati/berubah).
    - **Cara seed bekerja**: daftar kurasi disimpan sebagai konstanta di `seed.ts` per item — `{ sourceUrl, license, creator, creatorUrl }`. Saat seed berjalan, script **mengunduh** gambarnya (butuh internet + konfigurasi storage yang sama seperti §3.G), memvalidasinya dengan helper yang sama, mengunggahnya ke bucket `item-photos`, dan mengisi `fotoUrl` dengan URL bucket. Bila item sudah punya `fotoUrl` bucket, lewati (idempotent — menjalankan seed dua kali tidak menggandakan objek). Bila unduhan/unggahan gagal (offline, storage belum disetel), seed **tetap berhasil** dengan `fotoUrl = null` + log peringatan — foto tidak pernah menggagalkan seed.
    - **Atribusi**: setiap foto CC BY dari seed **wajib** tercatat di halaman Bantuan aplikasi, seksi "Kredit Foto" (judul, pembuat, lisensi + tautan). Daftarnya diambil dari konstanta kurasi yang sama agar tidak drift.
    - **Status foto seed = ilustrasi generik**, bukan foto part persis. Di pilot nyata foto-foto ini digantikan bertahap oleh foto asli gudang lewat form master barang; teks otoritatif tetap kode/spesifikasi/IMPA/part number, bukan gambar.
    - Sisanya (±46 barang) tetap `fotoUrl = null` dan menampilkan placeholder — katalog tetap rapi dan tidak butuh 58 foto untuk terlihat hidup.
  - **Kapal A** sudah memiliki:
    - 1 order `SELESAI` (*Diterima di Kapal*) → pasangan movement `KELUAR` di pusat + `MASUK` (`REQUEST_RECEIVE`) di Kapal A.
    - 1 catatan pemakaian di Kapal A (`KELUAR` `PEMAKAIAN_KAPAL` dengan `catatan`).
    - 1 order `DIKELUARKAN` (*Dalam Pengiriman*, dengan nomor pengiriman terisi) → siap didemokan langsung klik **"Terima di Kapal"**!
  - **Kapal B** sudah memiliki:
    - 1 order `SELESAI` dengan barang & jumlah berbeda dari Kapal A (membuktikan isolasi stok & riwayat per kapal).
    - 1 order `DIAJUKAN` → siap didemokan cek stok oleh `gudang` → approve oleh `approver` → kirim ke Kapal B!

---

### G. Foto Produk & Object Storage (Fase 1B)

Prinsip: **jangan bangun jalur unggah baru.** Pola foto surat yang sudah teruji dipakai ulang persis — file disimpan sebagai Blob di outbox, diubah engine sync menjadi `foto_data_url`, divalidasi server (magic bytes + estimasi ukuran sebelum decode), lalu diunggah ke Supabase Storage. Bedanya hanya bucket dan batas ukuran.

#### [MODIFY] [storage.ts](src/lib/storage.ts)
- Generalisasi `uploadGoodsReceiptPhoto` menjadi helper bersama (validasi + unggah) yang menerima `bucket` dan `maxBytes`, atau tambah `uploadItemPhoto(dataUrl)` yang memakai validasi yang sama persis.
- Foto produk: bucket **`item-photos`**, maks **2 MB** (lebih kecil dari foto surat 5 MB — katalog hanya butuh foto produk yang terbaca di kartu).
- Perilaku kegagalan sama seperti foto surat: format isi tidak valid → `PhotoValidationError` (operasi CONFLICT dengan pesan jelas); storage belum dikonfigurasi/gagal unggah → warning, barang **tetap tersimpan tanpa foto** (master data tidak boleh gagal hanya karena foto).

#### [MODIFY] [scripts/setup-storage.sql](scripts/setup-storage.sql)
- Tambah bucket `item-photos` (`public = true`, **public read memang disengaja** — foto katalog bukan dokumen sensitif, berbeda dengan bucket `goods-receipts` yang berisi surat pengantar) + policy insert anon/authenticated mengikuti pola bucket yang ada.
- Jalankan ulang script ini sekali di project Supabase (idempotent, `on conflict` + `exception duplicate_object`).

#### [MODIFY] [handlers.ts](src/lib/sync/handlers.ts) — `processSyncOperation`
- Perluas langkah unggah foto yang sekarang hanya untuk `GOODS_RECEIPT_CREATE` menjadi juga `ITEM_CREATE` dan `ITEM_UPDATE` bila payload membawa `foto_data_url`: hasil unggah diteruskan sebagai `fotoUrl` ke dispatch (parameter yang sudah ada).
- `ITEM_CREATE`: simpan `fotoUrl` hasil unggah (null bila foto tidak ada/gagal-soft).
- `ITEM_UPDATE`: timpa `fotoUrl` **hanya bila** unggahan baru berhasil; tanpa foto baru, foto lama dipertahankan. *(Fitur "hapus foto" belum ada di MVP — mengosongkan foto lewat form ditunda.)*
- Payload tetap membawa `foto_data_url` mentah untuk hashing idempotency seperti foto surat, dan skema Zod item tidak berubah (`foto_data_url` dibaca dari payload mentah sebelum dispatch, di luar skema item).

#### [MODIFY] [ItemForm.tsx](src/components/ItemForm.tsx)
- Tambah pemilih foto opsional mengikuti pola `GoodsReceiptForm`: `<input type="file" accept="image/jpeg,image/png,image/webp">` → Blob disimpan di operasi outbox (`file`) → pratinjau lokal via `URL.createObjectURL` dengan tombol "Hapus pilihan". Petunjuk ukuran di UI adalah panduan; batas otoritatif tetap di server.
- Form edit menampilkan foto saat ini (lewat `ProductImage`) dan mengizinkan penggantian dengan foto baru.

#### [MODIFY] Bucket & lingkungan (tanpa variabel baru)
- `item-photos` memakai env Supabase yang sama dengan foto surat (`NEXT_PUBLIC_SUPABASE_URL` + service/publishable key server). Tidak ada kredensial atau URL gambar yang di-hardcode; `fotoUrl` tersimpan sebagai URL publik hasil unggahan server.
- **Seed memakai helper yang sama**: kurasi foto seed (§3.F) mengunduh lalu melewatkan byte yang sama ke helper validasi/unggah ini (impor dari `src/lib/storage.ts`), bukan menulis validasi kedua di `seed.ts`. Kegagalan unduh/unggah per foto di seed hanya menghasilkan peringatan + `fotoUrl` null untuk item itu.

---

## 4. Rencana Verifikasi & Pengujian

1. **Database**: `npx prisma migrate deploy`, `npx prisma generate`, lalu seed **di database fresh** (§3.F). Di lingkungan pengembangan, reset schema dummy lama secara sadar (bukan konversi).
2. **Automated Tests**:
   - Update unit tests:
     - `src/lib/stock.test.ts` — signature `getStock(itemId, kapalId, client)` baru; saldo dua lokasi untuk item yang sama terbukti berbeda.
     - `src/lib/kapal.test.ts` — aturan akses order untuk aktor pusat vs pemohon kapal vs global; aturan `USER_CREATE` per role (§2).
     - `src/lib/validators.test.ts` — `VESSEL_CONSUME` payload + field pengiriman.
     - Dexie/sync test — bentuk baris `stocks` PK komposit v4.
     - `src/lib/storage.test.ts` — unggah foto produk ke bucket `item-photos` (mock fetch: URL objek & path benar), magic bytes palsu ditolak, >2 MB ditolak sebelum decode.
     - Komponen katalog — `ProductCard`/`ProductImage` menampilkan placeholder berikon saat `fotoUrl` null/gagal muat, badge stok pusat & tanda "Perlu Pengadaan" saat jumlah order melebihi stok pusat (tetap bisa dipilih).
   - Tulis ulang integration tests (`src/lib/sync/sync.integration.test.ts`) untuk alur lengkap Model B (test hybrid direct-issue lama **diganti**, bukan dipertahankan):
     - `REQUEST_CREATE` (Kapal A) → `REQUEST_GUDANG_CHECK` (Gudang Pusat) → `REQUEST_APPROVE` (Kantor) → `REQUEST_ISSUE` (Stok Gudang Pusat berkurang; attempt saat `DIAJUKAN` → CONFLICT) → `REQUEST_CONFIRM_RECEIPT` (Stok Kapal A otomatis bertambah; konfirmasi kedua oleh kru lain kapal sama → CONFLICT tanpa MASUK ganda) → `VESSEL_CONSUME` (Stok Kapal A berkurang; melebihi stok kapal → CONFLICT).
     - Isolasi antar kapal: Kapal B tidak melihat order/stok Kapal A, tidak bisa mengonfirmasi order Kapal A, dan `VESSEL_CONSUME`-nya hanya menghitung saldo Kapal B.
     - Akses pusat: gudang pusat berhasil mengecek order Kapal A; pemohon kapal lain ditolak; approver terikat (bila dibuat langsung di DB test) tidak dapat meng-approve.
     - Notifikasi: penerima per event sesuai tabel §3.C terverifikasi di DB.
     - Foto produk: `ITEM_CREATE` dengan `foto_data_url` PNG valid (1×1) berhasil (di lingkungan tanpa konfigurasi storage: barang tersimpan dengan `fotoUrl` null + warning, bukan gagal); `foto_data_url` berisi bukan-gambar → CONFLICT dan barang tidak tercipta.
     - Seed foto (manual terverifikasi, bukan integration test): seed di DB fresh dengan internet + storage tersetel → item hero terkurasi punya `fotoUrl` bucket `item-photos` dan tampil di katalog; jalankan seed kedua kali → tidak ada objek/duplikasi baru; matikan internet/storage saat seed → seed tetap selesai dan item terkait `fotoUrl` null.
3. **Quality Gate**:
   - `npm run lint`
   - `npx tsc --noEmit`
   - `npm run test:run` (unit + integration dengan `TEST_DATABASE_URL` schema `swms_test` yang sudah dimigrasi — catat bahwa menjalankan integration tanpa env berarti suite terlewati, bukan lulus)
   - `npm run build`
4. **Skenario Demo Manual (Persis Urutan Bos)**:
   - *(Persiapan presentasi)* Seed sudah membawa foto terkurasi untuk ±8–12 item hero (§3.F) — verifikasi tampil di katalog; bila ingin lebih, login `gudang`/`admin` → unggah foto tambahan lewat form master barang → buka katalog order, pastikan kartu produk tampil bergambar dan barang tanpa foto tampil placeholder rapi, juga dalam mode Offline DevTools (foto yang pernah dibuka tetap tampil dari cache, yang belum jadi placeholder).
   - Login `kapal-a` → lihat **Stok Kapal A** & **Riwayat Order Kapal A** → buat **Order Barang** baru dari katalog bergambar (pilih kartu + stepper jumlah → bilah keranjang → Buat Order).
   - Login `gudang` → lihat order masuk dari `KPL-A` → **Cek Stok** Gudang Pusat → simpan.
   - Login `approver` → terima notifikasi → **Setujui** order `KPL-A`.
   - Login `gudang` → klik **Kirim ke Kapal** (isi nomor surat pengantar) → verifikasi **stok Gudang Pusat berkurang**.
   - Login `kapal-a` → klik **Konfirmasi Terima di Kapal** → verifikasi **stok di Kapal A otomatis bertambah** → uji **Catat Pemakaian** (verifikasi stok Kapal A berkurang & riwayat tercatat).
   - Login `kapal-b` → verifikasi stok & riwayat Kapal B terpisah total dari Kapal A.

---

## 5. Fase Implementasi (bukan big-bang)

### Fase 1 — Kerangka distribusi Model B (inti, untuk demo Bos)
1. Migrasi §3.A (`isPusat`, field pengiriman/penerimaan, `catatan` movement, index) + perlindungan pusat di handler kapal.
2. Signature stok wajib-kapal (§3.B) beserta pemetaan semua caller **dan** 9 query `stockMovement.groupBy` inline (`barang/page.tsx` & `handlers.ts` termasuk opname) — titik risiko tertinggi, kerjakan paling awal dan biarkan typecheck memandu kelengkapannya.
3. Aturan akses order pusat + penulisan ulang handler order (`CREATE`/`CHECK`/`APPROVE` global-only/`ISSUE` wajib DISETUJUI/`CONFIRM_RECEIPT` + MASUK kapal) dengan tabel notifikasi §3.C.
4. Offline-data per aktor + Dexie v4 (§3.D) + guard `/stok-kapal` di `src/proxy.ts`.
5. UI: label status, dashboard per-actor, halaman order/gudang/persetujuan dengan badge kapal, `/pelacakan` katalog pusat + mutasi kapal, `/stok-kapal` **read-only** dulu, Admin badge pusat, ekspor `?kapalId=`.
6. Seed fresh-DB (§3.F) + integration test alur distribusi (§4.2).
 **Selesai fase ini = demo urutan Bos dapat dijalankan end-to-end** (katalog masih tanpa foto — Fase 1B).

### Fase 1B — Katalog produk bergambar (ala e-commerce, tanpa perdagangan)
1. Bucket `item-photos` + `scripts/setup-storage.sql` (§3.G), helper unggah foto produk di `storage.ts`, dan perluasan langkah unggah di `processSyncOperation` untuk `ITEM_CREATE`/`ITEM_UPDATE`.
2. Field pemilih foto di `ItemForm` (create/edit + pratinjau) mengikuti pola foto surat (§3.G).
3. Komponen `ProductImage`/`ProductCard` + katalog order bergambar (§3.E.0): grid, pencarian/kategori, stepper, bilah keranjang — menggantikan dropdown pada form order, payload tidak berubah.
4. Thumbnail di Stok Kapal Saya, detail barang, dan daftar master; `fotoUrl` di snapshot offline + rule cache gambar SW terbatas (§3.D).
5. Kurasi foto seed (§3.F): daftar ±8–12 sumber berlisensi bebas (CC0/CC BY/Pexels/Unsplash) beserta atribusi, unduh→validasi→unggah ke `item-photos` saat seed (idempotent, gagal per foto tidak menggagalkan seed), dan seksi Kredit Foto di halaman Bantuan.
5. Test storage/komponen/integration foto (§4.2) + demo manual dengan foto asli terunggah (§4.4 persiapan).
*(Mandiri dari Fase 2: kolom `foto_url` sudah masuk migrasi Fase 1, jadi 1B tidak butuh migrasi baru dan bisa dikerjakan tepat setelah Fase 1 selesai — dampak presentasinya besar untuk pekerjaan yang kecil.)*

### Fase 2 — Pemakaian di kapal ✅ (dikerjakan 2026-12-13)
1. Op `VESSEL_CONSUME` + form "Catat Pemakaian" di `/stok-kapal` (+ tombol dari Dashboard kapal). *(Implementasi: dialog per item dari halaman Stok Kapal Saya; handler memeriksa role PEMOHON + kapal operasional secara eksplisit di luar role-map route agar aman dipanggil langsung; movement `KELUAR`/`PEMAKAIAN_KAPAL` dengan `catatan`.)*
2. Notifikasi reorder dengan konteks lokasi (§3.B) dan kolom `catatan` pada CSV.
*(Kecil dan mandiri — boleh digabung ke Fase 1 bila kapasitas cukup, karena tanpa ini saldo kapal hanya bertambah; urutan commit tetap terpisah.)*

### Fase 3 — Penyempurnaan operasional ✅ (dikerjakan 2026-12-13)
1. **Pengiriman parsial bertahap + terima parsial/selisih**: `REQUEST_ISSUE` menerima status `DISETUJUI` (sebagian terkirim) dan `DIKELUARKAN` (lanjutan) sampai sisa disetujui habis; `REQUEST_CONFIRM_RECEIPT` menerima `items[].jumlah_diterima` (kumulatif, anti-lebih-terima) dan opsi tutup-dengan-selisih. UI gudang tetap menampilkan form kirim selama ada sisa; UI kapal menampilkan form terima bila ada sisa belum diterima. *(Implementasi: `RequestItem.jumlahDiterima`; status hanya `SELESAI` bila tuntas atau ditutup dengan selisih yang tercatat di audit `REQUEST_RECEIPT_CONFIRMED`.)*
2. **Opname kapal**: `STOCKTAKE_CREATE/SAVE/SUBMIT/POST` juga untuk PEMOHON kapal operasional (seluruh saldo kapalnya, snapshot dari movement kapal itu); approver tetap global; posting hanya oleh pembuat sesi. UI `/stok-opname` terbuka untuk PEMOHON (daftar = sesi miliknya).
3. **Expiry/batch/FEFO (level item, bukan alokasi batch penuh)**: `GoodsReceiptItem.nomorBatch/tanggalKedaluwarsa` per baris penerimaan supplier + `Item.tanggalKedaluwarsa` mengikuti penerimaan bertanggal terakhir. Dashboard & Stok Kapal menampilkan peringatan ≤30 hari; katalog order bisa diurutkan "paling cepat kedaluwarsa (FEFO)". *Batasan sadar: tidak ada ledger batch terpisah — FEFO di sini adalah urutan katalog/prioritas periksa, bukan alokasi stok mana yang keluar.*
4. **Peminjaman tools**: model `ToolLoan` + op `TOOL_LOAN_CREATE/RETURN` oleh PEMOHON kapal operasional; ketersediaan = saldo ledger kapal − pinjaman aktif. *Peminjaman tidak menyentuh ledger stok* (hanya pencatatan siapa memegang); transfer stok menolak memindahkan tool yang sedang dipinjam. Halaman `/peminjaman-tools`.
5. **Departemen Engine/Deck**: `User.departemen` (PEMOHON saja; kosong = semua) dan `Item.departemen` (`UMUM`/`ENGINE`/`DECK`). Pemohon terikat departemen hanya melihat (katalog online + snapshot offline) dan hanya dapat order/pakai/pinjam/transfer barang departemennya + `UMUM` — ditegakkan di server (`assertItemsFromPusat`, `VESSEL_CONSUME`, `TOOL_LOAN_CREATE`, `STOCK_TRANSFER`). Halaman Stok Kapal tetap menampilkan seluruh saldo kapal (level kapal); pembatasan berlaku pada transaksi. ADMIN memilih departemen saat membuat pengguna; GUDANG/ADMIN memilih departemen item di form master.
6. **Transfer antar-kapal / retur ke pusat**: op `STOCK_TRANSFER` oleh PEMOHON kapal asal — pasangan movement `KELUAR` (saldo asal) + `MASUK` (saldo tujuan, termasuk `GDG-PUSAT` untuk retur) dalam satu transaksi, anti-stok-negatif + row lock item, audit `STOCK_TRANSFERRED`. UI per item di `/stok-kapal`.

### Fase 5 — Pengadaan 3 tahap & ambang notifikasi 1/4 ✅ (dikerjakan 2026-12-14)

Arahan atasan: bila kapal order tetapi stok Gudang Pusat kosong/kurang, pengadaannya terlihat sebagai 3 tahap di gudang — **(1) Pengajuan/Proposal → (2) Purchasing → (3) Pengiriman ke Gudang** — plus notifikasi stok pusat sisa 1 dan stok kapal sisa/melebihi 4 agar stok tidak menumpuk di gudang kapal.

1. **Sub-status pengadaan terpisah dari `RequestStatus`**: enum `PengadaanStatus` (`PENGAJUAN`, `PURCHASING`, `PENGIRIMAN_KE_GUDANG`, `TERSEDIA_DI_GUDANG`) + kolom `nomorPo`, `catatanPengadaan`, `pengadaanDiperbaruiPada` pada `GoodsRequest` (migrasi aditif `20261214100000_pengadaan_tiga_tahap`, berlaku hanya bila `perluPengadaan=true`; alur reguler tidak berubah).
   - **Tahap 1 PENGAJUAN** otomatis saat `REQUEST_GUDANG_CHECK` menandai Perlu Pengadaan.
   - **Tahap 2 PURCHASING** otomatis saat approver kantor menyetujui order Perlu Pengadaan, atau ditandai manual lebih awal.
   - **Tahap 3 PENGIRIMAN_KE_GUDANG** ditandai manual saat vendor mengirim barang menuju gudang darat.
   - **Selesai (TERSEDIA_DI_GUDANG)** otomatis dari `GOODS_RECEIPT_CREATE`: setelah movement MASUK tercatat, order Perlu Pengadaan yang sisa kebutuhannya ter-cover stok pusat maju dengan alokasi virtual **FIFO** (order tertua dulu; stok yang sama tidak dijanjikan ke dua order) + audit `REQUEST_PENGADAAN_UPDATED` + notifikasi ke GUDANG pusat & koordinator kapal. Status ini informatif — `REQUEST_ISSUE` tetap menegakkan stok pusat nyata.
   - Perpindahan manual lewat op baru `REQUEST_PENGADAAN_UPDATE` oleh **GUDANG pusat atau APPROVER global** (tim ramping, tanpa role baru): wajib berurutan satu tahap (atau tetap untuk perbarui nomor PO/catatan/estimasi), tidak boleh mundur/lompat, `TERSEDIA_DI_GUDANG` tidak bisa dipilih client. Setiap perpindahan tercatat di `audit_logs` dan menotifikasi kapal pemesan + pihak kantor/gudang lawannya. UI: stepper `PengadaanProgress` + form `PengadaanUpdateForm` di detail gudang (dengan pintas “Catat Barang Masuk untuk Order Ini”) & detail approver; read-only di detail kapal; badge tahap menggantikan badge generik “Perlu Pengadaan”.
2. **Notif stok pusat sisa ≤1** (`src/lib/stockThresholds.ts`: `PUSAT_STOK_KRITIS=1`): di samping `stokMinimum` per item, `createLowStockNotificationsIfCrossed` juga memicu saat stok pusat turun melintasi ≤1 — bila keduanya kena dalam transaksi sama cukup **satu notifikasi gabungan**. Penerima kini juga **APPROVER global** (sebelumnya hanya GUDANG+ADMIN).
3. **Notif anti-menumpuk stok kapal ≥4** (`KAPAL_STOK_BATAS=4`): `createKapalStockLimitNotificationsIfCrossed` memicu saat saldo kapal **naik melintasi** batas pada `REQUEST_CONFIRM_RECEIPT`, `VESSEL_STOCK_INITIAL`, `STOCK_TRANSFER` (tujuan kapal) dan `STOCKTAKE_POST` surplus — penerima koordinator kapal (fallback seluruh PEMOHON kapal itu) + GUDANG pusat.
4. **Preventif & dashboard**: katalog order menampilkan badge “Di Kapal Saya: N (sudah ≥4)”; detail gudang & approver menampilkan alert bila stok kapal pemesan ≥4 (kolom stok kapal sudah ada sejak Fase 4); Dashboard menampilkan kartu “Gudang Pusat Kritis (≤1)” untuk gudang/approver/admin dan “Stok Kapal Berlebih (≥4)” untuk PEMOHON kapal.
   *Batasan sadar: ambang 1 & 4 **fix di kode** untuk semua barang (belum per-item) — barang satuan besar (baut dsb.) bisa diatur per item pada iterasi berikutnya bila menimbulkan noise; notif kapal hanya saat melintasi batas sehingga tidak spam berulang.*

*(Semua op baru melewati jalur tunggal `POST /api/sync` ber-`client_uuid`, offline-first seperti sebelumnya.)*

---

## 6. Keputusan Terkunci di Plan Ini

- Gudang = **Gudang Pusat darat** (`GDG-PUSAT`, tepat satu, terikat role GUDANG); kapal adalah **pemesan + lokasi saldo stok konsumsi**, bukan pemilik katalog.
- Approver kantor = **global saja**, ditegakkan di server (pembuatan & approval).
- Order distribusi **selalu** lewat cek gudang → approve kantor → kirim → terima; konsumsi onboard lewat `VESSEL_CONSUME` 1-klik offline.
- Visibilitas order bersifat **level kapal** (semua akun PEMOHON satu kapal melihat & dapat mengonfirmasi order kapalnya).
- Data demo lama **tidak dikonversi** — Model B dimulai dari database fresh.
- UI order meniru **pola katalog e-commerce** (foto produk, kartu, keranjang) **tanpa** harga/pembayaran/promo; foto produk opsional ≤2 MB di bucket publik `item-photos`, selebihnya placeholder — foto tidak pernah menjadi syarat alur order/pemakaian.
- Foto seed hanya dari sumber **berlisensi bebas** (CC0/CC BY/Pexels/Unsplash) untuk subset hero dan disalin ke bucket sendiri saat seed; foto pabrikan/marketplace dilarang, atribusi CC BY tampil di halaman Bantuan, dan foto seed berstatus ilustrasi generik yang digantikan foto asli gudang pada pilot nyata.
- **Fase 3 (2026-12-13)**: pengiriman boleh bertahap dan penerimaan boleh parsial (ditutup dengan selisih tercatat); opname kapal oleh PEMOHON dengan approval global; kedaluwarsa/batch dicatat per baris penerimaan dan ditampilkan sebagai peringatan ≤30 hari + urutan FEFO katalog (level item, bukan alokasi batch); peminjaman tools di luar ledger; departemen Engine/Deck memisahkan kewenangan order/pakai pemohon; transfer/retur antar-kapal (termasuk ke pusat) via pasangan movement `TRANSFER` dalam satu transaksi.
- **Fase 5 (2026-12-14)**: order Perlu Pengadaan punya sub-status 3 tahap (Pengajuan otomatis saat cek gudang → Purchasing otomatis saat disetujui kantor/manual → Pengiriman ke Gudang manual → Tersedia di Gudang otomatis dari Barang Masuk FIFO); tahap digerakkan GUDANG pusat/APPROVER global tanpa role baru. Notifikasi ambang tetap: pusat ≤1 (gabung notif stok minimum, approver ikut menerima) dan kapal ≥4 anti-menumpuk (saat naik melintasi batas), dilengkapi badge katalog, alert cek/approve, dan kartu dashboard.
