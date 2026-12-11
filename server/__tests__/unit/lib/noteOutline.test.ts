import { describe, test, expect } from 'bun:test';
import { noteOutline } from '../../../../shared/lib/noteOutline';

describe('noteOutline', () => {
  test('first heading becomes the title, following text the snippet', () => {
    expect(noteOutline('# 给调用方 Agent：改成增量查询\n\n> 2026-12-10 更新：以 **最终方案** 为准\n\n| a | b |\n|---|---|\n| 1 | 2 |')).toEqual({
      title: '给调用方 Agent：改成增量查询',
      snippet: '2026-12-10 更新：以 最终方案 为准 a b 1 2',
    });
  });

  test('skips blank lines, tags-only lines, images and code fences', () => {
    const md = '\n#work\n![img](/api/file/a.png)\n```js\nconsole.log(1)\n```\n- [ ] Call [vendor](https://x.y) back\nmore';
    expect(noteOutline(md)).toEqual({ title: 'Call vendor back', snippet: 'more' });
  });

  test('empty and marker-only content', () => {
    expect(noteOutline('')).toEqual({ title: '', snippet: '' });
    expect(noteOutline('<!-- xishi:weekly-report 2026-12-07 -->')).toEqual({ title: '', snippet: '' });
  });

  test('long snippet is cut', () => {
    expect(noteOutline('t\n' + 'x '.repeat(200)).snippet.endsWith('…')).toBe(true);
  });
});

import { noteListOutline } from '../../../../shared/lib/noteOutline';

describe('noteListOutline', () => {
  test('explicit title wins and the body starts the snippet', () => {
    expect(noteListOutline('周会纪要', '讨论了预算\n\n- 下周交方案')).toEqual({ title: '周会纪要', snippet: '讨论了预算 下周交方案' });
  });
  test('no title falls back to the first line', () => {
    expect(noteListOutline('  ', '# 标题\n正文')).toEqual({ title: '标题', snippet: '正文' });
  });
});
