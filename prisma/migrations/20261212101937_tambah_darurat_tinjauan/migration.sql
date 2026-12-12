-- AlterTable
ALTER TABLE "requests" ADD COLUMN     "alasan_darurat" TEXT,
ADD COLUMN     "dipakai_oleh" TEXT,
ADD COLUMN     "ditinjau_oleh" UUID,
ADD COLUMN     "ditinjau_pada" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "requests" ADD CONSTRAINT "requests_ditinjau_oleh_fkey" FOREIGN KEY ("ditinjau_oleh") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
