ALTER TABLE "WeddingCard" ADD COLUMN "thumbnailUrl" TEXT;
CREATE INDEX "Order_createdAt_id_idx" ON "Order"("createdAt","id");
CREATE INDEX "StockHistory_createdAt_id_idx" ON "StockHistory"("createdAt","id");
CREATE INDEX "Customer_isActive_name_id_idx" ON "Customer"("isActive","name","id");
