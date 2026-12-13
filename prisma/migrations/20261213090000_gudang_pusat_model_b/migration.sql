-- Model B: Gudang Pusat (isPusat) + pengiriman/penerimaan order + catatan
-- movement + foto produk. Semua aditif & nullable; tidak ada backfill
-- konversi data lama (demo Model B memakai database fresh). Partial unique
-- index tidak bisa dinyatakan di schema.prisma dan hanya hidup di sini.

ALTER TABLE "kapals" ADD COLUMN "is_pusat" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "kapals_single_pusat_idx"
  ON "kapals"("is_pusat") WHERE "is_pusat" = true;

ALTER TABLE "requests" ADD COLUMN "nomor_pengiriman" TEXT;
ALTER TABLE "requests" ADD COLUMN "catatan_pengiriman" TEXT;
ALTER TABLE "requests" ADD COLUMN "dikirim_pada" TIMESTAMP(3);
ALTER TABLE "requests" ADD COLUMN "diterima_pada" TIMESTAMP(3);
ALTER TABLE "requests" ADD COLUMN "diterima_oleh" UUID;

ALTER TABLE "requests" ADD CONSTRAINT "requests_diterima_oleh_fkey"
  FOREIGN KEY ("diterima_oleh") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "stock_movements" ADD COLUMN "catatan" TEXT;

CREATE INDEX "stock_movements_item_id_kapal_id_tipe_idx"
  ON "stock_movements"("item_id", "kapal_id", "tipe");

ALTER TABLE "items" ADD COLUMN "foto_url" TEXT;
