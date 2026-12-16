import { describe, test, expect, mock } from 'bun:test';

const notes = { findMany: mock((_a: any) => Promise.resolve([] as any[])), findFirst: mock((_a: any) => Promise.resolve(null as any)) };
mock.module('@server/prisma', () => ({ prisma: { notes } }));
function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder() }));
const { linksRouter } = await import('../../../routerTrpc/links');
const call = (name: string, input: any) => (linksRouter as any)[name]._resolver({ input, ctx: { id: '7' } });
const d = new Date();

describe('links', () => {
  test('resolves outgoing links and finds backlinks by title, scoped to the account', async () => {
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 1, title: '读书清单', content: '见 [[周会纪要]] 和 [[还没写的]]', updatedAt: d },
        { id: 2, title: '周会纪要', content: '- 讨论 [[读书清单]] 里的书', updatedAt: d },
        { id: 3, title: '', content: '# 杂记\n提到 [[读书清单|书单]]', updatedAt: d },
        { id: 4, title: '无关', content: '没有链接', updatedAt: d },
      ]),
    );
    const res = await call('forNote', { noteId: 1 });
    expect(notes.findMany.mock.calls[0]![0].where.accountId).toBe(7);
    expect(res.outgoing).toEqual([
      { target: '周会纪要', alias: '', noteId: 2 },
      { target: '还没写的', alias: '', noteId: null },
    ]);
    expect(res.backlinks.map((b: any) => [b.id, b.title, b.context])).toEqual([
      [2, '周会纪要', '讨论 [[读书清单]] 里的书'],
      [3, '杂记', '提到 [[读书清单|书单]]'],
    ]);
  });

  test("someone else's note is not found", async () => {
    notes.findMany.mockImplementationOnce(() => Promise.resolve([]));
    notes.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('forNote', { noteId: 9 })).rejects.toThrow('Note not found');
  });
});
