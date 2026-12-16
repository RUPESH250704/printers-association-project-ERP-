BEGIN;
-- Keep the original float columns for compatibility. Refuse lossy backfills.
ALTER TABLE "Order" ADD COLUMN "totalExact" NUMERIC(16,2);
UPDATE "Order" SET "totalExact" = "total"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "Order" WHERE "totalExact"::float8 IS DISTINCT FROM "total") THEN
        RAISE EXCEPTION 'Review Order.total precision before migrating';
    END IF;
END $$;
ALTER TABLE "Order" ADD CHECK ("totalExact" >= 0 AND "totalExact" < 'NaN'::numeric);
ALTER TABLE "Order" ALTER COLUMN "totalExact" SET NOT NULL, ALTER COLUMN "total" SET DEFAULT 0;
ALTER TABLE "Order" ALTER COLUMN "totalExact" SET DEFAULT 0;
CREATE FUNCTION mirror_Order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."total" := NEW."totalExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_Order BEFORE INSERT OR UPDATE ON "Order" FOR EACH ROW EXECUTE FUNCTION mirror_Order();

ALTER TABLE "Order" ADD COLUMN "submissionId" TEXT UNIQUE;
ALTER TABLE "OrderItem" ADD COLUMN "unitPriceExact" NUMERIC(16,2);
UPDATE "OrderItem" SET "unitPriceExact" = "unitPrice"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "OrderItem" WHERE "unitPriceExact"::float8 IS DISTINCT FROM "unitPrice") THEN
        RAISE EXCEPTION 'Review OrderItem.unitPrice precision before migrating';
    END IF;
END $$;
ALTER TABLE "OrderItem" ADD CHECK ("unitPriceExact" >= 0 AND "unitPriceExact" < 'NaN'::numeric);
ALTER TABLE "OrderItem" ALTER COLUMN "unitPriceExact" SET NOT NULL, ALTER COLUMN "unitPrice" SET DEFAULT 0;
ALTER TABLE "OrderItem" ADD COLUMN "totalExact" NUMERIC(16,2);
UPDATE "OrderItem" SET "totalExact" = "total"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "OrderItem" WHERE "totalExact"::float8 IS DISTINCT FROM "total") THEN
        RAISE EXCEPTION 'Review OrderItem.total precision before migrating';
    END IF;
END $$;
ALTER TABLE "OrderItem" ADD CHECK ("totalExact" >= 0 AND "totalExact" < 'NaN'::numeric);
ALTER TABLE "OrderItem" ALTER COLUMN "totalExact" SET NOT NULL, ALTER COLUMN "total" SET DEFAULT 0;
CREATE FUNCTION mirror_OrderItem() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."unitPrice" := NEW."unitPriceExact";
    NEW."total" := NEW."totalExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_OrderItem BEFORE INSERT OR UPDATE ON "OrderItem" FOR EACH ROW EXECUTE FUNCTION mirror_OrderItem();

ALTER TABLE "InkPurchase" ADD COLUMN "subtotalExact" NUMERIC(16,2);
UPDATE "InkPurchase" SET "subtotalExact" = "subtotal"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "InkPurchase" WHERE "subtotalExact"::float8 IS DISTINCT FROM "subtotal") THEN
        RAISE EXCEPTION 'Review InkPurchase.subtotal precision before migrating';
    END IF;
END $$;
ALTER TABLE "InkPurchase" ADD CHECK ("subtotalExact" >= 0 AND "subtotalExact" < 'NaN'::numeric);
ALTER TABLE "InkPurchase" ALTER COLUMN "subtotalExact" SET NOT NULL, ALTER COLUMN "subtotal" SET DEFAULT 0;
ALTER TABLE "InkPurchase" ADD COLUMN "taxExact" NUMERIC(16,2);
UPDATE "InkPurchase" SET "taxExact" = "tax"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "InkPurchase" WHERE "taxExact"::float8 IS DISTINCT FROM "tax") THEN
        RAISE EXCEPTION 'Review InkPurchase.tax precision before migrating';
    END IF;
