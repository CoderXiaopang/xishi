import { router, authProcedure } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { noteListOutline } from '@shared/lib/noteOutline';
import { contextAround, normTitle, parseWikiLinks, uniqueTargets } from '@shared/lib/wikiLinks';

const MAX_AUTOCOMPLETE_NOTES = 5000;
const LINKABLE_TYPES = [NoteType.NOTE, NoteType.BLINKO];

/** Lightweight note title rows for [[link]] autocomplete (never fetches full bodies of titled notes). */
async function titleRows(accountId: number): Promise<{ id: number; title: string; updatedAt: Date }[]> {
  if (typeof prisma.$queryRaw === 'function') {
    const rows = await prisma.$queryRaw<{ id: number; title: string; head: string; updatedAt: Date }[]>`
      SELECT "id", "title", CASE WHEN TRIM("title") <> '' THEN '' ELSE LEFT("content", 300) END AS "head", "updatedAt"
      FROM "notes"
      WHERE "accountId" = ${accountId}
        AND "isRecycle" = false
        AND "type" = ANY(${LINKABLE_TYPES}::int[])
      ORDER BY "updatedAt" DESC
      LIMIT ${MAX_AUTOCOMPLETE_NOTES}`;
    return rows.map((r) => ({ id: r.id, title: r.title?.trim() || noteListOutline('', r.head).title, updatedAt: r.updatedAt }));
  }
  const rows = await prisma.notes.findMany({
    where: { accountId, isRecycle: false, type: { in: LINKABLE_TYPES } },
    select: { id: true, title: true, content: true, updatedAt: true },
    orderBy: { updatedAt: 'desc' },
    take: MAX_AUTOCOMPLETE_NOTES,
  });
  return rows.map((r) => ({ id: r.id, title: r.title?.trim() || noteListOutline('', r.content).title, updatedAt: r.updatedAt }));
}

/** [[Wiki links]] between notes: titles for autocomplete, and a note's links and backlinks. */
export const linksRouter = router({
  titles: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/links/titles', summary: 'Note titles for [[link]] autocomplete', protect: true, tags: ['Links'] } })
    .input(z.void())
    .output(z.array(z.object({ id: z.number().int(), title: z.string() })))
    .query(async ({ ctx }) => (await titleRows(Number(ctx.id))).filter((n) => n.title).map(({ id, title }) => ({ id, title }))),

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
      const self = await prisma.notes.findFirst({
        where: { id: input.noteId, accountId },
        select: { id: true, title: true, content: true, isRecycle: true, type: true, updatedAt: true },
      });
      if (!self) throw new Error('Note not found');
      if (self.isRecycle || !LINKABLE_TYPES.includes(self.type)) return { outgoing: [], backlinks: [] };

      const selfTitle = self.title?.trim() || noteListOutline('', self.content).title;
      const targets = uniqueTargets(self.content);
      const targetNames = [...new Set(targets.map((t) => t.target.trim()).filter(Boolean))];
      const mine = normTitle(selfTitle);

      // Query only candidate outgoing targets and notes that actually contain [[ and this note's title.
      const [targetCandidates, backlinkCandidates] = await Promise.all([
        targetNames.length
          ? prisma.notes.findMany({
              where: {
                accountId,
                isRecycle: false,
                type: { in: LINKABLE_TYPES },
                OR: targetNames.flatMap((name) => [
                  { title: { equals: name, mode: 'insensitive' as const } },
                  { title: '', content: { contains: name, mode: 'insensitive' as const } },
                ]),
              },
              select: { id: true, title: true, content: true, updatedAt: true },
              orderBy: { updatedAt: 'desc' },
              take: 500,
            })
          : [],
        mine
          ? prisma.notes.findMany({
              where: {
                accountId,
                isRecycle: false,
                id: { not: self.id },
                type: { in: LINKABLE_TYPES },
                AND: [
                  { content: { contains: '[[' } },
                  { content: { contains: selfTitle, mode: 'insensitive' as const } },
                ],
              },
              select: { id: true, title: true, content: true, updatedAt: true },
              orderBy: { updatedAt: 'desc' },
              take: 200,
            })
          : [],
      ]);

      const byTitle = new Map<string, number>();
      // the most recently edited note wins when two share a title
      for (const n of targetCandidates) {
        const title = n.title?.trim() || noteListOutline('', n.content).title;
        if (title && !byTitle.has(normTitle(title))) byTitle.set(normTitle(title), n.id);
      }

      const outgoing = targets.map((l) => ({ target: l.target, alias: l.alias, noteId: byTitle.get(normTitle(l.target)) ?? null }));

      const backlinks: { id: number; title: string; context: string; updatedAt: Date }[] = [];
      if (mine) {
        for (const n of backlinkCandidates) {
          const hit = parseWikiLinks(n.content).find((l) => normTitle(l.target) === mine);
          if (!hit) continue;
          const title = n.title?.trim() || noteListOutline('', n.content).title;
          backlinks.push({ id: n.id, title, context: contextAround(n.content, hit.index), updatedAt: n.updatedAt });
        }
      }
      return { outgoing, backlinks };
    }),
});
