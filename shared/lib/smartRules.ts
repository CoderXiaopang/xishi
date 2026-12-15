/**
 * Smart notebooks: a saved set of conditions. Notes that match show up in the
 * notebook by themselves; nothing is moved. Pure helpers, no Prisma import.
 */
import { z } from 'zod';

export const SMART_FIELDS = ['tag', 'text', 'notebook', 'color', 'starred', 'pinned', 'updated', 'created', 'type', 'attachment', 'reminder'] as const;
export type SmartField = (typeof SMART_FIELDS)[number];

export const smartConditionSchema = z.discriminatedUnion('field', [
  z.object({ field: z.literal('tag'), op: z.enum(['has', 'not']), value: z.string().trim().min(1).max(200) }),
  z.object({ field: z.literal('text'), op: z.enum(['contains', 'not']), value: z.string().trim().min(1).max(200) }),
  z.object({ field: z.literal('notebook'), op: z.enum(['in', 'not']), value: z.number().int() }),
  z.object({ field: z.literal('color'), op: z.enum(['is', 'not']), value: z.string().max(32) }),
  z.object({ field: z.literal('starred'), op: z.literal('is'), value: z.boolean() }),
  z.object({ field: z.literal('pinned'), op: z.literal('is'), value: z.boolean() }),
  z.object({ field: z.literal('updated'), op: z.enum(['within', 'before']), value: z.number().int().min(1).max(3650) }),
  z.object({ field: z.literal('created'), op: z.enum(['within', 'before']), value: z.number().int().min(1).max(3650) }),
  z.object({ field: z.literal('type'), op: z.literal('is'), value: z.enum(['note', 'spark']) }),
  z.object({ field: z.literal('attachment'), op: z.enum(['has', 'none']) }),
  z.object({ field: z.literal('reminder'), op: z.enum(['has', 'none']) }),
]);
export type SmartCondition = z.infer<typeof smartConditionSchema>;

export const smartRulesSchema = z.object({
  match: z.enum(['all', 'any']).default('all'),
  conditions: z.array(smartConditionSchema).min(1).max(20),
});
export type SmartRules = z.infer<typeof smartRulesSchema>;

const DAY = 24 * 3600 * 1000;
const NOTE = 1;
const SPARK = 0;

/**
 * Prisma `where` for the rules. `notebookIds(id)` returns a notebook and its sub-notebooks,
 * so "in notebook X" includes what is filed below X.
 */
export function buildSmartWhere(rules: SmartRules, opts: { now?: Date; notebookIds?: (id: number) => number[] } = {}): Record<string, any> {
  const now = opts.now ?? new Date();
  const nbIds = opts.notebookIds ?? ((id: number) => [id]);
  const parts: Record<string, any>[] = [];
  let typeSet = false;

  for (const c of rules.conditions) {
    switch (c.field) {
      case 'tag': {
        const has = { tags: { some: { tag: { name: { equals: c.value.replace(/^#/, ''), mode: 'insensitive' } } } } };
        parts.push(c.op === 'has' ? has : { NOT: has });
        break;
      }
      case 'text': {
        const hit = { OR: [{ content: { contains: c.value, mode: 'insensitive' } }, { title: { contains: c.value, mode: 'insensitive' } }] };
        parts.push(c.op === 'contains' ? hit : { NOT: hit });
        break;
      }
      case 'notebook': {
        const ids = nbIds(c.value);
        // "not in X" still lets unfiled notes through
        parts.push(c.op === 'in' ? { notebookId: { in: ids } } : { OR: [{ notebookId: null }, { notebookId: { notIn: ids } }] });
        break;
      }
      case 'color':
        parts.push(c.op === 'is' ? { color: c.value } : { NOT: { color: c.value } });
        break;
      case 'starred':
        parts.push({ isStarred: c.value });
        break;
      case 'pinned':
        parts.push({ isTop: c.value });
        break;
      case 'updated':
      case 'created': {
        const key = c.field === 'updated' ? 'updatedAt' : 'createdAt';
        const at = new Date(now.getTime() - c.value * DAY);
        parts.push({ [key]: c.op === 'within' ? { gte: at } : { lt: at } });
        break;
      }
      case 'type':
        typeSet = true;
        parts.push({ type: c.value === 'note' ? NOTE : SPARK });
        break;
      case 'attachment':
        parts.push(c.op === 'has' ? { attachments: { some: {} } } : { attachments: { none: {} } });
        break;
      case 'reminder':
        parts.push(c.op === 'has' ? { remindAt: { not: null } } : { remindAt: null });
        break;
    }
  }

  const combined = rules.match === 'any' ? { OR: parts } : { AND: parts };
  // notes and sparks, never the legacy todo cards, unless a type rule narrows it
  return typeSet && rules.match === 'all' ? combined : { AND: [{ type: { in: [NOTE, SPARK] } }, combined] };
}

/* ---------------- reminders ---------------- */

export type ReminderPreset = 'in-1h' | 'tonight' | 'tomorrow' | 'next-week';

/** When a quick-pick reminder fires, in the user's local time. */
export function reminderPresetTime(preset: ReminderPreset, now = new Date()): Date {
  const d = new Date(now);
  switch (preset) {
    case 'in-1h':
      return new Date(now.getTime() + 3600 * 1000);
    case 'tonight': {
      d.setHours(20, 0, 0, 0);
      // already past 8pm: tomorrow evening
      if (d <= now) d.setDate(d.getDate() + 1);
      return d;
    }
    case 'tomorrow':
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    case 'next-week': {
      const days = ((8 - d.getDay()) % 7) || 7; // next Monday
      d.setDate(d.getDate() + days);
      d.setHours(9, 0, 0, 0);
      return d;
    }
  }
}
