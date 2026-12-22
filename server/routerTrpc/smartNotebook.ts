import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { Prisma } from '@prisma/client';
import { buildSmartWhere, smartRulesSchema, SmartRules } from '@shared/lib/smartRules';
import { collectDescendantIds } from '../lib/notebookTree';

const nameSchema = z.string().trim().min(1).max(255);
const smartOut = z.object({ id: z.number().int(), name: z.string(), icon: z.string(), rules: smartRulesSchema, sortOrder: z.number().int(), noteCount: z.number().int() });

async function countMatches(accountId: number, rules: SmartRules, allNotebooks?: { id: number; parentId: number | null }[]) {
  const all = allNotebooks ?? (await prisma.notebook.findMany({ where: { accountId }, select: { id: true, parentId: true } }));
  const where: Prisma.notesWhereInput = {
    accountId,
    isRecycle: false,
    isArchived: false,
    AND: [buildSmartWhere(rules, { notebookIds: (id) => collectDescendantIds(all, id) }) as Prisma.notesWhereInput],
  };
  return prisma.notes.count({ where });
}

async function assertNotebooksOwned(accountId: number, rules: SmartRules) {
  const ids = rules.conditions.flatMap((c) => (c.field === 'notebook' ? [c.value] : []));
  if (!ids.length) return;
  const n = await prisma.notebook.count({ where: { id: { in: ids }, accountId } });
  if (n !== new Set(ids).size) throw new Error('Notebook not found');
}

/** Smart notebooks: saved rules; matching notes show up without being moved. */
export const smartNotebookRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/smart-notebooks/list', summary: 'List smart notebooks with their note counts', protect: true, tags: ['SmartNotebook'] } })
    .input(z.void())
    .output(z.array(smartOut))
    .query(async ({ ctx }) => {
      const accountId = Number(ctx.id);
      const [rows, allNotebooks] = await Promise.all([
        prisma.smartNotebook.findMany({ where: { accountId }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
        prisma.notebook.findMany({ where: { accountId }, select: { id: true, parentId: true } }),
      ]);
      const parsed = rows
        .map((r) => {
          const rules = smartRulesSchema.safeParse(r.rules);
          return rules.success ? { row: r, rules: rules.data } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      return Promise.all(
        parsed.map(async ({ row, rules }) => ({
          id: row.id,
          name: row.name,
          icon: row.icon,
          rules,
          sortOrder: row.sortOrder,
          noteCount: await countMatches(accountId, rules, allNotebooks),
        })),
      );
    }),

  /** How many notes some rules would match, for the editor's live preview. */
  preview: authProcedure
    .meta({ openapi: { method: 'POST', path: '/v1/smart-notebooks/preview', summary: 'Count notes matching rules', protect: true, tags: ['SmartNotebook'] } })
    .input(z.object({ rules: smartRulesSchema }))
    .output(z.object({ count: z.number().int() }))
    .mutation(async ({ input, ctx }) => ({ count: await countMatches(Number(ctx.id), input.rules) })),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/smart-notebooks/create', summary: 'Create a smart notebook', protect: true, tags: ['SmartNotebook'] } })
    .input(z.object({ name: nameSchema, icon: z.string().max(255).default(''), rules: smartRulesSchema }))
    .output(z.object({ id: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      await assertNotebooksOwned(accountId, input.rules);
      const last = await prisma.smartNotebook.findFirst({ where: { accountId }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
      const row = await prisma.smartNotebook.create({ data: { ...input, rules: input.rules as any, accountId, sortOrder: (last?.sortOrder ?? -1) + 1 } });
      return { id: row.id };
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/smart-notebooks/update', summary: 'Change a smart notebook', protect: true, tags: ['SmartNotebook'] } })
    .input(z.object({ id: z.number().int(), name: nameSchema.optional(), icon: z.string().max(255).optional(), rules: smartRulesSchema.optional(), sortOrder: z.number().int().optional() }))
    .output(z.object({ id: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const { id, ...data } = input;
      const found = await prisma.smartNotebook.findFirst({ where: { id, accountId }, select: { id: true } });
      if (!found) throw new Error('Smart notebook not found');
      if (data.rules) await assertNotebooksOwned(accountId, data.rules);
      await prisma.smartNotebook.update({ where: { id }, data: { ...data, ...(data.rules ? { rules: data.rules as any } : {}) } });
      return { id };
    }),

  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/smart-notebooks/delete', summary: 'Delete a smart notebook (notes are not touched)', protect: true, tags: ['SmartNotebook'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      const n = await prisma.smartNotebook.deleteMany({ where: { id: input.id, accountId: Number(ctx.id) } });
      if (!n.count) throw new Error('Smart notebook not found');
      return true;
    }),
});
