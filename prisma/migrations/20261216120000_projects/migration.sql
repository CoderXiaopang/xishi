-- AlterTable
ALTER TABLE "todo" ADD COLUMN     "projectId" INTEGER;

-- CreateTable
CREATE TABLE "project" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "icon" VARCHAR(255) NOT NULL DEFAULT '',
    "color" VARCHAR(32) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(16) NOT NULL DEFAULT 'active',
    "dueAt" TIMESTAMPTZ(6),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "accountId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projectNote" (
    "projectId" INTEGER NOT NULL,
    "noteId" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projectNote_pkey" PRIMARY KEY ("projectId","noteId")
);

-- CreateTable
CREATE TABLE "projectLink" (
    "id" SERIAL NOT NULL,
    "projectId" INTEGER NOT NULL,
    "url" VARCHAR(2000) NOT NULL,
    "title" VARCHAR(500) NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "projectLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_accountId_status_idx" ON "project"("accountId", "status");

-- CreateIndex
CREATE INDEX "projectNote_noteId_idx" ON "projectNote"("noteId");

-- CreateIndex
CREATE INDEX "projectLink_projectId_idx" ON "projectLink"("projectId");

-- CreateIndex
CREATE INDEX "todo_projectId_idx" ON "todo"("projectId");

-- AddForeignKey
ALTER TABLE "todo" ADD CONSTRAINT "todo_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projectNote" ADD CONSTRAINT "projectNote_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projectNote" ADD CONSTRAINT "projectNote_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projectLink" ADD CONSTRAINT "projectLink_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