END $$;
ALTER TABLE "InkPurchase" ADD CHECK ("taxExact" >= 0 AND "taxExact" < 'NaN'::numeric);
ALTER TABLE "InkPurchase" ALTER COLUMN "taxExact" SET NOT NULL, ALTER COLUMN "tax" SET DEFAULT 0;
ALTER TABLE "InkPurchase" ADD COLUMN "shippingExact" NUMERIC(16,2);
UPDATE "InkPurchase" SET "shippingExact" = "shipping"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "InkPurchase" WHERE "shippingExact"::float8 IS DISTINCT FROM "shipping") THEN
        RAISE EXCEPTION 'Review InkPurchase.shipping precision before migrating';
    END IF;
END $$;
ALTER TABLE "InkPurchase" ADD CHECK ("shippingExact" >= 0 AND "shippingExact" < 'NaN'::numeric);
ALTER TABLE "InkPurchase" ALTER COLUMN "shippingExact" SET NOT NULL, ALTER COLUMN "shipping" SET DEFAULT 0;
ALTER TABLE "InkPurchase" ADD COLUMN "totalExact" NUMERIC(16,2);
UPDATE "InkPurchase" SET "totalExact" = "total"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "InkPurchase" WHERE "totalExact"::float8 IS DISTINCT FROM "total") THEN
        RAISE EXCEPTION 'Review InkPurchase.total precision before migrating';
    END IF;
END $$;
ALTER TABLE "InkPurchase" ADD CHECK ("totalExact" >= 0 AND "totalExact" < 'NaN'::numeric);
ALTER TABLE "InkPurchase" ALTER COLUMN "totalExact" SET NOT NULL, ALTER COLUMN "total" SET DEFAULT 0;
CREATE FUNCTION mirror_InkPurchase() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."subtotal" := NEW."subtotalExact";
    NEW."tax" := NEW."taxExact";
    NEW."shipping" := NEW."shippingExact";
    NEW."total" := NEW."totalExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_InkPurchase BEFORE INSERT OR UPDATE ON "InkPurchase" FOR EACH ROW EXECUTE FUNCTION mirror_InkPurchase();

ALTER TABLE "Service" ADD COLUMN "basePriceExact" NUMERIC(16,2);
UPDATE "Service" SET "basePriceExact" = "basePrice"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "Service" WHERE "basePriceExact"::float8 IS DISTINCT FROM "basePrice") THEN
        RAISE EXCEPTION 'Review Service.basePrice precision before migrating';
    END IF;
END $$;
ALTER TABLE "Service" ADD CHECK ("basePriceExact" >= 0 AND "basePriceExact" < 'NaN'::numeric);
CREATE FUNCTION mirror_Service() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."basePrice" := NEW."basePriceExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_Service BEFORE INSERT OR UPDATE ON "Service" FOR EACH ROW EXECUTE FUNCTION mirror_Service();

ALTER TABLE "Service" ADD COLUMN "submissionId" TEXT UNIQUE;
ALTER TABLE "WeddingCard" ADD COLUMN "priceFromExact" NUMERIC(16,2);
UPDATE "WeddingCard" SET "priceFromExact" = "priceFrom"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "WeddingCard" WHERE "priceFromExact"::float8 IS DISTINCT FROM "priceFrom") THEN
        RAISE EXCEPTION 'Review WeddingCard.priceFrom precision before migrating';
    END IF;
END $$;
ALTER TABLE "WeddingCard" ADD CHECK ("priceFromExact" >= 0 AND "priceFromExact" < 'NaN'::numeric);
CREATE FUNCTION mirror_WeddingCard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."priceFrom" := NEW."priceFromExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_WeddingCard BEFORE INSERT OR UPDATE ON "WeddingCard" FOR EACH ROW EXECUTE FUNCTION mirror_WeddingCard();

