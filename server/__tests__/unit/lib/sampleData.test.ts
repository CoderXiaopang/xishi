import { describe, test, expect } from 'bun:test';
import { sampleData } from '@shared/lib/sampleData';
import { parseWikiLinks } from '@shared/lib/wikiLinks';

describe('sample data', () => {
  for (const lang of ['zh', 'en'] as const) {
    test(`${lang}: links, notebooks and project notes all point at real samples`, () => {
      const d = sampleData(lang);
      const titles = new Set(d.notes.map((n) => n.title));
      for (const n of d.notes) for (const l of parseWikiLinks(n.content)) expect(titles.has(l.target)).toBe(true);
      const nbs = new Set(d.shelves.flatMap((s) => s.notebooks.flatMap((n) => [n.name, ...(n.children ?? []).map((c) => c.name)])));
      for (const n of d.notes) if (n.notebook) expect(nbs.has(n.notebook)).toBe(true);
      const keys = new Set(d.notes.map((n) => n.key));
      for (const k of [...d.project.notes, d.welcomeKey]) expect(keys.has(k)).toBe(true);
    });
  }
});
