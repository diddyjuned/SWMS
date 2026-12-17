# SWMS Kapal — Architecture Audit & Hardening (Tahap 7.1)

Tanggal audit: 2026-12-12. Metode: inspeksi kode aktual (bukan asumsi), pencarian seluruh jalur mutasi stok & server actions, verifikasi runtime (unit test, uji API sinkronisasi end-to-end, uji browser PWA pada Tahap 8), dan gate lint/typecheck/test/production build.

## 1. Arsitektur existing

- **Framework**: Next.js 16.5.1 (App Router, Cache Components aktif, Turbopack) + TypeScript strict + Tailwind CSS 4.
- **Backend**: Prisma 6.19.3 + PostgreSQL Supabase. Seluruh mutasi bisnis inti kini melalui **satu jalur**: client outbox (Dexie) → `POST /api/sync` → `src/lib/sync/handlers.ts`. Server Actions yang tersisa hanya login/logout sesi. Tidak ada WebSocket server, background worker, maupun proses persisten di server.
- **PWA**: Serwist (`@serwist/turbopack` 9.6.0, cocok dengan Turbopack default Next 16), manifest + ikon 192/512, halaman fallback `/~offline`.
- **Client offline**: Dexie 4.4.7, satu database IndexedDB per akun (`swms-kapal-<userId>`), schema v2 (migrasi dari stub v1), berisi master barang, lokasi, snapshot stok, permintaan, outbox, dan status sinkronisasi. Password/session tidak pernah disimpan di IndexedDB.
- **Storage foto**: Supabase Storage bucket `goods-receipts` (pembuatan bucket & policy di `scripts/setup-storage.sql`); tidak ada penulisan file ke filesystem server di `src/` (terverifikasi via pencarian `node:fs` — nihil).

### Diagram alur bisnis (permintaan)

```mermaid
flowchart TD
  A["PEMOHON buat permintaan<br/>(DIAJUKAN)"] --> B["GUDANG cek stok<br/>+ catatan / Perlu Pengadaan"]
  B --> C["APPROVER setujui / tolak<br/>(dengan catatan)"]
  C -->|DISETUJUI| D["GUDANG keluarkan barang<br/>(boleh sebagian, movement KELUAR)"]
  D --> E["PEMOHON konfirmasi terima<br/>(SELESAI)"]
  C -->|DITOLAK| F["Selesai — ditolak"]
  G["Barang Keluar Darurat (GUDANG)"] --> H["Stok langsung terpotong<br/>is_emergency = true"]
  H --> I["Perlu Ditinjau<br/>(APPROVER/ADMIN)"]
```

### Diagram alur sinkronisasi

```mermaid
sequenceDiagram
  participant C as Client (Dexie outbox)
  participant S as POST /api/sync (Serverless)
  participant DB as Supabase PostgreSQL
  C->>C: enqueue operasi (client_uuid, payload, dependency)
  C->>S: batch maks. 5 operasi (berurutan)
  S->>S: verifikasi sesi dari cookie + role per operasi
  S->>DB: per operasi: insert registry (sync_operations) +
  Note over S,DB: bisnis + audit + notifikasi dalam SATU transaksi
  S-->>C: hasil per operasi (SUCCESS/CONFLICT/FAILED)
  C->>S: GET /api/offline-data (pull snapshot resmi)
  S-->>C: items, locations, stocks, requests + serverTime
  C->>C: perbarui cache lokal, tandai SYNCED, bersihkan SYNCED
```

## 2. Arsitektur database

PostgreSQL (Supabase), skema Prisma di `prisma/schema.prisma`, nama tabel snake_case plural sesuai spesifikasi Tahap 1, migrasi aditif (tidak pernah destruktif; total 5 migrasi).

| Tabel | Kunci unik penting | Index tambahan |
|---|---|---|
| `users` | `username` | — |
| `items` | `kode` | `locationId`, `aktif` |
| `locations` | `kode` | — |
| `goods_receipts` | `nomor_surat`, `client_uuid` | — |
| `goods_receipt_items` | (`receiptId`, `itemId`) | FK |
| `requests` | `nomor`, `client_uuid` | (`pemohonId`, `status`), (`status`, `createdAt`) — ditambah pada audit ini |
| `request_items` | (`requestId`, `itemId`) | FK |
| `approvals` | — | (`requestId`, `waktu`) |
| `stock_movements` | `client_uuid` | (`itemId`, `waktu`), (`waktu`) — ditambah pada audit ini, (`refType`, `refId`) |
| `notifications` | — | (`userId`, `dibaca`) |
| `audit_logs` | — | (`userId`, `createdAt`), (`entityType`, `entityId`) |
| `sync_log` | `client_uuid` | (`entityType`, `entityId`) |
| `sync_operations` | `client_uuid` | (`userId`, `createdAt`), (`operationType`, `createdAt`) |

