import { describe, test, expect } from 'bun:test';
import { noteToMarkdown, safeFileName } from '@shared/lib/noteFile';

describe('note export files', () => {
  test('file names drop characters that break on some systems', () => {
    expect(safeFileName('Q1: 路线图 / 草稿?')).toBe('Q1 路线图 草稿');
    expect(safeFileName('  ', '无标题')).toBe('无标题');
    expect(safeFileName('x'.repeat(200)).length).toBe(80);
  });

  test('an explicit title becomes the first heading', () => {
    expect(noteToMarkdown('周会', '- 决定一\n\n\n')).toBe('# 周会\n\n- 决定一\n');
    expect(noteToMarkdown('', 'just text')).toBe('just text\n');
  });
});
