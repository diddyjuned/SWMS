-- Fase 4 Penyesuaian Bos: koordinator kapal, baris order bebas, usulan
-- internal kapal, dan estimasi ketersediaan pengadaan. Semua aditif.

ALTER TABLE "users" ADD COLUMN "is_koordinator" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "requests" ADD COLUMN "estimasi_tersedia_pada" DATE;

ALTER TABLE "request_items" ALTER COLUMN "item_id" DROP NOT NULL;
ALTER TABLE "request_items" ADD COLUMN "nama_bebas" TEXT;
ALTER TABLE "request_items" ADD COLUMN "ukuran_bebas" TEXT;
ALTER TABLE "request_items" ADD COLUMN "satuan_bebas" TEXT;

CREATE TYPE "ProposalStatus" AS ENUM ('MENUNGGU_KOORDINATOR', 'DIFINALKAN', 'DITOLAK', 'DITARIK');

CREATE TABLE "ship_proposals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "kapal_id" UUID NOT NULL,
    "pengusul_id" UUID NOT NULL,
    "keperluan" TEXT NOT NULL,
    "nama_mesin" TEXT,
    "status" "ProposalStatus" NOT NULL DEFAULT 'MENUNGGU_KOORDINATOR',
    "mendesak" BOOLEAN NOT NULL DEFAULT false,
    "catatan_koordinator" TEXT,
    "final_request_id" UUID,
    "client_uuid" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ship_proposals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ship_proposals_client_uuid_key" ON "ship_proposals"("client_uuid");
CREATE UNIQUE INDEX "ship_proposals_final_request_id_key" ON "ship_proposals"("final_request_id");
CREATE INDEX "ship_proposals_kapal_id_status_created_at_idx"
  ON "ship_proposals"("kapal_id", "status", "created_at");
CREATE INDEX "ship_proposals_pengusul_id_status_idx"
  ON "ship_proposals"("pengusul_id", "status");

ALTER TABLE "ship_proposals" ADD CONSTRAINT "ship_proposals_kapal_id_fkey"
  FOREIGN KEY ("kapal_id") REFERENCES "kapals"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ship_proposals" ADD CONSTRAINT "ship_proposals_pengusul_id_fkey"
  FOREIGN KEY ("pengusul_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ship_proposals" ADD CONSTRAINT "ship_proposals_final_request_id_fkey"
  FOREIGN KEY ("final_request_id") REFERENCES "requests"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ship_proposal_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "proposal_id" UUID NOT NULL,
    "item_id" UUID,
    "nama_bebas" TEXT,
    "ukuran_bebas" TEXT,
    "satuan_bebas" TEXT,
    "jumlah" INTEGER NOT NULL,
    "catatan" TEXT,

    CONSTRAINT "ship_proposal_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ship_proposal_items_proposal_id_idx"
  ON "ship_proposal_items"("proposal_id");

ALTER TABLE "ship_proposal_items" ADD CONSTRAINT "ship_proposal_items_proposal_id_fkey"
  FOREIGN KEY ("proposal_id") REFERENCES "ship_proposals"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ship_proposal_items" ADD CONSTRAINT "ship_proposal_items_item_id_fkey"
  FOREIGN KEY ("item_id") REFERENCES "items"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
