-- Kode standar maritim (Poin 2 ringan): IMPA + maker part number pada
-- items, nama mesin/aset tujuan pada requests. Semua nullable (opsional),
-- tidak ada perubahan data lama.

ALTER TABLE "items" ADD COLUMN "kode_impa" TEXT;
ALTER TABLE "items" ADD COLUMN "part_number" TEXT;
ALTER TABLE "requests" ADD COLUMN "nama_mesin" TEXT;

CREATE INDEX "items_kapal_id_kode_impa_idx" ON "items"("kapal_id", "kode_impa");
