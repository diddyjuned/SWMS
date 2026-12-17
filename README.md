# SWMS Kapal

Smart Warehouse Management System untuk kapal eksplorasi — aplikasi gudang kapal yang tetap bisa dipakai offline dan tersinkron otomatis saat internet tersambung kembali.

Tahap saat ini: **Model B Gudang Pusat + Fase 4 Penyesuaian Bos** (`docs/implementation-plan-penyesuaian-bos.md`): katalog tunggal Gudang Pusat (darat), kapal mengusulkan -> koordinator memfinalkan order -> gudang pusat cek -> approver kantor -> kirim -> terima di kapal; departemen Engine/Deck hanya filter tampilan; order boleh berisi barang bebas (nama+ukuran) yang dibuatkan master oleh gudang. Satu instalasi melayani **banyak kapal** terisolasi (stok & riwayat per kapal) — lihat `docs/multi-kapal.md` dan `docs/model-b.md`.

## Cara menjalankan

Prasyarat: Node.js 20.9+ dan npm. Untuk development lokal disarankan **Postgres di laptop sendiri** (lebih cepat & tanpa delay jaringan dibanding Supabase); Supabase dipakai lagi untuk production.

```bash
npm install
copy .env.example .env   # Windows; di macOS/Linux: cp .env.example .env
```

Lalu isi `.env` sesuai tabel environment berikut (jangan menyamakan secret antar-environment). Setup lokal yang sudah dipakai di laptop pengembang: user Postgres `postgres`, database `swms_kapal` (dev) dan `swms_kapal_test` (integration test), URL `postgresql://postgres:<PASSWORD>@localhost:5432/swms_kapal?schema=public` untuk `DATABASE_URL` **dan** `DIRECT_URL` — buat databasenya dulu, misalnya: `createdb -U postgres swms_kapal` dan `createdb -U postgres swms_kapal_test`. Password hanya ditulis di `.env` lokal (gitignored), tidak pernah di repo.

| Variabel | Development (lokal) | Preview/Staging | Production |
|---|---|---|---|
| `DATABASE_URL` | `postgresql://postgres:<PASSWORD>@localhost:5432/swms_kapal?schema=public` | Pooler staging | Pooler production (Session `:5432`, atau Transaction `:6543` + `?pgbouncer=true&connection_limit=1`) |
| `DIRECT_URL` | Sama dengan `DATABASE_URL` lokal | Direct/session staging | Direct/session production — khusus migrasi, jangan dipakai runtime |
| `SESSION_SECRET` | Acak lokal ≥32 karakter | Acak staging | Acak kuat production (mengganti = semua sesi invalid) |
| `NEXT_PUBLIC_SUPABASE_URL` | Kosongkan/tidak disetel → foto ke folder `uploads/` lokal | URL staging | URL production |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Kosongkan/tidak disetel (lihat baris di atas) | Publishable key staging | Publishable key production |
| `SUPABASE_SERVICE_ROLE_KEY` | Opsional, lokal saja | Opsional, server-only | Opsional, server-only — jangan pernah berprefix `NEXT_PUBLIC_` |
| `LOCAL_UPLOAD_DIR` | Opsional, default `uploads` (folder foto lokal dev) | — | — (production wajib Supabase Storage) |

> **Storage foto**: bila env Supabase di atas terisi, foto surat & foto produk otomatis kembali disimpan ke Supabase Storage seperti sebelumnya — tanpa perubahan kode. Folder `uploads/` lokal sudah masuk `.gitignore`.

Terapkan migrasi dan isi data awal (cukup sekali; seed aman dijalankan ulang), lalu generate Prisma Client dan jalankan dev server:

```bash
npx prisma migrate dev
npm run db:seed
npx prisma generate
npm run dev
```

Buka http://localhost:3000 — halaman awal berjudul **SWMS Kapal**.

> Jangan pernah commit file `.env`. File tersebut sudah masuk `.gitignore`.

## Perintah lain

```bash
npm run lint        # ESLint
npm run test:run    # Vitest (sekali jalan, tanpa watch)
npm run build       # Build production
npm run start       # Jalankan hasil build
npm run db:seed     # Isi data awal (idempotent)
```

## Struktur folder

