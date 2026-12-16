/**
 * The Markdown side of a 夕拾 backup, and reading Markdown folders (Obsidian vaults and the like):
 * front matter, file names, titles, tags and references to local files.
 */

export const BACKUP_MANIFEST = 'xishi-backup.json';
export const BACKUP_FORMAT = 'xishi-backup';

type FmValue = string | number | boolean | string[] | null;

function quote(s: string) {
  return /^[\w一-鿿][\w一-鿿 .\-/()（）]*$/.test(s) && !/^(true|false|null|\d.*)$/i.test(s) ? s : JSON.stringify(s);
}

/** A small YAML front matter block: strings, numbers, booleans and string lists. */
export function buildFrontMatter(fields: Record<string, FmValue | undefined>) {
  const lines = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? `[${v.map(quote).join(', ')}]` : typeof v === 'string' ? quote(v) : String(v)}`);
  return lines.length ? `---\n${lines.join('\n')}\n---\n\n` : '';
}

function unquote(s: string) {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    try {
      return t.startsWith('"') ? JSON.parse(t) : t.slice(1, -1).replace(/''/g, "'");
    } catch {
      return t.slice(1, -1);
    }
  }
  return t;
}

/** Reads front matter (the subset above, plus YAML "- item" lists). Unknown shapes are kept as text. */
export function parseFrontMatter(text: string): { data: Record<string, string | string[]>; body: string } {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)(?:\r?\n)?/.exec(text);
  if (!m) return { data: {}, body: text };
  const data: Record<string, string | string[]> = {};
  let listKey: string | null = null;
  for (const raw of m[1]!.split(/\r?\n/)) {
    const item = /^\s+-\s*(.*)$/.exec(raw) ?? (listKey ? /^-\s+(.*)$/.exec(raw) : null);
    if (item && listKey) {
      (data[listKey] as string[]).push(unquote(item[1]!));
      continue;
    }
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(raw);
    if (!kv) continue;
    const [, key, value] = kv as unknown as [string, string, string];
    listKey = null;
    if (value === '') {
      data[key] = [];
      listKey = key;
    } else if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = value
        .slice(1, -1)
        .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
        .map(unquote)
        .filter(Boolean);
    } else data[key] = unquote(value);
  }
  return { data, body: text.slice(m[0].length) };
}

/** One path segment that is safe on every OS. */
export function safeSegment(name: string, fallback = 'untitled') {
  const s = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80);
  return s || fallback;
}

/** Picks names that do not collide (case-insensitively) within one folder. */
export function uniqueNamer() {
  const used = new Set<string>();
  return (dir: string, base: string, ext: string) => {
    let name = `${base}${ext}`;
    for (let i = 2; used.has(`${dir}/${name}`.toLowerCase()); i++) name = `${base} (${i})${ext}`;
    used.add(`${dir}/${name}`.toLowerCase());
    return name;
  };
}

const asList = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(/[,\s]+/) : []).map((s) => s.replace(/^#/, '').trim()).filter(Boolean);
const asDate = (v: string | string[] | undefined) => {
  if (typeof v !== 'string' || !v.trim()) return undefined;
  const d = new Date(v.trim());
  return Number.isNaN(d.getTime()) ? undefined : d;
};
const asBool = (v: string | string[] | undefined) => (typeof v === 'string' ? /^(true|yes|1)$/i.test(v.trim()) : undefined);

export type ParsedNote = {
  title: string;
  content: string;
  tags: string[];
  createdAt?: Date;
  updatedAt?: Date;
  starred?: boolean;
  color?: string;
};

/**
 * A Markdown file as a note. The title comes from front matter, else a leading "# heading"
 * (which is then dropped from the body), else the file name. Front matter tags become #tags.
 */
export function parseMarkdownNote(text: string, fileName: string): ParsedNote {
  const { data, body } = parseFrontMatter(text.replace(/\r\n/g, '\n'));
  let content = body.replace(/^\n+/, '');
  let title = typeof data.title === 'string' ? data.title.trim() : '';
  if (!title) {
    const h1 = /^#\s+(.+?)\s*#*\s*$/m.exec(content.split('\n', 1)[0] ?? '');
    if (h1) {
      title = h1[1]!;
      content = content.slice(content.indexOf('\n') + 1).replace(/^\n+/, '');
    } else title = fileName.replace(/\.(md|markdown)$/i, '');
  } else if (content.startsWith(`# ${title}\n`) || content === `# ${title}`) {
    content = content.slice(title.length + 3).replace(/^\n+/, '');
  }
  const tags = [...new Set([...asList(data.tags), ...asList(data.tag)])];
  const inline = new Set((content.match(/(?<=^|\s)#[^\s#]+/g) ?? []).map((t) => t.slice(1)));
  const missing = tags.filter((t) => !inline.has(t));
  if (missing.length) content = `${content.replace(/\s+$/, '')}\n\n${missing.map((t) => `#${t.replace(/\s+/g, '-')}`).join(' ')}\n`;
  return {
    title: title.slice(0, 500),
    content,
    tags,
    createdAt: asDate(data.created) ?? asDate(data.date) ?? asDate(data.createdAt),
    updatedAt: asDate(data.updated) ?? asDate(data.modified) ?? asDate(data.updatedAt),
    starred: asBool(data.starred),
    color: typeof data.color === 'string' ? data.color : undefined,
  };
}

export type LocalRef = { raw: string; target: string; embed: boolean; alt: string; kind: 'md' | 'wiki' };

/** References to local files: ![alt](path), [name](path) and Obsidian ![[file]]. Web and in-app links are skipped. */
export function findLocalRefs(content: string): LocalRef[] {
  const out: LocalRef[] = [];
  for (const m of content.matchAll(/(!?)\[([^\]\n]*)\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)) {
    const target = m[3]!;
    if (/^([a-z][a-z0-9+.-]*:|#|\/api\/)/i.test(target)) continue;
    let decoded = target;
    try {
      decoded = decodeURIComponent(target);
    } catch {}
    out.push({ raw: m[0], target: decoded, embed: m[1] === '!', alt: m[2]!, kind: 'md' });
  }
  for (const m of content.matchAll(/!\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]/g)) {
    out.push({ raw: m[0], target: m[1]!.trim(), embed: true, alt: m[1]!.trim(), kind: 'wiki' });
  }
  return out;
}

/** Resolve a relative path against a folder inside the archive; null when it climbs out. */
export function resolveInArchive(dir: string, rel: string): string | null {
  const parts = dir ? dir.split('/') : [];
  for (const p of rel.replace(/\\/g, '/').split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(p);
  }
  return parts.join('/');
}

/** Archive entries to skip: system files, Obsidian settings, hidden folders. */
export function isJunkEntry(name: string) {
  return name.split('/').some((p) => p === '__MACOSX' || p === '.DS_Store' || (p.startsWith('.') && p.length > 1) || p === 'Thumbs.db');
}

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|heic)$/i;
export const isImageName = (n: string) => IMAGE_EXT.test(n);
