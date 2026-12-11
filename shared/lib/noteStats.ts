/** Small, pure helpers the note editor header uses: word count and inline #tags. */

const stripCode = (md: string) => md.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ');

/**
 * Words as a reader would count them: each CJK character is one word, each run of
 * Latin letters or digits is one word. Markdown syntax, links' URLs and images are ignored.
 */
export function countWords(md: string): number {
  const text = stripCode(md ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ');
  const cjk = text.match(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g)?.length ?? 0;
  const latin = text.replace(/[㐀-鿿豈-﫿぀-ヿ가-힯]/g, ' ').match(/[A-Za-z0-9À-ɏ]+(?:['’][A-Za-z]+)*/g)?.length ?? 0;
  return cjk + latin;
}

const TAG_RE = /(^|[\s(（，。,.;；])#([^\s#,，。;；!！?？()（）\[\]{}<>"'`]+)/g;

/** Inline tags (`#work`, `#project/alpha`) in order of first appearance, outside code. */
export function extractTags(md: string): string[] {
  const out: string[] = [];
  const text = stripCode(md ?? '');
  for (const m of text.matchAll(TAG_RE)) {
    const tag = m[2].replace(/[\/]+$/, '');
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out;
}

/** Content with `#tag` appended on its own last line (joined to an existing tags-only line). No-op if present. */
export function appendTag(md: string, tag: string): string {
  const clean = tag.trim().replace(/^#+/, '').replace(/\s+/g, '-');
  if (!clean || extractTags(md).includes(clean)) return md;
  const body = (md ?? '').replace(/\s+$/, '');
  if (!body) return `#${clean} `;
  const lines = body.split('\n');
  const last = lines[lines.length - 1];
  if (/^(\s*#[^\s#]+\s*)+$/.test(last)) {
    lines[lines.length - 1] = `${last.trim()} #${clean}`;
    return lines.join('\n') + ' ';
  }
  return `${body}\n\n#${clean} `;
}

/** Content with one inline tag removed (the `#tag` token only, the words around it stay). */
export function removeTag(md: string, tag: string): string {
  const esc = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const end = '(?=$|[\\s,，。;；!！?？)）])';
  return (md ?? '')
    .replace(new RegExp(`^#${esc}${end}[ \\t]*`, 'gm'), '')
    .replace(new RegExp(`[ \\t]+#${esc}${end}`, 'g'), '')
    .replace(new RegExp(`(?<=[(（，。,.;；])#${esc}${end}`, 'g'), '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\s+$/, '');
}
