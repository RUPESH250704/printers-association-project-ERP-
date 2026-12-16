CREATE TABLE "StoredFile" (
    key TEXT PRIMARY KEY,
    "ownerId" INTEGER NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    digest TEXT NOT NULL,
    linked BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StoredFile_linked_createdAt_idx" ON "StoredFile"(linked,"createdAt");
