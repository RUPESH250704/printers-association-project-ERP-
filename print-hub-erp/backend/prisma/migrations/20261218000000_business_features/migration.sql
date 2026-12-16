BEGIN;
ALTER TABLE "Customer" ADD COLUMN "submissionId" TEXT UNIQUE;
ALTER TABLE "WeddingCard" ADD COLUMN "minimumStock" INTEGER CHECK ("minimumStock" >= 0);
ALTER TABLE "Service" ADD COLUMN "minimumStock" INTEGER CHECK ("minimumStock" >= 0);
CREATE TABLE "Payment" (
    id SERIAL PRIMARY KEY, "orderId" INTEGER NOT NULL REFERENCES "Order"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    "submissionId" TEXT NOT NULL UNIQUE, amount NUMERIC(16,2) NOT NULL,
    method TEXT CHECK (method IN ('Cash','UPI','Card','Bank transfer')), "paidOn" DATE,
    reference TEXT, notes TEXT, advance BOOLEAN NOT NULL DEFAULT false,
    "reversalOf" INTEGER UNIQUE REFERENCES "Payment"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((amount > 0 AND "reversalOf" IS NULL) OR (amount < 0 AND "reversalOf" IS NOT NULL)),
    CHECK (advance OR (method IS NOT NULL AND "paidOn" IS NOT NULL))
);
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");
CREATE INDEX "Payment_paidOn_idx" ON "Payment"("paidOn");
-- Prior records prove the advance only, not a receipt date, tender or final payment.
INSERT INTO "Payment" ("orderId","submissionId",amount,advance)
 SELECT id,'opening-' || id,"advanceAmount",true FROM "Order" WHERE "advanceAmount">0;
CREATE TABLE "Invoice" (
    id SERIAL PRIMARY KEY, "orderId" INTEGER NOT NULL UNIQUE REFERENCES "Order"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    snapshot JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "Activity" (
    id SERIAL PRIMARY KEY, "employeeId" INTEGER NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    action TEXT NOT NULL, "recordId" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE FUNCTION preserve_financial_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'History is append only';
END $$;
CREATE TRIGGER protect_payments BEFORE UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION preserve_financial_history();
CREATE TRIGGER protect_invoices BEFORE UPDATE OR DELETE ON "Invoice" FOR EACH ROW EXECUTE FUNCTION preserve_financial_history();
CREATE TRIGGER protect_activity BEFORE UPDATE OR DELETE ON "Activity" FOR EACH ROW EXECUTE FUNCTION preserve_financial_history();
COMMIT;
