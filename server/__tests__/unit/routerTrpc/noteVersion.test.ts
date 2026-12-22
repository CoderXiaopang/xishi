import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Note versions: listing is owner-only, and restoring keeps the current text as a version first. Prisma and tRPC are mocked. */

const m = () => mock((_a?: any) => Promise.resolve(null as any));
const notes = { findFirst: m() };
const noteHistory = { findMany: m(), findFirst: m(), create: m(), deleteMany: m() };
const $transaction = mock((fn: any) => fn({ notes, noteHistory }));
const upsert = mock((_a: any) => Promise.resolve({}));
mock.module('@server/prisma', () => ({ prisma: { notes, noteHistory, $transaction } }));
mock.module('../../../routerTrpc/_app', () => ({ userCaller: () => ({ notes: { upsert } }) }));

function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { noteVersionRouter } = await import('../../../routerTrpc/noteVersion');
const ctx = { id: '7' };
const call = (name: string, input: any) => (noteVersionRouter as any)[name]._resolver({ input, ctx });

beforeEach(() => {
  for (const t of [notes, noteHistory]) for (const fn of Object.values(t)) (fn as any).mockReset();
  $transaction.mockReset();
  $transaction.mockImplementation((fn: any) => fn({ notes, noteHistory }));
  upsert.mockReset();
});

describe('note versions', () => {
  test("someone else's note has no versions to show", async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('list', { noteId: 5 })).rejects.toThrow('Note not found');
    expect(notes.findFirst.mock.calls[0]![0].where).toEqual({ id: 5, accountId: 7 });
    expect(noteHistory.findMany).not.toHaveBeenCalled();
  });

  test('lists versions with their saved titles', async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 5 }));
    noteHistory.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { version: 2, content: 'two words', metadata: { title: '旧标题' }, createdAt: new Date() },
        { version: 1, content: 'x', metadata: null, createdAt: new Date() },
      ]),
    );
    const out = await call('list', { noteId: 5 });
    expect(out.map((v: any) => [v.version, v.title])).toEqual([
      [2, '旧标题'],
      [1, ''],
    ]);
  });

  test('restore saves the current text as a new version, then writes the old one back', async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 5, content: 'now', title: '现在', type: 1, isArchived: false, isTop: false, isShare: false, isRecycle: false }));
    noteHistory.findFirst
      .mockImplementationOnce(() => Promise.resolve({ version: 1, content: 'before', metadata: { title: '以前' } }))
      .mockImplementationOnce(() => Promise.resolve({ version: 3 }));
    const res = await call('restore', { noteId: 5, version: 1 });
    expect(res).toEqual({ version: 4 });
    expect(noteHistory.create.mock.calls[0]![0].data).toMatchObject({ noteId: 5, content: 'now', version: 4, metadata: { title: '现在' } });
    expect(upsert.mock.calls[0]![0]).toEqual({ id: 5, content: 'before', title: '以前' });
  });

  test('an unknown version changes nothing', async () => {
    notes.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 5, content: 'now' }));
    noteHistory.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('restore', { noteId: 5, version: 9 })).rejects.toThrow('Version not found');
    expect(noteHistory.create).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('snapshot', () => {
  test('keeps the current text once; the same text is not saved twice', async () => {
    notes.findFirst.mockImplementation(() => Promise.resolve({ id: 5, content: 'now', title: 't' }));
    noteHistory.findFirst.mockImplementationOnce(() => Promise.resolve({ version: 2, content: 'older' }));
    expect(await call('snapshot', { noteId: 5 })).toEqual({ version: 3 });
    expect(noteHistory.create.mock.calls[0]![0].data).toMatchObject({ content: 'now', version: 3 });
    noteHistory.findFirst.mockImplementationOnce(() => Promise.resolve({ version: 3, content: 'now' }));
    expect(await call('snapshot', { noteId: 5 })).toEqual({ version: 3 });
    expect(noteHistory.create).toHaveBeenCalledTimes(1);
  });

  test('retries version allocation on P2002 conflict and prunes beyond 200 versions', async () => {
    notes.findFirst.mockImplementation(() => Promise.resolve({ id: 5, content: 'now', title: 't' }));
    noteHistory.findFirst
      .mockImplementationOnce(() => Promise.resolve({ version: 205, content: 'old1' }))
      .mockImplementationOnce(() => Promise.resolve({ version: 206, content: 'old2' }));
    noteHistory.create
      .mockImplementationOnce(() => Promise.reject({ code: 'P2002' }))
      .mockImplementationOnce(() => Promise.resolve({ id: 1 }));
    expect(await call('snapshot', { noteId: 5 })).toEqual({ version: 207 });
    expect(noteHistory.create).toHaveBeenCalledTimes(2);
    expect(noteHistory.deleteMany).toHaveBeenCalledWith({ where: { noteId: 5, version: { lte: 7 } } });
  });
});
