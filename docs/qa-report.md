# SWMS Kapal — Laporan QA Tahap 9

Tanggal pengujian: 2026-12-12. Lingkungan: Windows lokal, Node.js 26, Next.js production build (`npm run build` + `npm run start`) untuk uji API/browser, PostgreSQL Supabase (pooler) untuk unit integration, dan schema terpisah `swms_test` pada database yang sama untuk integration test.

## Ringkasan hasil

| Area | Hasil |
|---|---|
| Lint (`npm run lint`) | ✅ Lulus |
| Unit test (`npm run test:run`) | ✅ 39 lulus, 8 dilewati bila `TEST_DATABASE_URL` tidak disetel (integration suite tergated) |
| Integration test PostgreSQL (`TEST_DATABASE_URL=…?schema=swms_test`) | ✅ 8 lulus |
| Typecheck (`npx tsc --noEmit`; tidak ada script `typecheck` khusus) | ✅ Lulus |
| Production build | ✅ Lulus (40 precache entries) |
| Uji API keamanan (script sementara, dibersihkan setelah jalan) | ✅ 9/9 |
| Uji browser/offline (PWA production) | ✅ Dibuktikan pada Tahap 8: offline create → auto-sync; dashboard dari cache SW + Dexie saat server mati |
| Bug CRITICAL/HIGH terbuka | ✅ Tidak ada (2 HIGH dari audit 7.1 diperbaiki & diregresi di sini) |

## Cakupan unit test (Vitest)

- `src/lib/stock.test.ts` — `calculateStock` (MASUK/KELUAR/PENYESUAIAN bertanda, kosong), `getStock` agregasi `groupBy`, `didCrossMinimum`.
- `src/lib/stocktake.test.ts` — selisih opname kurang/lebih/sesuai & generator nomor sesi.
- `src/lib/requests.test.ts` — generator nomor permintaan dan pemetaan timeline status (termasuk dikeluarkan/diterima).
- `src/lib/goodsReceipts.test.ts` — generator nomor BM dan `movementClientUuid` deterministik.
- `src/lib/storage.test.ts` — magic bytes PNG ditolak bila isi bukan PNG, data URL non-gambar ditolak, PNG valid terunggah (mock fetch), tanpa konfigurasi storage mengembalikan warning.
- `src/lib/auth/session.test.ts` — token valid, diubah, kedaluwarsa, bentuk salah.
- `src/components/ui/ui.test.tsx` — Button loading/disabled & variant, Badge, Tabs klik+keyboard, Dialog Escape, EmptyState, Pagination.
- `src/offline/sync/index.test.ts` — outbox terpisah per akun, offline dilewati, SUCCESS dibersihkan setelah pull, CONFLICT dipertahankan & tidak di-retry.
- `src/lib/validators` tercakup tidak langsung melalui skema item/lokasi/pengguna pada test integrasi dan handler sync; halaman & form memvalidasi dengan Zod di server pada setiap operasi.

Catatan cakupan: transisi status permintaan/opname adalah logika database-transaksional; pengujiannya dilakukan pada integration test di bawah (bukan mock), bukan unit test fungsi status terpisah — memang tidak ada fungsi transisi status murni yang terpisah di kode.

## Integration test — PostgreSQL nyata (`swms_test`)

Setup sekali:

```powershell
# buat schema uji lalu migrasi ke sana (URL dari .env, ganti schema=public -> swms_test)
'CREATE SCHEMA IF NOT EXISTS swms_test;' | npx prisma db execute --stdin --schema prisma/schema.prisma
$env:DATABASE_URL = "<url-pooler>?schema=swms_test"; $env:DIRECT_URL = $env:DATABASE_URL
npx prisma migrate deploy
```

Jalur test (`src/lib/sync/sync.integration.test.ts`, hanya berjalan bila `TEST_DATABASE_URL` disetel):

1. Role map operasi sesuai kewenangan server.
2. Barang masuk via `processSyncOperation` → movement MASUK benar, stok bertambah.
3. Alur lengkap buat → cek gudang → setuju → keluarkan sebagian → konfirmasi, dengan urutan `audit_logs` persis `REQUEST_CREATED → REQUEST_GUDANG_CHECKED → REQUEST_APPROVED → REQUEST_ISSUED → REQUEST_RECEIPT_CONFIRMED`.
4. Idempotency: replay identik mengembalikan SUCCESS & tepat 1 request; payload berbeda pada UUID sama CONFLICT; replay lintas akun CONFLICT tanpa `entity_id`.
5. Rejection tercatat `DITOLAK`, pengeluaran sesudahnya CONFLICT.
6. Keluar melebihi stok: CONFLICT, status tetap `DISETUJUI`, stok tidak berubah, nol movement KELUAR (transaksi gagal tidak menyisakan data parsial).
7. Concurrency: dua operasi darurat bersamaan (masing-masing ≤ stok awal, gabungan > stok) → tepat satu SUCCESS, satu CONFLICT, stok akhir = sisa yang benar dan ≥ 0, dengan row locking item di dalam transaksi.
8. Stok opname penuh: snapshot → hitung selisih → ajukan → setujui → posting membuat tepat satu `PENYESUAIAN`, stok akhir = fisik, replay posting tidak menggandakan.

Seluruh data uji (pengguna `qa9_*`, barang, sesi, request, movement, registry, log) dibersihkan di `afterAll`; pengulangan run menghasilkan nama unik baru. Durasi suite ±99 detik pada latensi pooler saat pengujian (test/hook timeout dinaikkan khusus file ini menjadi 120 detik).

## Security test (API langsung)

Script sementara terhadap server dev (dibersihkan setelah jalan), hasil 9/9:

