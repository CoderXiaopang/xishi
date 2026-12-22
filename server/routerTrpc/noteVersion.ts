import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { countWords } from '@shared/lib/noteStats';

const versionOut = z.object({
  version: z.number().int(),
  title: z.string(),
  content: z.string(),
  wordCount: z.number().int(),
  createdAt: z.date(),
});

const MAX_VERSIONS_PER_NOTE = 200;
const MAX_VERSION_RETRIES = 3;

function isUniqueVersionConflict(err: unknown) {
  return (err as any)?.code === 'P2002';
}

async function createNextVersion(
  note: { id: number; content: string; title: string; type: number; isArchived: boolean; isTop: boolean; isShare: boolean; isRecycle: boolean },
  accountId: number,
  dedupeSameContent: boolean,
): Promise<number> {
  for (let attempt = 0; attempt < MAX_VERSION_RETRIES; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const latest = await tx.noteHistory.findFirst({
          where: { noteId: note.id },
          orderBy: { version: 'desc' },
          select: { version: true, content: true },
        });
        if (dedupeSameContent && latest && latest.content === note.content) return latest.version;
        const version = (latest?.version ?? 0) + 1;
        await tx.noteHistory.create({
          data: {
            noteId: note.id,
            content: note.content,
            version,
            accountId,
            metadata: {
              type: note.type,
              isArchived: note.isArchived,
              isTop: note.isTop,
              isShare: note.isShare,
              isRecycle: note.isRecycle,
              title: note.title ?? '',
            },
          },
        });
        if (version > MAX_VERSIONS_PER_NOTE) {
          await tx.noteHistory.deleteMany({
            where: { noteId: note.id, version: { lte: version - MAX_VERSIONS_PER_NOTE } },
          });
        }
        return version;
      });
    } catch (err) {
      if (isUniqueVersionConflict(err) && attempt < MAX_VERSION_RETRIES - 1) continue;
      throw err;
    }
  }
  throw new Error('Could not allocate note version');
}

/** Saved versions of a note (taken before edits, at most one per editing burst), and restoring one. */
export const noteVersionRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/note-versions/list', summary: 'Saved versions of a note, newest first', protect: true, tags: ['Note'] } })
    .input(z.object({ noteId: z.number().int() }))
    .output(z.array(versionOut))
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const note = await prisma.notes.findFirst({ where: { id: input.noteId, accountId }, select: { id: true } });
      if (!note) throw new Error('Note not found');
      const rows = await prisma.noteHistory.findMany({
        where: { noteId: input.noteId },
        orderBy: { version: 'desc' },
        take: 200,
        select: { version: true, content: true, metadata: true, createdAt: true },
      });
      return rows.map((r) => ({
        version: r.version,
        title: String((r.metadata as any)?.title ?? ''),
        content: r.content,
        wordCount: countWords(r.content),
        createdAt: r.createdAt,
      }));
    }),

  /** Keep what the note says now as a version (before a big change such as an AI rewrite). */
  snapshot: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/note-versions/snapshot', summary: 'Save the current text of a note as a version', protect: true, tags: ['Note'] } })
    .input(z.object({ noteId: z.number().int() }))
    .output(z.object({ version: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const note = await prisma.notes.findFirst({
        where: { id: input.noteId, accountId },
        select: { id: true, content: true, title: true, type: true, isArchived: true, isTop: true, isShare: true, isRecycle: true },
      });
      if (!note) throw new Error('Note not found');
      const version = await createNextVersion(note, accountId, true);
      return { version };
    }),

  /**
   * Put a saved version back. What the note says now is kept as a new version
   * first, so a restore can itself be undone.
   */
  restore: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/note-versions/restore', summary: 'Restore a saved version of a note', protect: true, tags: ['Note'] } })
    .input(z.object({ noteId: z.number().int(), version: z.number().int() }))
    .output(z.object({ version: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const note = await prisma.notes.findFirst({
        where: { id: input.noteId, accountId },
        select: { id: true, content: true, title: true, type: true, isArchived: true, isTop: true, isShare: true, isRecycle: true },
      });
      if (!note) throw new Error('Note not found');
      const target = await prisma.noteHistory.findFirst({ where: { noteId: note.id, version: input.version } });
      if (!target) throw new Error('Version not found');

      const saved = await createNextVersion(note, accountId, false);

      // through the normal save path, so tags and references follow the restored text
      const { userCaller } = await import('./_app');
      const title = (target.metadata as any)?.title;
      await userCaller(ctx as any).notes.upsert({ id: note.id, content: target.content, ...(typeof title === 'string' ? { title } : {}) } as any);
      return { version: saved };
    }),
});
