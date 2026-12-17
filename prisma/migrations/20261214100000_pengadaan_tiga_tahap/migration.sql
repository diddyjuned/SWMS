-- Fase 5: tahap pengadaan 3 langkah untuk order yang stok Gudang Pusatnya
-- kosong/kurang (pengajuan -> purchasing -> pengiriman ke gudang ->
-- tersedia di gudang). Aditif saja: enum baru + kolom nullable di requests.
CREATE TYPE "PengadaanStatus" AS ENUM (
  'PENGAJUAN',
  'PURCHASING',
  'PENGIRIMAN_KE_GUDANG',
  'TERSEDIA_DI_GUDANG'
);

ALTER TABLE "requests" ADD COLUMN "pengadaan_status" "PengadaanStatus";
ALTER TABLE "requests" ADD COLUMN "nomor_po" TEXT;
ALTER TABLE "requests" ADD COLUMN "catatan_pengadaan" TEXT;
ALTER TABLE "requests" ADD COLUMN "pengadaan_diperbarui_pada" TIMESTAMP(3);
