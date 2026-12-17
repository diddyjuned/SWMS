# SWMS Kapal — Deployment Production (Vercel + Supabase)

> Untuk panduan langkah demi langkah pemula (GitHub → Supabase → Vercel + pemasangan subdomain sendiri), lihat [docs/tutorial-deploy-vercel-supabase.md](tutorial-deploy-vercel-supabase.md).

## Status saat ini

Kode siap deployment dan seluruh gate lulus, **tetapi aplikasi belum terdeploy ke URL publik** karena repo ini belum memiliki remote Git/Vercel account yang dapat diakses dari lingkungan pengembangan. Dokumen ini adalah checklist pemilik akun untuk menyelesaikan deployment. Jangan mengklaim production-ready sebelum langkah verifikasi di §7 dan backup/restore fisik (§6) dijalankan di lingkungan production yang sebenarnya.

Arsitektur target: Next.js App Router di **Vercel Serverless Functions** (region `syd1`, mengikuti region proyek Supabase saat ini `ap-southeast-2`/Sydney), **Supabase PostgreSQL** via Prisma, **Supabase Storage** untuk foto surat. Backend stateless — tidak ada proses persisten, WebSocket server, atau penyimpanan file di filesystem server.

## 1. Prasyarat akun & struktur environment

Siapkan tiga environment terpisah. Jangan memakai database production untuk testing otomatis.

| Environment | Aplikasi | Database yang dipakai | Catatan |
|---|---|---|---|
| Development (lokal) | `npm run dev` + `.env` lokal | Supabase project pengembangan (atau lokal) | Seed awal diperbolehkan |
| Preview / Staging | Vercel Preview deployment per branch/PR | Project/branch Supabase **terpisah** dari production | Data uji boleh dibuat; jangan arahkan ke DB production |
| Production | Vercel Production | Project Supabase production | Hanya akun asli; migrasi via `prisma migrate deploy` |

Dua project aktif tersedia di Supabase Free — pola yang cocok: 1 project development/staging + 1 project production (atau satu project production dengan skema `swms_test` khusus integration test seperti di CI, tetapi akun awal di dalamnya harus diganti sebelum dipakai operasional).

## 2. Variabel environment

| Variabel | Development | Preview | Production | Keterangan |
|---|---|---|---|---|
| `DATABASE_URL` | Pooler lokal | Pooler staging | Pooler production | Koneksi runtime Prisma. Session pooler `:5432` (dipakai saat ini) **atau** Transaction pooler `:6543` dengan `?pgbouncer=true&connection_limit=1`. Jangan pernah mengekspos ke client. |
| `DIRECT_URL` | Direct/session staging | Direct/session staging | Direct/session production | Khusus migrasi (`prisma migrate deploy`); jangan dipakai runtime atau client. |
| `SESSION_SECRET` | Acak lokal ≥32 karakter | Acak berbeda per environment | Acak kuat, unik production | Mengganti secret menginvalidasi semua sesi aktif. |
| `NEXT_PUBLIC_SUPABASE_URL` | URL project staging | URL staging | URL production | Boleh publik (hanya URL project). |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key staging | Publishable key staging | Publishable key production | Kunci publik Supabase; aman di browser, tetap perlakukan sebagai konfigurasi environment. |
| `SUPABASE_SERVICE_ROLE_KEY` | Opsional, hanya lokal/CI server | Opsional server-only | Opsional server-only | Bila diisi, upload storage server memakainya. **Jangan pernah** memakai awalan `NEXT_PUBLIC_`. |
| `SUPABASE_STORAGE_URL` | Opsional | Opsional | Opsional | Override URL Storage API bila berbeda dari `NEXT_PUBLIC_SUPABASE_URL`. |

Di Vercel: Project Settings → Environment Variables — isi per environment (Production/Preview/Development) dan **jangan** menyamakan secret antar-environment. Di lokal file `.env` tetap gitignored dan tidak pernah dicommit.

## 3. Setup Supabase (per project)

1. Buat project di region yang dekat dengan region Vercel (`syd1` untuk Sydney).
2. Jalankan `scripts/setup-storage.sql` sekali melalui Dashboard → SQL Editor (membuat bucket publik `goods-receipts` untuk foto surat + bucket publik `item-photos` untuk foto produk katalog, masing-masing dengan policy read publik dan insert anon/authenticated). Bucket saat ini bersifat **publik** — URL objek acak (UUID) tidak mudah ditebak, tetapi siapa pun yang memiliki tautan dapat melihat foto surat. Rekomendasi lanjutan: jadikan privat + signed URL (lihat `docs/architecture-audit.md` temuan MEDIUM).
3. Ambil connection string: runtime dari **Session pooler** (atau Transaction pooler + `pgbouncer=true`), migrasi dari **Direct connection** (bila jaringan CI lokal Anda hanya IPv6, session pooler juga dapat dipakai sebagai `DIRECT_URL` untuk migrasi).
4. Untuk production baru: `prisma migrate deploy` (lihat §4), lalu buat akun asli (lihat §5). Seed awal (`npm run db:seed`) hanya untuk development/preview — jangan jalankan di production kecuali untuk bootstrap sesaat lalu ganti seluruh akun awal.