Relasi penting: `stock_movements.itemId` dan `userId` memakai `onDelete: Restrict` (ledger tidak boleh hilang karena master terhapus); `request_items`/`goods_receipt_items` cascade dari dokumen induknya; `audit_logs.userId`/`sync_log.userId` `SetNull` agar jejak tetap ada meski pengguna kelak dihapus.

## 3. Database transaction strategy

Satu-satunya titik transaksi bisnis adalah `processSyncOperation` (`src/lib/sync/handlers.ts`), yang membungkus **setiap operasi** dalam satu transaksi interaktif Prisma (`maxWait` 10s, `timeout` 30s untuk latensi pooler):

1. Insert baris registry `sync_operations` (status `DIPROSES`) — unique constraint menjadi kunci deduplikasi antar-request bersamaan.
2. Dispatch handler bisnis (di transaksi yang sama): validasi, tulis dokumen, tulis `stock_movements`, `audit_logs`, notifikasi.
3. Update registry menjadi `BERHASIL` + `resultId`/`resultNomor`, lalu commit atomik.

Konflik bisnis yang terdeteksi me-rollback seluruh transaksi bisnisnya, lalu hasil konfliknya dicatat ke registry & `sync_log` dalam transaksi terpisah yang kecil. Kegagalan satu operasi tidak memengaruhi operasi lain dalam batch (batch diproses berurutan, hasil dilaporkan per operasi).

Jalur stok yang diaudit (hanya 3 titik pembuatan movement di `src/`):

| Jalur | Operasi | Locking | Validasi |
|---|---|---|---|
| Barang masuk | `GOODS_RECEIPT_CREATE` | — (penambah stok) | Item aktif, nomor surat unik |
| Pengeluaran permintaan | `REQUEST_ISSUE` | `SELECT … FOR UPDATE` pada baris `requests` lalu `items` (terurut), stok dihitung ulang **di dalam** transaksi setelah lock | `jumlah ≤ sisa disetujui` dan `jumlah ≤ stok aktual` |
| Darurat | `EMERGENCY_OUTBOUND` | `SELECT … FOR UPDATE` pada baris item, stok dihitung ulang setelah lock | `jumlah ≤ stok aktual` |

Seed (`prisma/seed.ts`) adalah satu-satunya pembuat movement di luar jalur produksi (stok awal demo), tidak terekspos ke runtime.

## 4. Serverless compatibility

- **Stateless backend**: tidak ada sumber kebenaran in-memory di server. Satu-satunya state di memori adalah (a) singleton Prisma Client `globalThis` per instance fungsi (pola resmi untuk serverless), dan (b) lock promise sinkronisasi di **browser** milik client engine. Cache React per-request hanya berlaku dalam satu render.
- **Tidak ada** custom WebSocket server, persistent worker, atau proses yang bergantung pada server selalu hidup. Background Sync hanya membangunkan client yang terbuka (progressive enhancement); sinkronisasi juga berjalan saat aplikasi dibuka, `online`, tab terlihat, dan tombol manual.
- **Batas pemrosesan**: batch sync maks. 10 operasi di API (client mengirim 5 per batch sejak hardening), `/api/sync` `maxDuration = 60`, ekspor CSV maks. 5000 baris + `maxDuration = 60`, pull snapshot dibatasi (`take` 1000 item / 500 lokasi / 200 permintaan).
- **Koneksi DB**: runtime memakai `DATABASE_URL` pooler (lokal: Session pooler port 5432 — kompatibel dengan interactive transaction & prepared statement Prisma); migrasi memakai `DIRECT_URL` (`directUrl` Prisma). Alternatif Transaction pooler (port 6543) mensyaratkan `?pgbouncer=true` pada `DATABASE_URL`. Keduanya didokumentasikan di `.env.example`.
- **Keterbatasan yang diakui**: Supabase/Vercel Free Tier bersifat best-effort (checkpoint/pause, batas eksekusi fungsi, tanpa SLA) — **jangan diasumsikan cocok untuk production kritis** tanpa verifikasi kuota & pertimbangan paket berbayar. Umur fungsi, cold start, dan latensi pooler terukur selama pengujian (umumnya 0,5–6 detik per operasi jarak jauh), dan timeout transaksi dinaikkan agar tidak gagal semu (P2028) pada latensi tersebut.
- **PWA di serverless**: service worker tidak bergantung pada proses server; precache ter-versioning dari hash build, dan cache runtime dibatasi (lihat §6).

