import fs from 'fs';
import path from 'path';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import AdmZip from 'adm-zip';
import { prisma } from '@server/prisma';
import { FileService } from '@server/lib/files';
import { cleanupExpiredExports } from '@server/lib/exportCleanup';
import { TEMP_PATH, UPLOAD_FILE_PATH } from '@shared/lib/pathConstant';
import { NoteType } from '@shared/lib/types';
import { noteListOutline } from '@shared/lib/noteOutline';
import {
  BACKUP_FORMAT,
  BACKUP_MANIFEST,
  buildFrontMatter,
  findLocalRefs,
  isImageName,
  isJunkEntry,
  parseFrontMatter,
  parseMarkdownNote,
  resolveInArchive,
  safeSegment,
  uniqueNamer,
} from '@shared/lib/backupFormat';
import { smartRulesSchema } from '@shared/lib/smartRules';

/** Marks the list of attachments appended to an exported note, so a restore can drop it. */
const ATTACH_MARK = '<!-- xishi:attachments -->';

const LIMITS = { entries: 20_000, notes: 10_000, mdBytes: 5 * 1024 * 1024, fileBytes: 200 * 1024 * 1024, totalBytes: 2 * 1024 * 1024 * 1024 };

type Caller = { notes: { upsert: (input: any) => Promise<any> } };

const mimeOf = (name: string) => {
  const ext = path.extname(name).toLowerCase().slice(1);
  const map: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    pdf: 'application/pdf', txt: 'text/plain', md: 'text/markdown', mp3: 'audio/mpeg', mp4: 'video/mp4', zip: 'application/zip',
  };
  return map[ext] ?? 'application/octet-stream';
};

/* ------------------------------------------------------------------ export */

/**
 * The whole account as a zip: one Markdown file per note (folders = notebooks), its attachments,
 * and a manifest that lets 夕拾 restore notebooks, drawers, projects, tasks and smart notebooks.
 */
