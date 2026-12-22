-- Add remindedAt timestamp to todo for one-shot due reminder delivery
ALTER TABLE "todo" ADD COLUMN IF NOT EXISTS "remindedAt" TIMESTAMPTZ(6);
CREATE INDEX IF NOT EXISTS "todo_status_dueAt_idx" ON "todo"("status", "dueAt");
