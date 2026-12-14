import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Spark router: suggestion refresh, list counts, link status and ownership. Prisma and tRPC are mocked. */

const notes = {
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  findUnique: mock((_a: any) => Promise.resolve(null as any)),
  count: mock((_a: any) => Promise.resolve(0)),
  groupBy: mock((_a: any) => Promise.resolve([] as any[])),
};
const sparkLink = {
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
  findUnique: mock((_a: any) => Promise.resolve(null as any)),
  create: mock((a: any) => Promise.resolve({ id: 1, ...a.data })),
  createMany: mock((_a: any) => Promise.resolve({ count: 0 })),
  update: mock((a: any) => Promise.resolve({ id: a.where.id, ...a.data })),
  upsert: mock((_a: any) => Promise.resolve({})),
  deleteMany: mock((_a: any) => Promise.resolve({ count: 0 })),
};
const executeRaw = mock((..._a: any[]) => Promise.resolve(0));
mock.module('@prisma/client', () => ({ Prisma: {} }));
mock.module('@server/prisma', () => ({ prisma: { notes, sparkLink, $executeRaw: executeRaw } }));

function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { sparkRouter, refreshSuggestions } = await import('../../../routerTrpc/spark');
const call = (name: string, input: any) => (sparkRouter as any)[name]._resolver({ input, ctx: { id: '7' } });
const reset = () => {
  for (const fn of [...Object.values(notes), ...Object.values(sparkLink), executeRaw]) (fn as any).mockReset();
  notes.findMany.mockImplementation(() => Promise.resolve([]));
  notes.groupBy.mockImplementation(() => Promise.resolve([]));
  notes.count.mockImplementation(() => Promise.resolve(0));
  sparkLink.findMany.mockImplementation(() => Promise.resolve([]));
  sparkLink.create.mockImplementation((a: any) => Promise.resolve({ id: 1, ...a.data }));
  sparkLink.update.mockImplementation((a: any) => Promise.resolve({ id: a.where.id, ...a.data }));
};

describe('spark router', () => {
  beforeEach(reset);

  test('refreshSuggestions adds new matches, keeps dismissed ones and drops stale suggestions', async () => {
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 2, title: '', content: '周报生成太慢' },
        { id: 3, title: '', content: '周报生成的提示词' },
        { id: 4, title: '', content: '买菜清单' },
      ]),
    );
    sparkLink.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 50, sourceId: 1, targetId: 3, status: 'dismissed' },
        { id: 51, sourceId: 1, targetId: 9, status: 'suggested' },
      ]),
    );
    const n = await refreshSuggestions(7, 1, '周报生成怎么提速');
    expect(n).toBe(2);
    // only note 2 is new; 3 was dismissed and stays dismissed; 9 no longer ranks
    expect(sparkLink.create.mock.calls.map((c: any) => c[0].data.targetId)).toEqual([2]);
    expect(sparkLink.create.mock.calls[0]![0].data).toMatchObject({ accountId: 7, sourceId: 1, status: 'suggested' });
    expect(sparkLink.deleteMany.mock.calls[0]![0]).toEqual({ where: { id: { in: [51] } } });
    expect(sparkLink.update).not.toHaveBeenCalled();
  });

  test('list counts unsorted sparks as pending and scopes to the account', async () => {
    notes.groupBy.mockImplementationOnce(() =>
      Promise.resolve([
        { sparkKind: '', _count: { _all: 2 } },
        { sparkKind: 'idea', _count: { _all: 3 } },
      ]),
    );
    notes.count.mockImplementation(() => Promise.resolve(1));
    const r = await call('list', { kind: 'pending', search: '', page: 1, size: 40 });
    expect(r.counts).toMatchObject({ all: 5, pending: 2, idea: 3, question: 0, settled: 1 });
    const where = notes.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ accountId: 7, type: 0, isRecycle: false, settledNoteId: null, sparkKind: '' });
  });

  test('removing a confirmed link remembers it as dismissed', async () => {
    sparkLink.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 8, accountId: 7 }));
    await call('setLink', { linkId: 8, status: 'removed' });
    expect(sparkLink.findFirst.mock.calls[0]![0].where).toEqual({ id: 8, accountId: 7 });
    expect(sparkLink.update.mock.calls[0]![0]).toEqual({ where: { id: 8 }, data: { status: 'dismissed' } });
  });

  test("cannot link to someone else's note", async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, content: 'x', sparkKind: '' }));
    notes.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('addLink', { sourceId: 1, targetId: 99 })).rejects.toThrow('Note not found');
    expect(sparkLink.upsert).not.toHaveBeenCalled();
  });

  test('changing only the kind does not touch the content', async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, content: 'x', sparkKind: '' }));
    notes.findUnique.mockImplementationOnce(() => Promise.resolve({ id: 1, content: 'x', sparkKind: 'fact', createdAt: new Date(), updatedAt: new Date() }));
    const r = await call('update', { id: 1, kind: 'fact' });
    expect(r.kind).toBe('fact');
    expect(executeRaw.mock.calls[0]!.slice(1)).toEqual(['fact', 1]);
    expect(notes.findMany).not.toHaveBeenCalled();
  });
});
