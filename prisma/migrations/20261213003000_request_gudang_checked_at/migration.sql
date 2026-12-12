-- Menambahkan kolom gudang_checked_at pada tabel requests agar status
-- pengecekan stok oleh gudang tersimpan eksplisit (terindeks) dan tidak
-- bergantung pada query audit_logs. Migrasi aditif dengan backfill data lama.

ALTER TABLE "requests" ADD COLUMN "gudang_checked_at" TIMESTAMP(3);

CREATE INDEX "requests_kapal_id_status_gudang_checked_at_idx"
  ON "requests"("kapal_id", "status", "gudang_checked_at");

-- Backfill permintaan lama yang sudah pernah melewati pengecekan gudang
-- atau pengeluaran langsung.
UPDATE "requests" r
SET "gudang_checked_at" = a."checked_at"
FROM (
  SELECT "entity_id", MAX("created_at") AS "checked_at"
  FROM "audit_logs"
  WHERE "entity_type" = 'REQUEST'
    AND "action" IN ('REQUEST_GUDANG_CHECKED', 'REQUEST_ISSUED_DIRECT')
  GROUP BY "entity_id"
) a
WHERE r."id"::text = a."entity_id"
  AND r."gudang_checked_at" IS NULL;
