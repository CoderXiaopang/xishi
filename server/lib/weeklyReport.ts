/**
 * Pure helpers for the AI weekly report: week windows, schedule checks and the prompt.
 * No Prisma / AI imports here so everything is unit-testable.
 */
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';

dayjs.extend(utc);
dayjs.extend(timezone);

export const WEEKLY_REPORT_MARKER = 'xishi:weekly-report';
export const WEEKLY_REPORT_CONFIG_KEY = 'xishiWeeklyReport';

export type ReportLang = 'zh' | 'en';

export type WeeklyReportSettings = {
  enabled: boolean;
  /** 1 = Monday … 7 = Sunday */
  weekday: number;
  /** 0-23, local time in `tz` */
  hour: number;
  tz: string;
  lang: ReportLang;
  notebookId: number | null;
  /** Monday (YYYY-MM-DD) of the last week a scheduled report was written for */
  lastWeekKey: string | null;
};

export const DEFAULT_SETTINGS: WeeklyReportSettings = {
  enabled: false,
  weekday: 5,
  hour: 18,
  tz: 'Asia/Shanghai',
  lang: 'zh',
  notebookId: null,
  lastWeekKey: null,
};

export function safeTz(tz: string | undefined | null): string {
  if (!tz) return DEFAULT_SETTINGS.tz;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_SETTINGS.tz;
  }
}

export type ReportPeriod = 'week' | 'month' | 'custom';
export type WeekRange = { from: Date; to: Date; key: string; label: string; period?: ReportPeriod };
/** Alias: a report covers any range, not only a week. */
export type ReportRange = WeekRange;

/** Monday 00:00 → next Monday 00:00 (exclusive) in `tz`, shifted by `offsetWeeks`. */
export function weekRange(anchor: Date, tz: string, offsetWeeks = 0): WeekRange {
  const local = dayjs(anchor).tz(safeTz(tz));
  const monday = local.startOf('day').subtract((local.day() + 6) % 7, 'day').add(offsetWeeks, 'week');
  const nextMonday = monday.add(7, 'day');
  return {
    from: monday.toDate(),
    to: nextMonday.toDate(),
    key: monday.format('YYYY-MM-DD'),
    label: `${monday.format('YYYY-MM-DD')} ~ ${nextMonday.subtract(1, 'day').format('MM-DD')}`,
  };
}

/** First of the month 00:00 → first of next month (exclusive) in `tz`, shifted by `offsetMonths`. */
export function monthRange(anchor: Date, tz: string, offsetMonths = 0): ReportRange {
  const first = dayjs(anchor).tz(safeTz(tz)).startOf('month').add(offsetMonths, 'month');
  return { from: first.toDate(), to: first.add(1, 'month').toDate(), key: `M${first.format('YYYY-MM')}`, label: first.format('YYYY-MM'), period: 'month' };
}

/** Inclusive calendar dates YYYY-MM-DD → [from 00:00, day after `to` 00:00) in `tz`. Max 366 days. */
export function customRange(fromDate: string, toDate: string, tz: string): ReportRange {
  const z = safeTz(tz);
  let a = dayjs.tz(fromDate, 'YYYY-MM-DD', z).startOf('day');
  let b = dayjs.tz(toDate, 'YYYY-MM-DD', z).startOf('day');
  if (!a.isValid() || !b.isValid()) throw new Error('Invalid date range');
  if (b.isBefore(a)) [a, b] = [b, a];
  if (b.diff(a, 'day') > 366) throw new Error('Date range is too long (max 1 year)');
  const label = a.year() === b.year() ? `${a.format('YYYY-MM-DD')} ~ ${b.format('MM-DD')}` : `${a.format('YYYY-MM-DD')} ~ ${b.format('YYYY-MM-DD')}`;
  return { from: a.toDate(), to: b.add(1, 'day').toDate(), key: `C${a.format('YYYY-MM-DD')}_${b.format('YYYY-MM-DD')}`, label, period: 'custom' };
}

/** Length of the "coming up" window after the range: as long as the range, between 7 and 31 days. */
export function lookaheadMs(range: ReportRange) {
  const day = 24 * 3600 * 1000;
  return Math.max(7 * day, Math.min(31 * day, range.to.getTime() - range.from.getTime()));
}

/**
 * The week a report written at `now` should cover: the week containing "yesterday".
 * A Sunday-evening or Friday report covers the current week; a Monday-morning report covers last week.
 */
