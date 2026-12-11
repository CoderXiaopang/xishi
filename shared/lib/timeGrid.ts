/** Pure helpers for the week/day time-grid of the task calendar. Times are epoch milliseconds. */

export const SLOT_MINUTES = 15;
export const DEFAULT_TASK_MINUTES = 30;
const MIN = 60_000;

export type GridTask = { id: number; startAt?: Date | string | null; dueAt?: Date | string | null; allDay?: boolean };
export type Span = { start: number; end: number };
export type PlacedTask<T> = { item: T; start: number; end: number; col: number; cols: number };

/** A timed task's span: startAt → dueAt, or a default-length block ending at dueAt. */
export function taskSpan(t: GridTask): Span | null {
  if (t.allDay || !t.dueAt) return null;
  const end = +new Date(t.dueAt);
  let start = t.startAt ? +new Date(t.startAt) : end - DEFAULT_TASK_MINUTES * MIN;
  if (!(start < end)) start = end - DEFAULT_TASK_MINUTES * MIN;
  return { start, end };
}

/** Snap a minute-of-day offset to the slot grid. */
export const snapMinutes = (minutes: number, slot = SLOT_MINUTES) => Math.max(0, Math.min(24 * 60, Math.round(minutes / slot) * slot));

/** Normalise a drag between two minute offsets into a range of at least one slot. */
export function dragRange(a: number, b: number, slot = SLOT_MINUTES): { from: number; to: number } {
  let from = snapMinutes(Math.min(a, b), slot);
  let to = snapMinutes(Math.max(a, b), slot);
  if (to - from < slot) to = Math.min(24 * 60, from + slot);
  if (to - from < slot) from = to - slot;
  return { from, to };
}

/**
 * Lay out one day's timed tasks: overlapping tasks share the width side by side.
 * Spans are clipped to [dayStart, dayStart + 24h); tasks outside the day are dropped.
 */
export function layoutDay<T extends GridTask>(items: T[], dayStart: number): PlacedTask<T>[] {
  const dayEnd = dayStart + 24 * 60 * MIN;
  const spans = items
    .map((item) => ({ item, span: taskSpan(item) }))
    .filter((x): x is { item: T; span: Span } => !!x.span && x.span.end > dayStart && x.span.start < dayEnd)
    .map(({ item, span }) => ({ item, start: Math.max(span.start, dayStart), end: Math.min(span.end, dayEnd) }))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.item.id - b.item.id);

  const placed: PlacedTask<T>[] = [];
  let cluster: PlacedTask<T>[] = [];
  let clusterEnd = -Infinity;
  const colEnds: number[] = [];
  const closeCluster = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1));
    cluster.forEach((p) => (p.cols = cols));
    cluster = [];
    colEnds.length = 0;
  };
  for (const s of spans) {
    if (s.start >= clusterEnd && cluster.length) closeCluster();
    let col = colEnds.findIndex((end) => end <= s.start);
    if (col < 0) col = colEnds.length;
    colEnds[col] = s.end;
    const p = { ...s, col, cols: 1 };
    cluster.push(p);
    placed.push(p);
    clusterEnd = Math.max(clusterEnd, s.end);
  }
  if (cluster.length) closeCluster();
  return placed;
}
