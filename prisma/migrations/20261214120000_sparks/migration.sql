-- Sparks: kind, settled note, and links between sparks and notes
ALTER TABLE "notes" ADD COLUMN "sparkKind" VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE "notes" ADD COLUMN "settledNoteId" INTEGER;

CREATE TABLE "sparkLink" (
    "id" SERIAL NOT NULL,
    "accountId" INTEGER NOT NULL,
    "sourceId" INTEGER NOT NULL,
    "targetId" INTEGER NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'suggested',
    "score" DOUBLE PRECISION,
    "origin" VARCHAR(16) NOT NULL DEFAULT 'auto',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "sparkLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sparkLink_sourceId_targetId_key" ON "sparkLink"("sourceId", "targetId");
CREATE INDEX "sparkLink_accountId_idx" ON "sparkLink"("accountId");
CREATE INDEX "sparkLink_targetId_idx" ON "sparkLink"("targetId");
ALTER TABLE "sparkLink" ADD CONSTRAINT "sparkLink_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sparkLink" ADD CONSTRAINT "sparkLink_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
