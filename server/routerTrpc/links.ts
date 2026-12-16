import { router, authProcedure } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { noteListOutline } from '@shared/lib/noteOutline';
import { contextAround, normTitle, parseWikiLinks, uniqueTargets } from '@shared/lib/wikiLinks';

const MAX_NOTES = 5000;

/** Every linkable note with the title a [[link]] would use (its own title, else its first line). */
async function titleIndex(accountId: number) {
  const rows = await prisma.notes.findMany({
    where: { accountId, isRecycle: false, type: { in: [NoteType.NOTE, NoteType.BLINKO] } },
    select: { id: true, title: true, content: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
    take: MAX_NOTES,
  });
  return rows.map((r) => ({ id: r.id, title: r.title?.trim() || noteListOutline('', r.content).title, content: r.content, updatedAt: r.updatedAt }));
}

/** [[Wiki links]] between notes: titles for autocomplete, and a note's links and backlinks. */
export const linksRouter = router({
  titles: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/links/titles', summary: 'Note titles for [[link]] autocomplete', protect: true, tags: ['Links'] } })
    .input(z.void())
    .output(z.array(z.object({ id: z.number().int(), title: z.string() })))
    .query(async ({ ctx }) => (await titleIndex(Number(ctx.id))).filter((n) => n.title).map(({ id, title }) => ({ id, title }))),

  forNote: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/links/for-note', summary: "A note's [[links]] and the notes that link to it", protect: true, tags: ['Links'] } })
    .input(z.object({ noteId: z.number().int() }))
    .output(
      z.object({
        outgoing: z.array(z.object({ target: z.string(), alias: z.string(), noteId: z.number().int().nullable() })),
        backlinks: z.array(z.object({ id: z.number().int(), title: z.string(), context: z.string(), updatedAt: z.date() })),
      }),
    )
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const index = await titleIndex(accountId);
      const self = index.find((n) => n.id === input.noteId);
      if (!self) {
        const exists = await prisma.notes.findFirst({ where: { id: input.noteId, accountId }, select: { id: true } });
        if (!exists) throw new Error('Note not found');
        return { outgoing: [], backlinks: [] };
      }
      const byTitle = new Map<string, number>();
      // the most recently edited note wins when two share a title
      for (const n of index) if (n.title && !byTitle.has(normTitle(n.title))) byTitle.set(normTitle(n.title), n.id);

      const outgoing = uniqueTargets(self.content).map((l) => ({ target: l.target, alias: l.alias, noteId: byTitle.get(normTitle(l.target)) ?? null }));

      const mine = normTitle(self.title);
      const backlinks: { id: number; title: string; context: string; updatedAt: Date }[] = [];
      if (mine) {
        for (const n of index) {
          if (n.id === self.id || !n.content.includes('[[')) continue;
          const hit = parseWikiLinks(n.content).find((l) => normTitle(l.target) === mine);
          if (hit) backlinks.push({ id: n.id, title: n.title, context: contextAround(n.content, hit.index), updatedAt: n.updatedAt });
        }
      }
      return { outgoing, backlinks };
    }),
});
