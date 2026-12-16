import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { isYmd } from '@shared/lib/templates';

const nameSchema = z.string().trim().min(1).max(255);
const tplOut = z.object({ id: z.number().int(), name: z.string(), icon: z.string(), title: z.string(), content: z.string() });

/** The user's note templates, and daily notes (one note per day). */
export const templateRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/templates/list', summary: "The user's own note templates", protect: true, tags: ['Template'] } })
    .input(z.void())
    .output(z.array(tplOut))
    .query(async ({ ctx }) =>
      prisma.noteTemplate.findMany({
        where: { accountId: Number(ctx.id) },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, icon: true, title: true, content: true },
      }),
    ),

  /** Save a template; one with the same name is replaced. */
  save: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/templates/save', summary: 'Save a note template', protect: true, tags: ['Template'] } })
    .input(z.object({ name: nameSchema, icon: z.string().max(255).default(''), title: z.string().max(500).default(''), content: z.string().max(200_000) }))
    .output(z.object({ id: z.number().int(), replaced: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const same = await prisma.noteTemplate.findFirst({ where: { accountId, name: input.name }, select: { id: true } });
      if (same) {
        await prisma.noteTemplate.update({ where: { id: same.id }, data: input });
        return { id: same.id, replaced: true };
      }
      const row = await prisma.noteTemplate.create({ data: { ...input, accountId } });
      return { id: row.id, replaced: false };
    }),

  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/templates/delete', summary: 'Delete a note template', protect: true, tags: ['Template'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      const n = await prisma.noteTemplate.deleteMany({ where: { id: input.id, accountId: Number(ctx.id) } });
      if (!n.count) throw new Error('Template not found');
      return true;
    }),

  /**
   * The daily note for a date (the caller's local date), created on first open from the given
   * title and content, in a "journal" notebook that is created when missing.
   */
  daily: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/templates/daily', summary: "Open (or create) a day's daily note", protect: true, tags: ['Template'] } })
    .input(z.object({ date: z.string().refine(isYmd, 'YYYY-MM-DD'), title: z.string().max(500), content: z.string().max(200_000), notebookName: nameSchema }))
    .output(z.object({ id: z.number().int(), created: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const found = await prisma.$queryRaw<{ id: number }[]>`
        SELECT "id" FROM "notes"
        WHERE "accountId" = ${accountId} AND "isRecycle" = false AND "metadata"->>'xishiDaily' = ${input.date}
        ORDER BY "id" ASC LIMIT 1`;
      if (found[0]) return { id: found[0].id, created: false };

      let nb = await prisma.notebook.findFirst({ where: { accountId, name: input.notebookName, parentId: null }, select: { id: true } });
      if (!nb) {
        const last = await prisma.notebook.findFirst({ where: { accountId, parentId: null }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
        nb = await prisma.notebook.create({ data: { name: input.notebookName, icon: '📔', accountId, sortOrder: (last?.sortOrder ?? -1) + 1 }, select: { id: true } });
      }
      const { userCaller } = await import('./_app');
      const note = await userCaller(ctx as any).notes.upsert({
        content: input.content,
        title: input.title,
        type: NoteType.NOTE,
        notebookId: nb.id,
        metadata: { xishiDaily: input.date },
      } as any);
      return { id: note.id, created: true };
    }),
});
