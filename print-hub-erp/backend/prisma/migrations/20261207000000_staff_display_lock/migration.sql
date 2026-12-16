BEGIN;
ALTER TABLE "User"
  ADD COLUMN "displayPinHash" TEXT,
  ADD COLUMN "pinFailures" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pinBlockedUntil" TIMESTAMP(3);
ALTER TABLE "AuthSession"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "displayHash" CHAR(64);
CREATE UNIQUE INDEX "AuthSession_displayHash_key" ON "AuthSession"("displayHash");
COMMIT;
