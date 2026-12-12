-- CreateIndex
CREATE INDEX "requests_status_created_at_idx" ON "requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_waktu_idx" ON "stock_movements"("waktu");
