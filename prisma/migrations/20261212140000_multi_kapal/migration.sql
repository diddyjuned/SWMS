-- Multi-kapal (tenant per kapal) — migrasi aditif, tidak destruktif.
-- Semua data lama dipindahkan ke kapal default "KPL-UTAMA" (Kapal Utama);
-- pengguna APPROVER/ADMIN lama menjadi global (kapal_id NULL = semua kapal),
-- pengguna PEMINTA/GUDANG lama terikat ke KPL-UTAMA. Kapal baru untuk
-- pemakaian multi-kapal dibuat lewat Admin → Kapal atau seed.

CREATE TABLE "kapals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "aktif" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "kapals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "kapals_kode_key" ON "kapals"("kode");

INSERT INTO "kapals" ("id", "kode", "nama", "aktif", "updated_at")
VALUES (gen_random_uuid(), 'KPL-UTAMA', 'Kapal Utama', true, CURRENT_TIMESTAMP)
ON CONFLICT ("kode") DO NOTHING;

-- Kolom kapal_id (nullable dulu untuk backfill, kecuali yang langsung aman).
ALTER TABLE "users" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "locations" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "items" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "goods_receipts" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "requests" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "stock_movements" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "stocktake_sessions" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "notifications" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "audit_logs" ADD COLUMN "kapal_id" UUID;
ALTER TABLE "sync_operations" ADD COLUMN "kapal_id" UUID;

-- Backfill ke kapal default.
UPDATE "users" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA')
WHERE "role" IN ('PEMINTA', 'GUDANG');
UPDATE "locations" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "items" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "goods_receipts" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "requests" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "stock_movements" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "stocktake_sessions" SET "kapal_id" = (SELECT "id" FROM "kapals" WHERE "kode" = 'KPL-UTAMA') WHERE "kapal_id" IS NULL;
UPDATE "notifications" n SET "kapal_id" = u."kapal_id" FROM "users" u WHERE n."user_id" = u."id" AND n."kapal_id" IS NULL;
UPDATE "audit_logs" a SET "kapal_id" = u."kapal_id" FROM "users" u WHERE a."user_id" = u."id" AND a."kapal_id" IS NULL;
UPDATE "sync_operations" s SET "kapal_id" = u."kapal_id" FROM "users" u WHERE s."user_id" = u."id" AND s."kapal_id" IS NULL;

-- Wajib terisi untuk entitas milik kapal (users APPROVER/ADMIN tetap
-- nullable = global; notifications/audit_logs/sync_operations nullable
-- sebagai jejak historis).
ALTER TABLE "locations" ALTER COLUMN "kapal_id" SET NOT NULL;
ALTER TABLE "items" ALTER COLUMN "kapal_id" SET NOT NULL;
ALTER TABLE "goods_receipts" ALTER COLUMN "kapal_id" SET NOT NULL;
ALTER TABLE "requests" ALTER COLUMN "kapal_id" SET NOT NULL;
ALTER TABLE "stock_movements" ALTER COLUMN "kapal_id" SET NOT NULL;
ALTER TABLE "stocktake_sessions" ALTER COLUMN "kapal_id" SET NOT NULL;

-- Foreign key ke kapals.
ALTER TABLE "users" ADD CONSTRAINT "users_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "locations" ADD CONSTRAINT "locations_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "items" ADD CONSTRAINT "items_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "requests" ADD CONSTRAINT "requests_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_kapal_id_fkey" FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Unik per kapal menggantikan unik global (kode/nomor yang sama boleh
-- dipakai kapal berbeda). client_uuid tetap unik global (UUID).
DROP INDEX "locations_kode_key";
DROP INDEX "items_kode_key";
DROP INDEX "goods_receipts_nomor_surat_key";
DROP INDEX "requests_nomor_key";

CREATE UNIQUE INDEX "locations_kapal_id_kode_key" ON "locations"("kapal_id", "kode");
CREATE UNIQUE INDEX "items_kapal_id_kode_key" ON "items"("kapal_id", "kode");
CREATE UNIQUE INDEX "goods_receipts_kapal_id_nomor_surat_key" ON "goods_receipts"("kapal_id", "nomor_surat");
CREATE UNIQUE INDEX "requests_kapal_id_nomor_key" ON "requests"("kapal_id", "nomor");

-- Unik nomor sesi opname per kapal (index lama dibuat di migrasi stock_opname).
DROP INDEX IF EXISTS "stocktake_sessions_nomor_key";
CREATE UNIQUE INDEX "stocktake_sessions_kapal_id_nomor_key" ON "stocktake_sessions"("kapal_id", "nomor");

-- Index pola query per kapal.
CREATE INDEX "items_kapal_id_idx" ON "items"("kapal_id");
CREATE INDEX "items_kapal_id_aktif_idx" ON "items"("kapal_id", "aktif");
CREATE INDEX "locations_kapal_id_idx" ON "locations"("kapal_id");
CREATE INDEX "goods_receipts_kapal_id_idx" ON "goods_receipts"("kapal_id");
CREATE INDEX "requests_kapal_id_status_idx" ON "requests"("kapal_id", "status");
CREATE INDEX "stock_movements_kapal_id_waktu_idx" ON "stock_movements"("kapal_id", "waktu");
CREATE INDEX "stocktake_sessions_kapal_id_status_created_at_idx" ON "stocktake_sessions"("kapal_id", "status", "created_at");
CREATE INDEX "notifications_kapal_id_idx" ON "notifications"("kapal_id");
CREATE INDEX "audit_logs_kapal_id_created_at_idx" ON "audit_logs"("kapal_id", "created_at");
CREATE INDEX "sync_operations_kapal_id_created_at_idx" ON "sync_operations"("kapal_id", "created_at");
