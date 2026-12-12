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

- Database utama: Supabase PostgreSQL. Kredensial hanya disimpan di `.env` lokal (gitignored), tidak pernah dicommit.
- Akun awal: akun dummy default untuk tiap role, dapat diganti ADMIN setelah login pertama.
- Master barang: data dummy dulu agar alur bisa langsung diuji.
- Barang Keluar Darurat: dicatat oleh GUDANG, lalu ditinjau/disetujui APPROVER.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