export async function exportBackup(accountId: number) {
  await cleanupExpiredExports().catch(() => {});
  const [shelves, notebooks, notes, todos, projects, projectNotes, projectLinks, smart, sparkLinks, noteReferences, noteTemplates, noteHistories, comments] = await Promise.all([
    prisma.shelf.findMany({ where: { accountId } }),
    prisma.notebook.findMany({ where: { accountId } }),
    prisma.notes.findMany({
      where: { accountId, isRecycle: false },
      orderBy: { id: 'asc' },
      include: { attachments: true, tags: { include: { tag: true } } },
    }),
    prisma.todo.findMany({ where: { accountId } }),
    prisma.project.findMany({ where: { accountId } }),
    prisma.projectNote.findMany({ where: { project: { accountId } } }),
    prisma.projectLink.findMany({ where: { project: { accountId } } }),
    prisma.smartNotebook.findMany({ where: { accountId } }),
    prisma.sparkLink.findMany({ where: { accountId } }),
    prisma.noteReference.findMany({ where: { fromNote: { accountId, isRecycle: false }, toNote: { accountId, isRecycle: false } } }),
    prisma.noteTemplate.findMany({ where: { accountId }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
    prisma.noteHistory.findMany({ where: { note: { accountId, isRecycle: false } }, orderBy: [{ noteId: 'asc' }, { version: 'asc' }] }),
    prisma.comments.findMany({ where: { note: { accountId, isRecycle: false } }, orderBy: { id: 'asc' } }),
  ]);

  const byId = new Map(notebooks.map((n) => [n.id, n]));
  const folderOf = (nbId: number | null, type: number) => {
    if (type === NoteType.BLINKO) return '闪念';
    if (nbId == null || !byId.has(nbId)) return '未归档';
    const parts: string[] = [];
    for (let cur = byId.get(nbId); cur && parts.length < 10; cur = cur.parentId != null ? byId.get(cur.parentId) : undefined) parts.unshift(safeSegment(cur.name));
    return parts.join('/');
  };

  const zip = new AdmZip();
  const name = uniqueNamer();
  const manifestNotes: any[] = [];

  for (const n of notes) {
    const dir = `notes/${folderOf(n.notebookId, n.type)}`;
    const title = n.title || noteListOutline('', n.content).title || `note-${n.id}`;
    const file = `${dir}/${name(dir, safeSegment(title), '.md')}`;
    const files: { file: string; name: string; type: string }[] = [];
    for (const a of n.attachments) {
      try {
        const buf = await FileService.getFileBuffer(a.path);
        const adir = `attachments/${n.id}`;
        const afile = `${adir}/${name(adir, safeSegment(path.parse(a.name).name, 'file'), path.extname(a.name))}`;
        zip.addFile(afile, Buffer.from(buf));
        files.push({ file: afile, name: a.name, type: a.type });
      } catch (e) {
        console.warn('[backup] attachment skipped', a.path, (e as Error).message);
      }
    }
    const rel = (target: string) => path.posix.relative(dir, target).split('/').map(encodeURIComponent).join('/');
    const attachList = files.length
      ? `\n\n${ATTACH_MARK}\n${files.map((f) => `${isImageName(f.name) ? '!' : ''}[${f.name.replace(/[[\]]/g, '')}](${rel(f.file)})`).join('\n')}\n`
      : '';
    const fm = buildFrontMatter({
      title: n.title || undefined,
      created: n.createdAt.toISOString(),
      updated: n.updatedAt.toISOString(),
      tags: n.tags.map((t) => t.tag.name),
      starred: n.isStarred || undefined,
      pinned: n.isTop || undefined,
      color: n.color || undefined,
    });
    zip.addFile(file, Buffer.from(fm + n.content.replace(/\s+$/, '') + '\n' + attachList, 'utf8'));
    manifestNotes.push({
      id: n.id, file, type: n.type, title: n.title, notebookId: n.notebookId, isStarred: n.isStarred, isTop: n.isTop,
      isArchived: n.isArchived, color: n.color, sparkKind: n.sparkKind, settledNoteId: n.settledNoteId, remindAt: n.remindAt, createdAt: n.createdAt, updatedAt: n.updatedAt, attachments: files,
    });
  }

  const manifest = {
    format: BACKUP_FORMAT,
    version: 2,
    exportedAt: new Date(),
    shelves: shelves.map(({ id, name, icon, sortOrder }) => ({ id, name, icon, sortOrder })),
    notebooks: notebooks.map(({ id, name, icon, color, parentId, shelfId, sortOrder }) => ({ id, name, icon, color, parentId, shelfId, sortOrder })),
    notes: manifestNotes,
    todos: todos.map(({ id, title, description, status, priority, startAt, dueAt, allDay, completedAt, notebookId, noteId, projectId, createdAt }) => ({
      id, title, description, status, priority, startAt, dueAt, allDay, completedAt, notebookId, noteId, projectId, createdAt,
    })),
    projects: projects.map(({ id, name, icon, color, description, status, dueAt, sortOrder, createdAt }) => ({ id, name, icon, color, description, status, dueAt, sortOrder, createdAt })),
    projectNotes: projectNotes.map(({ projectId, noteId }) => ({ projectId, noteId })),
    projectLinks: projectLinks.map(({ projectId, url, title, sortOrder }) => ({ projectId, url, title, sortOrder })),
    smartNotebooks: smart.map(({ name, icon, rules, sortOrder }) => ({ name, icon, rules, sortOrder })),
    sparkLinks: sparkLinks.map(({ sourceId, targetId, status, score, origin }) => ({ sourceId, targetId, status, score, origin })),
    noteReferences: noteReferences.map(({ fromNoteId, toNoteId }) => ({ fromNoteId, toNoteId })),
    noteTemplates: noteTemplates.map(({ name, icon, title, content, sortOrder }) => ({ name, icon, title, content, sortOrder })),
    noteHistories: noteHistories.map(({ noteId, version, content, metadata, createdAt }) => ({ noteId, version, content, metadata, createdAt })),
    comments: comments.map(({ id, noteId, parentId, content, guestName, createdAt, updatedAt }) => ({
      id, noteId, parentId, content, guestName, createdAt, updatedAt,
    })),
  };
  zip.addFile(BACKUP_MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
  zip.addFile(
    'README.md',
    Buffer.from(
      `# 夕拾备份 / Xishi backup\n\n导出于 ${new Date().toISOString()}。\n\n- notes/：每篇笔记一个 Markdown 文件，文件夹就是笔记本，可以直接用 Obsidian 等软件打开。\n- attachments/：笔记的附件。\n- ${BACKUP_MANIFEST}：笔记本、抽屉、项目、任务、智能笔记本等结构，在夕拾「设置 → 数据与备份」导入即可恢复。\n`,
      'utf8',
    ),
  );

  // mark names as UTF-8 so Chinese file names open correctly everywhere
  for (const e of zip.getEntries()) e.header.flags |= 0x800;
  await fs.promises.mkdir(TEMP_PATH, { recursive: true });
  const zipPath = path.join(TEMP_PATH, `notes_export_${randomUUID()}.zip`);
  await new Promise<void>((resolve, reject) => zip.writeZip(zipPath, (err) => (err ? reject(err) : resolve())));
  return { path: zipPath.replace(UPLOAD_FILE_PATH, '').replace(/^\//, ''), notes: notes.length, attachments: manifestNotes.reduce((a, n) => a + n.attachments.length, 0) };
}

/* ------------------------------------------------------------------ import */

export type ImportSummary = { mode: 'backup' | 'markdown'; notes: number; notebooks: number; attachments: number; tasks: number; projects: number; skipped: string[] };

/**
 * Safely inflate a single zip entry with a hard upper bound on the actual
 * decompressed byte count so a spoofed header size cannot trigger a zip bomb.
 */
export function readEntryBounded(entry: AdmZip.IZipEntry, maxBytes: number): Buffer {
  if (maxBytes <= 0) throw new Error('Archive exceeds maximum allowed size');
  const method = entry.header.method;
  if (method === 0) {
    const raw = entry.getCompressedData();
    if (raw.length > maxBytes) throw new Error(`Archive entry exceeds size limit: ${entry.entryName}`);
    return raw;
  }
  if (method === 8) {
    const compressed = entry.getCompressedData();
    try {
      return zlib.inflateRawSync(compressed, { maxOutputLength: maxBytes });
    } catch (err: any) {
      if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
        throw new Error(`Archive entry exceeds size limit: ${entry.entryName}`);
      }
      throw err;
    }
  }
  const data = entry.getData();
  if (data.length > maxBytes) throw new Error(`Archive entry exceeds size limit: ${entry.entryName}`);
  return data;
}

class ArchiveBudget {
  private used = 0;
  constructor(private readonly limit: number) {}
  read(entry: AdmZip.IZipEntry, maxEntryBytes: number): Buffer {
    const remaining = this.limit - this.used;
    const cap = Math.min(maxEntryBytes, remaining);
    const buf = readEntryBounded(entry, cap);
    this.used += buf.length;
    return buf;
  }
}

/** Entries of an uploaded zip, read in memory: nothing is extracted to disk, so paths cannot escape. */
function readArchive(zipPath: string) {
  const zip = new AdmZip(zipPath);
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (entries.length > LIMITS.entries) throw new Error(`Too many files in the archive (${entries.length})`);
  const total = entries.reduce((a, e) => a + (e.header.size || 0), 0);
  if (total > LIMITS.totalBytes) throw new Error('The archive is too large');
  const map = new Map<string, AdmZip.IZipEntry>();
  for (const e of entries) {
    const name = e.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (name.split('/').includes('..') || isJunkEntry(name)) continue;
    map.set(name, e);
  }
  return map;
}

async function uploadEntry(entry: AdmZip.IZipEntry, displayName: string, accountId: number, budget: ArchiveBudget) {
  if ((entry.header.size || 0) > LIMITS.fileBytes) return null;
  const buffer = budget.read(entry, LIMITS.fileBytes);
  const { filePath } = await FileService.uploadFile({ buffer, originalName: displayName, type: mimeOf(displayName), accountId });
  return { filePath, name: displayName };
}

async function linkAttachments(accountId: number, noteId: number, paths: string[]) {
  if (paths.length) await prisma.attachments.updateMany({ where: { path: { in: paths }, accountId }, data: { noteId } });
}

/** Keep flags and dates that the normal save path does not take. Not an edit: raw SQL. */
async function setNoteMeta(id: number, m: { isStarred?: boolean; isTop?: boolean; isArchived?: boolean; color?: string; sparkKind?: string; remindAt?: Date | null; createdAt?: Date; updatedAt?: Date }) {
  await prisma.$executeRaw`
    UPDATE "notes" SET
      "isStarred" = COALESCE(${m.isStarred ?? null}::boolean, "isStarred"),
      "isTop" = COALESCE(${m.isTop ?? null}::boolean, "isTop"),
      "isArchived" = COALESCE(${m.isArchived ?? null}::boolean, "isArchived"),
      "color" = COALESCE(${m.color ?? null}::varchar, "color"),
      "sparkKind" = COALESCE(${m.sparkKind ?? null}::varchar, "sparkKind"),
      "remindAt" = COALESCE(${m.remindAt ?? null}::timestamptz, "remindAt"),
      "createdAt" = COALESCE(${m.createdAt ?? null}::timestamptz, "createdAt"),
      "updatedAt" = COALESCE(${m.updatedAt ?? null}::timestamptz, "updatedAt")
    WHERE "id" = ${id}`;
}

const asDate = (v: any) => (v ? new Date(v) : null);

/** Restore a 夕拾 backup into this account. Everything is added as new; nothing existing is changed. */
async function restoreBackup(entries: Map<string, AdmZip.IZipEntry>, accountId: number, caller: Caller): Promise<ImportSummary> {
  const budget = new ArchiveBudget(LIMITS.totalBytes);
  const manifest = JSON.parse(budget.read(entries.get(BACKUP_MANIFEST)!, LIMITS.fileBytes).toString('utf8'));
  if (manifest.format !== BACKUP_FORMAT) throw new Error('Not a Xishi backup');
  const skipped: string[] = [];

  const shelfMap = new Map<number, number>();
  for (const s of manifest.shelves ?? []) {
    const row = await prisma.shelf.create({ data: { name: String(s.name).slice(0, 255), icon: s.icon ?? '', sortOrder: s.sortOrder ?? 0, accountId } });
    shelfMap.set(s.id, row.id);
  }

  const nbMap = new Map<number, number>();
  const pending = [...(manifest.notebooks ?? [])];
  for (let guard = 0; pending.length && guard < 20; guard++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const nb = pending[i];
      if (nb.parentId != null && !nbMap.has(nb.parentId) && pending.some((p) => p.id === nb.parentId)) continue;
      const row = await prisma.notebook.create({
        data: {
          name: String(nb.name).slice(0, 255), icon: nb.icon ?? '', color: nb.color ?? '', sortOrder: nb.sortOrder ?? 0, accountId,
          parentId: nb.parentId != null ? nbMap.get(nb.parentId) ?? null : null,
          shelfId: nb.shelfId != null ? shelfMap.get(nb.shelfId) ?? null : null,
        },
      });
      nbMap.set(nb.id, row.id);
      pending.splice(i, 1);
    }
  }

  const noteMap = new Map<number, number>();
  let attachments = 0;
  for (const n of (manifest.notes ?? []).slice(0, LIMITS.notes)) {
    const entry = entries.get(n.file);
    if (!entry) {
      skipped.push(n.file);
      continue;
    }
    let { body } = parseFrontMatter(budget.read(entry, LIMITS.mdBytes).toString('utf8'));
    const mark = body.lastIndexOf(ATTACH_MARK);
    if (mark >= 0) body = body.slice(0, mark);
    const note = await caller.notes.upsert({
      content: body.replace(/\s+$/, ''),
      title: n.title ?? '',
      type: [NoteType.BLINKO, NoteType.NOTE, NoteType.TODO].includes(n.type) ? n.type : NoteType.NOTE,
      notebookId: n.notebookId != null ? nbMap.get(n.notebookId) ?? null : null,
    });
    noteMap.set(n.id, note.id);
    const paths: string[] = [];
    for (const a of n.attachments ?? []) {
      const e = entries.get(a.file);
      const up = e && (await uploadEntry(e, a.name || path.basename(a.file), accountId, budget));
      if (up) paths.push(up.filePath);
      else skipped.push(a.file);
    }
    await linkAttachments(accountId, note.id, paths);
    attachments += paths.length;
    await setNoteMeta(note.id, {
      isStarred: !!n.isStarred, isTop: !!n.isTop, isArchived: !!n.isArchived, color: n.color ?? '', sparkKind: n.sparkKind ?? '',
      remindAt: asDate(n.remindAt), createdAt: asDate(n.createdAt) ?? undefined, updatedAt: asDate(n.updatedAt) ?? undefined,
    });
  }

  const projMap = new Map<number, number>();
  for (const p of manifest.projects ?? []) {
    const row = await prisma.project.create({
      data: {
        name: String(p.name).slice(0, 255), icon: p.icon ?? '', color: p.color ?? '', description: p.description ?? '',
        status: ['active', 'done', 'archived'].includes(p.status) ? p.status : 'active', dueAt: asDate(p.dueAt), sortOrder: p.sortOrder ?? 0, accountId,
      },
    });
    projMap.set(p.id, row.id);
  }
  const pn = (manifest.projectNotes ?? [])
    .map((x: any) => ({ projectId: projMap.get(x.projectId), noteId: noteMap.get(x.noteId) }))
    .filter((x: any) => x.projectId && x.noteId);
  if (pn.length) await prisma.projectNote.createMany({ data: pn, skipDuplicates: true });
  for (const l of manifest.projectLinks ?? []) {
    const projectId = projMap.get(l.projectId);
    if (projectId && /^https?:\/\//i.test(l.url)) await prisma.projectLink.create({ data: { projectId, url: String(l.url).slice(0, 2000), title: String(l.title ?? '').slice(0, 500), sortOrder: l.sortOrder ?? 0 } });
  }

  let tasks = 0;
  for (const t of manifest.todos ?? []) {
    await prisma.todo.create({
      data: {
        title: String(t.title).slice(0, 500) || '—', description: t.description ?? '', status: ['todo', 'doing', 'done'].includes(t.status) ? t.status : 'todo',
        priority: Math.max(0, Math.min(3, Number(t.priority) || 0)), startAt: asDate(t.startAt), dueAt: asDate(t.dueAt), allDay: t.allDay ?? true,
        completedAt: asDate(t.completedAt), accountId,
        notebookId: t.notebookId != null ? nbMap.get(t.notebookId) ?? null : null,
        noteId: t.noteId != null ? noteMap.get(t.noteId) ?? null : null,
        projectId: t.projectId != null ? projMap.get(t.projectId) ?? null : null,
      },
    });
    tasks++;
  }

  for (const s of manifest.smartNotebooks ?? []) {
    const parsed = smartRulesSchema.safeParse(s.rules);
    if (!parsed.success) continue;
    const conditions = parsed.data.conditions
      .map((c) => (c.field === 'notebook' ? (nbMap.has(c.value) ? { ...c, value: nbMap.get(c.value)! } : null) : c))
      .filter(Boolean) as typeof parsed.data.conditions;
    if (!conditions.length) continue;
    await prisma.smartNotebook.create({ data: { name: String(s.name).slice(0, 255), icon: s.icon ?? '', sortOrder: s.sortOrder ?? 0, rules: { ...parsed.data, conditions } as any, accountId } });
  }

  // Restore settled spark -> note pointers once every note ID is mapped.
  for (const n of manifest.notes ?? []) {
    if (n.settledNoteId == null) continue;
    const newId = noteMap.get(n.id);
    const targetId = noteMap.get(n.settledNoteId);
    if (newId && targetId) {
      await prisma.$executeRaw`UPDATE "notes" SET "settledNoteId" = ${targetId} WHERE "id" = ${newId} AND "accountId" = ${accountId}`;
    }
  }

  const validSparkStatuses = new Set(['suggested', 'confirmed', 'dismissed']);
  const validSparkOrigins = new Set(['auto', 'ai', 'manual']);
  const sl = (manifest.sparkLinks ?? [])
    .map((l: any) => ({
      accountId,
      sourceId: noteMap.get(l.sourceId),
      targetId: noteMap.get(l.targetId),
      status: validSparkStatuses.has(l.status) ? l.status : 'suggested',
      score: typeof l.score === 'number' && Number.isFinite(l.score) ? l.score : null,
      origin: validSparkOrigins.has(l.origin) ? l.origin : 'auto',
    }))
    .filter((l: any) => l.sourceId && l.targetId && l.sourceId !== l.targetId);
  if (sl.length) await prisma.sparkLink.createMany({ data: sl, skipDuplicates: true });

  const refs = (manifest.noteReferences ?? [])
    .map((r: any) => ({ fromNoteId: noteMap.get(r.fromNoteId), toNoteId: noteMap.get(r.toNoteId) }))
    .filter((r: any) => r.fromNoteId && r.toNoteId && r.fromNoteId !== r.toNoteId);
  if (refs.length) await prisma.noteReference.createMany({ data: refs, skipDuplicates: true });

  for (const tpl of manifest.noteTemplates ?? []) {
    await prisma.noteTemplate.create({
      data: {
        name: String(tpl.name ?? '').slice(0, 255) || '—',
        icon: String(tpl.icon ?? '').slice(0, 255),
        title: String(tpl.title ?? '').slice(0, 500),
        content: String(tpl.content ?? ''),
        sortOrder: Number.isInteger(tpl.sortOrder) ? tpl.sortOrder : 0,
        accountId,
      },
    });
  }

  const seenVersions = new Set<string>();
  const histories = (manifest.noteHistories ?? [])
    .map((h: any) => {
      const noteId = noteMap.get(h.noteId);
      const version = Number(h.version);
      if (!noteId || !Number.isInteger(version) || version < 1) return null;
      const key = `${noteId}:${version}`;
      if (seenVersions.has(key)) return null;
      seenVersions.add(key);
      return {
        noteId,
        version,
        content: String(h.content ?? ''),
        metadata: h.metadata ?? null,
        accountId,
        createdAt: asDate(h.createdAt) ?? new Date(),
      };
    })
    .filter(Boolean) as any[];
  if (histories.length) await prisma.noteHistory.createMany({ data: histories, skipDuplicates: true });

  const commentMap = new Map<number, number>();
  const pendingComments = [...(manifest.comments ?? [])];
  for (let guard = 0; pendingComments.length && guard < 20; guard++) {
    let progressed = false;
    for (let i = pendingComments.length - 1; i >= 0; i--) {
      const c = pendingComments[i];
      if (c.parentId != null && !commentMap.has(c.parentId) && pendingComments.some((p) => p.id === c.parentId)) continue;
      const noteId = noteMap.get(c.noteId);
      pendingComments.splice(i, 1);
      progressed = true;
      if (!noteId) continue;
      const row = await prisma.comments.create({
        data: {
          content: String(c.content ?? ''),
          noteId,
          parentId: c.parentId != null ? commentMap.get(c.parentId) ?? null : null,
          accountId: c.guestName ? null : accountId,
          guestName: c.guestName ? String(c.guestName) : null,
          createdAt: asDate(c.createdAt) ?? undefined,
          updatedAt: asDate(c.updatedAt) ?? undefined,
        },
      });
      commentMap.set(c.id, row.id);
    }
    if (!progressed) break;
  }

  return { mode: 'backup', notes: noteMap.size, notebooks: nbMap.size, attachments, tasks, projects: projMap.size, skipped };
}

/** A folder of Markdown files (an Obsidian vault, a Notion or Bear export…): folders become notebooks. */
async function importMarkdownFolder(entries: Map<string, AdmZip.IZipEntry>, accountId: number, caller: Caller): Promise<ImportSummary> {
  const budget = new ArchiveBudget(LIMITS.totalBytes);
  const names = [...entries.keys()];
  const mdFiles = names.filter((n) => /\.(md|markdown)$/i.test(n));
  if (!mdFiles.length) throw new Error('No Markdown files in the archive');
  // a single top folder (the vault itself) is not a notebook
  const tops = new Set(names.map((n) => (n.includes('/') ? n.split('/')[0] : '')));
  const strip = tops.size === 1 && !tops.has('') ? `${[...tops][0]}/` : '';
  const byBase = new Map<string, string>();
  for (const n of names) if (!byBase.has(path.posix.basename(n).toLowerCase())) byBase.set(path.posix.basename(n).toLowerCase(), n);

  const folderIds = new Map<string, number>();
  const notebookFor = async (dir: string): Promise<number | null> => {
    if (!dir) return null;
    if (folderIds.has(dir)) return folderIds.get(dir)!;
    const parts = dir.split('/');
    const parentId = parts.length > 1 ? await notebookFor(parts.slice(0, -1).join('/')) : null;
    const depthOk = parts.length <= 5; // deeper folders join their fifth-level ancestor
    if (!depthOk) {
      folderIds.set(dir, parentId!);
      return parentId;
    }
    const row = await prisma.notebook.create({ data: { name: safeSegment(parts[parts.length - 1]!).slice(0, 255), parentId, accountId } });
    folderIds.set(dir, row.id);
    return row.id;
  };

  const skipped: string[] = [];
  let notes = 0;
  let attachments = 0;
  for (const file of mdFiles.slice(0, LIMITS.notes)) {
    const entry = entries.get(file)!;
    if ((entry.header.size || 0) > LIMITS.mdBytes) {
      skipped.push(file);
      continue;
    }
    const inner = file.slice(strip.length);
    const dir = path.posix.dirname(file) === '.' ? '' : path.posix.dirname(file);
    const nbDir = path.posix.dirname(inner) === '.' ? '' : path.posix.dirname(inner);
    const parsed = parseMarkdownNote(budget.read(entry, LIMITS.mdBytes).toString('utf8'), path.posix.basename(file));

    let content = parsed.content;
    const uploaded = new Map<string, string>();
    for (const ref of findLocalRefs(content)) {
      const target = ref.kind === 'wiki' ? byBase.get(path.posix.basename(ref.target).toLowerCase()) : resolveInArchive(dir, ref.target);
      const e = target ? entries.get(target) : undefined;
      if (!target || !e || /\.(md|markdown)$/i.test(target)) continue;
      let newPath = uploaded.get(target);
      if (!newPath) {
        const up = await uploadEntry(e, path.posix.basename(target), accountId, budget);
        if (!up) {
          skipped.push(target);
          continue;
        }
        newPath = up.filePath;
        uploaded.set(target, newPath);
      }
      // files become the note's attachments (shown under it); the editor does not load inline /api/file images
      const label = (ref.alt || path.posix.basename(target)).replace(/[[\]]/g, '');
      content = content.replace(ref.raw, ref.embed ? '' : label);
    }

    content = content.replace(/\n{3,}/g, '\n\n');
    const note = await caller.notes.upsert({ content, title: parsed.title, type: NoteType.NOTE, notebookId: await notebookFor(nbDir) });
    await linkAttachments(accountId, note.id, [...uploaded.values()]);
    attachments += uploaded.size;
    await setNoteMeta(note.id, { isStarred: parsed.starred, color: parsed.color, createdAt: parsed.createdAt, updatedAt: parsed.updatedAt ?? parsed.createdAt });
    notes++;
  }
  return { mode: 'markdown', notes, notebooks: new Set(folderIds.values()).size, attachments, tasks: 0, projects: 0, skipped };
}

/** Import an uploaded zip: a 夕拾 backup is restored; anything else is read as a Markdown folder. */
export async function importArchive(zipPath: string, accountId: number, caller: Caller): Promise<ImportSummary> {
  const entries = readArchive(zipPath);
  const manifestKey = [...entries.keys()].find((k) => k === BACKUP_MANIFEST || k.endsWith(`/${BACKUP_MANIFEST}`));
  if (manifestKey) {
    // a backup that was re-zipped inside a folder: read it relative to that folder
    const prefix = manifestKey.slice(0, -BACKUP_MANIFEST.length);
    const rebased = prefix ? new Map([...entries].filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v])) : entries;
    return restoreBackup(rebased, accountId, caller);
  }
  return importMarkdownFolder(entries, accountId, caller);
}

/** A single .md file. */
export async function importMarkdownFile(filePath: string, fileName: string, caller: Caller) {
  const parsed = parseMarkdownNote(await fs.promises.readFile(filePath, 'utf8'), fileName);
  const note = await caller.notes.upsert({ content: parsed.content, title: parsed.title, type: NoteType.NOTE });
  await setNoteMeta(note.id, { isStarred: parsed.starred, createdAt: parsed.createdAt, updatedAt: parsed.updatedAt ?? parsed.createdAt });
  return { mode: 'markdown' as const, notes: 1, notebooks: 0, attachments: 0, tasks: 0, projects: 0, skipped: [] };
}
