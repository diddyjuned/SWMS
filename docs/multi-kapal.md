# SWMS Kapal — Multi-Kapal (Tenant per Kapal)

Status: **sudah dikerjakan** (pengganti asumsi lama "1 instalasi = 1 kapal").
Satu instalasi aplikasi sekarang melayani banyak kapal, dan setiap kapal
adalah gudang yang terisolasi: stok, riwayat, master barang/lokasi, dokumen,
notifikasi, dan sesi opname suatu kapal tidak terlihat oleh pengguna kapal lain.

> **Pembaruan Model B (2026-12-13)**: posisi gudang kini di **Gudang Pusat
> darat** (`GDG-PUSAT`) — katalog dan stok pengiriman milik pusat, kapal
> adalah pemesan dengan saldo stoknya sendiri dari penerimaan. Isolasi
> antar-kapal, ledger, offline, dan helper di dokumen ini tetap berlaku;
> alur lengkapnya di `docs/model-b.md` (dokumen ini adalah fondasinya).

## 1. Model

| Keputusan | Isi |
|---|---|
| Tabel baru | `kapals` (`kode` unik global, `nama`, `aktif`). Kapal tidak pernah dihapus; hanya dibuat dan diaktifkan/dinonaktifkan lewat Admin → Kapal. |
| `users.kapal_id` | Terisi = pengguna terikat ke satu kapal. `NULL` = **global** (semua kapal), hanya sah untuk `APPROVER`/`ADMIN`. `PEMINTA` dan `GUDANG` wajib terikat kapal (divalidasi server di `USER_CREATE`). `username` tetap unik global karena login hanya memakai username. |
| Entitas per kapal | `locations`, `items`, `goods_receipts`, `requests`, `stock_movements`, `stocktake_sessions` wajib punya `kapal_id`. `notifications`, `audit_logs`, `sync_operations` punya `kapal_id` nullable sebagai jejak. |
| Keunikan per kapal | Kode/nomor yang sama boleh dipakai kapal berbeda: `items(kapal_id, kode)`, `locations(kapal_id, kode)`, `goods_receipts(kapal_id, nomor_surat)`, `requests(kapal_id, nomor)`, `stocktake_sessions(kapal_id, nomor)`. `client_uuid` tetap unik global. |
| Generate nomor per kapal | `BRG-####`, `REQ-YYYYMM-####`, `BM-YYYY-####`, `OT-YYYYMM-####` dihitung dari deretan nomor **kapal tujuan saja**. |

Helper terpusat di `src/lib/kapal.ts` (`canAccessKapal`, `resolveKapalScope`,
`resolveCreateKapalId`, `kapalScopeWhere`, `recipientKapalWhere`,
`roleRequiresKapal`). Kapal efektif **selalu diturunkan dari DAL/database per
request** (kolom `users.kapal_id`), bukan dari token sesi — sama seperti role.
Memindah pengguna ke kapal lain lewat admin langsung mengubah cakupannya.

## 2. Aturan cakupan per role

| Role | Cakupan baca | Cakupan tulis |
|---|---|---|
| `PEMINTA` (wajib terikat) | Permintaannya sendiri di kapalnya | Buat permintaan & konfirmasi hanya untuk barang kapalnya |
| `GUDANG` (wajib terikat) | Semua data kapalnya | Semua operasi gudang hanya di kapalnya; payload kapal lain ditolak |
| `APPROVER` terikat | Data kapalnya | Keputusan hanya untuk dokumen kapalnya |
| `APPROVER` global (darat) | Semua kapal | Boleh memproses dokumen kapal mana pun; identitas kapal dokumen diambil dari dokumennya |
| `ADMIN` terikat | Data kapalnya (termasuk pengguna kapalnya) | Kelola master/pengguna kapalnya sendiri; tidak dapat membuat kapal baru atau membuat pengguna global |
| `ADMIN` global (darat) | Semua kapal | Semua termasuk tambah/nonaktif kapal dan buat pengguna global/kapal mana pun |

Penegakan berlapis, sama polanya dengan role sebelumnya:

1. **Halaman & route** menyaring query dengan `kapalScope` dan menolak akses
   detail lintas kapal dengan redirect "tidak ditemukan" yang sama
   (tidak membocorkan keberadaan data kapal lain).
2. **`POST /api/sync`** (satu-satunya jalur tulis) memvalidasi di server:
   semua barang dalam satu dokumen harus satu kapal, kapal dokumen/actuator
   harus boleh diakses aktor, lokasi harus milik kapal yang sama, kapal
   tujuan pembuatan data baru diambil dari aktor terikat atau pilihan form
   pengguna global. Identitas dari payload client tidak pernah dipercaya.
3. **Notifikasi** hanya dikirim ke pengguna dengan `kapal_id` sama dengan
   kapal dokumen **atau** global (`NULL`) — termasuk notifikasi reorder-point
   stok minimum.
4. **Offline (`/api/offline-data`)** hanya menarik master, stok, dan
   permintaan sesuai kapal pengguna. Snapshot Dexie membawa `kapalId`
   (skema v3) dan panel stok lokal menyaring berdasarkan kapal pengguna aktif.

## 3. Migrasi data lama

Migrasi aditif `20261212140000_multi_kapal` (tidak destruktif):

- Membuat kapal default **`KPL-UTAMA` ("Kapal Utama")** dan memindahkan
  seluruh data lama (lokasi, barang, surat, permintaan, mutasi, sesi opname)
  ke sana.
- Pengguna lama `PEMINTA`/`GUDANG` diikat ke `KPL-UTAMA`;
  pengguna lama `APPROVER`/`ADMIN` menjadi global (`NULL`) — cakupannya
  adalah superset dari sebelumnya, jadi tidak ada akses yang hilang.
