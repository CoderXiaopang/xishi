import { describe, expect, test } from 'bun:test';
import { dragRange, layoutDay, snapMinutes, taskSpan } from '../../../../shared/lib/timeGrid';

const day = +new Date('2026-12-14T00:00:00');
const at = (h: number, m = 0) => new Date(day + (h * 60 + m) * 60_000);

describe('timeGrid', () => {
  test('taskSpan uses startAt or a default 30 min block, skips all-day', () => {
    expect(taskSpan({ id: 1, startAt: at(9), dueAt: at(10) })).toEqual({ start: +at(9), end: +at(10) });
    expect(taskSpan({ id: 1, dueAt: at(10) })).toEqual({ start: +at(9, 30), end: +at(10) });
    expect(taskSpan({ id: 1, startAt: at(11), dueAt: at(10) })).toEqual({ start: +at(9, 30), end: +at(10) });
    expect(taskSpan({ id: 1, dueAt: at(10), allDay: true })).toBeNull();
    expect(taskSpan({ id: 1 })).toBeNull();
  });

  test('snap and drag ranges', () => {
    expect(snapMinutes(67)).toBe(60);
    expect(snapMinutes(68)).toBe(75);
    expect(snapMinutes(-5)).toBe(0);
    expect(dragRange(600, 540)).toEqual({ from: 540, to: 600 });
    expect(dragRange(540, 541)).toEqual({ from: 540, to: 555 });
    expect(dragRange(1440, 1440)).toEqual({ from: 1425, to: 1440 });
  });

  test('overlapping tasks share columns, separate clusters do not', () => {
    const items = [
      { id: 1, startAt: at(9), dueAt: at(10) },
      { id: 2, startAt: at(9, 30), dueAt: at(11) },
      { id: 3, startAt: at(10), dueAt: at(10, 30) },
      { id: 4, startAt: at(14), dueAt: at(15) },
      { id: 5, dueAt: at(8), allDay: true },
    ];
    const placed = Object.fromEntries(layoutDay(items, day).map((p) => [p.item.id, p]));
    expect(placed[5]).toBeUndefined();
    expect([placed[1]!.col, placed[2]!.col, placed[3]!.col]).toEqual([0, 1, 0]);
    expect([placed[1]!.cols, placed[2]!.cols, placed[3]!.cols]).toEqual([2, 2, 2]);
    expect([placed[4]!.col, placed[4]!.cols]).toEqual([0, 1]);
  });

  test('spans crossing midnight are clipped to the day', () => {
    const [p] = layoutDay([{ id: 1, startAt: at(-2), dueAt: at(1) }], day);
    expect(p!.start).toBe(day);
    expect(p!.end).toBe(+at(1));
  });
});
