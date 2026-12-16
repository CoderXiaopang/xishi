/** Helpers for the search palette: terms, snippets around matches, and highlight ranges. */

/** Words to look for: split on spaces, quotes keep phrases together, at most 6. */
export function splitTerms(q: string): string[] {
  const out: string[] = [];
  for (const m of q.matchAll(/"([^"]+)"|(\S+)/g)) {
    const t = (m[1] ?? m[2] ?? '').trim();
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.slice(0, 6);
}

/** Markdown made readable for a one-line preview. */
export function plainText(md: string) {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A piece of text around the first match, ~2·radius long. */
export function snippetAround(text: string, terms: string[], radius = 40) {
  const lower = text.toLowerCase();
  let at = -1;
  for (const t of terms) {
    const i = lower.indexOf(t.toLowerCase());
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  if (at < 0) return text.slice(0, radius * 2);
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + radius * 1.5);
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

/** Ranges of the terms in text, merged, for highlighting. */
export function highlightRanges(text: string, terms: string[]): [number, number][] {
  const lower = text.toLowerCase();
  const ranges: [number, number][] = [];
  for (const t of terms) {
    const k = t.toLowerCase();
    if (!k) continue;
    for (let i = lower.indexOf(k); i >= 0; i = lower.indexOf(k, i + k.length)) ranges.push([i, i + k.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

/** Higher when the terms are in the title, and when they appear earlier. */
export function scoreMatch(title: string, body: string, terms: string[]) {
  const tl = title.toLowerCase();
  const bl = body.toLowerCase();
  let s = 0;
  for (const t of terms) {
    const k = t.toLowerCase();
    if (tl === k) s += 10;
    else if (tl.startsWith(k)) s += 6;
    else if (tl.includes(k)) s += 4;
    const i = bl.indexOf(k);
    if (i >= 0) s += 1 + (i < 200 ? 1 : 0);
  }
  return s;
}
