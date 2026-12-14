import { describe, test, expect } from 'bun:test';
import { guessSparkKind, parseKindReply, rankRelated, settleSparksToNote, sparkPlainText, textTokens, tokenSimilarity } from '@shared/lib/sparks';

describe('guessSparkKind', () => {
  test.each([
    ['为什么周报总是写得很慢？', 'question'],
    ['How do we cache embeddings', 'question'],
    ['明天给供应商打电话确认交期', 'action'],
    ['- [ ] renew passport', 'action'],
    ['“简单是终极的复杂。” —— 达芬奇', 'quote'],
    ['今天发布会顺利，好开心', 'feeling'],
    ['Postgres 默认端口是 5432', 'fact'],
    ['可以把日报做成语音输入', 'idea'],
    ['', 'idea'],
  ])('%s → %s', (text, kind) => {
    expect(guessSparkKind(text)).toBe(kind as any);
  });

  test('ignores tags and markdown when guessing', () => {
    expect(sparkPlainText('**加粗** #标签 [链接](http://x)')).toBe('加粗 链接');
    expect(guessSparkKind('#读书 这本书到底想说什么？')).toBe('question');
  });
});

describe('similarity', () => {
  test('related Chinese text scores higher than unrelated', () => {
    const a = textTokens('周报生成太慢了，想用 AI 自动写周报');
    const b = textTokens('AI 写周报的提示词需要优化');
    const c = textTokens('周末去爬山，天气很好');
    expect(tokenSimilarity(a, b)).toBeGreaterThan(tokenSimilarity(a, c));
    expect(tokenSimilarity(a, a)).toBeCloseTo(1, 5);
  });

  test('rankRelated keeps the best matches above the floor', () => {
    const r = rankRelated('优化周报生成速度', [
      { id: 1, content: '周报生成需要 30 秒' },
      { id: 2, content: '买菜：鸡蛋、牛奶' },
      { id: 3, content: '周报模板改成三段式' },
    ]);
    expect(r.map((x) => x.id)).toContain(1);
    expect(r.map((x) => x.id)).not.toContain(2);
    expect(r[0]!.score).toBeGreaterThanOrEqual(r[r.length - 1]!.score);
  });

  test('shared tags count', () => {
    const r = rankRelated('#项目A 想法', [{ id: 9, content: '#项目A 进度' }], { minScore: 0.1 });
    expect(r[0]?.id).toBe(9);
  });
});

describe('helpers', () => {
  test('settled note keeps chronological order', () => {
    const md = settleSparksToNote([
      { content: 'second', createdAt: '2026-12-02' },
      { content: 'first', createdAt: '2026-12-01' },
    ]);
    expect(md).toBe('first\n\n---\n\nsecond');
  });

  test('parses the AI classifier reply', () => {
    expect(parseKindReply('1: question\n2. action\n3: nonsense\n', 4)).toEqual(['question', 'action', null, null]);
  });
});
