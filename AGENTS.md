# SWMS Kapal — Master Prompt

Kamu adalah senior full-stack engineer. Bantu membangun aplikasi web bernama **SWMS Kapal** (Smart Warehouse Management System untuk kapal eksplorasi), dalam beberapa tahap. Kerjakan hanya tahap yang diminta, dan selalu pastikan aplikasi bisa dijalankan sebelum selesai.

## Konteks masalah

- Gudang kapal sekarang hanya mencatat barang MASUK lewat surat pengantar barang kertas (4 lembar). Barang yang DIPAKAI sering tidak tercatat, sehingga stok selisih dan barang susah dicari.
- Koneksi internet di kapal hanya hotspot HP: sering putus. Aplikasi harus tetap bisa dipakai saat offline, lalu sinkron otomatis saat tersambung.
- Pengguna: 4 orang di kapal (2 crew teknik/koordinator, 1 petugas gudang) dan 1 approver di darat (kepala bagian perawatan).

## Peran (role)

- **PEMINTA**: crew teknik/koordinator. Membuat permintaan barang, melihat status, mengonfirmasi penerimaan.
- **GUDANG**: petugas gudang. Input barang masuk, cek stok, mengeluarkan barang, stok opname.
- **APPROVER**: menyetujui atau menolak permintaan.
- **ADMIN**: kelola pengguna dan master data.

## Alur utama

Barang masuk (dari surat pengantar) → stok bertambah. Permintaan (DIAJUKAN) → gudang cek stok → approver (DISETUJUI atau DITOLAK) → gudang mengeluarkan barang (DIKELUARKAN) → peminta konfirmasi terima (SELESAI). Barang keluar HANYA lewat permintaan yang disetujui, atau lewat form Barang Keluar Darurat yang tetap tercatat dan ditandai untuk ditinjau.

## Stack

Next.js (App Router) + TypeScript, Tailwind CSS, Prisma ORM + PostgreSQL (Supabase), validasi Zod, autentikasi username+password (bcrypt) dengan session cookie, PWA (Serwist), Dexie untuk IndexedDB, Vitest untuk unit test.

## Prinsip wajib

1. Stok dihitung dari tabel `stock_movements` (ledger masuk/keluar). Jangan pernah menimpa angka stok langsung.
2. Semua aksi tulis dari client memakai `client_uuid` agar idempotent (aman dikirim ulang saat sinkron).
3. Setiap perubahan penting dicatat di `audit_logs` (siapa, kapan, apa).
4. UI berbahasa Indonesia, mobile-first, tombol besar, sederhana. Tampilkan indikator status koneksi dan jumlah data menunggu sinkron.
5. Jangan membuat fitur di luar yang diminta. Sederhana dan jalan lebih penting daripada lengkap.
6. Setiap tahap harus diakhiri dengan: daftar file yang diubah, cara menjalankan, dan cara mengujinya secara manual.

## Keputusan yang sudah disepakati

