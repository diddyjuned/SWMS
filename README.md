# SWMS Kapal

Smart Warehouse Management System untuk kapal eksplorasi — aplikasi gudang kapal yang tetap bisa dipakai offline dan tersinkron otomatis saat internet tersambung kembali.

Tahap saat ini: **Tahap 0 — Setup proyek** (Next.js + TypeScript + Tailwind, Prisma, Zod, bcrypt, Dexie, Serwist, Vitest).

## Cara menjalankan

Prasyarat: Node.js 20.9+ dan npm.

```bash
npm install
copy .env.example .env   # Windows; di macOS/Linux: cp .env.example .env
```

Lalu isi `.env`:

- `DATABASE_URL` — Direct Connection String Supabase (PostgreSQL).
- `SESSION_SECRET` — string acak minimal 32 karakter (jangan dipakai untuk production).

Generate Prisma Client, lalu jalankan dev server:

```bash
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
```

## Struktur folder

```
src/
  app/          Halaman & route App Router (termasuk PWA: manifest.ts, sw.ts, serwist/)
  components/   Komponen UI
  lib/
    db.ts       Singleton PrismaClient
    auth/       Role & konstanta sesi (implementasi auth di tahap berikutnya)
    validators/ Skema Zod bersama (client_uuid)
  offline/
    dexie/      Database lokal IndexedDB (Dexie)
    sync/       Antrian & sinkronisasi (implementasi di tahap offline)
prisma/
  schema.prisma Skema database (model bisnis di tahap berikutnya)
```

## Catatan stack

- Next.js 16 memakai Turbopack secara default, jadi Serwist diintegrasikan lewat `@serwist/turbopack` (route handler di `src/app/serwist/[path]/route.ts`, service worker di `src/app/sw.ts`).
- Prisma dipin ke 6.19.x agar `datasource url = env("DATABASE_URL")` tetap dipakai untuk Supabase.
