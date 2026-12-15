import { describe, test, expect } from 'bun:test';
import { buildSmartWhere, reminderPresetTime, smartRulesSchema } from '@shared/lib/smartRules';

const now = new Date('2026-12-15T10:00:00Z');

describe('buildSmartWhere', () => {
  test('all: combines conditions with AND and keeps to notes and sparks', () => {
    const where = buildSmartWhere(
      smartRulesSchema.parse({
        match: 'all',
        conditions: [
          { field: 'tag', op: 'has', value: '#项目A' },
          { field: 'updated', op: 'within', value: 7 },
          { field: 'starred', op: 'is', value: true },
        ],
      }),
      { now },
    );
    expect(where).toEqual({
      AND: [
        { type: { in: [1, 0] } },
        {
          AND: [
            { tags: { some: { tag: { name: { equals: '项目A', mode: 'insensitive' } } } } },
            { updatedAt: { gte: new Date('2026-12-08T10:00:00Z') } },
            { isStarred: true },
          ],
        },
      ],
    });
  });

  test('any: OR, and a type rule does not let todo cards in', () => {
    const where = buildSmartWhere({ match: 'any', conditions: [{ field: 'type', op: 'is', value: 'spark' }, { field: 'color', op: 'is', value: 'red' }] }, { now });
    expect(where).toEqual({ AND: [{ type: { in: [1, 0] } }, { OR: [{ type: 0 }, { color: 'red' }] }] });
  });

  test('a type rule under "all" replaces the default type filter', () => {
    const where = buildSmartWhere({ match: 'all', conditions: [{ field: 'type', op: 'is', value: 'note' }] }, { now });
    expect(where).toEqual({ AND: [{ type: 1 }] });
  });

  test('notebook rules include sub-notebooks; "not in" keeps unfiled notes', () => {
    const notebookIds = (id: number) => (id === 3 ? [3, 4, 5] : [id]);
    expect(buildSmartWhere({ match: 'all', conditions: [{ field: 'notebook', op: 'in', value: 3 }] }, { notebookIds }).AND[1].AND[0]).toEqual({ notebookId: { in: [3, 4, 5] } });
    expect(buildSmartWhere({ match: 'all', conditions: [{ field: 'notebook', op: 'not', value: 3 }] }, { notebookIds }).AND[1].AND[0]).toEqual({
      OR: [{ notebookId: null }, { notebookId: { notIn: [3, 4, 5] } }],
    });
  });

  test('negations, attachments and reminders', () => {
    const w = buildSmartWhere(
      {
        match: 'all',
        conditions: [
          { field: 'text', op: 'not', value: '草稿' },
          { field: 'attachment', op: 'has' },
          { field: 'reminder', op: 'none' },
          { field: 'created', op: 'before', value: 30 },
        ],
      },
      { now },
    ).AND[1].AND;
    expect(w[0]).toEqual({ NOT: { OR: [{ content: { contains: '草稿', mode: 'insensitive' } }, { title: { contains: '草稿', mode: 'insensitive' } }] } });
    expect(w[1]).toEqual({ attachments: { some: {} } });
    expect(w[2]).toEqual({ remindAt: null });
    expect(w[3]).toEqual({ createdAt: { lt: new Date('2026-11-15T10:00:00Z') } });
  });

  test('the schema rejects empty or malformed rules', () => {
    expect(smartRulesSchema.safeParse({ match: 'all', conditions: [] }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ match: 'all', conditions: [{ field: 'tag', op: 'has', value: '' }] }).success).toBe(false);
    expect(smartRulesSchema.safeParse({ match: 'all', conditions: [{ field: 'evil', op: 'is', value: 1 }] }).success).toBe(false);
  });
});

describe('reminderPresetTime', () => {
  test('quick picks land where people expect', () => {
    const local = new Date(2026, 11, 15, 21, 30); // Tue 21:30 local
    expect(reminderPresetTime('in-1h', local).getTime()).toBe(local.getTime() + 3600_000);
    expect(reminderPresetTime('tonight', local)).toEqual(new Date(2026, 11, 16, 20, 0));
    expect(reminderPresetTime('tonight', new Date(2026, 11, 15, 9, 0))).toEqual(new Date(2026, 11, 15, 20, 0));
    expect(reminderPresetTime('tomorrow', local)).toEqual(new Date(2026, 11, 16, 9, 0));
    expect(reminderPresetTime('next-week', local)).toEqual(new Date(2026, 11, 21, 9, 0)); // Monday
    expect(reminderPresetTime('next-week', new Date(2026, 11, 21, 8, 0))).toEqual(new Date(2026, 11, 28, 9, 0));
  });
});
