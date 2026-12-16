import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { todoSchema } from '@shared/lib/prismaZodType';
import { noteListOutline } from '@shared/lib/noteOutline';
import { normalizeLinkUrl } from '@shared/lib/projects';

const STATUSES = ['active', 'done', 'archived'] as const;
const nameSchema = z.string().trim().min(1).max(255);

const projectOut = z.object({
  id: z.number().int(),
  name: z.string(),
  icon: z.string(),
  color: z.string(),
  description: z.string(),
  status: z.enum(STATUSES),
  dueAt: z.date().nullable(),
  sortOrder: z.number().int(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

const projectWithCounts = projectOut.extend({
  noteCount: z.number().int(),
  linkCount: z.number().int(),
  todoCount: z.number().int(),
  todoDone: z.number().int(),
});

const SELECT = { id: true, name: true, icon: true, color: true, description: true, status: true, dueAt: true, sortOrder: true, createdAt: true, updatedAt: true } as const;

async function ownedProject(accountId: number, id: number) {
  const p = await prisma.project.findFirst({ where: { id, accountId }, select: SELECT });
  if (!p) throw new Error('Project not found');
  return p as z.infer<typeof projectOut>;
}

/** Notes that belong to this account and are not in the recycle bin. */
async function ownedNoteIds(accountId: number, ids: number[]) {
  if (!ids.length) return [];
  const rows = await prisma.notes.findMany({ where: { id: { in: ids }, accountId }, select: { id: true } });
  return rows.map((r) => r.id);
}

/** Projects: a note can be in several projects; a task in at most one. */
export const projectRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/projects/list', summary: 'List projects with counts', protect: true, tags: ['Project'] } })
    .input(z.void())
    .output(z.array(projectWithCounts))
    .query(async ({ ctx }) => {
      const accountId = Number(ctx.id);
      const rows = await prisma.project.findMany({
        where: { accountId },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { ...SELECT, _count: { select: { links: true, todos: true } } },
      });
      if (!rows.length) return [];
      const ids = rows.map((r) => r.id);
      const [noteCounts, doneCounts] = await Promise.all([
        prisma.projectNote.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, note: { isRecycle: false } }, _count: { _all: true } }),
        prisma.todo.groupBy({ by: ['projectId'], where: { projectId: { in: ids }, status: 'done' }, _count: { _all: true } }),
      ]);
      const notes = new Map(noteCounts.map((c) => [c.projectId, c._count._all]));
      const done = new Map(doneCounts.map((c) => [c.projectId!, c._count._all]));
      return rows.map(({ _count, ...p }) => ({
        ...(p as z.infer<typeof projectOut>),
        noteCount: notes.get(p.id) ?? 0,
        linkCount: _count.links,
        todoCount: _count.todos,
        todoDone: done.get(p.id) ?? 0,
      }));
    }),

  /** One project with its documents, tasks, files (attachments of its documents) and links. */
  detail: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/projects/detail', summary: 'A project with its notes, tasks, files and links', protect: true, tags: ['Project'] } })
    .input(z.object({ id: z.number().int() }))
    .output(
      projectOut.extend({
        notes: z.array(z.object({ id: z.number().int(), title: z.string(), snippet: z.string(), notebookName: z.string().nullable(), updatedAt: z.date() })),
        todos: z.array(todoSchema),
        files: z.array(z.object({ id: z.number().int(), name: z.string(), path: z.string(), size: z.number(), type: z.string(), noteId: z.number().int().nullable(), createdAt: z.date() })),
        links: z.array(z.object({ id: z.number().int(), url: z.string(), title: z.string(), createdAt: z.date() })),
      }),
    )
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const p = await ownedProject(accountId, input.id);
      const [pn, todos, links] = await Promise.all([
        prisma.projectNote.findMany({
          where: { projectId: p.id, note: { isRecycle: false, accountId } },
          select: { note: { select: { id: true, title: true, content: true, updatedAt: true, notebook: { select: { name: true } } } } },
        }),
        prisma.todo.findMany({ where: { projectId: p.id, accountId }, orderBy: [{ status: 'asc' }, { sortOrder: 'asc' }, { id: 'desc' }] }),
        prisma.projectLink.findMany({ where: { projectId: p.id }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, url: true, title: true, createdAt: true } }),
      ]);
      const notes = pn
        .map(({ note }) => ({ id: note.id, ...noteListOutline(note.title ?? '', note.content), notebookName: note.notebook?.name ?? null, updatedAt: note.updatedAt }))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
      const files = notes.length
        ? await prisma.attachments.findMany({
            // the notes are already checked to be this account's
            where: { noteId: { in: notes.map((n) => n.id) } },
            orderBy: { createdAt: 'desc' },
            select: { id: true, name: true, path: true, size: true, type: true, noteId: true, createdAt: true },
          })
        : [];
      return {
        ...p,
        notes: notes.map(({ id, title, snippet, notebookName, updatedAt }) => ({ id, title, snippet, notebookName, updatedAt })),
        todos: todos as any,
        files: files.map((f) => ({ ...f, size: Number(f.size) })),
        links,
      };
    }),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/create', summary: 'Create a project', protect: true, tags: ['Project'] } })
    .input(z.object({ name: nameSchema, icon: z.string().max(255).default(''), color: z.string().max(32).default(''), description: z.string().max(20_000).default(''), dueAt: z.coerce.date().nullable().default(null) }))
    .output(projectOut)
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const first = await prisma.project.findFirst({ where: { accountId }, orderBy: { sortOrder: 'asc' }, select: { sortOrder: true } });
      // new projects go first
      return (await prisma.project.create({ data: { ...input, accountId, sortOrder: (first?.sortOrder ?? 1) - 1 }, select: SELECT })) as any;
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/update', summary: 'Change a project', protect: true, tags: ['Project'] } })
    .input(
      z.object({
        id: z.number().int(),
        name: nameSchema.optional(),
        icon: z.string().max(255).optional(),
        color: z.string().max(32).optional(),
        description: z.string().max(20_000).optional(),
        status: z.enum(STATUSES).optional(),
        dueAt: z.coerce.date().nullable().optional(),
        sortOrder: z.number().int().optional(),
      }),
    )
    .output(projectOut)
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      await ownedProject(Number(ctx.id), id);
      return (await prisma.project.update({ where: { id }, data, select: SELECT })) as any;
    }),

  /** Delete a project. Its notes stay; its tasks stay, without a project. */
  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/delete', summary: 'Delete a project (keeps its notes and tasks)', protect: true, tags: ['Project'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      await ownedProject(Number(ctx.id), input.id);
      await prisma.project.delete({ where: { id: input.id } });
      return true;
    }),

  addNotes: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/add-notes', summary: 'Add notes to a project', protect: true, tags: ['Project'] } })
    .input(z.object({ projectId: z.number().int(), noteIds: z.array(z.number().int()).min(1).max(500) }))
    .output(z.object({ count: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      await ownedProject(accountId, input.projectId);
      const ids = await ownedNoteIds(accountId, input.noteIds);
      if (!ids.length) return { count: 0 };
      const res = await prisma.projectNote.createMany({ data: ids.map((noteId) => ({ projectId: input.projectId, noteId })), skipDuplicates: true });
      return { count: res.count };
    }),

  removeNote: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/remove-note', summary: 'Take a note out of a project (the note stays)', protect: true, tags: ['Project'] } })
    .input(z.object({ projectId: z.number().int(), noteId: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      await ownedProject(Number(ctx.id), input.projectId);
      await prisma.projectNote.deleteMany({ where: { projectId: input.projectId, noteId: input.noteId } });
      return true;
    }),

  /** Which projects a note is in. */
  ofNote: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/projects/of-note', summary: 'Projects a note belongs to', protect: true, tags: ['Project'] } })
    .input(z.object({ noteId: z.number().int() }))
    .output(z.array(z.number().int()))
    .query(async ({ input, ctx }) => {
      const rows = await prisma.projectNote.findMany({ where: { noteId: input.noteId, project: { accountId: Number(ctx.id) } }, select: { projectId: true } });
      return rows.map((r) => r.projectId);
    }),

  /** Put a note in exactly these projects. */
  setNoteProjects: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/set-note-projects', summary: 'Set the projects a note belongs to', protect: true, tags: ['Project'] } })
    .input(z.object({ noteId: z.number().int(), projectIds: z.array(z.number().int()).max(200) }))
    .output(z.array(z.number().int()))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      if (!(await ownedNoteIds(accountId, [input.noteId])).length) throw new Error('Note not found');
      const mine = await prisma.project.findMany({ where: { accountId }, select: { id: true } });
      const allowed = new Set(mine.map((p) => p.id));
      const wanted = [...new Set(input.projectIds)].filter((id) => allowed.has(id));
      await prisma.$transaction([
        prisma.projectNote.deleteMany({ where: { noteId: input.noteId, projectId: { in: [...allowed].filter((id) => !wanted.includes(id)) } } }),
        prisma.projectNote.createMany({ data: wanted.map((projectId) => ({ projectId, noteId: input.noteId })), skipDuplicates: true }),
      ]);
      return wanted;
    }),

  addLink: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/add-link', summary: 'Add a link to a project', protect: true, tags: ['Project'] } })
    .input(z.object({ projectId: z.number().int(), url: z.string().trim().min(1).max(2000), title: z.string().trim().max(500).default('') }))
    .output(z.object({ id: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      await ownedProject(Number(ctx.id), input.projectId);
      const url = normalizeLinkUrl(input.url);
      if (!url) throw new Error('Not a web link');
      const last = await prisma.projectLink.findFirst({ where: { projectId: input.projectId }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
      const row = await prisma.projectLink.create({ data: { projectId: input.projectId, url, title: input.title, sortOrder: (last?.sortOrder ?? -1) + 1 } });
      return { id: row.id };
    }),

  removeLink: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/projects/remove-link', summary: 'Remove a link from a project', protect: true, tags: ['Project'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      const n = await prisma.projectLink.deleteMany({ where: { id: input.id, project: { accountId: Number(ctx.id) } } });
      if (!n.count) throw new Error('Link not found');
      return true;
    }),
});