```
src/
  app/          Halaman & route App Router (termasuk PWA: manifest.ts, sw.ts, serwist/)
  components/   Komponen UI
  lib/
    db.ts       Singleton PrismaClient
    auth/       Role, token sesi (session.ts), DAL & guard (dal.ts), logout (actions.ts)
    validators/ Skema Zod bersama (client_uuid)
    stock.ts    getStock() — stok dihitung dari ledger stock_movements
  offline/
    dexie/      Database lokal IndexedDB per akun (Dexie v2)
    sync/       Mesin outbox & sinkronisasi client (enqueue, pull, syncNow)
prisma/
  schema.prisma Skema database lengkap (users, items, requests, stock_movements, dst.)
  migrations/   Riwayat migrasi Prisma
  seed.ts       Data awal: 7 akun demo, 6 rak Gudang Pusat, 83 item kebutuhan kapal + stok awal
```

## Database & data awal

Tabel: `users`, `items`, `locations`, `goods_receipts`, `goods_receipt_items`, `requests`, `request_items`, `approvals`, `stock_movements`, `notifications`, `audit_logs`, `sync_log`. Stok tidak disimpan sebagai angka — selalu dihitung dari ledger `stock_movements` lewat `getStock(itemId)` di `src/lib/stock.ts` (SUM MASUK − SUM KELUAR + SUM PENYESUAIAN).

Jika Direct Connection Supabase tidak terjangkau dari jaringan Anda (umumnya karena direct connection hanya IPv6), gunakan **Session pooler** connection string dari dashboard Supabase untuk `DATABASE_URL` (host berakhiran `.pooler.supabase.com`, user `postgres.<PROJECT_REF>`, port 5432).

### Akun awal (kata sandi semua akun: `swmskapal1`)

> Kata sandi awal seed — wajib diganti dengan akun asli sebelum production (lihat `docs/deployment.md` §5).

| Username    | Nama          | Role     | Kapal |
|-------------|---------------|----------|-------|
| `gudang`    | Joko Prasetyo | GUDANG   | GDG-PUSAT (Gudang Pusat, darat) |
| `approver`  | Rina Wijaya   | APPROVER | Global (kantor darat) |
| `admin`     | Sari Dewi     | ADMIN    | Global |
| `kapal-a`   | Koordinator Kapal A | PEMOHON (koordinator) | KPL-A (Kapal A) |
| `pemohon1`  | Andi Pratama  | PEMOHON (kru, ENGINE)  | KPL-A |
| `kapal-b`   | Koordinator Kapal B | PEMOHON (koordinator)  | KPL-B (Kapal B) |
| `pemohon3`  | Citra Lestari | PEMOHON (kru, DECK) | KPL-B |

### Lokasi & item awal

Seed membuat **83 item** katalog di **Gudang Pusat** (stok awal lewat `stock_movements` tipe MASUK pada saldo pusat; kode selalu otomatis `BRG-0001`…), antara lain: Flow Control 1/2″/3/8″/1/4″, Counter Balance 1/2″/3/8″/1/4″, Ball Valve 1/4″–3/4″, check valve, regulator & solenoid pneumatik, quick coupling, selang PU/hidrolik, globe/gate/non-return valve, pressure gauge, fitting (elbow/tee/nipple/klem), filter bahan bakar/oli/udara, impeller, v-belt, busi, injector nozzle, thermostat, bearing 6204/6205, mechanical seal, seal-kit hidrolik, o-ring & gasket set, gemuk lithium, oli 15W-40, sekering/MCB/relay/lampu LED/kabel ties/isolasi, tali mooring, shackle, wire rope, cat primer/topcoat, elektroda & mata gerinda, serta helm/sarung tangan/kacamata pelindung/rompi pelampung, ditambah stores kecil Fase 4 (baut set M6–M12 berbagai panjang, mur, ring plat/per, kunci pas/ring/L/obeng set, tang, palu, piston & ring piston, mata bor set/10 mm). Seed juga membuat riwayat demo: Kapal A punya 1 order SELESAI (saldo kapalnya terisi dari penerimaan) + 1 pencatatan pemakaian + 1 order Dalam Pengiriman, Kapal B punya 1 order SELESAI + 1 order DIAJUKAN — bukti isolasi stok antar kapal terlihat dari saldo yang berbeda untuk barang yang sama. Lima item hero mendapat foto produk terkurasi dari sumber berlisensi bebas (diunggah seed ke bucket `item-photos`); sisanya menampilkan placeholder. Daftar lengkap beserta spesifikasi, stok minimum, dan stok awal ada di `prisma/seed.ts`.