## 4. Migrasi & deployment (urutan aman)

1. **CI wajib hijau** (workflow `.github/workflows/ci.yml`: lint → typecheck → unit test → integration PostgreSQL service → build). Jangan deploy bila gate gagal.
2. **Migrasi production dulu**: dari mesin/CI dengan `DIRECT_URL` production:
   ```bash
   npx prisma migrate deploy
   ```
   Jangan pernah `prisma migrate dev` di production (ia dapat mereset/mengubah skema secara interaktif). Migrasi yang sudah diterapkan tidak boleh diedit — perbaikan selalu migrasi baru.
3. **Deploy aplikasi**: import repository ke Vercel (framework Next.js terdeteksi dari `vercel.json`; region `syd1`; fungsi sync/ekspor `maxDuration` 60). Sebagai alternatif build command dapat menjalankan migrate deploy terlebih dahulu, tetapi pendekatan di atas (migrasi eksplisit sebelum deploy) lebih mudah diaudit dan di-rollback.
4. **Smoke test production** (§7) sebelum mengumumkan URL ke pengguna.

## 5. Akun asli (pengganti akun awal)

1. Deploy dengan seed awal hanya sebagai bootstrap bila project benar-benar baru, atau buat admin pertama langsung di database dengan hash bcrypt yang dibuat aman (jangan menaruh kata sandi di chat/dokumen).
2. Login sebagai admin awal, buat kapal-kapal lewat **Admin → Kapal**, lalu buat akun asli sesuai Model B (`docs/model-b.md`): PEMOHON per kapal operasional, GUDANG hanya terikat **Gudang Pusat (GDG-PUSAT)**, APPROVER/ADMIN hanya global — melalui **Admin → Pengguna** dengan kata sandi kuat yang unik. Gudang Pusat dibuat oleh seed/SQL (tidak lewat UI) dan tidak dapat dinonaktifkan.
3. Login sebagai tiap akun asli untuk memastikan sesi, menu, dan label kapal benar.
4. Nonaktifkan seluruh akun awal seed Model B (`gudang`, `approver`, `admin`, `kapal-a`, `pemohon1`, `kapal-b`, `pemohon3`) — akun sendiri yang sedang login tidak dapat dinonaktifkan, jadi lakukan dari akun admin asli terakhir. Verifikasi akun awal tidak dapat login lagi.
5. Tidak ada fitur ganti kata sandi mandiri saat ini: perubahan kata sandi pengguna dilakukan admin dengan menonaktifkan lalu membuat akun baru, atau rotasi hash terencana oleh administrator database. Catat sebagai keterbatasan.

## 6. Backup & restore

> **Catatan jujur:** Supabase Free **tidak menyediakan backup otomatis**. Prosedur di bawah wajib dijalankan pemilik sebelum menyatakan production-ready. Pada pengembangan, prosedur **logis** (ekspor seluruh tabel aplikasi → restore ke schema `swms_test` → hitungan per tabel cocok) sudah diverifikasi pada 2026-12-12; verifikasi dump fisik `pg_dump` di lingkungan production pemilik tetap harus dilakukan sekali.

### Backup berkala (disarankan mingguan + sebelum migrasi besar)

```bash
# Database (perintah dijalankan pemilik dengan kredensial DIRECT_URL, file di luar repo)
pg_dump "$DIRECT_URL" --schema=public --file=swms-backup-$(date +%Y%m%d).sql

# Storage: unduh objek bucket goods-receipts dari Dashboard > Storage,
# atau melalui Supabase CLI `supabase storage` sesuai dokumentasi resmi saat itu.
```

Simpan dump dan arsip storage di lokasi terpisah dari server (bukan di repo), terenkripsi bila memungkinkan, dan uji restore berkala.

### Restore

1. Buat database/schema kosong tujuan (project Supabase baru atau schema kosong), jalankan `prisma migrate deploy` dengan `DIRECT_URL` tujuan agar skema versi terbaru tersedia.
2. Restore dump: `psql "$DIRECT_URL_TUJUAN" -f swms-backup-YYYYMMDD.sql` (sesuaikan kepemilikan ekstensi/`pgcrypto` bila dump dibuat dari Supabase — ikuti petunjuk Dashboard saat itu).
3. Jalankan `scripts/setup-storage.sql` di project tujuan dan salin objek bucket `goods-receipts`.
4. Arahkan env production ke database hasil restore, deploy/rollback aplikasi ke build yang cocok dengan versi skema, lalu smoke test (§7) — verifikasi login, dashboard, stok salah satu barang, dan satu siklus sync offline.

### Rollback aplikasi vs database