## 5. Authentication dan authorization

- Password: **bcrypt** (hash per pengguna, `bcrypt.compare` saat login; hash tidak pernah dikirim ke client).
- Sesi: token HMAC-SHA256 stateless (`sub`, `role`, `exp`) pada cookie `swms_session` — `httpOnly`, `SameSite=Lax`, `Secure` di production, `Max-Age` 7 hari. Secret dari `SESSION_SECRET`; tanpa secret di production proses gagal tertutup (throw), fallback hanya untuk non-production.
- **Otorisasi server-side berlapis**: (1) `src/proxy.ts` — cek optimistik dari token (belum login → `/login`, role token salah → beranda role sendiri); (2) DAL `getCurrentUser()`/`requireRole()` di halaman & route handlers — memverifikasi signature **dan** memeriksa user ke database (role otoritatif dari DB; akun nonaktif langsung ditolak, sehingga token milik akun yang dinonaktifkan/diubah rolenya tidak lagi berlaku pada cek berikutnya); (3) `/api/sync` memverifikasi role per `operation_type` di server dan **tidak pernah mempercayai** `user_id`/role/identitas dari payload (`payload` tidak memuat aktor; aktor selalu pengguna sesi).
- Menu frontend hanya menyembunyikan UI; penegakan sesungguhnya berada di server (proxy + DAL + route role map), termasuk server actions login/logout tersisa.
- Seluruh input divalidasi Zod di server: envelope & payload sync per operasi, skema form (login, barang, lokasi, pengguna), dan semua handler bisnis mem-parse ulang payload. Query pencarian pelacakan dibatasi 100 karakter (hardening).

## 6. Idempotency dan audit trail

- Setiap operasi client memiliki `client_uuid` (dibuat di browser/device) yang juga menjadi kunci unik bisnis pada dokumen (`goods_receipts.client_uuid`, `requests.client_uuid`, `stock_movements.client_uuid` — movement diturunkan deterministik dari UUID operasi induk).
- Registry `sync_operations` (unik per `client_uuid` + `payload_hash`): replay identik mengembalikan hasil tersimpan; UUID sama dengan payload berbeda ditolak CONFLICT; dua request bersamaan hanya menghasilkan satu transaksi bisnis (unique constraint + penanganan race). Kegagalan bisnis dicatat sebagai KONFLIK/GAGAL di registry agar replay mengembalikan keputusan yang sama.
- Setelah hardening, registry **ter-scope per akun**: UUID yang sudah dipakai akun lain selalu CONFLICT tanpa membocorkan payload/hasil pemiliknya (sebelumnya replay lintas-akun dapat mengembalikan `entity_id` hasil milik akun lain).
- `sync_log` adalah log aktivitas sinkronisasi (upsert per `client_uuid`, status terakhir) — dipisahkan dari registry idempotency sesuai spesifikasi.
- `audit_logs` dicatat **di dalam transaksi yang sama** dengan perubahan bisnis (buat/cek/setuju/tolak/keluar/konfirmasi/darurat/tinjau/CRUD), sehingga audit tidak pernah menunjuk perubahan yang gagal commit.

## 7. Stock ledger integrity

- Tidak ada kolom stok di `items`; stok selalu hasil agregasi `stock_movements` (`calculateStock`/`getStock`/`getStockMap`). Tidak ada jalur kode yang menimpa angka stok.
- Pengeluaran & darurat mengunci baris terkait (`FOR UPDATE`), menghitung stok ledger **setelah** lock di dalam transaksi yang sama dengan insert movement — terverifikasi race dua darurat bersamaan menghasilkan tepat satu SUCCESS dan stok akhir tidak negatif.
- Transaksi offline yang belum diterima server hanya berstatus antrean lokal; stok resmi tidak berubah sampai server menerima (terverifikasi pada uji browser Tahap 8).
- Notifikasi reorder-point dibuat dalam transaksi yang sama **hanya saat stok berpindah melewati** minimum (≥ minimum → < minimum), untuk semua GUDANG & ADMIN aktif.