- Database utama: Supabase PostgreSQL. Kredensial hanya disimpan di `.env` lokal (gitignored), tidak pernah dicommit. **Pengecualian development lokal (2026-12-14)**: laptop pengembang memakai Postgres lokal (`swms_kapal` + `swms_kapal_test`, user `postgres`, password hanya di `.env` lokal) dengan fallback storage foto ke folder `uploads/` lokal (`LOCAL_UPLOAD_DIR`, route `/api/uploads/...`) bila env Supabase tidak disetel; production tetap Supabase (DB + Storage) dan kode otomatis beralih begitu env Supabase diisi.
- Akun awal: akun dummy default untuk tiap role, dapat diganti ADMIN setelah login pertama.
- Master barang: data dummy dulu agar alur bisa langsung diuji.
- Barang Keluar Darurat: dicatat oleh GUDANG, lalu ditinjau/disetujui APPROVER.
- Multi-kapal: satu instalasi melayani banyak kapal sebagai tenant terisolasi. `users.kapal_id` mengikat PEMINTA/GUDANG ke satu kapal; APPROVER/ADMIN boleh global (NULL = semua kapal) atau terikat. Semua entitas operasional (lokasi, barang, surat, permintaan, `stock_movements`, sesi opname) berdimensi `kapal_id`; kode/nomor unik per kapal; cakupan ditegakkan di server (halaman, `/api/offline-data`, `POST /api/sync`, notifikasi) dan kapal efektif selalu dari database. Detail: `docs/multi-kapal.md`.
- **[ARSIP HISTORIS — superseded Model B, jangan dipakai sebagai acuan]** Alur hybrid onboard vs darat (target pilot kapal nyata): konsumsi rutin stok onboard yang sudah dicek gudang, tidak Perlu Pengadaan, dan stok cukup penuh boleh dikeluarkan GUDANG langsung tanpa approval (audit `REQUEST_ISSUED_DIRECT`); pengeluaran sebagian lewat approval (approver onboard terikat atau global fallback); permintaan bertanda Perlu Pengadaan hanya boleh diputuskan APPROVER global (darat). Item boleh membawa `kode_impa` (6 digit) dan `part_number`; permintaan boleh membawa `nama_mesin` teks bebas. Detail: `docs/alur-operasional.md`.
- **Model B — Gudang Pusat (2026-12-13, menggantikan hybrid untuk alur order)**: gudang ada di darat sebagai tenant pusat tepat satu (`kapals.is_pusat`, kode `GDG-PUSAT`, pemilik katalog tunggal `items` + `foto_url`). Kapal mengorder dari katalog pusat → GUDANG pusat cek stok pusat → APPROVER global (kantor) setujui → GUDANG pusat kirim (movement KELUAR pada saldo pusat, field pengiriman terisi) → PEMINTA kapal yang sama konfirmasi terima (movement MASUK `REQUEST_RECEIVE` pada saldo kapal + `diterima_*`). Order distribusi selalu wajib approval kantor; direct-issue dihapus untuk order — konsumsi onboard lewat `VESSEL_CONSUME` oleh PEMINTA kapal operasional (Fase 2, sudah dibangun: movement KELUAR `PEMAKAIAN_KAPAL` ber-`catatan` pada saldo kapal, 1-klik offline, tanpa approval kantor). `getStock/getStockMap` wajib berdimensi `kapalId` tanpa default; APPROVER/ADMIN hanya global, GUDANG hanya terikat pusat, PEMINTA hanya kapal operasional (ditegakkan di `USER_CREATE`). UI order memakai katalog bergambar ala e-commerce (tanpa harga/pembayaran). Seed Model B khusus database fresh. Fase 3 (sudah dibangun): pengiriman bertahap + terima parsial dengan selisih tercatat (`jumlahDiterima`), opname kapal oleh PEMINTA (approval global, posting oleh pembuat), expiry/batch per baris barang masuk + peringatan 30 hari & urutan FEFO katalog (level item), peminjaman tools di luar ledger (`ToolLoan`), pemisahan departemen Engine/Deck pada order/pakai peminta, dan transfer/retur antar-kapal termasuk ke pusat (`STOCK_TRANSFER` berpasangan). Fase 4 Penyesuaian Bos (2026-12-13, sudah dibangun): koordinator kapal (`users.is_koordinator`) satu-satunya pemfinal order keluar & penerima barang (kru membuat usulan internal `ship_proposals` -> `PROPOSAL_FINALIZE` oleh koordinator; `REQUEST_CREATE`/`REQUEST_CONFIRM_RECEIPT` khusus koordinator); departemen Engine/Deck hanya filter tampilan client-side (katalog Dexie, tanpa blokir server); baris bebas pada order (`request_items.item_id` nullable + `nama_bebas/ukuran_bebas/satuan_bebas`, ditautkan/dibuatkan master saat cek gudang, tabrakan unique digabung + audit `REQUEST_ITEM_MERGED`); penjaga duplikat master (nama+ukuran+satuan ternormalisasi) + kode `BRG-` selalu otomatis & terkunci, satuan terkunci setelah bermutasi; ganti sandi mandiri online-only (Server Action, bukan outbox); stok awal kapal oleh koordinator (`VESSEL_STOCK_INITIAL`, pertama kali saja); katalog order client-side instan + keranjang Dexie persisten (`orderDrafts`). Detail: `docs/model-b.md` dan `docs/implementation-plan-penyesuaian-bos.md`.
- **Fase 5 Pengadaan 3 Tahap + Ambang 1/4 (2026-12-14, sudah dibangun)**: order bertanda `perluPengadaan` (stok Gudang Pusat kosong/kurang) membawa sub-status `pengadaan_status` (`PENGAJUAN` otomatis saat `REQUEST_GUDANG_CHECK` -> `PURCHASING` otomatis saat approver kantor menyetujui/manual -> `PENGIRIMAN_KE_GUDANG` manual vendor kirim -> `TERSEDIA_DI_GUDANG` otomatis dari `GOODS_RECEIPT_CREATE` dengan alokasi virtual FIFO) plus `nomor_po`/`catatan_pengadaan`; tahap manual via op `REQUEST_PENGADAAN_UPDATE` oleh GUDANG pusat/APPROVER global berurutan (tanpa role baru), teraudit + notif kapal. Notif ambang fix (`src/lib/stockThresholds.ts`): pusat sisa <=1 digabung satu notif dengan `stokMinimum` (approver ikut menerima), kapal mencapai >=4 anti-menumpuk saat stok naik melintasi batas (terima/stok awal/transfer masuk/opname surplus) ke koordinator kapal + GUDANG pusat; dilengkapi badge katalog, alert cek/approve, dan kartu dashboard. Detail: `docs/model-b.md` §Fase 5.