Keenam lokasi: `RAK-A01` Hidrolik & Pneumatik, `RAK-A02` Valve & Fitting, `RAK-B01` Filter & Mesin, `RAK-B02` Seal, Gasket & Pelumas, `RAK-C01` Listrik & Instrument, `RAK-C02` Dek, Umum & Keselamatan.

## Autentikasi & peran

- Login di `/login` (username + kata sandi, diverifikasi bcrypt). Sesi berupa cookie `swms_session` bertanda tangan HMAC (`SESSION_SECRET`), `httpOnly`, `sameSite=lax`, `Secure` di production, kedaluwarsa 7 hari.
- `src/proxy.ts` melakukan cek optimistik dari cookie: belum masuk → `/login`; role token tidak sesuai → beranda role sendiri (`?akses=ditolak`). Pengecekan aman ke database (termasuk akun nonaktif) dilakukan di DAL `src/lib/auth/dal.ts` (`getCurrentUser`/`requireRole`) pada halaman dan server action.
- Beranda per role: `/pemohon`, `/gudang`, `/approver`, `/admin`. Menu navigasi di header hanya menampilkan menu milik role yang sedang login.
- Admin mengelola pengguna di `/admin/pengguna`: tambah pengguna (nama, username, kata sandi, role, kapal, departemen filter, dan centang **Koordinator** untuk PEMOHON penanggung jawab kapal) dan nonaktifkan/aktifkan pengguna. Admin tidak dapat menonaktifkan akunnya sendiri; perubahan tercatat di `audit_logs`.
- Setiap pengguna dapat mengganti kata sandinya sendiri di `/akun/ganti-sandi` (**online-only** via Server Action — sandi tidak pernah masuk antrean offline/Dexie).

## Multi-kapal

Satu instalasi melayani banyak kapal; katalog & rak fisik hanya di Gudang Pusat, sedangkan saldo stok, order, dan riwayat tiap kapal terisolasi.

- `PEMOHON` terikat satu kapal operasional, `GUDANG` hanya Gudang Pusat, `APPROVER`/`ADMIN` hanya **global** (`Semua Kapal`, kantor darat) — ditegakkan `USER_CREATE` di server. Kapal efektif selalu dibaca dari database per request (bukan token). Pengguna kapal yang nonaktif tidak dapat login.
- Data operasional berdimensi kapal: rak (hanya milik Gudang Pusat), surat masuk pusat, permintaan/usulan, `stock_movements`, dan sesi opname. Katalog `items` adalah milik tunggal Gudang Pusat (kode `BRG-` otomatis darinya); nomor order `REQ-` unik per kapal pemesan.
- Penegakan di server: halaman & `/api/offline-data` menyaring per kapal pengguna; `POST /api/sync` menolak dokumen yang mencampur barang antar kapal, menolak akses dokumen kapal lain, dan hanya mengirim notifikasi ke petugas kapal yang sama (+ global). Detail: `docs/multi-kapal.md`.
- Admin global mengelola kapal di **Admin → Kapal** (tambah kapal; aktif/nonaktifkan). Setelah kapal dibuat, buat akun kapalnya di Admin → Pengguna dengan memilih kapal tersebut.

## Master barang & lokasi (ADMIN dan GUDANG)

- Daftar barang di `/barang`: pencarian cepat berdasarkan potongan nama/kode/spesifikasi (`?q=`) dan filter lokasi rak (`?lokasi=<id>`). Setiap barang menampilkan lokasi rak, stok saat ini (dihitung dari `stock_movements`), stok minimum, dan badge merah **“Di bawah stok minimum”** bila stok < minimum.
- CRUD barang di `/barang/tambah` dan `/barang/[id]/edit`: halaman tambah kini **Cek & Tambah Barang Baru** — cari dulu di katalog (termasuk yang nonaktif, dengan jalan “Pakai untuk Barang Masuk” / aktifkan kembali), baru buat bila benar-benar baru. Duplikat persis (nama+ukuran+satuan ternormalisasi) ditolak server. Kode selalu otomatis `BRG-0001`, … dan tidak dapat diubah; satuan memakai pilihan baku dan terkunci setelah barang bermutasi. Field lain: nama, ukuran/spesifikasi, kategori, **kode IMPA** (6 digit, opsional), **maker part number** (opsional), stok minimum, rak Gudang Pusat.
- Detail barang di `/barang/[id]`: stok saat ini, rak, dan riwayat mutasi dari tabel `stock_movements` (terbaru dulu). Barang yang sudah pernah bermutasi tidak dapat dihapus (ledger harus utuh) — gunakan **Nonaktifkan**; hapus hanya bisa untuk barang tanpa riwayat.
- Rak Gudang Pusat/bin dikelola di `/lokasi` (tambah, ubah, hapus; yang masih dipakai barang tidak dapat dihapus). Rak hanya milik Gudang Pusat — stok kapal tidak berdimensi rak.
- Semua perubahan master data tercatat di `audit_logs`. Role PEMOHON/APPROVER tidak dapat membuka halaman barang/lokasi.