## 8. Daftar masalah yang ditemukan

### CRITICAL

- Tidak ditemukan pelanggaran kritis terbuka pada audit ini. Jalur stok, otorisasi server, dan atomisitas transaksi sudah sesuai prinsip wajib. (Riwayat: timeout transaksi default Prisma pernah menyebabkan error P2028 pada latensi pooler — sudah diperbaiki pada Tahap 8 dengan timeout 30s.)

### HIGH — diperbaiki pada audit ini

1. **Replay idempotency lintas akun** (`src/lib/sync/handlers.ts`): pemeriksaan registry lama tidak memeriksa pemilik UUID. Pengguna lain (role sama) yang mengirim ulang `client_uuid` + payload identik akan menerima `entity_id`/nomor hasil milik pengguna asli. 
2. **Penimpaan `sync_log` lintas akun** (`src/app/api/sync/route.ts`): jalur role-mismatch meng-upsert `sync_log` berdasarkan `client_uuid` saja, sehingga aktor lain dapat menimpa catatan aktivitas pemilik UUID.

### MEDIUM — sebagian diperbaiki, sebagian risiko terdokumentasi

3. **Validasi foto hanya dari header MIME** data URL, tanpa memeriksa magic bytes dan ukuran diestimasi setelah decode besar. → **Diperbaiki**: estimasi ukuran dari panjang base64 sebelum decode + verifikasi signature PNG/JPEG/WebP.
4. **`getStock` memuat seluruh riwayat movement** satu barang (tanpa batas) — tumbuh tak terbatas seumur ledger. → **Diperbaiki**: agregasi `groupBy` per tipe di database.
5. **Login dapat dibedakan waktu responsnya** (username tidak terdaftar/nonaktif tidak membayar biaya `bcrypt.compare`). → **Diperbaiki**: dummy compare pada semua jalur gagal.
6. **Index respons dashboard belum optimal**: hitungan per status `requests` dan 10 mutasi terbaru global belum terindeks sesuai pola query. → **Diperbaiki**: index (`status`, `createdAt`) pada `requests` dan (`waktu`) pada `stock_movements` via migrasi aditif `audit_indexes`.
7. **Batch sinkronisasi 10 operasi/request** berisiko mendekati batas waktu fungsi serverless pada latensi pooler tinggi. → **Diperbaiki**: client mengirim 5 per batch; ekspor CSV diberi `maxDuration = 60`.
8. **Bucket foto bersifat publik** (`goods-receipts`, public read; nama objek UUID acak). Siapa pun yang memiliki URL dapat membaca foto surat. → **Terdokumentasi** (lihat rekomendasi); tidak diubah pada hardening ini agar tidak merusak tampilan foto yang ada.
9. **Foto offline dikirim sebagai data URL di dalam payload JSON** — efektif untuk foto kecil, tetapi payload besar dapat menabrak batas body platform serverless. → **Terdokumentasi**; alur unggah langsung ke storage dengan URL bertanda tangan adalah rekomendasi lanjutan.
10. **Cache halaman service worker pada perangkat bersama**: halaman ter-personalisasi ter-cache NetworkFirst 24 jam. Setelah berganti akun, sebelum navigasi online berikutnya, HTML lama secara teknis masih dapat tersaji offline. `/api/*` dan `/login` sudah `NetworkOnly`. → **Terdokumentasi** (mitigasi terdekat: browser per pengguna di kapal; PWA dipasang per perangkat).
11. **Kebijakan kata sandi minimal 6 karakter, tanpa rate-limit/lockout login dan tanpa audit login.** → **Terdokumentasi** sebagai rekomendasi (rate-limit di edge/WAF, kebijakan kata sandi lebih kuat, audit event autentikasi).
12. **Skala asumsi snapshot**: pull offline & dashboard memakai batas wajar (1000 item, 200 permintaan, 5000 baris CSV). Untuk satu gudang kapal jumlah ini sangat longgar, tetapi bukan tanpa batas. → **Terdokumentasi**.

