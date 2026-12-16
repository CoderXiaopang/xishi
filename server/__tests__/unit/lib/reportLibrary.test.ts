import { describe, test, expect } from 'bun:test';
import { composeReportNote, customRange, monthRange, parseReportKey, rangeFromKey, reportHeading, weekRange } from '../../../lib/weeklyReport';
import { lineDiff, diffStats } from '@shared/lib/lineDiff';
import { fileKind, fileExt } from '@shared/lib/fileKind';

const tz = 'Asia/Shanghai';

describe('report keys', () => {
  test('round-trips week, month and custom keys', () => {
    const w = weekRange(new Date('2026-12-09T03:00:00Z'), tz);
    const m = monthRange(new Date('2026-12-09T03:00:00Z'), tz);
    const c = customRange('2026-11-12', '2026-12-11', tz);
    for (const r of [w, m, c]) {
      const back = rangeFromKey(r.key, tz);
      expect(back.key).toBe(r.key);
      expect(back.from.getTime()).toBe(r.from.getTime());
      expect(back.to.getTime()).toBe(r.to.getTime());
    }
    expect(rangeFromKey(w.key, tz).period).toBe('week');
  });

  test('rejects junk keys', () => {
    expect(() => rangeFromKey('M2026-13x', tz)).toThrow();
    expect(() => rangeFromKey('Cfoo', tz)).toThrow();
    expect(() => rangeFromKey('hello', tz)).toThrow();
  });

  test('parses the marker and heading out of a report note', () => {
    const note = composeReportNote('zh', monthRange(new Date('2026-12-09T03:00:00Z'), tz), '## 概览\n- 做完了');
    expect(parseReportKey(note)).toEqual({ key: 'M2026-12', period: 'month' });
    expect(reportHeading(note)).toBe('月报 · 2026-12');
    expect(parseReportKey('just a note')).toBeNull();
  });
});

describe('lineDiff', () => {
  test('marks added and removed lines', () => {
    const d = lineDiff('a\nb\nc\nd', 'a\nB\nc\nd\ne');
    expect(d).toEqual([
      { op: 'same', text: 'a' },
      { op: 'del', text: 'b' },
      { op: 'add', text: 'B' },
      { op: 'same', text: 'c' },
      { op: 'same', text: 'd' },
      { op: 'add', text: 'e' },
    ]);
    expect(diffStats(d)).toEqual({ added: 2, removed: 1 });
  });

  test('identical text has no changes', () => {
    expect(diffStats(lineDiff('x\ny', 'x\ny'))).toEqual({ added: 0, removed: 0 });
  });
});

describe('fileKind', () => {
  test('classifies by mime then extension', () => {
    expect(fileKind('pic01.png')).toBe('image');
    expect(fileKind('/api/file/a/report.PDF?x=1')).toBe('doc');
    expect(fileKind('voice.m4a')).toBe('media');
    expect(fileKind('blob', 'video/mp4')).toBe('media');
    expect(fileKind('archive.zip')).toBe('other');
    expect(fileExt('.env')).toBe('');
  });
});

import { applySegments, diffSegments } from '@shared/lib/lineDiff';

describe('rewrite changes', () => {
  const before = '标题\n第一段，有错别子。\n不变的一行\n第三段太长了，需要精简一下才好读。';
  const after = '标题\n第一段，有错别字。\n不变的一行\n第三段精简后更好读。\n新加的结尾';
  test('changes are grouped and can be taken one by one', () => {
    const segs = diffSegments(before, after);
    const changes = segs.filter((s) => s.kind === 'change');
    expect(changes).toHaveLength(2);
    const all = new Set(changes.map((c: any) => c.id));
    expect(applySegments(segs, all)).toBe(after);
    expect(applySegments(segs, new Set())).toBe(before);
    expect(applySegments(segs, new Set([0]))).toBe('标题\n第一段，有错别字。\n不变的一行\n第三段太长了，需要精简一下才好读。');
  });
});
