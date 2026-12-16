import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { sampleData } from '@shared/lib/sampleData';
import { parseWikiLinks } from '@shared/lib/wikiLinks';

/** First run: is the account empty, and add sample content to look around with. */
export const onboardingRouter = router({
  status: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/onboarding/status', summary: 'How much the account holds (for the first-run guide)', protect: true, tags: ['Onboarding'] } })
    .input(z.void())
    .output(z.object({ notes: z.number().int() }))
    .query(async ({ ctx }) => ({ notes: await prisma.notes.count({ where: { accountId: Number(ctx.id), isRecycle: false } }) })),

  sample: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/onboarding/sample', summary: 'Add sample notes, a project, tasks and sparks', protect: true, tags: ['Onboarding'] } })
    .input(z.object({ lang: z.enum(['zh', 'en']) }))
    .output(z.object({ welcomeNoteId: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      // only once per account
      const existing = await prisma.project.findFirst({ where: { accountId, name: sampleData(input.lang).project.name }, select: { id: true } });
      if (existing) throw new Error('Sample content is already there');
      const data = sampleData(input.lang);
      const { userCaller } = await import('./_app');
      const caller = userCaller(ctx as any) as any;

      const nb = new Map<string, number>();
      let order = (await prisma.shelf.count({ where: { accountId } })) + 0;
      for (const sh of data.shelves) {
        const shelf = await prisma.shelf.create({ data: { name: sh.name, accountId, sortOrder: order++ } });
        for (const [i, n] of sh.notebooks.entries()) {
          const row = await prisma.notebook.create({ data: { name: n.name, icon: n.icon, shelfId: shelf.id, accountId, sortOrder: i } });
          nb.set(n.name, row.id);
          for (const [j, c] of (n.children ?? []).entries()) {
            const child = await prisma.notebook.create({ data: { name: c.name, icon: c.icon, parentId: row.id, accountId, sortOrder: j } });
            nb.set(c.name, child.id);
          }
        }
      }

      const ids = new Map<string, number>();
      const tomorrow9 = new Date();
      tomorrow9.setDate(tomorrow9.getDate() + 1);
      tomorrow9.setHours(9, 0, 0, 0);
      // reverse, so the welcome note ends up newest
      for (const n of [...data.notes].reverse()) {
        const note = await caller.notes.upsert({ content: n.content, title: n.title, type: NoteType.NOTE, notebookId: n.notebook ? nb.get(n.notebook) ?? null : null });
        ids.set(n.key, note.id);
        await prisma.$executeRaw`
          UPDATE "notes" SET "isStarred" = ${!!n.starred}, "isTop" = ${!!n.pinned}, "color" = ${n.color ?? ''},
            "remindAt" = ${n.remindTomorrow ? tomorrow9 : null}
          WHERE "id" = ${note.id}`;
      }

      for (const s of data.sparks) {
        const note = await caller.notes.upsert({ content: s.content, type: NoteType.BLINKO });
        await prisma.$executeRaw`UPDATE "notes" SET "sparkKind" = ${s.kind} WHERE "id" = ${note.id}`;
      }

      const p = data.project;
      const project = await prisma.project.create({ data: { name: p.name, icon: p.icon, description: p.description, accountId, sortOrder: -1 } });
      await prisma.projectNote.createMany({ data: p.notes.map((k) => ({ projectId: project.id, noteId: ids.get(k)! })).filter((x) => x.noteId), skipDuplicates: true });
      await prisma.projectLink.create({ data: { projectId: project.id, url: p.link.url, title: p.link.title } });
      for (const [i, t] of p.tasks.entries()) {
        const due = t.dueInDays != null ? new Date(Date.now() + t.dueInDays * 86400000) : null;
        if (due) due.setHours(12, 0, 0, 0);
        await prisma.todo.create({
          data: { title: t.title, status: t.done ? 'done' : 'todo', completedAt: t.done ? new Date() : null, dueAt: due, projectId: project.id, accountId, sortOrder: i },
        });
      }

      await prisma.smartNotebook.create({
        data: { name: data.smart.name, accountId, rules: { match: 'all', conditions: [{ field: 'updated', op: 'within', value: 7 }, { field: 'starred', op: 'is', value: true }] } as any },
      });

      // sanity: every [[link]] in the samples points at a sample note
      const titles = new Set(data.notes.map((n) => n.title));
      for (const n of data.notes) for (const l of parseWikiLinks(n.content)) if (!titles.has(l.target)) console.warn('[onboarding] dangling sample link', l.target);

      return { welcomeNoteId: ids.get(data.welcomeKey)! };
    }),
});
