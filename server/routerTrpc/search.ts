import { router, authProcedure } from '@server/middleware';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { noteListOutline } from '@shared/lib/noteOutline';
import { plainText, scoreMatch, snippetAround, splitTerms } from '@shared/lib/searchText';

const KINDS = ['note', 'spark', 'task', 'project', 'file', 'notebook'] as const;
const hit = z.object({
  kind: z.enum(KINDS),
  id: z.number().int(),
  title: z.string(),
  snippet: z.string(),
  meta: z.string(),
  noteId: z.number().int().nullable(),
  updatedAt: z.date().nullable(),
});

const like = (t: string) => ({ contains: t, mode: 'insensitive' as const });

/** One search across notes, sparks, tasks, projects, files and notebooks. Every word must match. */
export const searchRouter = router({
  all: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/search/all', summary: 'Search notes, sparks, tasks, projects, files and notebooks', protect: true, tags: ['Search'] } })
    .input(z.object({ q: z.string().max(200), kinds: z.array(z.enum(KINDS)).optional(), limit: z.number().int().min(1).max(50).default(20) }))
    .output(z.object({ terms: z.array(z.string()), hits: z.array(hit), counts: z.record(z.string(), z.number().int()) }))
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const terms = splitTerms(input.q);
      const want = new Set(input.kinds?.length ? input.kinds : KINDS);
      if (!terms.length) return { terms, hits: [], counts: {} };
      const n = input.limit;

      const noteTermMatch = (t: string): Prisma.notesWhereInput => ({
        OR: [{ title: like(t) }, { content: like(t) }, { tags: { some: { tag: { name: like(t) } } } }],
      });
      const noteWhere = (type: number[]): Prisma.notesWhereInput => ({
        accountId,
        isRecycle: false,
        type: { in: type },
        AND: terms.map(noteTermMatch),
      });
      const noteTitleTagWhere = (type: number[]): Prisma.notesWhereInput => ({
        accountId,
        isRecycle: false,
        type: { in: type },
        AND: terms.map((t) => ({ OR: [{ title: like(t) }, { tags: { some: { tag: { name: like(t) } } } }] })),
      });
      const noteSelect = { id: true, title: true, content: true, updatedAt: true, notebook: { select: { name: true } } } as const;

      // Two-pass fetch ensures older notes whose titles or tags match are never crowded out
      // by newer body-only matches before scoring.
      const fetchNotesPrioritized = async (type: number[], take: number) => {
        const fullWhere = noteWhere(type);
        const [titleHits, recentHits, total] = await Promise.all([
          prisma.notes.findMany({ where: noteTitleTagWhere(type), select: noteSelect, orderBy: { updatedAt: 'desc' }, take }),
          prisma.notes.findMany({ where: fullWhere, select: noteSelect, orderBy: { updatedAt: 'desc' }, take }),
          prisma.notes.count({ where: fullWhere }),
        ]);
        const seen = new Set<number>();
        const merged: typeof titleHits = [];
        for (const r of [...titleHits, ...recentHits]) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          merged.push(r);
        }
        return { rows: merged, total };
      };

      const taskWhere: Prisma.todoWhereInput = { accountId, AND: terms.map((t) => ({ OR: [{ title: like(t) }, { description: like(t) }] })) };
      const projectWhere: Prisma.projectWhereInput = { accountId, AND: terms.map((t) => ({ OR: [{ name: like(t) }, { description: like(t) }] })) };
      const fileWhere: Prisma.attachmentsWhereInput = { accountId, NOT: { name: '.folder' }, AND: terms.map((t) => ({ name: like(t) })) };
      const notebookWhere: Prisma.notebookWhereInput = { accountId, AND: terms.map((t) => ({ name: like(t) })) };

      const [noteRes, sparkRes, tasks, taskCount, projects, projectCount, files, fileCount, notebooks, notebookCount] = await Promise.all([
        want.has('note') ? fetchNotesPrioritized([NoteType.NOTE], 200) : { rows: [], total: 0 },
        want.has('spark') ? fetchNotesPrioritized([NoteType.BLINKO], 100) : { rows: [], total: 0 },
        want.has('task')
          ? prisma.todo.findMany({
              where: taskWhere,
              select: { id: true, title: true, description: true, status: true, dueAt: true, noteId: true, updatedAt: true },
              orderBy: { updatedAt: 'desc' },
              take: 100,
            })
          : [],
        want.has('task') ? prisma.todo.count({ where: taskWhere }) : 0,
        want.has('project')
          ? prisma.project.findMany({
              where: projectWhere,
              select: { id: true, name: true, icon: true, description: true, status: true, updatedAt: true },
              take: 50,
            })
          : [],
        want.has('project') ? prisma.project.count({ where: projectWhere }) : 0,
        want.has('file')
          ? prisma.attachments.findMany({
              where: fileWhere,
              select: { id: true, name: true, noteId: true, size: true, updatedAt: true },
              orderBy: { createdAt: 'desc' },
              take: 100,
            })
          : [],
        want.has('file') ? prisma.attachments.count({ where: fileWhere }) : 0,
        want.has('notebook')
          ? prisma.notebook.findMany({ where: notebookWhere, select: { id: true, name: true, icon: true, updatedAt: true }, take: 50 })
          : [],
        want.has('notebook') ? prisma.notebook.count({ where: notebookWhere }) : 0,
      ]);
      const notes = noteRes.rows;
      const sparks = sparkRes.rows;

      type Hit = z.infer<typeof hit> & { score: number };
      const out: Hit[] = [];
      const fromNote = (kind: 'note' | 'spark', r: (typeof notes)[number]) => {
        const title = r.title?.trim() || noteListOutline('', r.content).title;
        const body = plainText(r.content);
        out.push({ kind, id: r.id, title, snippet: snippetAround(body, terms), meta: r.notebook?.name ?? '', noteId: r.id, updatedAt: r.updatedAt, score: scoreMatch(title, body, terms) });
      };
      notes.forEach((r) => fromNote('note', r));
      sparks.forEach((r) => fromNote('spark', r));
      for (const t of tasks)
        out.push({ kind: 'task', id: t.id, title: t.title, snippet: snippetAround(plainText(t.description), terms), meta: t.status, noteId: t.noteId, updatedAt: t.updatedAt, score: scoreMatch(t.title, t.description, terms) });
      for (const p of projects)
        out.push({ kind: 'project', id: p.id, title: `${p.icon ? `${p.icon} ` : ''}${p.name}`, snippet: snippetAround(p.description, terms), meta: p.status, noteId: null, updatedAt: p.updatedAt, score: scoreMatch(p.name, p.description, terms) + 2 });
      for (const f of files) out.push({ kind: 'file', id: f.id, title: f.name, snippet: '', meta: String(Number(f.size)), noteId: f.noteId, updatedAt: f.updatedAt, score: scoreMatch(f.name, '', terms) });
      for (const b of notebooks)
        out.push({ kind: 'notebook', id: b.id, title: `${b.icon ? `${b.icon} ` : ''}${b.name}`, snippet: '', meta: '', noteId: null, updatedAt: b.updatedAt, score: scoreMatch(b.name, '', terms) + 3 });

      const counts: Record<string, number> = {};
      if (noteRes.total) counts.note = noteRes.total;
      if (sparkRes.total) counts.spark = sparkRes.total;
      if (taskCount) counts.task = taskCount;
      if (projectCount) counts.project = projectCount;
      if (fileCount) counts.file = fileCount;
      if (notebookCount) counts.notebook = notebookCount;
      out.sort((a, b) => b.score - a.score || (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
      return { terms, hits: out.slice(0, want.size === 1 ? 50 : n).map(({ score, ...h }) => h), counts };
    }),
});
