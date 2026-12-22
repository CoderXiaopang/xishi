-- Performance indexes for high-frequency note, attachment, tag, and notification queries
CREATE INDEX IF NOT EXISTS "notes_accountId_type_isRecycle_isArchived_idx" ON "notes"("accountId", "type", "isRecycle", "isArchived");
CREATE INDEX IF NOT EXISTS "notes_accountId_updatedAt_idx" ON "notes"("accountId", "updatedAt");
CREATE INDEX IF NOT EXISTS "notes_accountId_isStarred_idx" ON "notes"("accountId", "isStarred");
CREATE INDEX IF NOT EXISTS "notes_accountId_settledNoteId_idx" ON "notes"("accountId", "settledNoteId");
CREATE INDEX IF NOT EXISTS "attachments_noteId_idx" ON "attachments"("noteId");
CREATE INDEX IF NOT EXISTS "attachments_accountId_idx" ON "attachments"("accountId");
CREATE INDEX IF NOT EXISTS "tagsToNote_tagId_idx" ON "tagsToNote"("tagId");
CREATE INDEX IF NOT EXISTS "notifications_accountId_isRead_createdAt_idx" ON "notifications"("accountId", "isRead", "createdAt");

-- Foreign key constraints to accounts (idempotent)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sparkLink_accountId_fkey') THEN
    ALTER TABLE "sparkLink" ADD CONSTRAINT "sparkLink_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'shelf_accountId_fkey') THEN
    ALTER TABLE "shelf" ADD CONSTRAINT "shelf_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'smartNotebook_accountId_fkey') THEN
    ALTER TABLE "smartNotebook" ADD CONSTRAINT "smartNotebook_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'project_accountId_fkey') THEN
    ALTER TABLE "project" ADD CONSTRAINT "project_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'noteTemplate_accountId_fkey') THEN
    ALTER TABLE "noteTemplate" ADD CONSTRAINT "noteTemplate_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
