-- Fase 3 Model B: penerimaan parsial/selisih, kedaluwarsa per penerimaan,
-- departemen Engine/Deck, dan pinjaman tools. Semua aditif.

ALTER TABLE "request_items" ADD COLUMN "jumlah_diterima" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "items" ADD COLUMN "departemen" TEXT NOT NULL DEFAULT 'UMUM';
ALTER TABLE "items" ADD COLUMN "tanggal_kedaluwarsa" DATE;
CREATE INDEX "items_kapal_id_departemen_idx" ON "items"("kapal_id", "departemen");

ALTER TABLE "users" ADD COLUMN "departemen" TEXT;

ALTER TABLE "goods_receipt_items" ADD COLUMN "nomor_batch" TEXT;
ALTER TABLE "goods_receipt_items" ADD COLUMN "tanggal_kedaluwarsa" DATE;

CREATE TABLE "tool_loans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kapal_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "dipinjam_oleh" TEXT NOT NULL,
    "keperluan" TEXT,
    "tanggal_pinjam" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tanggal_kembali" TIMESTAMP(3),
    "keterangan_kembali" TEXT,
    "created_by" UUID NOT NULL,
    "client_uuid" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tool_loans_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "tool_loans_client_uuid_key" ON "tool_loans"("client_uuid");
CREATE INDEX "tool_loans_kapal_id_tanggal_kembali_idx"
  ON "tool_loans"("kapal_id", "tanggal_kembali");
CREATE INDEX "tool_loans_item_id_tanggal_kembali_idx"
  ON "tool_loans"("item_id", "tanggal_kembali");

ALTER TABLE "tool_loans" ADD CONSTRAINT "tool_loans_kapal_id_fkey"
  FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tool_loans" ADD CONSTRAINT "tool_loans_item_id_fkey"
  FOREIGN KEY ("item_id") REFERENCES "items"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tool_loans" ADD CONSTRAINT "tool_loans_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