## Barang masuk (GUDANG)

- Input barang masuk di `/barang-masuk/tambah` mengikuti surat pengantar: nomor surat, tanggal, pengirim, daftar item (dapat menambah baris; item yang sama dipilih dua kali akan dijumlahkan), jumlah, catatan, dan **foto surat opsional** (JPG/PNG/WebP maks. 5 MB, tersimpan di `public/uploads/goods-receipts/` saat pengembangan — pindahkan ke object storage untuk production).
- Nomor surat kosong akan dibuat otomatis berpola `BM-<tahun>-XXXX`. Setiap submit membawa `client_uuid`; pengiriman ulang dengan `client_uuid` sama bersifat idempotent (tidak membuat stok ganda).
- Penyimpanan bersifat atomik: `goods_receipt` + `goods_receipt_items` + `stock_movements` tipe **MASUK** (dan `audit_logs`) dibuat dalam satu transaksi database. Bila satu item gagal, seluruhnya dibatalkan.
- Riwayat di `/barang-masuk`, detail per surat di `/barang-masuk/[id]` (termasuk foto dan stok sekarang tiap item). Mutasi juga langsung terlihat di detail barang (`/barang/[id]`, referensi `GOODS_RECEIPT`).

## Permintaan & approval

Alur aktif **Model B + Fase 4 + Fase 5 Pengadaan** (detail: `docs/model-b.md`, `docs/implementation-plan-penyesuaian-bos.md`): kru kapal membuat **usulan internal** → **koordinator** memfinalkan menjadi order resmi `DIAJUKAN` → Gudang Pusat **cek stok** (termasuk menautkan baris bebas ke katalog) → **approver kantor (global)** menyetujui/menolak → Gudang Pusat **kirim** → koordinator **konfirmasi terima** (`SELESAI`, stok kapal bertambah). Order boleh berisi baris katalog dan baris bebas (nama+ukuran+satuan); baris bebas dibuatkan master oleh gudang saat cek. Departemen Engine/Deck hanya filter tampilan katalog. Bila stok pusat kurang, order bertanda Perlu Pengadaan berjalan lewat **3 tahap pengadaan di gudang darat** — Pengajuan (otomatis saat cek) → Purchasing (otomatis saat disetujui kantor / manual GUDANG pusat / APPROVER global) → Pengiriman ke Gudang (manual) → Tersedia di Gudang (otomatis dari Barang Masuk supplier) — lengkap dengan nomor PO/catatan dan terlihat read-only dari kapal.

