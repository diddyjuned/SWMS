-- CreateEnum
CREATE TYPE "StocktakeStatus" AS ENUM ('DRAFT', 'COUNTING', 'SUBMITTED', 'APPROVED', 'REJECTED', 'POSTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "stocktake_sessions" (
    "id" UUID NOT NULL,
    "nomor" TEXT NOT NULL,
    "status" "StocktakeStatus" NOT NULL DEFAULT 'DRAFT',
    "location_id" UUID,
    "created_by" UUID NOT NULL,
    "client_uuid" UUID NOT NULL,
    "submitted_at" TIMESTAMP(3),
    "approved_by" UUID,
    "approved_at" TIMESTAMP(3),
    "notes" TEXT,
    "review_notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stocktake_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktake_items" (
    "id" UUID NOT NULL,
    "stocktake_session_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "system_qty_snapshot" INTEGER NOT NULL,
    "snapshot_ledger_count" INTEGER NOT NULL,
    "counted_qty" INTEGER,
    "difference" INTEGER,
    "snapshot_at" TIMESTAMP(3) NOT NULL,
    "needs_recount" BOOLEAN NOT NULL DEFAULT false,
    "count_notes" TEXT,
    "counted_by" UUID,
    "counted_at" TIMESTAMP(3),

    CONSTRAINT "stocktake_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_sessions_nomor_key" ON "stocktake_sessions"("nomor");

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_sessions_client_uuid_key" ON "stocktake_sessions"("client_uuid");

-- CreateIndex
CREATE INDEX "stocktake_sessions_status_created_at_idx" ON "stocktake_sessions"("status", "created_at");

-- CreateIndex
CREATE INDEX "stocktake_sessions_created_by_created_at_idx" ON "stocktake_sessions"("created_by", "created_at");

-- CreateIndex
CREATE INDEX "stocktake_sessions_location_id_idx" ON "stocktake_sessions"("location_id");

-- CreateIndex
CREATE INDEX "stocktake_items_item_id_idx" ON "stocktake_items"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_items_stocktake_session_id_item_id_key" ON "stocktake_items"("stocktake_session_id", "item_id");

-- AddForeignKey
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_stocktake_session_id_fkey" FOREIGN KEY ("stocktake_session_id") REFERENCES "stocktake_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_counted_by_fkey" FOREIGN KEY ("counted_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
