import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { notebookSchema } from '@shared/lib/prismaZodType';
import { validateParent, collectDescendantIds } from '../lib/notebookTree';
import { noteListOutline } from '@shared/lib/noteOutline';
import { countWords } from '@shared/lib/noteStats';
import { NoteType } from '@shared/lib/types';
import { Prisma } from '@prisma/client';
import { buildSmartWhere, smartRulesSchema } from '@shared/lib/smartRules';

const noteListItemSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  snippet: z.string(),
  type: z.number().int(),
  isTop: z.boolean(),
  isStarred: z.boolean(),
  color: z.string(),
  wordCount: z.number().int(),
  notebookId: z.number().int().nullable(),
  notebookName: z.string().nullable(),
  remindAt: z.date().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const notebookWithCountSchema = notebookSchema.merge(z.object({ noteCount: z.number().int() }));

const nameSchema = z.string().trim().min(1).max(255);

async function loadUserNotebooks(accountId: number) {
  return prisma.notebook.findMany({
    where: { accountId },
    select: { id: true, parentId: true, shelfId: true },
  });
}

async function assertShelfOwned(accountId: number, shelfId: number | null | undefined) {
  if (shelfId == null) return;
  const shelf = await prisma.shelf.findFirst({ where: { id: shelfId, accountId }, select: { id: true } });
  if (!shelf) throw new Error('Drawer not found');
}

