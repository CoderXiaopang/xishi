import { describe, test, expect } from 'bun:test';
import { contextAround, linkAtOffset, normTitle, parseWikiLinks, uniqueTargets } from '@shared/lib/wikiLinks';

describe('wiki links', () => {
  test('finds links with aliases and headings, skips embeds and code', () => {
    const md = '见 [[读书清单]] 和 [[周会纪要|上周的会]]，[[Q1 路线图#目标]]\n![[logo.png]]\n`[[not a link]]`\n```\n[[nor this]]\n```';
    expect(parseWikiLinks(md).map((l) => [l.target, l.alias])).toEqual([
      ['读书清单', ''],
      ['周会纪要', '上周的会'],
      ['Q1 路线图', ''],
    ]);
  });

  test('unique by title, ignoring case and spaces', () => {
    expect(uniqueTargets('[[A  b]] [[a b]] [[c]]').map((l) => l.target)).toEqual(['A  b', 'c']);
    expect(normTitle(' Ａ  B ')).toBe('a b');
  });

  test('context line and the link under the cursor', () => {
    const md = '标题\n- [ ] 讨论 [[读书清单]] 里的书\n下一行';
    expect(contextAround(md, md.indexOf('[['))).toBe('讨论 [[读书清单]] 里的书');
    expect(linkAtOffset('讨论 [[读书清单]] 里', 5)?.target).toBe('读书清单');
    expect(linkAtOffset('讨论 [[读书清单]] 里', 1)).toBeNull();
  });
});