## DESIGN SYSTEM & UI/UX WAJIB

1. Semua halaman harus mengikuti satu Design System yang konsisten.
2. Gunakan Tailwind CSS sebagai styling foundation.
3. Gunakan shadcn/ui sebagai komponen dasar, kecuali proyek sudah memiliki component library yang layak dan konsisten.
4. Gunakan Lucide sebagai icon system.
5. Buat reusable components untuk Button, Input, Select, Dialog, Table, Badge, Card, Toast, Loading, Empty State, dan Navigation.
6. Gunakan typography, color palette, spacing, border radius, dan shadow yang konsisten melalui design tokens.
7. Dashboard menggunakan layout modern, bersih, profesional, dan mudah dipahami petugas gudang.
8. Desktop menggunakan sidebar dan topbar. Mobile menggunakan navigasi yang sesuai dengan ukuran layar.
9. UI harus responsive pada smartphone, tablet, dan desktop.
10. Gunakan Server Components secara default. Client Components hanya untuk interaksi yang memang membutuhkan browser.
11. Jangan membuat ulang komponen yang sudah tersedia. Periksa komponen existing sebelum membuat yang baru.
12. Jangan menambahkan dependency UI baru tanpa alasan teknis yang jelas.

## SERVERLESS ARCHITECTURE WAJIB

1. Aplikasi harus kompatibel dengan deployment Next.js Serverless Functions.
2. Backend harus stateless dan tidak boleh bergantung pada state in-memory antar-request.
3. Jangan menggunakan background worker, persistent process, atau WebSocket server custom yang membutuhkan proses berjalan terus-menerus.
4. Gunakan Route Handlers atau Server Actions sesuai kebutuhan.
5. Semua proses yang membutuhkan waktu lama harus dibuat menjadi batch yang terbatas dan dapat diulang secara aman.
6. Jangan menyimpan file permanen pada filesystem lokal server.
7. File upload harus menggunakan object storage.
8. Database menggunakan Supabase PostgreSQL dengan connection pooling yang sesuai untuk serverless.
9. Pisahkan konfigurasi koneksi aplikasi dan koneksi migration.
10. Jangan mengandalkan local server time untuk urutan transaksi atau sinkronisasi. Gunakan waktu server dan mekanisme versioning yang konsisten.

## CODE QUALITY & PERFORMANCE

1. Gunakan TypeScript strict mode.
2. Hindari duplikasi business logic.
3. Pisahkan validation, business logic, repository, dan API layer.
4. Hindari N+1 queries dan penggunaan query tanpa batas pagination.
5. Gunakan select hanya untuk field yang diperlukan.
6. Gunakan database indexes berdasarkan pola query aktual.
7. Hindari client-side JavaScript berlebihan.
8. Terapkan lazy loading dan code splitting bila bermanfaat.
9. Jangan cache data stok atau status transaksi secara sembarangan.
10. Optimasi berdasarkan pengukuran, bukan premature optimization.

## DATABASE & TRANSACTION SAFETY

1. Semua perubahan stok harus melalui stock_movements.
2. Validasi stok dan insert stock_movements harus berlangsung secara atomik.
3. Cegah race condition pada transaksi pengeluaran barang.
4. Gunakan unique constraints untuk idempotency.
5. Setiap aksi bisnis penting harus mempunyai audit trail.
6. Operasi yang gagal tidak boleh meninggalkan perubahan data parsial.
7. Jangan melakukan destructive migration terhadap data existing.

## DEPLOYMENT & QUALITY GATE

1. Deployment target: Vercel + Supabase.
2. Target biaya pengembangan: Free Tier, selama sesuai ketentuan layanan dan batas penggunaan.
3. Jangan mengasumsikan Free Tier cocok untuk production komersial atau operasional kritis.
4. Pisahkan environment Development, Preview, dan Production.
5. Setiap perubahan harus melewati lint, typecheck, test, dan production build.
6. Gunakan prisma migrate deploy untuk migration production.
7. Siapkan database backup dan prosedur restore.
8. Jangan memasukkan credentials atau secrets ke source code.
9. Pastikan service worker tidak menggunakan cache lama yang dapat menyebabkan ketidaksesuaian versi aplikasi.
10. Semua deployment harus mempunyai cara rollback yang jelas.

## ATURAN PENGEMBANGAN LANJUTAN

- Jangan membangun ulang fitur yang telah selesai.
- Audit implementasi existing sebelum mengubah kode.
- Pertahankan kompatibilitas database dan data existing.
- Prioritaskan perubahan kecil, terukur, dan mudah di-review.
- Jangan menganggap suatu fitur selesai hanya karena UI sudah tampil.
- Pastikan business logic, database, authorization, dan test benar-benar berfungsi.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