- **Aplikasi**: Vercel → Deployments → promosikan/rollback ke deployment sebelumnya yang sehat (instant rollback). Service worker lama akan diperbarui otomatis pada kunjungan berikutnya; pengguna dengan SW lama dapat menutup semua tab aplikasi untuk memaksa aktivasi.
- **Database**: migrasi bersifat forward-only. Rollback skema **tidak** dilakukan dengan mengedit migrasi lama; pilihan aman adalah (a) deployment aplikasi lama tetap kompatibel dengan skema baru (migrasi aditif pada proyek ini), atau (b) restore backup/PITR sebelum migrasi, atau (c) migrasi korektif baru. Catat versi skema (`prisma migrate status`) bersama setiap deployment.

## 7. Smoke test production (wajib sebelum go-live)

1. `GET /api/health` mengembalikan `{status:"ok",database:"ok"}` tanpa detail internal; basis data berhenti → 503 tanpa stack trace.
2. Login tiap akun asli → menu hanya sesuai role; header cookie sesi `HttpOnly` (dan `Secure` pada HTTPS production) terlihat di DevTools.
3. Dashboard konsisten dengan Daftar Barang; buat dan selesaikan satu alur permintaan kecil; cek stok tidak negatif.
4. PWA: install dari browser mobile; matikan jaringan → dashboard terakhir + panel stok lokal tampil; buat permintaan offline → pulihkan jaringan → terkirim otomatis; periksa halaman **Sinkronisasi** dan **Pelacakan**.
5. Unggah foto surat (kecil) pada barang masuk → foto tampil di detail; file bukan gambar ditolak.
6. Uji ekspor CSV (admin/gudang) dan penolakan akses untuk pemohon.

## 8. Kelayakan biaya Free Tier (diverifikasi 2026-12-12 dari dokumentasi resmi)

| Layanan | Free/Hobby | Kesesuaian SWMS (5 pengguna per kapal; skala kapal mengikuti jumlah data, lihat batas snapshot di audit) | Pemicu upgrade |
|---|---|---|---|
| Vercel Hobby | Transfer cepat 100 GB/bln; 1.000.000 invocations/bln pertama; Active CPU 4 jam; memori provisioned 360 GB-jam; durasi fungsi maks 300 dtk (Fluid); 200 project, 100 deployment/hari | Sangat longgar untuk 5 pengguna; risiko utama adalah invocations dari halaman dinamis + prefetch berulang | Mendekati kuota, butuh durasi/konkurensi lebih, atau syarat komersial |
| Supabase Free | DB 500 MB/project; Storage 1 GB; egress 5 GB + cached 5 GB; 2 project aktif; **pause setelah 1 minggu inaktif**; **tanpa backup otomatis/PITR**; MAU 50.000 | Cukup untuk pilot 1 kapal (data teks kecil); risiko nyata: pause saat kapal berlayar tanpa aktivitas, tanpa backup bawaan, egress foto | Pakai Pro (±US$25/bln + compute) bila butuh tanpa pause, backup harian 7 hari, atau mendekati batas DB/egress |

**Jangan menjamin biaya selalu Rp0.** Batas dapat berubah — periksa [Vercel limits](https://vercel.com/docs/limits), [Vercel fair-use](https://vercel.com/docs/limits/fair-use-guidelines), dan [Supabase pricing](https://supabase.com/pricing) sebelum deployment dan secara berkala; hormati ketentuan penggunaan masing-masing layanan (termasuk batasan penggunaan komersial/personal pada paket tertentu) dan jangan mengakali kuota. Alternatif bila Free Tier tidak sesuai: naik ke Pro pada salah satu layanan secara selektif, atau self-host Supabase/Postgres + Next.js pada VPS sesuai dokumentasi resmi — tanpa mengubah arsitektur kode.

## 9. Troubleshooting

| Gejala | Pemeriksaan |
|---|---|
| Sinkronisasi gagal `Transaction not found` (P2028) | Latensi pooler; transaksi sync sudah memakai timeout 30 dtk — periksa region & koneksi, lalu ulangi dari halaman Sinkronisasi |
| Operasi CONFLICT stok | Buka halaman Sinkronisasi untuk alasan; hitung ulang fisik/stok terkini, buat operasi baru (jangan mengandalkan retry otomatis konflik) |
| Sesi berakhir saat sinkron | Login kembali dengan **akun yang sama**; antrean akun tersebut tetap di perangkat |
| PWA tampak versi lama | Tutup semua tab aplikasi agar SW baru aktif; bila perlu via DevTools → Application → Unregister/clear site data **hanya setelah antrean tersinkron** |
| Foto tidak terunggah | Periksa env storage server, bucket `goods-receipts` ada, dan policy insert; receipt tetap tersimpan dengan peringatan foto |
| Database tidak merespons | Cek project Supabase tidak paused (Free), `GET /api/health`, dan string pooler (`session` vs `pgbouncer=true`) |
