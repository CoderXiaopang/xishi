import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Weekly report service: data scoping, empty weeks, AI call and note creation. */

const todo = { findMany: mock((_a: any) => Promise.resolve([] as any[])), count: mock((_a: any) => Promise.resolve(0)) };
const notes = { findMany: mock((_a: any) => Promise.resolve([] as any[])) };
const notebook = { findFirst: mock((_a: any) => Promise.resolve(null as any)) };
const config = {
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  create: mock((a: any) => Promise.resolve(a.data)),
  update: mock((a: any) => Promise.resolve(a.data)),
};
const accounts = { findUnique: mock((_a: any) => Promise.resolve({ name: 'qu', role: 'user' })) };
mock.module('@server/prisma', () => ({ prisma: { todo, notes, notebook, config, accounts } }));

const generate = mock((_m: any) => Promise.resolve({ text: '## 已完成\n- Ship v1' }));
const WeeklyReportAgent = mock((_lang: string) => Promise.resolve({ generate }));
mock.module('@server/aiServer/aiModelFactory', () => ({ AiModelFactory: { WeeklyReportAgent } }));

const upsert = mock((a: any) => Promise.resolve({ id: 42, ...a }));
const userCaller = mock((_ctx: any) => ({ notes: { upsert } }));
mock.module('@server/routerTrpc/_app', () => ({ userCaller }));

const { collectWeekData, generateWeeklyReport, getSettings, saveSettings } = await import('../../../lib/weeklyReportService');
const { weekRange, WEEKLY_REPORT_MARKER } = await import('../../../lib/weeklyReport');

const range = weekRange(new Date('2026-12-11T10:00:00+08:00'), 'Asia/Shanghai');
const all = [...Object.values(todo), ...Object.values(notes), ...Object.values(notebook), ...Object.values(config), generate, WeeklyReportAgent, upsert, userCaller];

describe('weeklyReportService', () => {
  beforeEach(() => all.forEach((m: any) => m.mockClear()));

  test('a period still in progress splits open tasks at now: overdue before, coming up after', async () => {
    const now = new Date('2026-12-10T12:00:00+08:00');
    await collectWeekData(7, range, now);
    const dueFilters = todo.findMany.mock.calls.map((c: any) => c[0].where.dueAt).filter(Boolean);
    expect(dueFilters).toContainEqual({ lt: now });
    expect(dueFilters.find((f: any) => f.gte)?.gte).toEqual(now);
    // a finished period uses its end as the cutoff
    todo.findMany.mockClear();
    await collectWeekData(7, range, new Date('2027-01-01T00:00:00Z'));
    expect(todo.findMany.mock.calls.map((c: any) => c[0].where.dueAt).filter(Boolean)).toContainEqual({ lt: range.to });
  });

  test('collectWeekData scopes every query to the account and skips old reports', async () => {
    await collectWeekData(7, range);
    for (const call of todo.findMany.mock.calls) expect(call[0].where.accountId).toBe(7);
    const where = notes.findMany.mock.calls[0][0].where;
    expect(where.accountId).toBe(7);
    expect(where.isRecycle).toBe(false);
    expect(where.NOT).toEqual({ content: { contains: WEEKLY_REPORT_MARKER } });
  });

  test('an empty week skips the AI call', async () => {
    const res = await generateWeeklyReport({ accountId: 7, range, lang: 'zh', tz: 'Asia/Shanghai' });
    expect(res).toEqual({ noteId: null, empty: true, weekKey: '2026-12-07', label: '2026-12-07 ~ 12-13' });
    expect(WeeklyReportAgent).not.toHaveBeenCalled();
  });

  test('writes a note as the user, in an owned notebook only', async () => {
    todo.findMany.mockImplementationOnce(() => Promise.resolve([{ title: 'Ship v1', priority: 2, notebook: { name: '项目A' }, status: 'done' }]));
    notebook.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    const res = await generateWeeklyReport({ accountId: 7, range, lang: 'zh', tz: 'Asia/Shanghai', notebookId: 99 });
    expect(res.noteId).toBe(42);
    expect(WeeklyReportAgent).toHaveBeenCalledWith('zh:week');
    expect(generate.mock.calls[0][0][0].content).toContain('- Ship v1 [!!] {项目A}');
    expect(userCaller.mock.calls[0][0]).toMatchObject({ id: '7', name: 'qu', role: 'user' });
    const input = upsert.mock.calls[0][0];
    expect(input.type).toBe(1);
    expect(input.notebookId).toBeUndefined();
    expect(input.content).toContain('# 周报 · 2026-12-07 ~ 12-13');
  });

  test('empty AI output is an error', async () => {
    todo.findMany.mockImplementationOnce(() => Promise.resolve([{ title: 'x', status: 'done' }]));
    generate.mockImplementationOnce(() => Promise.resolve({ text: '  ' }));
    await expect(generateWeeklyReport({ accountId: 7, range, lang: 'en', tz: 'UTC' })).rejects.toThrow('empty report');
    expect(upsert).not.toHaveBeenCalled();
  });

  test('settings merge defaults and sanitize the time zone', async () => {
    config.findFirst.mockImplementationOnce(() => Promise.resolve({ config: { value: { enabled: true, tz: 'bad/zone' } } }));
    const s = await getSettings(7);
    expect(s).toMatchObject({ enabled: true, weekday: 5, hour: 18, tz: 'Asia/Shanghai' });

    const saved = await saveSettings(7, { hour: 9 });
    expect(saved.hour).toBe(9);
    expect(config.create.mock.calls[0][0].data).toMatchObject({ userId: 7, key: 'xishiWeeklyReport' });
  });
});