- **PEMOHON kru** (`/usulan`, `/usulan/tambah`): memilih dari katalog (filter cari/kategori/departemen client-side, juga offline dari Dexie) dan/atau menambah baris bebas, lalu **Kirim Usulan ke Koordinator**. Kru tidak dapat membuat order resmi langsung, mengonfirmasi terima, transfer, atau membuat sesi opname kapal (server menolak; UI menyembunyikan CTA-nya).
- **Koordinator kapal** (`users.is_koordinator`): melihat antrean usulan kru kapal yang sama dengan stok kapal per baris, dapat mengubah jumlah/menolak dengan catatan, lalu **Jadikan Order Resmi** (`/permintaan/tambah` juga tersedia untuk order langsung). Hanya koordinator yang dapat mengonfirmasi penerimaan, membuat sesi+posting opname kapal, transfer/retur, dan mencatat stok awal kapal.
- **GUDANG** (`/permintaan-gudang`, `/permintaan-gudang/[id]`): petugas Gudang Pusat melihat order dari semua kapal dengan stok pusat **dan stok kapal pemesan** (badge “Kurang N” thd pusat bila kurang). Baris bebas ditautkan ke barang yang ada (bila item yang sama sudah ada di order, jumlah digabung + audit `REQUEST_ITEM_MERGED`) atau dibuatkan master baru saat cek; cek wajib menautkan semua baris bebas, dapat mengisi estimasi tersedia untuk Perlu Pengadaan. Order yang sudah dicek otomatis memberi notifikasi ke approver kantor.
- **APPROVER** (`/persetujuan`, `/persetujuan/[id]`): hanya approver **global kantor** yang dapat memutuskan (terikat kapal ditolak server; wajib sudah dicek gudang, wajib catatan). Layar keputusan menampilkan stok pusat dan stok kapal pemesan.
- Setiap perubahan penting (usulan dibuat/ditarik/difinalkan/ditolak, order dibuat/dicek/disetujui/dikirim/diterima, baris bebas terhubung/tergabung) dicatat di `audit_logs` dalam transaksi yang sama.
- **Notifikasi in-app** (`/notifikasi`, badge di header): usulan baru → koordinator kapal; finalisasi/penolakan → pengusul; order baru → GUDANG pusat; hasil cek → approver global + pemohon; keputusan → pemohon + GUDANG pusat. Pengguna dapat menandai satu/semua notifikasi sebagai dibaca. **Ambang stok (Fase 5)**: stok Gudang Pusat turun melintasi ≤1 (digabung notif `stokMinimum`, ke GUDANG+APPROVER+ADMIN) dan stok kapal naik melintasi ≥4 (anti-menumpuk, ke koordinator kapal+GUDANG pusat); dashboard menampilkan kartu “Pusat Kritis ≤1” / “Stok Kapal Berlebih ≥4”, katalog menampilkan badge stok kapal ≥4.

- **Catat Pemakaian di Kapal (PEMOHON, `/stok-kapal`)**: pada halaman **Stok Kapal Saya**, tiap item bersaldo dapat dicatat pemakaiannya lewat dialog "Catat Pemakaian" (jumlah, mesin/aset tujuan opsional, dipakai oleh, keperluan). Operasi `VESSEL_CONSUME` berjalan offline dari antrean lokal, divalidasi server dalam satu transaksi (lock item, stok kapal tidak boleh negatif), tercatat sebagai movement `KELUAR`/`PEMAKAIAN_KAPAL` berkolom `catatan` pada saldo kapal tersebut dan audit `VESSEL_ITEM_CONSUMED` — tanpa approval kantor. Bila pemakaian membuat saldo kapal melewati stok minimum, notifikasi reorder terkirim ke petugas lokasi gerakan, Gudang Pusat, dan ADMIN global dengan konteks kode kapal.

## Barang keluar & konfirmasi

- **Keluarkan Barang (GUDANG)**: pada detail permintaan berstatus `DISETUJUI` di `/permintaan-gudang/[id]`, gudang mengisi jumlah per item (boleh sebagian / 0 untuk item tertentu). Sistem memvalidasi dalam satu transaksi (baris permintaan & item dikunci): jumlah dikeluarkan tidak boleh melebihi sisa yang disetujui (`jumlah_diminta − jumlah_dikeluarkan`) dan tidak boleh melebihi stok tersedia. Bila valid, dibuat `stock_movements` tipe **KELUAR**, `jumlah_dikeluarkan` bertambah, status menjadi `DIKELUARKAN`, tercatat di `audit_logs`, dan pemohon mendapat notifikasi. Stok tidak dapat menjadi negatif; pesan error menyebut item dan alasannya (melebihi stok / melebihi yang disetujui).
- **Pengiriman ke Kapal (GUDANG pusat)**: pada order berstatus `DISETUJUI` di `/permintaan-gudang/[id]`, gudang mengisi jumlah dikirim per item (boleh sebagian / 0), nomor surat pengantar dan catatan pengiriman opsional, lalu **Kirim ke Kapal**. Server memvalidasi dalam satu transaksi dengan lock: jumlah tidak boleh melebihi sisa disetujui maupun **stok Gudang Pusat**; movement `KELUAR` dicatat pada saldo pusat, status menjadi `DIKELUARKAN` ("Dalam Pengiriman"), field pengiriman terisi, dan seluruh akun PEMOHON kapal pemesan mendapat notifikasi. Saat kapal mengonfirmasi terima (`SELESAI`), sistem otomatis membuat movement `MASUK` sebesar yang dikirim pada saldo kapal tersebut — stok kapal bertambah tanpa input manual.
- **Konfirmasi terima (PEMOHON)**: tombol **Konfirmasi Terima** muncul pada detail permintaan berstatus `DIKELUARKAN`; setelah dikonfirmasi status menjadi `SELESAI` (tercatat di audit + timeline, gudang diberi notifikasi).
- **Barang Keluar Darurat (GUDANG, `/barang-keluar-darurat`)**: form singkat berisi barang, jumlah, alasan (wajib), dan siapa yang memakai. Stok langsung terpotong dalam transaksi yang sama (validasi stok berlaku), tercatat sebagai permintaan `is_emergency` berstatus `SELESAI` dengan movement `KELUAR` bereferensi `EMERGENCY`.
- **Perlu Ditinjau (APPROVER & ADMIN, `/perlu-ditinjau`)**: semua catatan darurat tampil di sini (terbaru dulu) lengkap dengan alasan & pemakai; approver/admin menandainya **Sudah Ditinjau** (tersimpan peninjau + waktu, tercatat di audit, pencatat darurat diberi notifikasi).

