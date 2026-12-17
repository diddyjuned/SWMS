# Tutorial Lengkap Deploy SWMS Kapal: GitHub → Vercel + Supabase + Subdomain Sendiri

Panduan langkah demi langkah untuk men-deploy **SWMS Kapal** dari repository GitHub ke **Vercel** (Serverless) dan **Supabase** (PostgreSQL + Storage) menggunakan **paket gratis (Rp 0, tanpa kartu kredit dan tanpa deposit)**, lengkap dengan pemasangan **subdomain sendiri**.

> Untuk referensi kebijakan environment, backup/restore, rollback, dan batasan Free Tier, lihat juga [docs/deployment.md](deployment.md).

---

## Prasyarat

Siapkan akun gratis berikut (cukup login dengan GitHub / email, tanpa kartu kredit):

1. **GitHub** — tempat menyimpan source code repository.
2. **Supabase** ([supabase.com](https://supabase.com)) — database PostgreSQL + penyimpanan foto (`goods-receipts` & `item-photos`).
3. **Vercel** ([vercel.com](https://vercel.com)) — hosting aplikasi Next.js + HTTPS otomatis + auto-deploy dari GitHub.
4. **Domain / Subdomain sendiri** *(opsional)* — dari registrar atau penyedia DNS mana saja (Cloudflare, Niagahoster, Namecheap, Rumahweb, dll.).
5. **Node.js 20.9+ (disarankan Node 24 LTS)** di laptop Anda — hanya dipakai sekali saat menjalankan migrasi database awal (`prisma migrate deploy`) dan membuat hash password admin.

---

## Tahap 1 — Pastikan Repository Sudah di GitHub

Pastikan seluruh perubahan sudah di-commit dan di-push ke GitHub, serta file `.env` lokal **tidak** ikut masuk ke repository (`.env` sudah terdaftar di `.gitignore`).

```bash
git status
git push origin main
```

---

## Tahap 2 — Setup Project Supabase (Database & Storage)

### 2.1 Buat Project Baru
1. Login ke [supabase.com/dashboard](https://supabase.com/dashboard) → klik **New Project**.
2. Isi nama project (misal `swms-kapal-prod`) dan **Database Password** yang kuat (simpan baik-baik di password manager).
3. Pilih **Region**:
   - Disarankan **Southeast Asia (Singapore)** (`ap-southeast-1`) atau **Oceania (Sydney)** (`ap-southeast-2`).
   - Catatan: konfigurasi bawaan [vercel.json](../vercel.json) memakai `"regions": ["syd1"]` (Sydney). Jika Anda memilih region Supabase **Singapore**, ubah `"regions": ["syd1"]` di `vercel.json` menjadi `["sin1"]` agar koneksi antara Vercel dan Supabase tetap satu wilayah dan cepat.
4. Tunggu ±1–2 menit hingga project selesai disiapkan.

### 2.2 Buat Bucket Storage Foto
SWMS Kapal menyimpan foto surat jalan (`goods-receipts`) dan foto katalog barang (`item-photos`) di Supabase Storage.

1. Di Dashboard Supabase, buka menu **SQL Editor** → **New query**.
2. Salin seluruh isi file [scripts/setup-storage.sql](../scripts/setup-storage.sql) dan tempel ke SQL Editor, lalu klik **Run**.
3. Pastikan muncul pesan sukses. Anda bisa memverifikasinya di menu **Storage** — akan terlihat dua bucket publik: `goods-receipts` dan `item-photos`.

### 2.3 Ambil Connection String Database
1. Di Dashboard Supabase, klik tombol **Connect** di bagian atas (atau masuk ke **Project Settings → Database**).
2. Ambil dua jenis URL berikut (ganti `[YOUR-PASSWORD]` dengan password database yang Anda buat di langkah 2.1):

   - **`DATABASE_URL` (untuk runtime aplikasi serverless di Vercel)**:
     Pilih tab **Connection pooling → Transaction pooler** (port **`6543`**), lalu tambahkan parameter `?pgbouncer=true&connection_limit=1` di belakangnya:
     ```text
     postgresql://postgres.<PROJECT_REF>:<PASSWORD>@aws-0-<REGION>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
     ```
     *(Alternatif: pakai **Session pooler** port `5432` jika tidak memakai pgbouncer, namun Transaction pooler + `connection_limit=1` lebih aman untuk batas koneksi serverless.)*

   - **`DIRECT_URL` (khusus migrasi skema Prisma)**:
     Pilih **Direct connection** (port `5432`):
     ```text
     postgresql://postgres:<PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres
     ```
     > **Catatan jaringan IPv4**: Direct connection Supabase menggunakan IPv6. Jika internet laptop Anda hanya IPv4 dan perintah `prisma migrate` gagal terhubung ke `db.<PROJECT_REF>.supabase.co`, gunakan URL **Session pooler** (port **`5432`**, host `*.pooler.supabase.com`) sebagai `DIRECT_URL` sementara dari laptop.

### 2.4 Ambil URL & API Keys Supabase
Buka **Project Settings → API** (atau **API Keys**):
- **`NEXT_PUBLIC_SUPABASE_URL`**: Project URL (`https://<PROJECT_REF>.supabase.co`).
- **`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`**: Publishable key (`sb_publishable_...` atau `anon` public key).
- **`SUPABASE_SERVICE_ROLE_KEY`**: Secret / `service_role` key *(server-only; sangat disarankan diisi agar upload foto dari server berjalan andal, dan **jangan pernah** diberi awalan `NEXT_PUBLIC_`)*.

---

## Tahap 3 — Migrasi Database & Data Awal

Jalankan migrasi skema dari laptop Anda **sebelum** membuka aplikasi di Vercel. Jangan pernah memakai `prisma migrate dev` di database production — selalu gunakan `prisma migrate deploy`.

### 3.1 Jalankan Migrasi Prisma

**PowerShell (Windows):**
```powershell
npm install
$env:DATABASE_URL="<ISI_DATABASE_URL_POOLER>"
$env:DIRECT_URL="<ISI_DIRECT_URL>"
npx prisma migrate deploy
```

**Bash (macOS/Linux):**
```bash
npm install
export DATABASE_URL="<ISI_DATABASE_URL_POOLER>"
export DIRECT_URL="<ISI_DIRECT_URL>"
npx prisma migrate deploy
```

### 3.2 Isi Data Awal (Pilih Salah Satu Opsi)

Sesuai arsitektur **Model B Gudang Pusat**, database wajib memiliki **tepat satu** tenant pusat berkode `GDG-PUSAT` (`is_pusat = true`) dan minimal satu akun **`ADMIN`** global untuk login pertama kali.

#### Opsi A — Database Production Bersih (Tanpa Data Demo, Disarankan)
1. Buat hash bcrypt untuk password admin pertama Anda di terminal lokal:
   ```bash
   node -e "const bcrypt = require('bcrypt'); bcrypt.hash('GantiPasswordKuatAnda!', 10).then(console.log);"
   ```
2. Salin hasil hash (diawali `$2b$10$...`), lalu jalankan SQL berikut di **Supabase → SQL Editor**:
   ```sql
   INSERT INTO kapals (id, kode, nama, is_pusat, aktif, created_at, updated_at)
   VALUES (
     gen_random_uuid(),
     'GDG-PUSAT',
     'Gudang Pusat (Darat)',
     true,
     true,
     now(),
     now()
   )
   ON CONFLICT (kode) DO NOTHING;

   INSERT INTO users (id, nama, username, password_hash, role, kapal_id, departemen, is_koordinator, aktif, created_at, updated_at)
   VALUES (
     gen_random_uuid(),
     'Administrator Utama',
     'admin-utama',
     '<TEMPEL_HASH_BCRYPT_DI_SINI>',
     'ADMIN'::"Role",
     NULL,
     NULL,
     false,
     true,
     now(),
     now()
   );
   ```

#### Opsi B — Bootstrap Cepat dengan Data Demo (`db:seed`)
Jika Anda ingin langsung mencoba aplikasi dengan 83 item contoh, 6 rak, dan 2 kapal contoh:
```bash
npm run db:seed
```
> **Wajib setelah login (untuk pemakaian nyata)**: buat akun asli lewat **Admin → Pengguna**, lalu **nonaktifkan seluruh 7 akun demo** (`gudang`, `approver`, `admin`, `kapal-a`, `pemohon1`, `kapal-b`, `pemohon3`) yang memakai password default `swmskapal1`.

---

## Tahap 4 — Deploy ke Vercel dari GitHub

### 4.1 Generate `SESSION_SECRET`
Buat string acak minimal 32 karakter di terminal:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Simpan hasilnya untuk dimasukkan ke Environment Variables Vercel.

### 4.2 Import Project di Vercel
1. Login ke [vercel.com](https://vercel.com) menggunakan akun **GitHub** Anda.
2. Klik **Add New… → Project** → pilih repository **SWMS** → klik **Import**.
3. Pastikan **Framework Preset** terdeteksi sebagai **Next.js**.
4. Buka bagian **Build and Output Settings**, aktifkan override **Build Command**, dan isi:
   ```bash
   npx prisma generate && npm run build
   ```
   *(Penting: script `"build"` di [package.json](../package.json) hanya menjalankan `next build`, sehingga `npx prisma generate` perlu dijalankan sebelumnya agar `@prisma/client` terbentuk saat build di server Vercel.)*

### 4.3 Isi Environment Variables
Masih di halaman setup project Vercel, buka **Environment Variables** dan tambahkan variabel berikut untuk environment **Production** (centang Production; jika nanti membuat Preview branch, arahkan ke database Supabase staging terpisah):

| Name | Value |
|---|---|
| `DATABASE_URL` | URL pooler Supabase dari Tahap 2.3 |
| `DIRECT_URL` | URL direct/session Supabase dari Tahap 2.3 |
| `SESSION_SECRET` | String acak 64 hex dari langkah 4.1 |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable / anon key Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role / secret key Supabase |

> **Jangan** mengisi `LOCAL_UPLOAD_DIR` di Vercel — environment Supabase di atas otomatis mengarahkan upload foto ke Supabase Storage.

### 4.4 Deploy
Klik **Deploy** dan tunggu ±1–3 menit sampai build selesai. Setelah berhasil, Vercel akan memberi domain sementara seperti `https://swms-kapal.vercel.app`.

---

## Tahap 5 — Pasang Subdomain Sendiri (HTTPS Gratis)

1. Buka project Anda di dashboard Vercel → masuk ke **Settings → Domains**.
2. Ketik subdomain yang diinginkan, misalnya `swms.perusahaananda.com`, lalu klik **Add**.
3. Vercel akan menampilkan instruksi DNS record yang harus Anda buat di penyedia domain Anda:
   - **Type**: `CNAME`
   - **Name / Host**: `swms` *(atau sesuai nama subdomain Anda)*
   - **Target / Value**: `cname.vercel-dns.com` *(atau target spesifik yang ditampilkan di dashboard Vercel)*
   - **TTL**: `Auto` atau `300`
4. Masuk ke panel DNS domain Anda (Cloudflare, Niagahoster, Namecheap, dll.) dan tambahkan record `CNAME` tersebut.
   - **Khusus pengguna Cloudflare DNS**:
     - Saat pertama kali verifikasi domain, set status proxy ke **DNS only (ikon awan abu-abu)** hingga status domain di Vercel berubah menjadi **Valid Configuration**.
     - Jika nanti ingin menyalakan proxy (awan oranye), pastikan pengaturan **SSL/TLS → Overview** di Cloudflare disetel ke **Full (Strict)** agar tidak terjadi error *too many redirects*.
5. Tunggu beberapa menit hingga Vercel selesai menerbitkan sertifikat SSL otomatis. Setelah hijau (**Valid Configuration**), aplikasi siap diakses melalui `https://swms.perusahaananda.com`.

---

## Tahap 6 — Verifikasi & Setup Operasional Awal

Lakukan pengecekan berikut sebelum membagikan URL ke pengguna:

1. **Cek Health Endpoint**:
   Buka `https://swms.perusahaananda.com/api/health` di browser. Pastikan hasilnya:
   ```json
   { "status": "ok", "database": "ok", "timestamp": "..." }
   ```
2. **Login Admin & Buat Master Awal**:
   - Buka `https://swms.perusahaananda.com/login` dan masuk dengan akun `ADMIN`.
   - Buka **Admin → Kapal**: tambahkan kapal-kapal operasional (misal `KPL-01`, `KPL-02`).
   - Buka **Admin → Pengguna**: buat akun asli sesuai aturan Model B:
     - `GUDANG` → terikat ke **Gudang Pusat (`GDG-PUSAT`)**.
     - `APPROVER` / `ADMIN` → pilih **Global / Semua Kapal**.
     - `PEMOHON` → pilih kapal operasionalnya; centang **Koordinator** untuk penanggung jawab kapal yang berhak memfinalkan order & mengonfirmasi penerimaan barang.
3. **Uji Alur Utama & Foto**:
   - Login sebagai petugas `GUDANG`, buat rak di **Lokasi**, tambah barang di **Barang**, dan uji **Barang Masuk** dengan melampirkan foto surat (JPG/PNG/WebP ≤ 5 MB) → pastikan foto tampil di halaman detail.
4. **Uji PWA & Mode Offline**:
   - Buka aplikasi melalui Chrome/Edge di HP atau desktop, install sebagai PWA (*Add to Home Screen* / *Install App*).
   - Tunggu sinkronisasi awal selesai, matikan internet (mode Offline), buat usulan/catatan pemakaian offline, lalu nyalakan internet kembali dan cek halaman **Sinkronisasi** hingga status antrean terkirim semua.

---

## Tahap 7 — Cara Update Aplikasi di Masa Depan

Karena Vercel sudah terhubung ke GitHub:

1. **Jika hanya mengubah kode (tanpa perubahan `prisma/schema.prisma`)**:
   - Cukup `git push origin main` (atau merge Pull Request setelah CI GitHub hijau).
   - Vercel otomatis melakukan build dan deploy ke subdomain Anda.
2. **Jika ada perubahan database (file migrasi baru di `prisma/migrations/`)**:
   - Jalankan `npx prisma migrate deploy` dulu terhadap database production sebelum/saat deploy kode baru.
   - Jangan mengubah file migrasi lama yang sudah berjalan di production.

---

## Troubleshooting

| Masalah | Penyebab & Solusi |
|---|---|
| Build Vercel gagal dengan error `@prisma/client` / module not found | **Build Command** di Vercel belum menjalankan `prisma generate`. Ubah Build Command menjadi `npx prisma generate && npm run build`. |
| `prisma migrate deploy` gagal connect ke `db.*.supabase.co:5432` | Jaringan Anda hanya mendukung IPv4 sementara Direct Connection Supabase memakai IPv6. Gunakan **Session pooler** (`*.pooler.supabase.com:5432`) sebagai `DIRECT_URL` saat migrasi. |
| Error `prepared statement already exists` saat runtime | Pastikan `DATABASE_URL` port `6543` (Transaction pooler) sudah memakai suffix `?pgbouncer=true&connection_limit=1`, atau gunakan Session pooler port `5432`. |
| Login berhasil tapi langsung kembali ke `/login` | Pastikan akses menggunakan **HTTPS** (cookie `swms_session` memakai flag `Secure` di production) dan `SESSION_SECRET` sudah diisi di Vercel. |
| Foto barang masuk / produk gagal terunggah | Pastikan `scripts/setup-storage.sql` sudah dijalankan di Supabase dan variabel `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, serta `SUPABASE_SERVICE_ROLE_KEY` sudah terisi benar di Vercel, lalu lakukan **Redeploy**. |
| Aplikasi tiba-tiba lambat / error koneksi DB setelah seminggu tidak dipakai | Project **Supabase Free** otomatis masuk mode *paused* setelah ±7 hari tidak aktif. Buka Dashboard Supabase dan klik **Restore project** untuk mengaktifkannya kembali. |