export function reportWeekFor(now: Date, tz: string): WeekRange {
  return weekRange(dayjs(now).subtract(1, 'day').toDate(), tz);
}

/** Should the hourly scheduler write a report for these settings now? */
export function isReportDue(now: Date, s: WeeklyReportSettings): boolean {
  if (!s.enabled) return false;
  const local = dayjs(now).tz(safeTz(s.tz));
  const isoWeekday = ((local.day() + 6) % 7) + 1;
  if (isoWeekday !== s.weekday || local.hour() < s.hour) return false;
  return s.lastWeekKey !== reportWeekFor(now, s.tz).key;
}

/* ---------------- prompt ---------------- */

export type ReportTask = { title: string; notebook?: string | null; dueAt?: Date | null; priority?: number };
export type ReportNote = { content: string; notebook?: string | null; createdAt: Date; isNew: boolean };

export type WeekData = {
  range: WeekRange;
  done: ReportTask[];
  doing: ReportTask[];
  overdue: ReportTask[];
  nextWeek: ReportTask[];
  createdCount: number;
  notes: ReportNote[];
};

export const MAX_NOTE_CHARS = 600;
export const MAX_PROMPT_CHARS = 24_000;

export function isWeekEmpty(d: WeekData) {
  return !d.done.length && !d.doing.length && !d.overdue.length && !d.nextWeek.length && !d.notes.length;
}