## Dashboard, pelacakan, notifikasi stok & ekspor

- **Dashboard** (`/dashboard`, semua role): total jenis barang aktif, jumlah barang di bawah stok minimum, permintaan menunggu approval (`DIAJUKAN`), permintaan menunggu dikeluarkan (`DISETUJUI`), daftar barang di bawah minimum, dan 10 mutasi terbaru. Semua stok dihitung dari ledger `stock_movements` (`getStockMap`), sehingga konsisten dengan detail barang dan CSV.
- **Pelacakan** (`/pelacakan`, semua role): cari berdasarkan nomor permintaan (`REQ-…`), nomor surat masuk, atau nama/kode/spesifikasi barang. Hasil menampilkan timeline lengkap dokumen (siapa, kapan, status — dari `audit_logs`), tabel item, serta untuk barang: lokasi rak, stok saat ini, dan mutasi terbaru. PEMOHON hanya dapat melacak permintaannya sendiri.
- **Notifikasi stok minimum (reorder point)**: ketika stok **jatuh melewati** stok minimum akibat pengeluaran (barang keluar permintaan maupun darurat), sistem otomatis membuat notifikasi untuk semua GUDANG & ADMIN aktif dalam transaksi yang sama — hanya pada perpindahan ≥ minimum → < minimum, bukan setiap mutasi saat sudah di bawah. Notifikasi tampil di `/notifikasi` dan pada ikon lonceng header (dengan badge jumlah belum dibaca).
- **Ekspor CSV**: tombol di Dashboard (semua mutasi) dan di detail barang (mutasi satu barang) mengunduh `/api/ekspor-mutasi` (hanya ADMIN/GUDANG) berisi waktu, kapal, kode/nama barang, kode IMPA, maker part number, tipe, jumlah ledger, satuan, referensi & nomor dokumen, user, dan `client_uuid` (maks. 5000 baris terbaru).

## Offline-first, PWA & sinkronisasi

Arsitektur: client menyimpan data & antrean di IndexedDB (Dexie, **database terpisah per akun** `swms-kapal-<userId>` — tidak ada password/session di IndexedDB), server hanya menerima operasi lewat `POST /api/sync` (stateless, cocok Serverless Functions + Supabase pooler), dan `stock_movements` tetap satu-satunya sumber kebenaran stok (stok lokal hanyalah snapshot terakhir tersinkronisasi).