### LOW

13. Peringatan `vite-tsconfig-paths` (plugin digantikan opsi native Vitest) — tidak memengaruhi hasil; migrasi konfigurasi saat upgrade Vitest berikutnya.
14. `sync_log` menyimpan status **terakhir** per UUID (semantik upsert yang disengaja); riwayat percobaan lengkap ada di registry + outbox client.
15. Fallback `SESSION_SECRET` khusus non-production — pastikan checklist deployment production selalu mengisi secret nyata (tanpa secret, server production menolak membuat/memeriksa sesi).

## 9. Daftar perbaikan (hardening ini)

Semua perubahan bersifat minimal dan kompatibel dengan Tahap 8; tidak ada perubahan stack, tidak ada destructive migration:

1. **Registry idempotency ter-scope per akun** + perlindungan jalur race (`handlers.ts`): UUID milik akun lain selalu `CONFLICT` generik, tidak ada kebocoran hasil/hash, dan tidak ada pencatatan yang menimpa milik akun lain.
2. **`sync_log` jalur role-mismatch tidak menimpa baris milik akun lain** (`api/sync/route.ts`).
3. **Validasi foto diperketat** (`storage.ts`): estimasi ukuran sebelum decode + verifikasi magic bytes PNG/JPEG/WebP.
4. **`getStock` menjadi agregasi database** (`groupBy` per tipe) — perilaku identik, tanpa memuat ledger.
5. **Login anti-enumerasi waktu**: dummy `bcrypt.compare` pada semua kegagalan.
6. **Index aditif** (`requests(status, createdAt)`, `stock_movements(waktu)`) via migrasi `audit_indexes`.
7. **Batas proses**: batch client 10 → 5, `maxDuration = 60` pada ekspor CSV, kata kunci pelacakan maks. 100 karakter, `take` eksplisit pada dashboard (1000) dan daftar lokasi (500).
8. **Regression tests**: `storage.test.ts` (magic bytes, bukan gambar, unggah valid dengan mock fetch, tanpa konfigurasi), pembaruan fake `getStock` ke `groupBy`, dan uji API end-to-end regresi lintas-akun (replay UUID pemohon1 oleh pemohon2 → CONFLICT, tepat 1 request, `sync_log` tetap milik pemilik).

## 10. Rekomendasi yang belum dikerjakan

1. **Bucket foto privat + signed URL** berumur pendek yang dibuat server saat menampilkan detail surat; simpan `object_path` bukan URL publik.
2. **Unggah foto langsung dari client ke object storage** (signed upload URL) untuk foto offline, agar payload sync tetap kecil dan tidak menabrak batas body platform.
3. **Bersihkan cache service worker saat logout** (client-side) atau persingkat TTL cache halaman, untuk perangkat bersama.
4. **Rate limiting login** di edge/WAF + kebijakan kata sandi lebih kuat + audit event login/logout/gagal-login.
5. **Streaming/paginasi ekspor CSV** atau pembuatan file di object storage bila ledger tumbuh besar; pertimbangkan batas `take` CSV per rentang tanggal.
6. **Monitoring metrik** (durasi fungsi, P2028/timeout transaksi, ukuran batch) dan alert pada Free Tier; verifikasi kuota secara berkala — Free Tier tidak diasumsikan cocok untuk production kritis.
7. **Prosedur backup & restore** Supabase terjadwal + uji restore berkala; dokumentasikan runbook rollback deployment (kembalikan ke commit build sebelumnya; migrasi aditif hanya — rollback skema memerlukan migrasi baru, bukan edit migrasi lama).
8. **Index tambahan bila pola query berubah** (mis. `(userId, waktu)` pada `notifications` untuk halaman notifikasi pengguna aktif lama) — hanya berdasarkan pengukuran.

## 11. Addendum — Principle Compliance Audit (pasca Tahap 10)

Audit ulang terhadap Prinsip Wajib AGENTS.md (ledger, idempotency, audit log, role/otorisasi, offline/serverless) dengan lokasi terverifikasi pada kode berjalan menemukan **dua pelanggaran yang tersisa**, keduanya kini diperbaiki:

| Pelanggaran | File (saat audit) | Dampak | Prioritas | Perbaikan |
|---|---|---|---|---|
| Hash idempotency tidak mengikat `operation_type` — UUID yang sama dengan payload **identik** tetapi tipe operasi berbeda (mis. payload `{request_id}` untuk konfirmasi vs peninjauan darurat) mengembalikan hasil operasi pertama | `src/lib/sync/hash.ts:22` (hash payload saja), `src/lib/sync/handlers.ts:1913,1940` | Hasil operasi yang salah dapat dikembalikan untuk operasi berbeda; melanggar aturan “UUID sama, payload berbeda → konflik” pada tataran identitas operasi | HIGH | Hash baru mengikat `{operation_type, payload}` (`operationPayloadHash`); pemeriksaan lama menerima hash legacy hanya bila tipe operasinya sama; tipe berbeda selalu CONFLICT. Regression test: unit hash + integration test tipe-operasi. |
| Login dan logout tidak tercatat di `audit_logs` | `src/app/login/actions.ts:30-38`, `src/lib/auth/actions.ts:6-8` (sebelum perbaikan) | Peristiwa autentikasi tidak memiliki jejak audit yang konsisten dengan prinsip “setiap perubahan penting dicatat (siapa, kapan, apa)” | MEDIUM | Audit `LOGIN_SUCCESS` setelah verifikasi kata sandi berhasil dan `LOGOUT` sebelum cookie dihapus (best-effort: kegagalan pencatatan tidak memblokir autentikasi, kesalahan dicatat ke log server). Terverifikasi end-to-end via server actions (303 + cookie `HttpOnly`, baris audit LOGIN_SUCCESS/LOGOUT atas nama pengguna yang benar). |

Area yang terverifikasi patuh (tanpa perubahan): tidak ada penimpaan stok langsung (pembuatan `stock_movements` hanya di handler sync + seed dev), validasi stok atomik dengan row-locking pada semua jalur keluar, registry `sync_operations` unik per `client_uuid` dan ter-scope per akun, audit bis­nis ditulis dalam transaksi yang sama dengan perubahannya, otorisasi server-side (proxy optimistik + DAL database + role-map sync) termasuk pengguna nonaktif, outbox per akun di Dexie, dan tidak ada state persisten server maupun penyimpanan file lokal di `src/`.

## 12. Addendum — Multi-kapal (tenant per kapal)

Instalasi kini melayani banyak kapal sebagai tenant terisolasi (desain lengkap: `docs/multi-kapal.md`, migrasi aditif `20261212140000_multi_kapal`). Titik penegakan: tabel `kapals` baru; `users.kapal_id` nullable (NULL = global, hanya APPROVER/ADMIN; PEMOHON/GUDANG wajib terikat, ditegakkan di handler `USER_CREATE`); `kapal_id` wajib pada `locations`/`items`/`goods_receipts`/`requests`/`stock_movements`/`stocktake_sessions` dan nullable sebagai jejak pada `notifications`/`audit_logs`/`sync_operations`; keunikan kode/nomor menjadi komposit `(kapal_id, …)` dengan `client_uuid` tetap unik global; helper cakupan tunggal di `src/lib/kapal.ts` dipakai halaman, `/api/offline-data`, ekspor CSV, dan seluruh handler sinkronisasi (validasi satu-kapal per dokumen, kapal dokumen harus dapat diakses aktor, penerima notifikasi terfilter kapal tujuan atau global, generate nomor per kapal). Kapal efektif dibaca DAL dari database per request (bukan token sesi), dan kapal nonaktif menolak pengguna terikatnya. Data lama dimigrasikan ke kapal default `KPL-UTAMA` dengan APPROVER/ADMIN lama menjadi global. Terverifikasi oleh unit test `src/lib/kapal.test.ts`, integration test isolasi multi-kapal (11/11), dan smoke runtime production (offline-data/dashboard/CSV hanya kapal sendiri; approver global lintas kapal sah).

## 13. Addendum — Alur hybrid onboard vs darat + field maritim ringan