- Organisasi yang sebelumnya memakai 1 kapal dapat memakai `KPL-UTAMA`
  apa adanya (ganti namanya lewat database bila perlu), atau membuat kapal
  baru dan memindahkan pengguna secara manual.

Di database pengembangan yang sudah pernah di-seed versi lama, `KPL-UTAMA`
tetap ada sebagai kapal legacy — seed baru tidak mengisinya lagi. Untuk demo
bersih dari nol, gunakan project database baru lalu `prisma migrate deploy`
+ `npm run db:seed`.

## 4. Akun & data demo (seed)

Satu kata sandi untuk semua akun demo: `swmskapal1`.

| Username | Role | Kapal |
|---|---|---|
| `peminta1`, `peminta2` | PEMINTA | KPL-A (Kapal A) |
| `gudang` | GUDANG | KPL-A |
| `peminta3` | PEMINTA | KPL-B (Kapal B) |
| `gudang2` | GUDANG | KPL-B |
| `approver-a` | APPROVER | KPL-A (onboard) |
| `approver-b` | APPROVER | KPL-B (onboard) |
| `approver` | APPROVER | **Global** (darat, semua kapal) |
| `admin` | ADMIN | **Global** (semua kapal) |

Seed membuat lokasi rak yang sama (kode sama per kapal) di kedua kapal.
Kapal A mendapat 58 barang katalog; Kapal B mendapat 12 barang pertama
dengan **kode yang sama** (mis. `BRG-0001` ada di kedua kapal) tetapi stok
awal `stok Awal − 2`, sehingga perbedaan stok per kapal langsung terlihat:
`BRG-0001` stok 10 di Kapal A dan 8 di Kapal B.

## 5. Menambah kapal baru di production

1. Login sebagai `admin` global → **Admin → Kapal → Tambah Kapal**
   (kode, nama). Kapal langsung aktif.
2. **Admin → Pengguna**: buat akun kapal itu. `PEMINTA`/`GUDANG` wajib
   memilih kapal tersebut; `APPROVER`/`ADMIN` boleh global atau terikat.
3. Buat lokasi rak dan master barang kapal itu (form menampilkan pilihan
   kapal untuk pengguna global; gudang kapal langsung terikat kapalnya).
4. Bila kapal dinonaktifkan, seluruh penggunanya yang terikat langsung
   tidak dapat login (ditolak dengan pesan generik yang sama) dan sesi
   yang sedang berjalan ikut ditolak oleh DAL pada request berikutnya.
   Stok dan riwayat kapal tidak berubah.

## 6. Cara menguji manual (isolasi A/B)

1. Login `gudang` (Kapal A) → Dashboard menunjukkan `KPL-A`, total jenis
   barang 58; `/barang` hanya barang Kapal A. Catat stok `BRG-0001` (=10).
2. Logout → login `gudang2` (Kapal B) → Dashboard menunjukkan `KPL-B`,
   total 12 barang; stok `BRG-0001` (=8). Barang Kapal A tidak muncul.
3. Sebagai `gudang2`, Input Barang Masuk dengan `BRG-0001` ×5 → Simpan.
   Login `gudang` (A): stok `BRG-0001` tetap 10. Login `gudang2`: menjadi 13.
4. Sebagai `peminta3` (B) buat permintaan → login `gudang` (A): permintaan
   itu tidak ada di daftar. Login `approver` global: permintaan B muncul
   dan dapat disetujui.
5. Sebagai `peminta1` (A) buat permintaan → login `gudang2` (B) dan buka
   URL detail permintaan A secara langsung → ditolak "tidak ditemukan".
6. Ekspor CSV sebagai `gudang2` → hanya baris `KPL-B`. Sebagai `admin`
   global → semua kapal, kolom `Kode Kapal` membedakan barisnya.
7. Offline: login `gudang2`, biarkan sinkron awal selesai, matikan jaringan
   → panel "Stok Terakhir Tersinkronisasi" hanya menampilkan stok Kapal B.

Pengujian otomatis: `src/lib/kapal.test.ts` (unit helper cakupan) dan
integration test "isolasi multi-kapal" di
`src/lib/sync/sync.integration.test.ts` (gudang B ditolak memakai barang
kapal A, stok terpisah, nomor surat sama boleh dipakai antar kapal,
notifikasi hanya ke kapal tujuan).

> Pembagian wewenang era approver onboard di `docs/alur-operasional.md`
> sudah **pensiun** (arsip historis). Acuan aktif: alur distribusi di
> `docs/model-b.md` + `docs/implementation-plan-penyesuaian-bos.md`
> (approver hanya global kantor; koordinator kapal memfinalkan order);
> dokumen ini tetap acuan isolasi kapalnya.

## 7. Batasan yang disadari

- **Username unik global** (login tanpa pilihan kapal) — `gudang` hanya ada
  satu di seluruh sistem. Beri nama pengguna yang jelas per kapal
  (mis. `gudang-b`) saat membuat akun asli.
- Katalog barang adalah **milik tunggal Gudang Pusat** (Model B): satu baris
  `items` di-order banyak kapal; yang terpisah per kapal adalah saldo
  ledger-nya. (Bagian awal dokumen ini masih memuat konteks era sebelum
  Model B.)
- Antrean offline lama di perangkat yang dibuat sebelum pengguna dipindah
  kapal akan berakhir **CONFLICT aman** di server (server menolak kapal
  yang tidak cocok), bukan terkirim ke kapal baru.
- Pengguna global `APPROVER`/`ADMIN` melihat gabungan semua kapal di
  daftar (dengan label kode kapal). Belum ada pemilih kapal persisten di
  shell; filter per kapal pada daftar global adalah pengembangan lanjutan.
