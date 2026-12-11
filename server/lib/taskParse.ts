/**
 * AI task parsing: turn one sentence ("下周三下午三点和老王开会，周五前交方案") into tasks.
 * Pure helpers (prompt + validation of the model's JSON) so they can be unit-tested.
 */
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import timezone from 'dayjs/plugin/timezone';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import { safeTz } from './weeklyReport';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

export const MAX_PARSE_INPUT = 2000;
export const MAX_PARSED_TASKS = 20;
const MAX_TITLE = 200;

export type ParsedTask = {
  title: string;
  startAt: Date | null;
  dueAt: Date | null;
  allDay: boolean;
  priority: number;
  notebookId: number | null;
};

export const TASK_PARSE_INSTRUCTIONS = `You turn the user's sentence into a list of to-do tasks.
Reply with JSON only, no prose and no code fence, in exactly this shape:
{"tasks":[{"title":"...","due":"YYYY-MM-DD" | "YYYY-MM-DD HH:mm" | null,"start":"YYYY-MM-DD HH:mm" | null,"priority":0,"notebook":null}]}
Rules:
- One entry per separate thing to do. Keep titles short, in the user's language, without the date/time words.
- Resolve relative dates ("tomorrow", "下周三", "月底", "this Friday") from the "Now" line. Weeks start on Monday.
- "due": the deadline or the time it happens. Date only when no clock time is given.
- "start": only for things with a time range or a start time (meetings, appointments); otherwise null.
- "priority": 3 urgent/important ("紧急", "!!!", "ASAP"), 2 high, 1 low, 0 when not mentioned.
- "notebook": only if the sentence clearly names one of the listed notebooks, copied exactly; otherwise null.
- Never invent tasks that are not in the sentence.`;

export function buildParseInput(text: string, now: Date, tz: string, notebooks: string[]) {
  const local = dayjs(now).tz(safeTz(tz));
  const lines = [
    `Now: ${local.format('YYYY-MM-DD HH:mm')} ${local.format('dddd')} (${safeTz(tz)})`,
    `Notebooks: ${notebooks.length ? notebooks.slice(0, 100).join(' | ') : '(none)'}`,
    '',
    `Sentence: ${text.slice(0, MAX_PARSE_INPUT)}`,
  ];
  return lines.join('\n');
}

/** Pull the first JSON object out of a model reply (tolerates code fences and stray prose). */
export function extractJson(reply: string): any {
  const fenced = reply.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1]! : reply;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
}

function parseLocal(value: unknown, tz: string): { date: dayjs.Dayjs; hasTime: boolean } | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().replace('T', ' ').slice(0, 16);
  for (const [fmt, hasTime] of [
    ['YYYY-MM-DD HH:mm', true],
    ['YYYY-MM-DD', false],
  ] as const) {
    if (v.length !== fmt.length) continue;
    const d = dayjs.tz(v, fmt, tz);
    if (d.isValid() && d.format(fmt) === v) return { date: d, hasTime };
  }
  return null;
}

/** Validate and normalise the model's tasks. All-day dates land at noon, like tasks made by hand. */
export function normalizeParsedTasks(raw: any, tz: string, notebooks: { id: number; name: string }[]): ParsedTask[] {
  const zone = safeTz(tz);
  const list: any[] = Array.isArray(raw?.tasks) ? raw.tasks : Array.isArray(raw) ? raw : [];
  const byName = new Map(notebooks.map((n) => [n.name.trim().toLowerCase(), n.id]));
  const out: ParsedTask[] = [];
  for (const t of list) {
    const title = typeof t?.title === 'string' ? t.title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) : '';
    if (!title) continue;
    const due = parseLocal(t.due, zone);
    const start = parseLocal(t.start, zone);
    let startAt: Date | null = null;
    let dueAt: Date | null = null;
    let allDay = true;
    if (due?.hasTime) {
      allDay = false;
      dueAt = due.date.toDate();
      if (start?.hasTime && start.date.isBefore(due.date)) startAt = start.date.toDate();
    } else if (start?.hasTime) {
      // a start time without an end: a one-hour block
      allDay = false;
      startAt = start.date.toDate();
      dueAt = start.date.add(1, 'hour').toDate();
    } else if (due) {
      dueAt = due.date.hour(12).toDate();
    }
    const p = Number(t.priority);
    const priority = Number.isInteger(p) && p >= 0 && p <= 3 ? p : 0;
    const notebookId = typeof t.notebook === 'string' ? byName.get(t.notebook.trim().toLowerCase()) ?? null : null;
    out.push({ title, startAt, dueAt, allDay, priority, notebookId });
    if (out.length >= MAX_PARSED_TASKS) break;
  }
  return out;
}