/** Strips the report marker, collapses whitespace and cuts long notes. */
export function snippet(content: string, max = MAX_NOTE_CHARS) {
  const text = content.replace(/<!--[\s\S]*?-->/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return text.length > max ? text.slice(0, max) + '…' : text;
}

const PRIORITY = ['', '!', '!!', '!!!'];

function taskLine(t: ReportTask, tz: string) {
  const parts = [`- ${t.title}`];
  if (t.priority) parts.push(`[${PRIORITY[t.priority]}]`);
  if (t.dueAt) parts.push(`(due ${dayjs(t.dueAt).tz(tz).format('MM-DD')})`);
  if (t.notebook) parts.push(`{${t.notebook}}`);
  return parts.join(' ');
}

export function buildReportInput(d: WeekData, tz: string): string {
  const period = d.range.period ?? 'week';
  const span = period === 'week' ? 'this week' : 'in this period';
  const next = `soon (by ${dayjs(d.range.to.getTime() + lookaheadMs(d.range) - 1).tz(tz).format('MM-DD')})`;
  const out: string[] = [`${period === 'week' ? 'Week' : period === 'month' ? 'Month' : 'Period'}: ${d.range.label}`];
  const section = (title: string, items: ReportTask[]) => {
    out.push(`\n## ${title} (${items.length})`);
    out.push(items.length ? items.map((t) => taskLine(t, tz)).join('\n') : '- (none)');
  };
  section(`Tasks completed ${span}`, d.done);
  section('Tasks in progress', d.doing);
  section('Open tasks past due', d.overdue);
  section(`Open tasks due ${next}`, d.nextWeek);
  out.push(`\nNew tasks added ${span}: ${d.createdCount}`);
  out.push(`\n## Notes written or edited ${span} (${d.notes.length})`);
  let used = out.join('\n').length;
  let skipped = 0;
  for (const n of d.notes) {
    const head = `\n### ${dayjs(n.createdAt).tz(tz).format('MM-DD')} ${n.isNew ? 'new' : 'edited'}${n.notebook ? ` {${n.notebook}}` : ''}\n`;
    const body = snippet(n.content);
    if (used + head.length + body.length > MAX_PROMPT_CHARS) {
      skipped++;
      continue;
    }
    out.push(head + body);
    used += head.length + body.length;
  }
  if (skipped) out.push(`\n(${skipped} more notes omitted for length)`);
  return out.join('\n');
}

const PERIOD_WORDS = {
  zh: {
    week: { name: '周报', overview: '本周概览', next: '下周计划', span: '本周', limit: 600 },
    month: { name: '月报', overview: '本月概览', next: '下月计划', span: '本月', limit: 1000 },
    custom: { name: '阶段报告', overview: '本期概览', next: '下一步计划', span: '这段时间', limit: 1000 },
  },
  en: {
    week: { name: 'weekly report', overview: 'Highlights', next: 'Next week', span: 'this week', limit: 400 },
    month: { name: 'monthly report', overview: 'Highlights', next: 'Next month', span: 'this month', limit: 700 },
    custom: { name: 'period report', overview: 'Highlights', next: 'Next steps', span: 'this period', limit: 700 },
  },
} as const;

export function reportInstructions(lang: ReportLang, period: ReportPeriod = 'week'): string {
  if (lang === 'en') {
    const w = PERIOD_WORDS.en[period];
    return `You write a concise personal ${w.name} in English from the user's tasks and notes for ${w.span}.
Rules:
- Use only facts present in the input. Never invent work, numbers or people.
- Markdown with these level-2 sections, skipping any that would be empty: "${w.overview}", "Done", "In progress", "Notes & projects", "Risks / overdue", "${w.next}".
- Group related items by project or notebook (shown in {braces}). Merge duplicates.
- Bullet points, short and specific. Under ${w.limit} words.
- Do not add a title, a date line, or any closing remarks; do not use # tags.`;
  }
  const w = PERIOD_WORDS.zh[period];
  return `你根据用户${w.span}的任务和笔记，用中文写一份简洁的个人${w.name}。
规则：
- 只使用输入里出现的事实，不要编造工作内容、数字或人名。
- 使用 Markdown 二级标题，依次为：「${w.overview}」「已完成」「进行中」「笔记与项目进展」「风险与逾期」「${w.next}」；某一节没有内容就省略。
- 按项目或笔记本（输入里用 {花括号} 标出）归类相关条目，合并重复项。
- 用要点列表，简短具体，全文不超过 ${w.limit} 字。
- 不要写标题、日期行或结束语，不要使用 # 标签。`;
}

const TITLES = { zh: { week: '周报', month: '月报', custom: '阶段报告' }, en: { week: 'Weekly report', month: 'Monthly report', custom: 'Report' } } as const;
const TAGS = { zh: { week: '#周报', month: '#月报', custom: '#阶段报告' }, en: { week: '#weekly-report', month: '#monthly-report', custom: '#report' } } as const;

export function reportTitle(lang: ReportLang, range: ReportRange) {
  return `${TITLES[lang][range.period ?? 'week']} · ${range.label}`;
}

export function reportTag(lang: ReportLang, period: ReportPeriod = 'week') {
  return TAGS[lang][period];
}

/** Final note markdown: title, AI body, tag and a hidden marker used to exclude old reports. */
export function composeReportNote(lang: ReportLang, range: WeekRange, body: string) {
  const cleaned = body.trim().replace(/^#\s+.*\n+/, '');
  return `# ${reportTitle(lang, range)}\n\n${cleaned}\n\n${reportTag(lang, range.period ?? 'week')}\n\n<!-- ${WEEKLY_REPORT_MARKER} ${range.key} -->\n`;
}

/* ---------------- report library ---------------- */

const MARKER_RE = new RegExp(`<!--\\s*${WEEKLY_REPORT_MARKER}\\s+(\\S+)\\s*-->`);

export function periodOfKey(key: string): ReportPeriod {
  if (key.startsWith('M')) return 'month';
  if (key.startsWith('C')) return 'custom';
  return 'week';
}

/** The period key a report note was generated for, or null when the note is not a report. */
export function parseReportKey(content: string): { key: string; period: ReportPeriod } | null {
  const m = MARKER_RE.exec(content ?? '');
  if (!m) return null;
  return { key: m[1]!, period: periodOfKey(m[1]!) };
}

/** Rebuild the range a key stands for (week: Monday date, M: month, C: from_to). Throws on a bad key. */
export function rangeFromKey(key: string, tz: string): ReportRange {
  const z = safeTz(tz);
  if (key.startsWith('M')) {
    const d = dayjs.tz(`${key.slice(1)}-01`, 'YYYY-MM-DD', z);
    if (!/^M\d{4}-\d{2}$/.test(key) || !d.isValid()) throw new Error('Invalid report key');
    return monthRange(d.add(12, 'hour').toDate(), z, 0);
  }
  if (key.startsWith('C')) {
    const m = /^C(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (!m) throw new Error('Invalid report key');
    return customRange(m[1]!, m[2]!, z);
  }
  const d = dayjs.tz(key, 'YYYY-MM-DD', z);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !d.isValid()) throw new Error('Invalid report key');
  return { ...weekRange(d.add(12, 'hour').toDate(), z, 0), period: 'week' };
}

/** Title shown in the library: the note's own # heading, without the marker noise. */
export function reportHeading(content: string): string {
  const m = /^#\s+(.+)$/m.exec(content ?? '');
  return m ? m[1]!.trim() : '';
}