- **PWA (Serwist Turbopack)**: manifest + ikon 192/512 (dapat di-install), precache shell & halaman `/~offline`, `NetworkFirst` untuk halaman yang pernah dibuka, tetapi **`/api/*` dan `/login` selalu `NetworkOnly`** (tidak meng-cache API privat/sesi). Service worker baru aktif penuh di production build (`npm run build` + `npm start`), bukan di `next dev`.
- **Data lokal Dexie** (versi 4, dengan migrasi dari skema stub v1): katalog Gudang Pusat (termasuk `fotoUrl`), lokasi rak pusat, snapshot saldo per lokasi (PK komposit `${kapalId}:${itemId}` — saldo kapal pemohon dan referensi saldo pusat tersimpan sekaligus), order pengguna, outbox, dan status sinkronisasi. Panel stok lokal menyaring berdasarkan lokasi saldo pengguna aktif. Ditarik dari `GET /api/offline-data` (terfilter role **dan kapal** di server) setiap sinkronisasi berhasil.
- **Outbox**: semua mutasi client (barang masuk, permintaan, cek gudang, approval, pengeluaran, konfirmasi, darurat, tinjau darurat, tanda dibaca notifikasi, CRUD barang/lokasi, dan CRUD pengguna admin) selalu disimpan dulu ke outbox (`client_uuid`, `operation_type`, `payload`, `dependency_id`, `schema_version`, `attempt_count`, `error_message`, status PENDING/SYNCING/SYNCED/FAILED/CONFLICT), lalu dikirim berurutan per batch maks. 10. Operasi di belakang dependensi yang gagal ditandai CONFLICT tanpa dikirim; konflik bisnis tidak di-retry otomatis; kegagalan koneksi di-retry dengan exponential backoff + jitter; sesi berakhir menghentikan sinkronisasi tanpa menghilangkan antrean; antrean tidak pernah berpindah antar akun.
- **Server sync** (`POST /api/sync`): sesi diverifikasi dari cookie (identitas dari client tidak dipercaya), payload divalidasi Zod per tipe operasi, role per operasi diverifikasi, dependensi `request_client_uuid` di-resolve dari registry/hasil batch sebelumnya. Hasil per operasi: `SUCCESS` / `CONFLICT` / `FAILED` / `AUTH_REQUIRED` (401). Tiap operasi diproses atomik dalam transaksinya sendiri (registry `sync_operations` + bisnis + audit + notifikasi), timeout transaksi dinaikkan untuk latensi pooler.
- **Idempotency**: tabel `sync_operations` (`client_uuid` unik + hash payload). Kirim ulang payload identik → hasil sebelumnya; UUID sama dengan payload berbeda → CONFLICT; dua request bersamaan aman karena unique constraint + penanganan race. `sync_log` tetap hanya log aktivitas sinkronisasi (upsert per `client_uuid`), bukan mekanisme idempotency.
- **Stok & konkurensi**: pengeluaran/darurat mengunci baris permintaan & item (`SELECT … FOR UPDATE`), menghitung stok ledger server di dalam transaksi yang sama dengan insert `stock_movements`, dan menolak stok negatif dengan pesan jelas (CONFLICT). Transaksi offline yang belum diterima server berstatus antrean lokal, tidak mengurangi stok resmi.
- **Pemicu sinkronisasi**: saat aplikasi dibuka (pull lalu sync), event `online`, tab kembali terlihat/focus, tombol **Sinkron Sekarang** (bar status & halaman `/sinkronisasi`), dan Background Sync sebagai progressive enhancement. Bar status di header menampilkan Online/Offline, jumlah antrean/gagal/konflik, waktu sinkronisasi terakhir, dan tombol Sinkron Sekarang; halaman `/sinkronisasi` merinci status tiap operasi + penyebab gagal dan tombol Coba Lagi untuk FAILED.
- **Foto surat**: disimpan sebagai Blob di outbox saat offline, lalu diunggah ke **Supabase Storage** bucket `goods-receipts` oleh server sync (data URL → object storage; jalankan `scripts/setup-storage.sql` sekali di proyek Supabase). Tidak ada file permanen di filesystem server.
- **Koneksi database**: runtime memakai `DATABASE_URL` (pooler, untuk Prisma Client/serverless), migrasi memakai `DIRECT_URL` (`directUrl` Prisma). Untuk production gunakan `prisma migrate deploy`.

Pengujian offline manual: buka aplikasi di production build, login, biarkan sinkronisasi awal selesai, lalu aktifkan mode Offline di DevTools (atau hentikan `npm start`) → Dashboard tetap terbuka dari cache dan panel “Stok Terakhir Tersinkronisasi” menampilkan data Dexie. Buat permintaan saat offline → bar status menunjukkan 1 antrean; aktifkan kembali koneksi / tekan **Sinkron Sekarang** → antrean terkirim otomatis dan permintaan muncul di daftar server.

## Pengujian (Tahap 9)

```bash
npm run lint
npm run test:run        # unit test (integration suite dilewati bila TEST_DATABASE_URL kosong)
npx tsc --noEmit
npm run build
```

