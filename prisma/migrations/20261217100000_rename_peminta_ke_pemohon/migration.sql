-- Ganti istilah role PEMINTA menjadi PEMOHON: enum, kolom, constraint, index.
ALTER TYPE "Role" RENAME VALUE 'PEMINTA' TO 'PEMOHON';

ALTER TABLE "requests" RENAME COLUMN "peminta_id" TO "pemohon_id";
ALTER TABLE "requests" RENAME CONSTRAINT "requests_peminta_id_fkey" TO "requests_pemohon_id_fkey";
ALTER INDEX "requests_peminta_id_status_idx" RENAME TO "requests_pemohon_id_status_idx";

-- Selaraskan username akun awal seed (tahap development).
UPDATE "users"
SET "username" = 'pemohon1'
WHERE "username" = 'peminta1'
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "username" = 'pemohon1');

UPDATE "users"
SET "username" = 'pemohon3'
WHERE "username" = 'peminta3'
  AND NOT EXISTS (SELECT 1 FROM "users" WHERE "username" = 'pemohon3');

-- Bersihkan label "demo" pada data seed yang sudah terlanjur dibuat.
UPDATE "requests"
SET "keperluan" = REPLACE("keperluan", ' (seed demo)', '')
WHERE "keperluan" LIKE '% (seed demo)%';

UPDATE "requests"
SET "catatan_gudang" = REPLACE("catatan_gudang", ' (seed demo)', '')
WHERE "catatan_gudang" LIKE '% (seed demo)%';

UPDATE "requests"
SET "catatan_pengiriman" = 'via agen pelabuhan'
WHERE "catatan_pengiriman" = 'Seed demo — via agen pelabuhan';

UPDATE "approvals"
SET "catatan" = 'Disetujui'
WHERE "catatan" = 'Disetujui (seed demo)';
