-- AlterTable
ALTER TABLE "requests" ADD COLUMN     "catatan_gudang" TEXT,
ADD COLUMN     "perlu_pengadaan" BOOLEAN NOT NULL DEFAULT false;
