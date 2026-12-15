-- Drawers for notebooks, smart notebooks, note reminders
CREATE TABLE "shelf" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "icon" VARCHAR NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "accountId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "shelf_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "shelf_accountId_idx" ON "shelf"("accountId");

ALTER TABLE "notebook" ADD COLUMN "shelfId" INTEGER;
ALTER TABLE "notebook" ADD CONSTRAINT "notebook_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "shelf"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "smartNotebook" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "icon" VARCHAR NOT NULL DEFAULT '',
    "rules" JSON NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "accountId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "smartNotebook_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "smartNotebook_accountId_idx" ON "smartNotebook"("accountId");

ALTER TABLE "notes" ADD COLUMN "remindAt" TIMESTAMPTZ(6);
ALTER TABLE "notes" ADD COLUMN "remindedAt" TIMESTAMPTZ(6);
CREATE INDEX "notes_remindAt_idx" ON "notes"("remindAt");
