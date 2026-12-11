/**
 * Title / snippet extraction for the notes list (three-pane workspace).
 * Pure functions so they can be unit-tested.
 */

const MAX_TITLE = 120;
const MAX_SNIPPET = 140;

/** Removes markdown syntax that should not show in a plain-text preview. */
export function plainLine(line: string): string {
  return line
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links -> text
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s*)?|\d+\.\s+)/, '')
    .replace(/(^|\s)#[^\s#]+/g, ' ') // #tags
    .replace(/[*_`~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function noteOutline(content: string | null | undefined): { title: string; snippet: string } {
  const lines = (content ?? '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  let inFence = false;
  let titleIndex = -1;
  let title = '';
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const text = plainLine(raw);
    if (text) {
      title = text;
      titleIndex = i;
      break;
    }
  }
  const rest: string[] = [];
  inFence = false;
  for (let i = titleIndex + 1; i < lines.length && rest.join(' ').length < MAX_SNIPPET; i++) {
    const raw = lines[i]!;
    if (/^\s*```/.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || /^\s*\|?\s*:?-{3,}/.test(raw)) continue;
    const text = plainLine(raw);
    if (text) rest.push(text);
  }
  const snippet = rest.join(' ');
  return {
    title: title.slice(0, MAX_TITLE),
    snippet: snippet.length > MAX_SNIPPET ? snippet.slice(0, MAX_SNIPPET) + '…' : snippet,
  };
}
