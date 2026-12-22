import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import { SPARK_KINDS, SparkKind, guessSparkKind, parseKindReply, rankRelated, settleSparksToNote, textTokens } from '@shared/lib/sparks';
import { noteListOutline } from '@shared/lib/noteOutline';

const kindSchema = z.enum(SPARK_KINDS);
const filterSchema = z.enum(['all', 'pending', 'settled', ...SPARK_KINDS]);
/** Maximum candidate notes fetched for similarity scoring after keyword pre-filtering. */
const CANDIDATES = 300;
const PREFILTER_TERMS = 8;

const sparkWhere = (accountId: number) => ({ accountId, type: NoteType.BLINKO, isRecycle: false });

async function ownedSpark(accountId: number, id: number) {
  const n = await prisma.notes.findFirst({ where: { id, ...sparkWhere(accountId) }, select: { id: true, content: true, sparkKind: true } });
  if (!n) throw new TRPCError({ code: 'NOT_FOUND', message: 'Spark not found' });
  return n;
}

/** Recompute the suggested links of one spark. Confirmed and dismissed links are left alone. */
export async function refreshSuggestions(accountId: number, id: number, content: string) {
  const topTerms = [...textTokens(content).entries()]
    .map(([tok, w]) => [tok.replace(/^#/, ''), w] as const)
    .filter(([tok]) => tok.length >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, PREFILTER_TERMS)
    .map(([tok]) => tok);

  const candidates = await prisma.notes.findMany({
    where: {
      accountId,
      isRecycle: false,
      id: { not: id },
      type: { in: [NoteType.BLINKO, NoteType.NOTE] },
      ...(topTerms.length
        ? {
            OR: topTerms.flatMap((t) => [
              { title: { contains: t, mode: 'insensitive' as const } },
              { content: { contains: t, mode: 'insensitive' as const } },
            ]),
          }
        : {}),
    },
    select: { id: true, content: true, title: true },
    orderBy: { updatedAt: 'desc' },
    take: CANDIDATES,
  });
  const ranked = rankRelated(
    content,
    candidates.map((c) => ({ id: c.id, content: `${c.title ?? ''}\n${c.content}` })),
  );
  const existing = await prisma.sparkLink.findMany({ where: { OR: [{ sourceId: id }, { targetId: id }] }, select: { id: true, sourceId: true, targetId: true, status: true } });
  const other = (l: { sourceId: number; targetId: number }) => (l.sourceId === id ? l.targetId : l.sourceId);
  const known = new Map(existing.map((l) => [other(l), l]));
  const keep = new Set(ranked.map((r) => r.id));
  // drop suggestions that no longer rank
  const stale = existing.filter((l) => l.status === 'suggested' && l.sourceId === id && !keep.has(l.targetId)).map((l) => l.id);
  if (stale.length) await prisma.sparkLink.deleteMany({ where: { id: { in: stale } } });
  for (const r of ranked) {
    const k = known.get(r.id);
    if (k) {
      if (k.status === 'suggested') await prisma.sparkLink.update({ where: { id: k.id }, data: { score: r.score } });
      continue;
    }
    await prisma.sparkLink.create({ data: { accountId, sourceId: id, targetId: r.id, score: r.score, status: 'suggested', origin: 'auto' } });
  }
  return ranked.length;
}

/** Ask the configured model to sort sparks. Returns null when no model is set up. */
async function aiClassify(contents: string[]): Promise<(SparkKind | null)[] | null> {
  try {
    const { AiModelFactory } = await import('@server/aiServer/aiModelFactory');
    const cfg = await AiModelFactory.globalConfig();
    if (!cfg?.mainModelId) return null;
    const agent = await AiModelFactory.SparkClassifyAgent();
    const input = contents.map((c, i) => `${i + 1}. ${c.replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');
    const res = await agent.generate([{ role: 'user', content: input }]);
    return parseKindReply(res.text ?? '', contents.length);
  } catch (e) {
    console.error('[sparks] AI classify failed', e);
    return null;
  }
}

const itemSelect = {
  id: true,
  content: true,
  sparkKind: true,
  settledNoteId: true,
  isTop: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { name: true } } } },
  _count: { select: { sparkLinksOut: { where: { status: 'confirmed' } }, sparkLinksIn: { where: { status: 'confirmed' } } } },
} as const;

const toItem = (n: any) => ({
  id: n.id as number,
  content: n.content as string,
  kind: (n.sparkKind || '') as SparkKind | '',
  settledNoteId: (n.settledNoteId ?? null) as number | null,
  isTop: !!n.isTop,
  createdAt: n.createdAt as Date,
  updatedAt: n.updatedAt as Date,
  tags: (n.tags ?? []).map((t: any) => t.tag?.name).filter(Boolean) as string[],
  linkCount: (n._count?.sparkLinksOut ?? 0) + (n._count?.sparkLinksIn ?? 0),
});

export const sparkRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/sparks/list', summary: 'List sparks', protect: true, tags: ['Sparks'] } })
    .input(
      z.object({
        kind: filterSchema.default('all'),
        search: z.string().max(200).default(''),
        page: z.number().int().min(1).default(1),
        size: z.number().int().min(1).max(100).default(40),
      }),
    )
    .output(z.any())
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const base = { ...sparkWhere(accountId), isArchived: false };
      const where: any = { ...base };
      if (input.kind === 'settled') where.settledNoteId = { not: null };
      else {
        where.settledNoteId = null;
        if (input.kind === 'pending') where.sparkKind = '';
        else if (input.kind !== 'all') where.sparkKind = input.kind;
      }
      if (input.search.trim()) where.content = { contains: input.search.trim(), mode: 'insensitive' };

      const [rows, total, groups, settled] = await Promise.all([
        prisma.notes.findMany({ where, select: itemSelect, orderBy: [{ isTop: 'desc' }, { createdAt: 'desc' }], skip: (input.page - 1) * input.size, take: input.size }),
        prisma.notes.count({ where }),
        prisma.notes.groupBy({ by: ['sparkKind'], where: { ...base, settledNoteId: null }, _count: { _all: true } }),
        prisma.notes.count({ where: { ...base, settledNoteId: { not: null } } }),
      ]);
      const counts: Record<string, number> = { all: 0, pending: 0, settled };
      for (const k of SPARK_KINDS) counts[k] = 0;
      for (const g of groups) {
        const n = g._count._all;
        counts.all! += n;
        const key = g.sparkKind || 'pending';
        counts[key] = (counts[key] ?? 0) + n;
      }
      return { items: rows.map(toItem), total, counts };
    }),

  capture: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/capture', summary: 'Capture a spark', protect: true, tags: ['Sparks'] } })
    .input(z.object({ content: z.string().min(1).max(20_000), kind: kindSchema.optional() }))
    .output(z.any())
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const { userCaller } = await import('./_app');
      const note: any = await userCaller(ctx).notes.upsert({ content: input.content, type: NoteType.BLINKO });
      const id = note?.id as number;
      if (!id) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Could not save the spark' });
      const initialKind = input.kind ?? guessSparkKind(input.content);
      await prisma.$executeRaw`UPDATE "notes" SET "sparkKind" = ${initialKind} WHERE "id" = ${id} AND "accountId" = ${accountId}`;
      const suggested = await refreshSuggestions(accountId, id, input.content);
      // the model, when there is one, gets the final say on an unpicked kind; don't overwrite a manual change
      if (!input.kind) {
        aiClassify([input.content])
          .then(async (r) => {
            if (r?.[0]) {
              await prisma.$executeRaw`UPDATE "notes" SET "sparkKind" = ${r[0]} WHERE "id" = ${id} AND "accountId" = ${accountId} AND "sparkKind" = ${initialKind}`;
            }
          })
          .catch((e) => console.error('[sparks] async AI classify update failed', e));
      }
      const row = await prisma.notes.findUnique({ where: { id }, select: itemSelect });
      return { ...toItem(row), suggested };
    }),

  /** Change a spark's text and/or kind. Text changes refresh its suggestions. */
  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/update', summary: 'Update a spark', protect: true, tags: ['Sparks'] } })
    .input(z.object({ id: z.number().int(), content: z.string().min(1).max(20_000).optional(), kind: z.union([kindSchema, z.literal('')]).optional() }))
    .output(z.any())
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      await ownedSpark(accountId, input.id);
      if (input.content !== undefined) {
        const { userCaller } = await import('./_app');
        await userCaller(ctx).notes.upsert({ id: input.id, content: input.content });
        await refreshSuggestions(accountId, input.id, input.content);
      }
      // kind only: keep updatedAt, it is a label, not an edit
      if (input.kind !== undefined) await prisma.$executeRaw`UPDATE "notes" SET "sparkKind" = ${input.kind} WHERE "id" = ${input.id}`;
      return toItem(await prisma.notes.findUnique({ where: { id: input.id }, select: itemSelect }));
    }),

  /** Re-sort sparks: by the AI model when one is configured, otherwise by the built-in rules. */
  classify: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/classify', summary: 'Sort sparks into kinds', protect: true, tags: ['Sparks'] } })
    .input(z.object({ ids: z.array(z.number().int()).max(100).optional() }))
    .output(z.object({ count: z.number().int(), byAi: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const rows = await prisma.notes.findMany({
        where: { ...sparkWhere(accountId), ...(input.ids?.length ? { id: { in: input.ids } } : { sparkKind: '' }) },
        select: { id: true, content: true },
        take: 100,
      });
      if (!rows.length) return { count: 0, byAi: false };
      const ai = await aiClassify(rows.map((r) => r.content));
      for (let i = 0; i < rows.length; i++) {
        const kind = ai?.[i] ?? guessSparkKind(rows[i]!.content);
        await prisma.$executeRaw`UPDATE "notes" SET "sparkKind" = ${kind} WHERE "id" = ${rows[i]!.id}`;
      }
      return { count: rows.length, byAi: !!ai };
    }),

  /** Links of one spark: confirmed and suggested, with what they point at. */
  links: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/sparks/links', summary: 'Related sparks and notes', protect: true, tags: ['Sparks'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.any())
    .query(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      await ownedSpark(accountId, input.id);
      const links = await prisma.sparkLink.findMany({
        where: { accountId, status: { in: ['confirmed', 'suggested'] }, OR: [{ sourceId: input.id }, { targetId: input.id }] },
        orderBy: [{ status: 'asc' }, { score: 'desc' }],
      });
      const otherIds = links.map((l) => (l.sourceId === input.id ? l.targetId : l.sourceId));
      const notes = await prisma.notes.findMany({
        where: { id: { in: otherIds }, accountId, isRecycle: false },
        select: { id: true, type: true, title: true, content: true, sparkKind: true, createdAt: true },
      });
      const byId = new Map(notes.map((n) => [n.id, n]));
      return links
        .map((l) => {
          const n = byId.get(l.sourceId === input.id ? l.targetId : l.sourceId);
          if (!n) return null;
          const o = noteListOutline(n.title ?? '', n.content);
          return {
            linkId: l.id,
            status: l.status as 'confirmed' | 'suggested',
            score: l.score,
            origin: l.origin,
            note: { id: n.id, isSpark: n.type === NoteType.BLINKO, kind: n.sparkKind || '', title: o.title, snippet: o.snippet, createdAt: n.createdAt },
          };
        })
        .filter(Boolean);
    }),

  setLink: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/link-status', summary: 'Confirm, dismiss or remove a link', protect: true, tags: ['Sparks'] } })
    .input(z.object({ linkId: z.number().int(), status: z.enum(['confirmed', 'dismissed', 'removed']) }))
    .output(z.object({ ok: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const link = await prisma.sparkLink.findFirst({ where: { id: input.linkId, accountId } });
      if (!link) throw new TRPCError({ code: 'NOT_FOUND', message: 'Link not found' });
      // removing a confirmed link remembers it as dismissed, so it is not suggested again
      await prisma.sparkLink.update({ where: { id: link.id }, data: { status: input.status === 'removed' ? 'dismissed' : input.status } });
      return { ok: true };
    }),

  /** Link a spark to a note or spark by hand. */
  addLink: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/link', summary: 'Link a spark to a note', protect: true, tags: ['Sparks'] } })
    .input(z.object({ sourceId: z.number().int(), targetId: z.number().int() }))
    .output(z.object({ ok: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      if (input.sourceId === input.targetId) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Cannot link a spark to itself' });
      await ownedSpark(accountId, input.sourceId);
      const target = await prisma.notes.findFirst({ where: { id: input.targetId, accountId, isRecycle: false }, select: { id: true } });
      if (!target) throw new TRPCError({ code: 'NOT_FOUND', message: 'Note not found' });
      const reverse = await prisma.sparkLink.findUnique({ where: { sourceId_targetId: { sourceId: input.targetId, targetId: input.sourceId } } });
      if (reverse) await prisma.sparkLink.update({ where: { id: reverse.id }, data: { status: 'confirmed' } });
      else
        await prisma.sparkLink.upsert({
          where: { sourceId_targetId: { sourceId: input.sourceId, targetId: input.targetId } },
          create: { accountId, sourceId: input.sourceId, targetId: input.targetId, status: 'confirmed', origin: 'manual' },
          update: { status: 'confirmed' },
        });
      return { ok: true };
    }),

  /** Turn one or more sparks into a note. The sparks stay, marked as settled, and link to the note. */
  settle: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/settle', summary: 'Turn sparks into a note', protect: true, tags: ['Sparks'] } })
    .input(z.object({ ids: z.array(z.number().int()).min(1).max(100), title: z.string().max(500).optional(), notebookId: z.number().int().nullable().optional() }))
    .output(z.object({ noteId: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const sparks = await prisma.notes.findMany({ where: { id: { in: input.ids }, ...sparkWhere(accountId) }, select: { id: true, content: true, createdAt: true } });
      if (!sparks.length) throw new TRPCError({ code: 'NOT_FOUND', message: 'Spark not found' });
      const { userCaller } = await import('./_app');
      const note: any = await userCaller(ctx).notes.upsert({
        content: settleSparksToNote(sparks),
        type: NoteType.NOTE,
        ...(input.title ? { title: input.title } : {}),
        ...(input.notebookId != null ? { notebookId: input.notebookId } : {}),
      });
      const noteId = note?.id as number;
      if (!noteId) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Could not create the note' });
      const ids = sparks.map((s) => s.id);
      await prisma.$executeRaw`UPDATE "notes" SET "settledNoteId" = ${noteId} WHERE "id" = ANY(${ids}) AND "accountId" = ${accountId}`;
      await prisma.sparkLink.createMany({
        data: ids.map((sourceId) => ({ accountId, sourceId, targetId: noteId, status: 'confirmed', origin: 'manual' })),
        skipDuplicates: true,
      });
      return { noteId };
    }),

  /** Put settled sparks back into the inbox. */
  unsettle: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/sparks/unsettle', summary: 'Move settled sparks back to the inbox', protect: true, tags: ['Sparks'] } })
    .input(z.object({ ids: z.array(z.number().int()).min(1).max(100) }))
    .output(z.object({ count: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const n = await prisma.$executeRaw`UPDATE "notes" SET "settledNoteId" = NULL WHERE "id" = ANY(${input.ids}) AND "accountId" = ${accountId} AND "type" = ${NoteType.BLINKO}`;
      return { count: Number(n) };
    }),
});