- Tanpa sesi: `POST /api/sync` → 401 dengan hasil per-operasi `AUTH_REQUIRED`.
- Token sesi yang diubah dan yang kedaluwarsa: `GET /api/offline-data` → 401.
- Payload dengan `user_id`/`role` palsu diabaikan — request tetap tercatat atas nama akun sesi (pemalsuan identitas tidak berpengaruh).
- Pull offline-data pemohon2 tidak memuat request pemohon1.
- Konfirmasi penerimaan milik orang lain → CONFLICT “bukan milik Anda”.
- Payload tidak valid → CONFLICT berpesan jelas (bukan HTTP 500); envelope tidak valid → HTTP 400.
- PEMOHON menjalankan `REQUEST_ISSUE` → CONFLICT role.

Cookie sesi terverifikasi dari kode: `httpOnly`, `SameSite=Lax`, `Secure` di production, `Max-Age` 7 hari, signature HMAC + cek expiry, dan DAL memeriksa akun aktif/role dari database pada setiap request terproteksi. File `.env` tidak terlacak git (`git ls-files .env` kosong) dan pencarian di `src/`/`docs/` tidak menemukan kredensial tertanam. Upload foto dibatasi MIME + magic bytes + ukuran (unit test), nama objek adalah UUID acak di bucket `goods-receipts`.

## Offline & browser test

Dibuktikan dengan browser production pada Tahap 8 dan tidak diregresi pada tahap ini (build & unit engine tetap hijau): login → pull snapshot Dexie → mode offline (patch fetch + `navigator.onLine=false`) buat permintaan → antrean 1 → online kembali → terkirim otomatis tanpa tombol (request dengan nomor resmi tercatat di DB, registry BERHASIL) → server dimatikan → `/dashboard` termuat dari cache service worker dan panel stok lokal Dexie tampil. Browser tab uji kemudian ditutup dan data uji di database dihapus.

Pembatasan jujur pengujian tahap ini: emulasi perangkat smartphone/tablet fisik tidak tersedia dari alat browser lingkungan ini; pemeriksaan responsif dilakukan lewat kelas breakpoint + verifikasi desktop (sidebar 256px, tanpa overflow horizontal, nol console error). Skenario perangkat ada di `docs/skenario-blackbox.md` (QA-35/QA-36) untuk diisi manual.

## Performance (pengukuran baseline)

Diukur pada production build di mesin lokal melawan pooler Supabase jarak jauh; angka query adalah waktu eksekusi PostgreSQL sendiri (`EXPLAIN ANALYZE`), sedangkan waktu respons HTTP didominasi latensi jaringan pooler:

| Pengukuran | Hasil |
|---|---|
| `EXPLAIN ANALYZE` agregasi stok per item (`groupBy tipe`) | **1,830 ms** |
| `EXPLAIN ANALYZE` 10 mutasi terbaru (`ORDER BY waktu DESC LIMIT 10`, kini terindeks `waktu`) | **2,241 ms** |
| `EXPLAIN ANALYZE` hitung requests per status | **0,096 ms** |
| `GET /dashboard` (admin, produksi, hangat) | ±2,3 dtk (pertama ±6,0 dtk cold) |
| `GET /api/offline-data` | ±1,2–5,7 dtk |
| `POST /api/sync` 1 operasi REQUEST_CREATE | ±3,3–6,0 dtk |
| Bundle statis `.next/static` | **988.511 byte / 43 file**; chunk terbesar 224 KB (runtime bersama), CSS 38,5 KB |

Kesimpulan performa: tidak ditemukan bottleneck query/N+1 pada pola saat ini — halaman memakai agregasi `groupBy` dan peta stok sekali query, daftar dibatasi `take`, dan index baru (`requests(status, createdAt)`, `stock_movements(waktu)`) sudah diterapkan. Waktu respons HTTP didominasi jumlah round-trip ke pooler jarak jauh (setiap query Prisma ±ratusan ms), bukan waktu eksekusi SQL. **Tidak dilakukan optimasi buta**; rekomendasi bila diperlukan: kurangi fase query dashboard (paralelisasi penuh sudah dilakukan pada query utama), pertimbangkan region Vercel yang dekat dengan region Supabase (Sydney), dan pantau durasi fungsi pada deployment nyata. Ukuran JS client terutama dari shell aplikasi + SerwistProvider yang memang dibutuhkan offline di setiap halaman.

## Temuan & perbaikan selama QA

- **Test-only fixes:** timeout Vitest integration dinaikkan (latensi nyata, bukan bug aplikasi); helper test yang men-shadow global `process` diperbaiki; urutan cleanup FK receipt diperbaiki. Tidak ada bug aplikasi baru yang ditemukan pada pengujian tahap ini.
- **Regresi 7.1 terverifikasi ulang:** replay lintas akun kini CONFLICT tanpa kebocoran (integration + uji API keamanan).
- **Residual terdokumentasi** (tidak diubah pada tahap ini, lihat juga `docs/architecture-audit.md`): bucket foto publik (rekomendasi signed URL), foto via data URL pada payload (rekomendasi signed upload), cache halaman SW pada perangkat bersama, belum ada rate-limit login/kebijakan kata sandi kuat/audit login, serta asumsi skala snapshot saat ini.

## Dokumen skenario manual

`docs/skenario-blackbox.md` berisi 40 skenario (QA-01…QA-40) mencakup login/otorisasi, master barang & lokasi, barang masuk, permintaan, approval/rejection, barang keluar, darurat, stok minimum, audit trail, pelacakan, offline-first, sinkronisasi, idempotency, concurrency, responsive UI, stok opname, dashboard & ekspor CSV. Kolom **Hasil Aktual** dan **Status** dikosongkan untuk diisi pada pengujian manual sesungguhnya.
