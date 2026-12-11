import { describe, test, expect } from 'bun:test';
import { appendTag, countWords, extractTags, removeTag } from '../../../../shared/lib/noteStats';

describe('countWords', () => {
  test('CJK characters count one each, Latin runs one each', () => {
    expect(countWords('# 周报\n\nShip the v2 release today')).toBe(2 + 5);
  });
  test('ignores code, image and link targets', () => {
    expect(countWords('看 [文档](https://a.b/c/d) ![x](/f.png)\n```js\nconst a = 1\n```')).toBe(3);
  });
  test('empty is zero', () => {
    expect(countWords('')).toBe(0);
  });
});

describe('tags', () => {
  test('extracts inline tags, not headings or code', () => {
    expect(extractTags('# 标题\n内容 #工作 和 #project/alpha。\n`#nope`\n#工作')).toEqual(['工作', 'project/alpha']);
  });
  test('appendTag adds a tags line, joins an existing one, skips duplicates', () => {
    expect(appendTag('正文', '想法')).toBe('正文\n\n#想法 ');
    expect(appendTag('正文\n\n#a', 'b')).toBe('正文\n\n#a #b ');
    expect(appendTag('正文 #a', 'a')).toBe('正文 #a');
    expect(appendTag('', '#x y')).toBe('#x-y ');
  });
  test('removeTag drops only the token', () => {
    expect(removeTag('正文\n\n#a #b', 'a')).toBe('正文\n\n#b');
    expect(removeTag('见 #ab 和 #a', 'a')).toBe('见 #ab 和');
  });
});
