import { describe, test, expect, mock, beforeEach } from 'bun:test';

const fm = () => mock((_a: any) => Promise.resolve([] as any[]));
const fc = () => mock((_a: any) => Promise.resolve(0));
const notes = { findMany: fm(), count: fc() };
const todo = { findMany: fm(), count: fc() };
const project = { findMany: fm(), count: fc() };
const attachments = { findMany: fm(), count: fc() };
const notebook = { findMany: fm(), count: fc() };
mock.module('@server/prisma', () => ({ prisma: { notes, todo, project, attachments, notebook } }));
mock.module('@prisma/client', () => ({ Prisma: {} }));
function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder() }));
const { searchRouter } = await import('../../../routerTrpc/search');
const call = (input: any) => (searchRouter as any).all._resolver({ input: { limit: 20, ...input }, ctx: { id: '7' } });
const d = new Date();

describe('search', () => {
  beforeEach(() => {
    for (const t of [notes, todo, project, attachments, notebook]) {
      t.findMany.mockReset();
      t.count.mockReset();
      t.findMany.mockImplementation(() => Promise.resolve([]));
      t.count.mockImplementation(() => Promise.resolve(0));
    }
  });

  test('every word must match (including tags), and everything is scoped to the account', async () => {
    await call({ q: '发布 清单' });
    const where = notes.findMany.mock.calls[1]![0].where; // fullWhere
    expect(where.accountId).toBe(7);
    expect(where.isRecycle).toBe(false);
    expect(where.AND).toHaveLength(2);
    expect(where.AND[0].OR).toContainEqual({ tags: { some: { tag: { name: { contains: '发布', mode: 'insensitive' } } } } });
    expect(todo.findMany.mock.calls[0]![0].where.accountId).toBe(7);
    expect(attachments.findMany.mock.calls[0]![0].where.accountId).toBe(7);
  });

  test('older title hits are fetched in pass 1 and never dropped, with real total counts', async () => {
    notes.findMany
      .mockImplementationOnce(() =>
        Promise.resolve([{ id: 2, title: '周会', content: '旧内容', updatedAt: new Date(0), notebook: { name: '会议记录' } }]),
      )
      .mockImplementationOnce(() =>
        Promise.resolve([
          { id: 1, title: '其他', content: '这里提到周会', updatedAt: d, notebook: null },
          { id: 2, title: '周会', content: '旧内容', updatedAt: new Date(0), notebook: { name: '会议记录' } },
        ]),
      );
    notes.count.mockImplementationOnce(() => Promise.resolve(350));

    const res = await call({ q: '周会', kinds: ['note'] });
    expect(res.hits.map((h: any) => h.id)).toEqual([2, 1]);
    expect(res.hits[0].meta).toBe('会议记录');
    expect(res.counts).toEqual({ note: 350 });
    expect(todo.findMany).not.toHaveBeenCalled();
  });

  test('an empty query searches nothing', async () => {
    const res = await call({ q: '   ' });
    expect(res.hits).toEqual([]);
  });
});
