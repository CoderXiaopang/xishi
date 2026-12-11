/**
 * Data collection, AI generation and settings storage for the weekly report.
 */
import { prisma } from '@server/prisma';
import { NoteType } from '@shared/lib/types';
import {
  DEFAULT_SETTINGS,
  WEEKLY_REPORT_CONFIG_KEY,
  WEEKLY_REPORT_MARKER,
  ReportLang,
  WeekData,
  WeekRange,
  WeeklyReportSettings,
  buildReportInput,
  composeReportNote,
  isWeekEmpty,
  lookaheadMs,
  reportInstructions,
  safeTz,
} from './weeklyReport';

const MAX_NOTES = 80;

export async function collectWeekData(accountId: number, range: WeekRange, now = new Date()): Promise<WeekData> {
  const { from, to } = range;
  // a period still in progress: only what is due before now is overdue, the rest is "coming up"
  const cutoff = now < to ? (now > from ? now : from) : to;
  const nextWeekEnd = new Date(to.getTime() + lookaheadMs(range));
  const nb = { notebook: { select: { name: true } } } as const;
  const asTask = (t: any) => ({ title: t.title, notebook: t.notebook?.name ?? null, dueAt: t.dueAt, priority: t.priority });

  const [done, doing, overdue, nextWeek, createdCount, notes] = await Promise.all([
    prisma.todo.findMany({ where: { accountId, status: 'done', completedAt: { gte: from, lt: to } }, include: nb, orderBy: { completedAt: 'asc' } }),
    prisma.todo.findMany({ where: { accountId, status: 'doing' }, include: nb, orderBy: { priority: 'desc' } }),
    prisma.todo.findMany({ where: { accountId, status: { not: 'done' }, dueAt: { lt: cutoff } }, include: nb, orderBy: { dueAt: 'asc' } }),
    prisma.todo.findMany({ where: { accountId, status: { not: 'done' }, dueAt: { gte: cutoff, lt: nextWeekEnd } }, include: nb, orderBy: { dueAt: 'asc' } }),
    prisma.todo.count({ where: { accountId, createdAt: { gte: from, lt: to } } }),
    prisma.notes.findMany({
      where: {
        accountId,
        isRecycle: false,
        type: { in: [NoteType.BLINKO, NoteType.NOTE] },
        OR: [{ createdAt: { gte: from, lt: to } }, { updatedAt: { gte: from, lt: to } }],
        NOT: { content: { contains: WEEKLY_REPORT_MARKER } },
      },
      select: { content: true, createdAt: true, ...nb },
      orderBy: { createdAt: 'asc' },
      take: MAX_NOTES,
    }),
  ]);

  return {
    range,
    done: done.map(asTask),
    doing: doing.map(asTask),
    overdue: overdue.filter((t) => t.status !== 'doing').map(asTask),
    nextWeek: nextWeek.map(asTask),
    createdCount,
    notes: notes
      .filter((n) => n.content.trim())
      .map((n) => ({ content: n.content, notebook: n.notebook?.name ?? null, createdAt: n.createdAt, isNew: n.createdAt >= from })),
  };
}

export type GenerateResult = { noteId: number | null; empty: boolean; weekKey: string; label: string };

export async function generateWeeklyReport(params: {
  accountId: number;
  range: WeekRange;
  lang: ReportLang;
  tz: string;
  notebookId?: number | null;
}): Promise<GenerateResult> {
  const { accountId, range, lang } = params;
  const tz = safeTz(params.tz);
  const data = await collectWeekData(accountId, range);
  if (isWeekEmpty(data)) return { noteId: null, empty: true, weekKey: range.key, label: range.label };

  // Imported lazily: the AI stack is heavy and _app imports this module's router.
  const { AiModelFactory } = await import('@server/aiServer/aiModelFactory');
  const agent = await AiModelFactory.WeeklyReportAgent(`${lang}:${range.period ?? 'week'}`);
  const result = await agent.generate([{ role: 'user', content: buildReportInput(data, tz) }]);
  const body = (result.text ?? '').trim();
  if (!body) throw new Error('AI returned an empty report');

  let notebookId = params.notebookId ?? null;
  if (notebookId != null) {
    const owned = await prisma.notebook.findFirst({ where: { id: notebookId, accountId }, select: { id: true } });
    if (!owned) notebookId = null;
  }

  const account = await prisma.accounts.findUnique({ where: { id: accountId }, select: { name: true, role: true } });
  if (!account) throw new Error('Account not found');
  const { userCaller } = await import('@server/routerTrpc/_app');
  const caller = userCaller({ id: String(accountId), sub: String(accountId), name: account.name, role: account.role, exp: 0, iat: 0 } as any);
  const note = await caller.notes.upsert({
    content: composeReportNote(lang, range, body),
    type: NoteType.NOTE,
    ...(notebookId != null ? { notebookId } : {}),
  });
  return { noteId: (note as any)?.id ?? null, empty: false, weekKey: range.key, label: range.label };
}

/* ---------------- settings (per user, in the config table) ---------------- */

export async function getSettings(accountId: number): Promise<WeeklyReportSettings> {
  const row = await prisma.config.findFirst({ where: { userId: accountId, key: WEEKLY_REPORT_CONFIG_KEY } });
  const value = (row?.config as any)?.value ?? {};
  return { ...DEFAULT_SETTINGS, ...value, tz: safeTz(value.tz) };
}

export async function saveSettings(accountId: number, patch: Partial<WeeklyReportSettings>): Promise<WeeklyReportSettings> {
  const next = { ...(await getSettings(accountId)), ...patch };
  next.tz = safeTz(next.tz);
  const row = await prisma.config.findFirst({ where: { userId: accountId, key: WEEKLY_REPORT_CONFIG_KEY }, select: { id: true } });
  const config = { type: 'object', value: next };
  if (row) await prisma.config.update({ where: { id: row.id }, data: { config } });
  else await prisma.config.create({ data: { userId: accountId, key: WEEKLY_REPORT_CONFIG_KEY, config } });
  return next;
}

export async function listEnabledSettings(): Promise<{ accountId: number; settings: WeeklyReportSettings }[]> {
  const rows = await prisma.config.findMany({ where: { key: WEEKLY_REPORT_CONFIG_KEY, userId: { not: null } } });
  return rows
    .map((r) => ({ accountId: r.userId!, settings: { ...DEFAULT_SETTINGS, ...((r.config as any)?.value ?? {}) } as WeeklyReportSettings }))
    .filter((r) => r.settings.enabled);
}
