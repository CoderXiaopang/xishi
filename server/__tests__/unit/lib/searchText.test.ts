import { describe, test, expect } from 'bun:test';
import { highlightRanges, plainText, scoreMatch, snippetAround, splitTerms } from '@shared/lib/searchText';

describe('search text', () => {
  test('terms keep quoted phrases', () => {
    expect(splitTerms(' 周报  "发布 清单" 周报 ')).toEqual(['周报', '发布 清单']);
  });
  test('plain preview of markdown', () => {
    expect(plainText('## 目标\n- [x] **抽屉**：[链接](http://x) ![img](a.png)\n```js\ncode\n```')).toBe('目标 抽屉：链接');
  });
  test('snippet around the first match', () => {
    const text = 'a'.repeat(100) + '关键词' + 'b'.repeat(100);
    const s = snippetAround(text, ['关键词'], 10);
    expect(s.startsWith('…')).toBe(true);
    expect(s).toContain('关键词');
    expect(s.length).toBeLessThan(40);
  });
  test('highlight ranges merge', () => {
    expect(highlightRanges('发布清单 发布', ['发布', '布清'])).toEqual([[0, 3], [5, 7]]);
  });
  test('title matches rank higher', () => {
    expect(scoreMatch('周会', '', ['周会'])).toBeGreaterThan(scoreMatch('其他', '周会', ['周会']));
  });
});
