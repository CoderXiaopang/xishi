import { describe, expect, test } from 'bun:test';
import { buildParseInput, extractJson, normalizeParsedTasks } from '../../../lib/taskParse';

const SH = 'Asia/Shanghai';
const nbs = [
  { id: 3, name: '工作' },
  { id: 4, name: 'Side Project' },
];

describe('taskParse', () => {
  test('prompt input carries local now, weekday and notebooks', () => {
    const input = buildParseInput('明天交方案', new Date('2026-12-11T06:55:00Z'), SH, ['工作', 'Side Project']);
    expect(input).toContain('Now: 2026-12-11 14:55 Friday (Asia/Shanghai)');
    expect(input).toContain('Notebooks: 工作 | Side Project');
    expect(input).toContain('Sentence: 明天交方案');
  });

  test('extractJson tolerates fences and prose', () => {
    expect(extractJson('```json\n{"tasks":[]}\n```')).toEqual({ tasks: [] });
    expect(extractJson('Here you go: {"tasks":[{"title":"a"}]} hope it helps')).toEqual({ tasks: [{ title: 'a' }] });
    expect(extractJson('no json')).toBeNull();
    expect(extractJson('{broken')).toBeNull();
  });

  test('normalises dates, times, priority and notebooks', () => {
    const tasks = normalizeParsedTasks(
      {
        tasks: [
          { title: ' 交方案 ', due: '2026-12-18', priority: 3, notebook: '工作' },
          { title: '和老王开会', due: '2026-12-16 16:00', start: '2026-12-16 15:00' },
          { title: '看牙', start: '2026-12-12 09:30' },
          { title: '读书', due: null, priority: 9, notebook: 'unknown' },
          { title: '', due: '2026-12-12' },
          { title: 'bad date', due: '2026-02-30' },
          { title: 'side', notebook: 'side project' },
        ],
      },
      SH,
      nbs,
    );
    expect(tasks.map((t) => t.title)).toEqual(['交方案', '和老王开会', '看牙', '读书', 'bad date', 'side']);
    expect(tasks[0]).toMatchObject({ allDay: true, priority: 3, notebookId: 3, startAt: null });
    expect(tasks[0]!.dueAt!.toISOString()).toBe('2026-12-18T04:00:00.000Z');
    expect(tasks[1]!.allDay).toBe(false);
    expect(tasks[1]!.startAt!.toISOString()).toBe('2026-12-16T07:00:00.000Z');
    expect(tasks[1]!.dueAt!.toISOString()).toBe('2026-12-16T08:00:00.000Z');
    expect(tasks[2]!.dueAt!.toISOString()).toBe('2026-12-12T02:30:00.000Z');
    expect(tasks[3]).toMatchObject({ dueAt: null, priority: 0, notebookId: null });
    expect(tasks[4]!.dueAt).toBeNull();
    expect(tasks[5]!.notebookId).toBe(4);
  });

  test('a start after the end is dropped; output is capped', () => {
    const [t] = normalizeParsedTasks({ tasks: [{ title: 'x', due: '2026-12-16 10:00', start: '2026-12-16 11:00' }] }, SH, []);
    expect(t!.startAt).toBeNull();
    const many = normalizeParsedTasks({ tasks: Array.from({ length: 30 }, (_, i) => ({ title: `t${i}` })) }, SH, []);
    expect(many.length).toBe(20);
    expect(normalizeParsedTasks(null, SH, [])).toEqual([]);
  });
});
