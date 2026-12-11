import { describe, test, expect } from 'bun:test';
import {
  DEFAULT_SETTINGS,
  MAX_PROMPT_CHARS,
  WEEKLY_REPORT_MARKER,
  buildReportInput,
  composeReportNote,
  isReportDue,
  isWeekEmpty,
  reportWeekFor,
  safeTz,
  snippet,
  weekRange,
} from '../../../lib/weeklyReport';

const SH = 'Asia/Shanghai';

describe('weekRange', () => {
  test('Monday 00:00 to next Monday in the given zone', () => {
    // Thu 2026-12-10 23:30 UTC = Fri 2026-12-11 07:30 Shanghai
    const r = weekRange(new Date('2026-12-10T23:30:00Z'), SH);
    expect(r.key).toBe('2026-12-07');
    expect(r.from.toISOString()).toBe('2026-12-06T16:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-12-13T16:00:00.000Z');
    expect(r.label).toBe('2026-12-07 ~ 12-13');
  });

  test('Sunday belongs to the week that started on Monday', () => {
    expect(weekRange(new Date('2026-12-13T10:00:00+08:00'), SH).key).toBe('2026-12-07');
  });

  test('offset moves whole weeks', () => {
    expect(weekRange(new Date('2026-12-11T10:00:00+08:00'), SH, -1).key).toBe('2026-11-30');
  });

  test('invalid zones fall back to the default', () => {
    expect(safeTz('Not/AZone')).toBe(DEFAULT_SETTINGS.tz);
    expect(safeTz('America/New_York')).toBe('America/New_York');
  });
});

describe('scheduling', () => {
  test('a Monday-morning report covers last week, a Friday report this week', () => {
    expect(reportWeekFor(new Date('2026-12-14T09:00:00+08:00'), SH).key).toBe('2026-12-07');
    expect(reportWeekFor(new Date('2026-12-11T18:00:00+08:00'), SH).key).toBe('2026-12-07');
  });

  const s = { ...DEFAULT_SETTINGS, enabled: true, weekday: 5, hour: 18, tz: SH };

  test('due on the configured weekday at or after the hour', () => {
    expect(isReportDue(new Date('2026-12-11T17:59:00+08:00'), s)).toBe(false);
    expect(isReportDue(new Date('2026-12-11T18:05:00+08:00'), s)).toBe(true);
    expect(isReportDue(new Date('2026-12-11T23:05:00+08:00'), s)).toBe(true);
    expect(isReportDue(new Date('2026-12-12T18:05:00+08:00'), s)).toBe(false);
  });

  test('not due when disabled or already written for that week', () => {
    const at = new Date('2026-12-11T18:05:00+08:00');
    expect(isReportDue(at, { ...s, enabled: false })).toBe(false);
    expect(isReportDue(at, { ...s, lastWeekKey: '2026-12-07' })).toBe(false);
    expect(isReportDue(at, { ...s, lastWeekKey: '2026-11-30' })).toBe(true);
  });
});

describe('prompt and note', () => {
  const range = weekRange(new Date('2026-12-11T10:00:00+08:00'), SH);
  const empty = { range, done: [], doing: [], overdue: [], nextWeek: [], createdCount: 0, notes: [] };

  test('isWeekEmpty', () => {
    expect(isWeekEmpty(empty)).toBe(true);
    expect(isWeekEmpty({ ...empty, done: [{ title: 'x' }] })).toBe(false);
  });

  test('snippet strips comments and truncates', () => {
    expect(snippet(`a<!-- ${WEEKLY_REPORT_MARKER} -->\n\n\n\nb`)).toBe('a\n\nb');
    expect(snippet('x'.repeat(700))).toHaveLength(601);
  });

  test('input lists tasks with priority, due date and notebook', () => {
    const text = buildReportInput(
      {
        ...empty,
        done: [{ title: 'Ship v1', priority: 3, notebook: '项目A' }],
        nextWeek: [{ title: 'Demo', dueAt: new Date('2026-12-16T04:00:00Z') }],
        notes: [{ content: 'Met the vendor', createdAt: new Date('2026-12-09T02:00:00Z'), isNew: true, notebook: null }],
      },
      SH,
    );
    expect(text).toContain('- Ship v1 [!!!] {项目A}');
    expect(text).toContain('- Demo (due 12-16)');
    expect(text).toContain('### 12-09 new\nMet the vendor');
    expect(text).toContain('## Tasks in progress (0)\n- (none)');
  });

  test('input stays under the size budget', () => {
    const notes = Array.from({ length: 100 }, () => ({ content: 'y'.repeat(600), createdAt: new Date(), isNew: false }));
    const text = buildReportInput({ ...empty, notes }, SH);
    expect(text.length).toBeLessThan(MAX_PROMPT_CHARS + 200);
    expect(text).toMatch(/more notes omitted/);
  });

  test('note has title, body without a leading h1, tag and marker', () => {
    const md = composeReportNote('zh', range, '# 本周周报\n\n## 已完成\n- A');
    expect(md.startsWith('# 周报 · 2026-12-07 ~ 12-13\n\n## 已完成\n- A')).toBe(true);
    expect(md).toContain('#周报');
    expect(md).toContain(`<!-- ${WEEKLY_REPORT_MARKER} 2026-12-07 -->`);
  });
});
