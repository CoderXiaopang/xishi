-- Deduplicate any existing (noteId, version) collisions before enforcing uniqueness.
-- Keep the most recent row (highest id) for each (noteId, version) pair.
DELETE FROM "noteHistory" a
USING "noteHistory" b
WHERE a."noteId" = b."noteId"
  AND a."version" = b."version"
  AND a."id" < b."id";

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "noteHistory_noteId_version_key" ON "noteHistory"("noteId", "version");
