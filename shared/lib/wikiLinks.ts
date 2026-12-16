/** [[Note title]] and [[Note title|shown text]] links between notes. */

export type WikiLink = { target: string; alias: string; raw: string; index: number };

/** Code spans and fenced code are not scanned: [[x]] there is text. */
function maskCode(md: string) {
  return md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`/g, (m) => ' '.repeat(m.length));
}

export function parseWikiLinks(content: string): WikiLink[] {
  const masked = maskCode(content);
  const out: WikiLink[] = [];
  for (const m of masked.matchAll(/(!?)\[\[([^\[\]\n|#]+)(?:#[^\[\]\n|]*)?(?:\|([^\[\]\n]*))?\]\]/g)) {
    if (m[1] === '!') continue; // ![[file]] embeds a file
    const target = m[2]!.trim();
    if (!target) continue;
    out.push({ target, alias: (m[3] ?? '').trim(), raw: content.slice(m.index!, m.index! + m[0].length), index: m.index! });
  }
  return out;
}

/** Titles compare without case and extra spaces. */
export const normTitle = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

/** The line around a link, for showing where a note is mentioned. */
export function contextAround(content: string, index: number, max = 120) {
  const start = content.lastIndexOf('\n', index) + 1;
  let end = content.indexOf('\n', index);
  if (end < 0) end = content.length;
  let line = content.slice(start, end).replace(/^[\s>*\-+#]+|\[[ xX]\]\s*/g, '').trim();
  if (line.length > max) {
    const at = Math.max(0, index - start - max / 2);
    line = (at > 0 ? '…' : '') + line.slice(at, at + max) + (at + max < line.length ? '…' : '');
  }
  return line;
}

/** Links from a note to the notes it names, unique by title, in order. */
export function uniqueTargets(content: string) {
  const seen = new Set<string>();
  return parseWikiLinks(content).filter((l) => {
    const k = normTitle(l.target);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** The [[link]] around a character offset in a line of text, if any (for Cmd/Ctrl+click in the editor). */
export function linkAtOffset(text: string, offset: number) {
  for (const l of parseWikiLinks(text)) if (offset >= l.index && offset <= l.index + l.raw.length) return l;
  return null;
}