Target produk pilot kapal nyata (`docs/alur-operasional.md`): konsumsi rutin stok onboard dipisahkan dari keputusan pengadaan darat tanpa membangun siklus PO/RFQ. Pada jalur `REQUEST_ISSUE` yang sama, status `DIAJUKAN` kini berarti *direct issue* yang hanya lolos bila audit `REQUEST_GUDANG_CHECKED` ada dalam transaksi yang sama, `perluPengadaan=false`, jumlah dikeluarkan sama persis dengan sisa diminta untuk semua item, dan stok hasil hitung ulang pasca-lock mencukupi (locking/atomisitas jalur lama tidak berubah); self-issue dicatat sebagai audit `REQUEST_ISSUED_DIRECT` dalam transaksi yang sama dengan movement, sehingga tidak ada jalur stok baru di luar ledger. `REQUEST_APPROVE` menolak approver terikat untuk permintaan `perluPengadaan=true` (hanya global), sementara approver terikat/global tetap boleh memutuskan permintaan biasa sebagai fallback kapal tanpa approver onboard; daftar persetujuan onboard menyembunyikan Perlu Pengadaan. Field maritim aditif (`items.kode_impa` tervalidasi tepat 6 digit di Zod, `items.part_number`, `requests.nama_mesin`) ikut ke pencarian, detail, snapshot offline, dan ekspor CSV, tanpa unique constraint baru. Terverifikasi unit validator + integration test hybrid pada suite yang sama.

## 14. Addendum — Model B Gudang Pusat + Katalog Bergambar (Fase 1 & 1B)

Keputusan pemilik (2026-12-13): gudang ada di **Gudang Pusat darat**; kapal mengorder dari katalog pusat. Implementasi Fase 1 + 1B (`docs/model-b.md`) mempertahankan disiplin ledger: tepat satu `kapals.is_pusat` (partial unique index di SQL migrasi + penolakan handler/UI), katalog tunggal milik pusat, dan saldo per lokasi selalu dari agregasi `stock_movements` yang **wajib berdimensi kapal** — seluruh call-site `getStock/getStockMap` dan 9 `groupBy` inline (handlers termasuk opname) kini menyertakan `kapalId` sebagai argumen wajib tanpa default, sehingga saldo pusat tidak pernah terjumlah dengan saldo kapal. Handler order ditulis ulang di atas aturan akses baru (`canAccessOrder`): pemohon hanya kapalnya, gudang pusat semua kapal operasional, approver hanya global; pengiriman wajib DISETUJUI dan memotong saldo pusat dalam transaksi yang sama (lock `requests`→`items`), penerimaan di kapal terkunci baris yang sama lalu membuat `MASUK … REQUEST_RECEIVE` deterministik pada saldo kapal, dan `USER_CREATE` menegakkan ikatan role (pemohon operasional, gudang hanya pusat, approver/admin hanya global). Snapshot offline memakai PK komposit Dexie v4 (`${kapalId}:${itemId}`) dan cache gambar `item-photos` terbatas di service worker; jalur unggah foto produk memakai ulang validasi+outbox foto surat (bucket terpisah, maks 2 MB, gagal-soft tidak menggagalkan master data). Seed Model B khusus database fresh, termasuk kurasi ±5 foto hero berlisensi bebas yang diunduh→divalidasi→diunggah ke bucket sendiri (tanpa hotlink), dengan atribusi di halaman Bantuan dari konstanta yang sama. Terverifikasi: typecheck memandu kelengkapan pemetaan caller stok, integration test distribusi 9/9 pada PostgreSQL nyata, dan gate lint/unit/build pada penutupan tahap ini.

## 15. Addendum — Fase 2 Model B: pemakaian di kapal (VESSEL_CONSUME)

Konsumsi onboard kini menjadi op tersendiri `VESSEL_CONSUME` (role-map PEMOHON dan pemeriksaan ulang role+kapal operasional di dalam handler.dispatch, agar aman dari pemanggil langsung), bukan menumpang alur order: item dikunci (`FOR UPDATE`), saldo dihitung dari agregasi yang selalu berfilter `kapalId` kapal pelaku, penolakan berjalan sebagai CONFLICT transaksional sebelum movement apa pun tertulis, lalu movement `KELUAR`/`PEMAKAIAN_KAPAL` berkolom `catatan` (mesin · keperluan · pemakai), audit `VESSEL_ITEM_CONSUMED`, dan notifikasi reorder dengan lokasi gerakan kapal ditulis dalam transaksi yang sama. Pemeriksaan role di handler (selain role-map route) menutup jalur pemanggilan langsung terhadap dispatcher. Tidak ada jalur stok baru di luar ledger — konsumsi hanya mengaggregate ledger yang sama dengan penerimaan (`REQUEST_RECEIVE`).
