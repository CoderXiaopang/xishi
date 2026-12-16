import { describe, test, expect } from 'bun:test';
import { buildFrontMatter, findLocalRefs, isJunkEntry, parseFrontMatter, parseMarkdownNote, resolveInArchive, safeSegment, uniqueNamer } from '@shared/lib/backupFormat';

describe('front matter', () => {
  test('round-trips strings, lists, booleans and odd characters', () => {
    const fm = buildFrontMatter({ title: 'Q1: 路线图 "草稿"', tags: ['规划', 'a b'], starred: true, color: '', created: '2026-12-15T07:31:00.000Z' });
    expect(fm.startsWith('---\n')).toBe(true);
    expect(fm).not.toContain('color');
    const { data, body } = parseFrontMatter(fm + 'body');
    expect(data.title).toBe('Q1: 路线图 "草稿"');
    expect(data.tags).toEqual(['规划', 'a b']);
    expect(data.starred).toBe('true');
    expect(body).toBe('body');
  });

  test('reads YAML dash lists as Obsidian writes them', () => {
    const { data } = parseFrontMatter('---\ntags:\n  - 读书\n  - work\naliases: x\n---\nhi');
    expect(data.tags).toEqual(['读书', 'work']);
    expect(data.aliases).toBe('x');
  });
});

describe('markdown notes', () => {
  test('title from front matter, then heading, then file name', () => {
    expect(parseMarkdownNote('---\ntitle: 周会\n---\n# 周会\n\n内容', '1.md')).toMatchObject({ title: '周会', content: '内容' });
    expect(parseMarkdownNote('# 京都行程\n\n第一天', 'x.md')).toMatchObject({ title: '京都行程', content: '第一天' });
    expect(parseMarkdownNote('just text', '读书笔记.md')).toMatchObject({ title: '读书笔记', content: 'just text' });
  });

  test('front matter tags become inline #tags once', () => {
    const n = parseMarkdownNote('---\ntags: [读书, 已读]\ncreated: 2025-03-01\n---\n内容 #读书', 'a.md');
    expect(n.content).toBe('内容 #读书\n\n#已读\n');
    expect(n.createdAt?.toISOString().slice(0, 10)).toBe('2025-03-01');
  });
});

describe('archive paths', () => {
  test('local file references, not web links', () => {
    const refs = findLocalRefs('![a](img/a%20b.png) [doc](../files/x.pdf) [web](https://x.com) ![[pic.jpg|300]] ![x](/api/file/y.png)');
    expect(refs.map((r) => [r.target, r.embed, r.kind])).toEqual([
      ['img/a b.png', true, 'md'],
      ['../files/x.pdf', false, 'md'],
      ['pic.jpg', true, 'wiki'],
    ]);
  });

  test('relative paths cannot climb out of the archive', () => {
    expect(resolveInArchive('notes/工作', '../attachments/1/a.png')).toBe('notes/attachments/1/a.png');
    expect(resolveInArchive('notes', '../../etc/passwd')).toBeNull();
  });

  test('safe, unique names', () => {
    expect(safeSegment('a/b:c?')).toBe('a b c');
    expect(safeSegment('...')).toBe('untitled');
    const name = uniqueNamer();
    expect(name('d', 'A', '.md')).toBe('A.md');
    expect(name('d', 'a', '.md')).toBe('a (2).md');
  });

  test('junk entries', () => {
    expect(isJunkEntry('vault/.obsidian/app.json')).toBe(true);
    expect(isJunkEntry('__MACOSX/x.md')).toBe(true);
    expect(isJunkEntry('vault/笔记.md')).toBe(false);
  });
});