ALTER TABLE "WeddingCard" ADD COLUMN "submissionId" TEXT UNIQUE;
ALTER TABLE "StockHistory" ADD COLUMN "unitPriceExact" NUMERIC(16,2);
UPDATE "StockHistory" SET "unitPriceExact" = "unitPrice"::text::numeric;
DO $$ BEGIN
    IF EXISTS (SELECT FROM "StockHistory" WHERE "unitPriceExact"::float8 IS DISTINCT FROM "unitPrice") THEN
        RAISE EXCEPTION 'Review StockHistory.unitPrice precision before migrating';
    END IF;
END $$;
ALTER TABLE "StockHistory" ADD CHECK ("unitPriceExact" >= 0 AND "unitPriceExact" < 'NaN'::numeric);
ALTER TABLE "StockHistory" ALTER COLUMN "unitPriceExact" SET NOT NULL, ALTER COLUMN "unitPrice" SET DEFAULT 0;
ALTER TABLE "StockHistory" ALTER COLUMN "unitPriceExact" SET DEFAULT 0;
CREATE FUNCTION mirror_StockHistory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW."unitPrice" := NEW."unitPriceExact";
    RETURN NEW;
END $$;
CREATE TRIGGER mirror_StockHistory BEFORE INSERT OR UPDATE ON "StockHistory" FOR EACH ROW EXECUTE FUNCTION mirror_StockHistory();

ALTER TABLE "StockHistory" ADD COLUMN "submissionId" TEXT UNIQUE;

ALTER TABLE "Order" ADD COLUMN "customerSnapshot" JSONB,
 ADD COLUMN "agreedPrice" NUMERIC(16,2), ADD COLUMN "advanceAmount" NUMERIC(16,2),
 ADD CHECK ("agreedPrice" >= 0 AND "advanceAmount" BETWEEN 0 AND "totalExact");
UPDATE "Order" SET "agreedPrice"=(print->>'agreedPrice')::numeric,
 "advanceAmount"=(print->>'advanceAmount')::numeric WHERE print ? 'agreedPrice';
ALTER TABLE "Order" ADD CHECK ("agreedPrice" IS NULL OR
 ("agreedPrice" = (print->>'agreedPrice')::numeric AND "advanceAmount" = (print->>'advanceAmount')::numeric
 AND (print->>'quantity')::integer > 0 AND "totalExact" = "agreedPrice" * (print->>'quantity')::integer));
ALTER TABLE "OrderItem" ADD CHECK (quantity > 0 AND "totalExact" = quantity * "unitPriceExact");
ALTER TABLE "InkPurchase" ADD CHECK ("totalExact" = "subtotalExact" + "taxExact" + "shippingExact");
ALTER TABLE "Service" ADD CHECK (stock >= 0);
ALTER TABLE "WeddingCard" ADD CHECK (stock >= 0);
ALTER TABLE "StockHistory" ADD CHECK (quantity > 0);
CREATE INDEX "StockHistory_cardId_idx" ON "StockHistory" ("cardId");
-- Old hard deletes may have left orphan movements. Enforce future references without inventing links.
ALTER TABLE "StockHistory" ADD CONSTRAINT "StockHistory_cardId_fkey" FOREIGN KEY ("cardId")
 REFERENCES "WeddingCard"(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM "StockHistory" h LEFT JOIN "WeddingCard" c ON c.id=h."cardId"
                WHERE h."cardId" IS NOT NULL AND c.id IS NULL) THEN
   ALTER TABLE "StockHistory" VALIDATE CONSTRAINT "StockHistory_cardId_fkey";
 END IF;
END $$;
ALTER TABLE "Customer" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
-- Preserve the last known details of existing linked customers before future edits.
UPDATE "Order" o SET "customerSnapshot"=to_jsonb(c) FROM "Customer" c WHERE c.id=o."customerId";
COMMIT;
