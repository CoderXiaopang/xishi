/** Line-level diff (LCS) for comparing two versions of a report or note. */
export type DiffLine = { op: 'same' | 'add' | 'del'; text: string };

const MAX_CELLS = 4_000_000;

export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = (oldText ?? '').replace(/\r\n/g, '\n').split('\n');
  const b = (newText ?? '').replace(/\r\n/g, '\n').split('\n');
  // trim the common head and tail so the table stays small
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const A = a.slice(head, a.length - tail);
  const B = b.slice(head, b.length - tail);
  const out: DiffLine[] = a.slice(0, head).map((text) => ({ op: 'same', text }));

  if ((A.length + 1) * (B.length + 1) > MAX_CELLS) {
    // too big for a table: show it as a full replace
    out.push(...A.map((text) => ({ op: 'del' as const, text })), ...B.map((text) => ({ op: 'add' as const, text })));
  } else {
    const n = A.length, m = B.length;
    const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = A[i] === B[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) (out.push({ op: 'same', text: A[i]! }), i++, j++);
      else if (L[i + 1]![j]! >= L[i]![j + 1]!) out.push({ op: 'del', text: A[i++]! });
      else out.push({ op: 'add', text: B[j++]! });
    }
    while (i < n) out.push({ op: 'del', text: A[i++]! });
    while (j < m) out.push({ op: 'add', text: B[j++]! });
  }
  out.push(...a.slice(a.length - tail).map((text) => ({ op: 'same' as const, text })));
  return out;
}

export function diffStats(lines: DiffLine[]) {
  let added = 0, removed = 0;
  for (const l of lines) if (l.op === 'add') added++; else if (l.op === 'del') removed++;
  return { added, removed };
}

/** A diff cut into pieces: unchanged runs, and changes that can each be taken or left. */
export type DiffSegment = { kind: 'same'; lines: string[] } | { kind: 'change'; id: number; old: string[]; next: string[] };

export function diffSegments(oldText: string, newText: string): DiffSegment[] {
  const segs: DiffSegment[] = [];
  let id = 0;
  for (const l of lineDiff(oldText, newText)) {
    const last = segs[segs.length - 1];
    if (l.op === 'same') {
      if (last?.kind === 'same') last.lines.push(l.text);
      else segs.push({ kind: 'same', lines: [l.text] });
    } else {
      let cur = last?.kind === 'change' ? last : null;
      if (!cur) segs.push((cur = { kind: 'change', id: id++, old: [], next: [] }));
      (l.op === 'del' ? cur.old : cur.next).push(l.text);
    }
  }
  return segs;
}

/** The text with the changes whose ids are in `taken` applied, the rest left as they were. */
export function applySegments(segs: DiffSegment[], taken: Set<number>) {
  const out: string[] = [];
  for (const s of segs) {
    if (s.kind === 'same') out.push(...s.lines);
    else out.push(...(taken.has(s.id) ? s.next : s.old));
  }
  return out.join('\n');
}
