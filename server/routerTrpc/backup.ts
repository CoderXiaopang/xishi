import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { prisma } from '@server/prisma';
import { FileService } from '@server/lib/files';
import { EXPORT_DOWNLOAD_TTL_MS, exportDownloadUrl } from '@server/lib/exportDownload';
import { cleanupExpiredExports } from '@server/lib/exportCleanup';
import { UPLOAD_FILE_PATH } from '@shared/lib/pathConstant';
import { exportBackup, importArchive, importMarkdownFile } from '@server/lib/backup';

const summary = z.object({
  mode: z.enum(['backup', 'markdown']),
  notes: z.number().int(),
  notebooks: z.number().int(),
  attachments: z.number().int(),
  tasks: z.number().int(),
  projects: z.number().int(),
  skipped: z.array(z.string()),
});

/** Whole-account backup as a zip, and importing a backup or a Markdown folder. */
export const backupRouter = router({
  export: authProcedure
    .meta({ openapi: { method: 'POST', path: '/v1/backup/export', summary: 'Back up everything as a zip (Markdown + manifest)', protect: true, tags: ['Backup'] } })
    .input(z.void())
    .output(z.object({ downloadUrl: z.string(), notes: z.number().int(), attachments: z.number().int() }))
    .mutation(async ({ ctx }) => {
      const accountId = Number(ctx.id);
      await cleanupExpiredExports().catch(() => {});
      const res = await exportBackup(accountId);
      // Eagerly unlink once the grant expires; startup and later exports sweep leftovers after restarts.
      setTimeout(() => {
        fs.promises.unlink(path.join(UPLOAD_FILE_PATH, res.path)).catch(() => {});
        cleanupExpiredExports().catch(() => {});
      }, EXPORT_DOWNLOAD_TTL_MS).unref?.();
      return { downloadUrl: await exportDownloadUrl(res.path, accountId), notes: res.notes, attachments: res.attachments };
    }),

  /** Import a file uploaded with the normal upload: a .zip (backup or Markdown folder) or one .md file. */
  import: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/backup/import', summary: 'Import a Xishi backup, a Markdown folder (.zip) or a .md file', protect: true, tags: ['Backup'] } })
    .input(z.object({ filePath: z.string().max(1000) }))
    .output(summary)
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      // only a file this account uploaded
      const upload = await prisma.attachments.findFirst({ where: { path: input.filePath, accountId, noteId: null }, select: { id: true, name: true } });
      if (!upload) throw new Error('Upload not found');
      const lower = upload.name.toLowerCase();
      if (!lower.endsWith('.zip') && !lower.endsWith('.md') && !lower.endsWith('.markdown')) throw new Error('Choose a .zip or .md file');
      const { userCaller } = await import('./_app');
      const caller = userCaller(ctx as any) as any;
      const file = await FileService.getFile(input.filePath);
      try {
        return lower.endsWith('.zip') ? await importArchive(file.path, accountId, caller) : await importMarkdownFile(file.path, upload.name, caller);
      } finally {
        if (file.isTemporary && file.cleanup) await file.cleanup().catch(() => {});
        await FileService.deleteFile(input.filePath).catch(() => {});
      }
    }),
});
