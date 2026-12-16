BEGIN;
ALTER TABLE "User"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
-- Preserve existing spelling and credentials. Fail atomically if legacy identities
-- collide instead of silently merging or removing accounts.
CREATE UNIQUE INDEX "User_email_normalized_key" ON "User" (lower(btrim("email")));
COMMIT;