Integration test memakai PostgreSQL nyata pada schema terpisah `swms_test` (migrasi pengujian tidak menyentuh data `public`):

```powershell
'CREATE SCHEMA IF NOT EXISTS swms_test;' | npx prisma db execute --stdin --schema prisma/schema.prisma
$env:DATABASE_URL = "<url-pooler>?schema=swms_test"; $env:DIRECT_URL = $env:DATABASE_URL
npx prisma migrate deploy
$env:TEST_DATABASE_URL = $env:DATABASE_URL
npm run test:run -- src/lib/sync/sync.integration.test.ts
```

Hasil rinci, temuan keamanan, dan pengukuran performa ada di `docs/qa-report.md`; daftar periksa manual 40 skenario ada di `docs/skenario-blackbox.md`. Audit arsitektur: `docs/architecture-audit.md`. Opname: `docs/stock-opname.md`. Design system: `docs/design-system.md`.

## Deployment, backup & troubleshooting

Ringkasan; prosedur lengkap ada di `docs/deployment.md`, tutorial langkah demi langkah GitHub → Vercel + Supabase + subdomain sendiri di `docs/tutorial-deploy-vercel-supabase.md`, skrip presentasi 5 menit di `docs/skrip-demo.md`, hasil QA di `docs/qa-report.md`, audit di `docs/architecture-audit.md`, design system di `docs/design-system.md`, dan opname di `docs/stock-opname.md`.

- **Target production**: Next.js di Vercel (`vercel.json`: region `syd1`, fungsi sync/ekspor maks. 60 detik) + Supabase PostgreSQL (pooler) + Supabase Storage. Backend stateless; file tidak disimpan di filesystem server.
- **Urutan deploy aman**: (1) CI hijau (`.github/workflows/ci.yml`: lint → typecheck → unit → integration PostgreSQL service → build), (2) `npx prisma migrate deploy` dengan `DIRECT_URL` production, (3) deploy aplikasi, (4) smoke test (`GET /api/health`, login tiap role, PWA/offline, foto, CSV). Jangan memakai `prisma migrate dev` di production.
- **Akun asli**: seed awal hanya untuk bootstrap pengembangan. Di production, buat kapal lewat Admin → Kapal lalu akun asli per orang lewat Admin → Pengguna sesuai aturan Model B (PEMOHON kapal operasional — centang Koordinator untuk penanggung jawab kapal, GUDANG hanya Gudang Pusat, APPROVER/ADMIN global), verifikasi login, lalu nonaktifkan semua akun awal; pengguna dapat mengganti sandinya sendiri di `/akun/ganti-sandi`. Lihat `docs/multi-kapal.md` dan `docs/model-b.md`.
- **Backup**: Supabase Free tidak menyediakan backup otomatis — jadwalkan `pg_dump` berkala ke luar repo dan salin objek bucket `goods-receipts`; prosedur restore + rollback aplikasi (Vercel instant rollback) dan database (restore/migrasi maju) didokumentasikan di `docs/deployment.md`. Prosedur restore logis aplikasi telah diverifikasi ke schema uji (hitungan per tabel cocok); dump fisik production oleh pemilik tetap wajib sebelum dinyatakan siap operasional.
- **Biaya**: Free Tier cukup longgar untuk 5 pengguna (Vercel Hobby & Supabase Free, diverifikasi 2026-12-12 di `docs/deployment.md`), tetapi **tidak dijamin selalu Rp0** — Supabase Free dapat ter-pause setelah ±1 minggu inaktif dan tanpa backup; pantau kuota dan pertimbangkan upgrade bila mendekati batas.
- **Troubleshooting cepat**: operasi CONFLICT → halaman **Sinkronisasi** memuat penyebabnya (konflik tidak di-retry otomatis); sesi berakhir → antrean tetap aman, login kembali dengan akun yang sama; PWA terasa lama → tutup semua tab aplikasi; foto gagal → periksa bucket `goods-receipts` & env storage server.

## Catatan stack

- Next.js 16 memakai Turbopack secara default, jadi Serwist diintegrasikan lewat `@serwist/turbopack` (route handler di `src/app/serwist/[path]/route.ts`, service worker di `src/app/sw.ts`).
- Prisma dipin ke 6.19.x agar `datasource url = env("DATABASE_URL")` tetap dipakai untuk Supabase.