export const notebookRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/notebooks/list', summary: 'List notebooks (flat, with parentId)', protect: true, tags: ['Notebook'] } })
    .input(z.void())
    .output(z.array(notebookWithCountSchema))
    .query(async function ({ ctx }) {
      const notebooks = await prisma.notebook.findMany({
        where: { accountId: Number(ctx.id) },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        include: { _count: { select: { notes: { where: { isRecycle: false } } } } },
      });
      return notebooks.map(({ _count, ...nb }) => ({ ...nb, noteCount: _count.notes }));
    }),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/create', summary: 'Create notebook', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        name: nameSchema,
        parentId: z.number().int().nullable().default(null),
        icon: z.string().max(255).default(''),
        color: z.string().max(64).default(''),
        shelfId: z.number().int().nullable().default(null),
      }),
    )
    .output(notebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const error = validateParent(await loadUserNotebooks(accountId), null, input.parentId);
      if (error) throw new Error(error);
      await assertShelfOwned(accountId, input.shelfId);
      // only top-level notebooks sit in a drawer
      if (input.parentId != null) input.shelfId = null;

      const last = await prisma.notebook.findFirst({
        where: { accountId, parentId: input.parentId },
        orderBy: { sortOrder: 'desc' },
        select: { sortOrder: true },
      });
      return prisma.notebook.create({
        data: { ...input, accountId, sortOrder: (last?.sortOrder ?? -1) + 1 },
      });
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/update', summary: 'Rename, re-icon, re-parent or reorder a notebook', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        id: z.number().int(),
        name: nameSchema.optional(),
        icon: z.string().max(255).optional(),
        color: z.string().max(64).optional(),
        parentId: z.number().int().nullable().optional(),
        sortOrder: z.number().int().optional(),
        shelfId: z.number().int().nullable().optional(),
      }),
    )
    .output(notebookSchema)
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const { id, ...data } = input;
      const all = await loadUserNotebooks(accountId);
      if (!all.some((nb) => nb.id === id)) throw new Error('Notebook not found');
      if (data.shelfId !== undefined) await assertShelfOwned(accountId, data.shelfId);
      // moving under another notebook takes it out of its drawer
      if (data.parentId != null) data.shelfId = null;

      if (data.parentId !== undefined) {
        const error = validateParent(all, id, data.parentId);
        if (error) throw new Error(error);
      }
      return prisma.notebook.update({ where: { id, accountId }, data });
    }),

  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/delete', summary: 'Delete an empty notebook', protect: true, tags: ['Notebook'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const notebook = await prisma.notebook.findFirst({
        where: { id: input.id, accountId },
        include: { _count: { select: { children: true, notes: { where: { isRecycle: false } } } } },
      });
      if (!notebook) throw new Error('Notebook not found');
      if (notebook._count.children > 0) throw new Error('Delete or move its sub-notebooks first');
      if (notebook._count.notes > 0) throw new Error('Move or delete its notes first');

      // Notes already in the recycle bin keep existing; the FK sets their notebookId to null.
      await prisma.notebook.delete({ where: { id: input.id, accountId } });
      return true;
    }),

  noteList: authProcedure
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/note-list', summary: 'Lightweight note list (title + snippet) for the notes workspace', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        /** a notebook id, or one of the special views */
        notebookId: z.number().int().nullable().default(null),
        /** every notebook in a drawer (and their sub-notebooks) */
        shelfId: z.number().int().nullable().default(null),
        /** a smart notebook: notes matching its rules */
        smartId: z.number().int().nullable().default(null),
        view: z.enum(['all', 'recent', 'pinned', 'unfiled', 'starred', 'reminders']).default('all'),
        includeSubNotebooks: z.boolean().default(true),
        searchText: z.string().max(200).default(''),
        sort: z.enum(['updated', 'created', 'title']).default('updated'),
        page: z.number().int().min(1).default(1),
        size: z.number().int().min(1).max(200).default(50),
      }),
    )
    .output(z.object({ items: z.array(noteListItemSchema), total: z.number().int() }))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      const where: Prisma.notesWhereInput = { accountId, isRecycle: false, isArchived: false };
      if (input.smartId != null) {
        const smart = await prisma.smartNotebook.findFirst({ where: { id: input.smartId, accountId } });
        if (!smart) throw new Error('Smart notebook not found');
        const rules = smartRulesSchema.safeParse(smart.rules);
        if (!rules.success) return { items: [], total: 0 };
        const all = await loadUserNotebooks(accountId);
        where.AND = [buildSmartWhere(rules.data, { notebookIds: (id) => collectDescendantIds(all, id) }) as Prisma.notesWhereInput];
      } else if (input.shelfId != null) {
        const all = await loadUserNotebooks(accountId);
        const ids = all.filter((nb) => nb.shelfId === input.shelfId && nb.parentId == null).flatMap((nb) => collectDescendantIds(all, nb.id));
        where.notebookId = { in: ids };
        where.type = { in: [NoteType.NOTE, NoteType.BLINKO] };
      } else if (input.notebookId != null) {
        const ids = input.includeSubNotebooks ? collectDescendantIds(await loadUserNotebooks(accountId), input.notebookId) : [input.notebookId];
        where.notebookId = { in: ids };
        // inside a notebook show everything the user filed there except legacy todo notes
        where.type = { in: [NoteType.NOTE, NoteType.BLINKO] };
      } else {
        where.type = NoteType.NOTE;
        if (input.view === 'pinned') where.isTop = true;
        if (input.view === 'unfiled') where.notebookId = null;
        if (input.view === 'starred') {
          // starred notes and starred sparks together
          where.type = { in: [NoteType.NOTE, NoteType.BLINKO] };
          where.isStarred = true;
        }
        if (input.view === 'reminders') {
          where.type = { in: [NoteType.NOTE, NoteType.BLINKO] };
          where.remindAt = { not: null };
        }
      }
      const q = input.searchText.trim();
      if (q) where.OR = [{ content: { contains: q, mode: 'insensitive' } }, { title: { contains: q, mode: 'insensitive' } }];

      const recent = input.view === 'recent' && input.notebookId == null;
      const byTitle = input.sort === 'title';
      const orderBy: Prisma.notesOrderByWithRelationInput[] = recent
        ? [{ updatedAt: 'desc' }]
        : input.view === 'reminders' && input.notebookId == null && input.smartId == null && input.shelfId == null
        ? [{ remindAt: 'asc' }]
        : [{ isTop: 'desc' }, input.sort === 'created' ? { createdAt: 'desc' } : { updatedAt: 'desc' }];
      const take = recent ? Math.min(input.size, 30) : byTitle ? 1000 : input.size;
      const skip = recent || byTitle ? 0 : (input.page - 1) * input.size;

      const [rows, total] = await Promise.all([
        prisma.notes.findMany({
          where,
          orderBy,
          skip,
          take,
          select: { id: true, title: true, content: true, type: true, isTop: true, isStarred: true, color: true, remindAt: true, notebookId: true, createdAt: true, updatedAt: true, notebook: { select: { name: true } } },
        }),
        recent ? Promise.resolve(0) : prisma.notes.count({ where }),
      ]);
      let items = rows.map(({ content, title, notebook, ...r }) => ({
        ...r,
        isStarred: r.isStarred ?? false,
        color: r.color ?? '',
        remindAt: r.remindAt ?? null,
        ...noteListOutline(title, content),
        wordCount: countWords(content),
        notebookName: notebook?.name ?? null,
      }));
      if (byTitle) {
        items.sort((a, b) => Number(b.isTop) - Number(a.isTop) || a.title.localeCompare(b.title, 'zh-CN'));
        items = items.slice((input.page - 1) * input.size, input.page * input.size);
      }
      return { items, total: recent ? items.length : total };
    }),

  setNoteFlags: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/note-flags', summary: 'Star / unstar or colour-label notes', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        noteIds: z.array(z.number().int()).min(1).max(1000),
        isStarred: z.boolean().optional(),
        color: z.string().max(32).optional(),
      }),
    )
    .output(z.object({ count: z.number().int() }))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      if (input.isStarred === undefined && input.color === undefined) return { count: 0 };
      // Raw SQL: starring or colouring a note is not an edit, so updatedAt stays.
      const count = await prisma.$executeRaw`
        UPDATE "notes" SET
          "isStarred" = COALESCE(${input.isStarred ?? null}::boolean, "isStarred"),
          "color" = COALESCE(${input.color ?? null}::varchar, "color")
        WHERE "id" = ANY(${input.noteIds}::int[]) AND "accountId" = ${accountId}`;
      return { count };
    }),

  moveNotes: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/notebooks/move-notes', summary: 'Move notes into a notebook (null = no notebook)', protect: true, tags: ['Notebook'] } })
    .input(
      z.object({
        noteIds: z.array(z.number().int()).min(1).max(1000),
        notebookId: z.number().int().nullable(),
      }),
    )
    .output(z.object({ count: z.number().int() }))
    .mutation(async function ({ input, ctx }) {
      const accountId = Number(ctx.id);
      if (input.notebookId != null) {
        const target = await prisma.notebook.findFirst({ where: { id: input.notebookId, accountId }, select: { id: true } });
        if (!target) throw new Error('Notebook not found');
      }
      // Raw SQL on purpose: Prisma's @updatedAt would bump updatedAt, and filing a note is not an edit.
      const count = await prisma.$executeRaw`
        UPDATE "notes" SET "notebookId" = ${input.notebookId}
        WHERE "id" = ANY(${input.noteIds}::int[]) AND "accountId" = ${accountId}`;
      return { count };
    }),
});
