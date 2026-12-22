import { describe, test, expect, mock, beforeEach } from 'bun:test';

const notes = {
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  findFirst: mock((_a: any) => Promise.resolve(null as any)),
};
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
  beforeEach(() => {
    notes.findFirst.mockReset();
    notes.findMany.mockReset();
  });

  test('resolves outgoing links and finds backlinks with targeted DB queries scoped to the account', async () => {
    notes.findFirst.mockImplementationOnce(() =>
      Promise.resolve({ id: 1, title: '读书清单', content: '见 [[周会纪要]] 和 [[还没写的]]', isRecycle: false, type: 1, updatedAt: d }),
    );
    // 1st findMany: outgoing target candidates; 2nd findMany: backlink candidates containing [[ and self title
    notes.findMany
      .mockImplementationOnce(() =>
        Promise.resolve([{ id: 2, title: '周会纪要', content: '- 讨论 [[读书清单]] 里的书', updatedAt: d }]),
      )
      .mockImplementationOnce(() =>
        Promise.resolve([
          { id: 2, title: '周会纪要', content: '- 讨论 [[读书清单]] 里的书', updatedAt: d },
          { id: 3, title: '', content: '# 杂记\n提到 [[读书清单|书单]]', updatedAt: d },
          { id: 4, title: '无关', content: '提到 读书清单 但没有双链', updatedAt: d },
        ]),
      );

    const res = await call('forNote', { noteId: 1 });
    expect(notes.findFirst.mock.calls[0]![0].where).toEqual({ id: 1, accountId: 7 });
    expect(notes.findMany.mock.calls[0]![0].where.accountId).toBe(7);
    expect(notes.findMany.mock.calls[1]![0].where.accountId).toBe(7);
    expect(notes.findMany.mock.calls[1]![0].where.AND).toEqual([
      { content: { contains: '[[' } },
      { content: { contains: '读书清单', mode: 'insensitive' } },
    ]);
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
    notes.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('forNote', { noteId: 9 })).rejects.toThrow('Note not found');
    expect(notes.findMany).not.toHaveBeenCalled();
  });
});
