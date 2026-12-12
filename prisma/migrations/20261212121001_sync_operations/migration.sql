-- CreateEnum
CREATE TYPE "SyncOperationStatus" AS ENUM ('DIPROSES', 'BERHASIL', 'KONFLIK', 'GAGAL');

-- AlterEnum
ALTER TYPE "SyncStatus" ADD VALUE 'KONFLIK';

-- CreateTable
CREATE TABLE "sync_operations" (
    "id" UUID NOT NULL,
    "client_uuid" UUID NOT NULL,
    "operation_type" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "payload_hash" TEXT NOT NULL,
    "status" "SyncOperationStatus" NOT NULL,
    "result_id" TEXT,
    "result_nomor" TEXT,
    "error_message" TEXT,
    "schema_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sync_operations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sync_operations_client_uuid_key" ON "sync_operations"("client_uuid");

-- CreateIndex
CREATE INDEX "sync_operations_user_id_created_at_idx" ON "sync_operations"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "sync_operations_operation_type_created_at_idx" ON "sync_operations"("operation_type", "created_at");

-- AddForeignKey
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
