import { describe, test, expect } from 'bun:test';
import { builtinTemplates, dailyTitle, isYmd, isoWeek, renderTemplate } from '@shared/lib/templates';

describe('templates', () => {
  const d = new Date(2026, 11, 16, 9, 5); // Wednesday 16 Dec 2026
  test('fills variables, keeps unknown ones', () => {
    expect(renderTemplate('{{date}} {{time}} {{weekday}} 第{{week}}周 {{who}}', d, 'zh')).toBe('2026-12-16 09:05 星期三 第51周 {{who}}');
    expect(dailyTitle(d, 'en')).toBe('2026-12-16 Wednesday');
  });
  test('ISO weeks', () => {
    expect(isoWeek(new Date(2026, 0, 1))).toBe(1);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53);
  });
  test('built-ins exist in both languages with the same keys', () => {
    expect(builtinTemplates('zh').map((t) => t.key)).toEqual(builtinTemplates('en').map((t) => t.key));
  });
  test('dates', () => {
    expect(isYmd('2026-12-16')).toBe(true);
    expect(isYmd('2026-13-40')).toBe(false);
    expect(isYmd('x')).toBe(false);
  });
});
