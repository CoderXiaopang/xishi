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

export type WeekRange = { from: Date; to: Date; key: string; label: string };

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
  const out: string[] = [`Week: ${d.range.label}`];
  const section = (title: string, items: ReportTask[]) => {
    out.push(`\n## ${title} (${items.length})`);
    out.push(items.length ? items.map((t) => taskLine(t, tz)).join('\n') : '- (none)');
  };
  section('Tasks completed this week', d.done);
  section('Tasks in progress', d.doing);
  section('Open tasks past due', d.overdue);
  section('Open tasks due next week', d.nextWeek);
  out.push(`\nNew tasks added this week: ${d.createdCount}`);
  out.push(`\n## Notes written or edited this week (${d.notes.length})`);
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

export function reportInstructions(lang: ReportLang): string {
  if (lang === 'en') {
    return `You write a concise personal weekly report in English from the user's tasks and notes.
Rules:
- Use only facts present in the input. Never invent work, numbers or people.
- Markdown with these level-2 sections, skipping any that would be empty: "Highlights", "Done", "In progress", "Notes & projects", "Risks / overdue", "Next week".
- Group related items by project or notebook (shown in {braces}). Merge duplicates.
- Bullet points, short and specific. Under 400 words.
- Do not add a title, a date line, or any closing remarks; do not use # tags.`;
  }
  return `你根据用户本周的任务和笔记，用中文写一份简洁的个人周报。
规则：
- 只使用输入里出现的事实，不要编造工作内容、数字或人名。
- 使用 Markdown 二级标题，依次为：「本周概览」「已完成」「进行中」「笔记与项目进展」「风险与逾期」「下周计划」；某一节没有内容就省略。
- 按项目或笔记本（输入里用 {花括号} 标出）归类相关条目，合并重复项。
- 用要点列表，简短具体，全文不超过 600 字。
- 不要写标题、日期行或结束语，不要使用 # 标签。`;
}

export function reportTitle(lang: ReportLang, range: WeekRange) {
  return lang === 'en' ? `Weekly report · ${range.label}` : `周报 · ${range.label}`;
}

export function reportTag(lang: ReportLang) {
  return lang === 'en' ? '#weekly-report' : '#周报';
}

/** Final note markdown: title, AI body, tag and a hidden marker used to exclude old reports. */
export function composeReportNote(lang: ReportLang, range: WeekRange, body: string) {
  const cleaned = body.trim().replace(/^#\s+.*\n+/, '');
  return `# ${reportTitle(lang, range)}\n\n${cleaned}\n\n${reportTag(lang)}\n\n<!-- ${WEEKLY_REPORT_MARKER} ${range.key} -->\n`;
}
