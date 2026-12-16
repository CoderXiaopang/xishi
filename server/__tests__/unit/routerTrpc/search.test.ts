import { describe, test, expect, mock } from 'bun:test';

const fm = () => mock((_a: any) => Promise.resolve([] as any[]));
const notes = { findMany: fm() };
const todo = { findMany: fm() };
const project = { findMany: fm() };
const attachments = { findMany: fm() };
const notebook = { findMany: fm() };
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
  test('every word must match, and everything is scoped to the account', async () => {
    notes.findMany.mockImplementation(() => Promise.resolve([]));
    await call({ q: '发布 清单' });
    const where = notes.findMany.mock.calls[0]![0].where;
    expect(where.accountId).toBe(7);
    expect(where.isRecycle).toBe(false);
    expect(where.AND).toHaveLength(2);
    expect(todo.findMany.mock.calls[0]![0].where.accountId).toBe(7);
    expect(attachments.findMany.mock.calls[0]![0].where.accountId).toBe(7);
  });

  test('title hits come first; kinds can be narrowed', async () => {
    notes.findMany.mockReset();
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 1, title: '其他', content: '这里提到周会', updatedAt: d, notebook: null },
        { id: 2, title: '周会', content: '内容', updatedAt: d, notebook: { name: '会议记录' } },
      ]),
    );
    const res = await call({ q: '周会', kinds: ['note'] });
    expect(res.hits.map((h: any) => h.id)).toEqual([2, 1]);
    expect(res.hits[0].meta).toBe('会议记录');
    expect(todo.findMany.mock.calls.length).toBe(1); // not queried again for a notes-only search
  });

  test('an empty query searches nothing', async () => {
    const res = await call({ q: '   ' });
    expect(res.hits).toEqual([]);
  });
});
