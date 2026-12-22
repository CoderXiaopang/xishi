import { describe, test, expect, mock } from 'bun:test';

const notebook = {
  findMany: mock(() => Promise.resolve([{ id: 1, parentId: null }, { id: 2, parentId: 1 }])),
  count: mock(() => Promise.resolve(0)),
};
const smartNotebook = {
  findMany: mock(() =>
    Promise.resolve([
      { id: 1, name: 'Starred', icon: '', sortOrder: 0, rules: { match: 'all', conditions: [{ field: 'starred', op: 'is', value: true }] } },
      { id: 2, name: 'Folder 1', icon: '', sortOrder: 1, rules: { match: 'all', conditions: [{ field: 'notebook', op: 'in', value: 1 }] } },
      { id: 3, name: 'Pinned', icon: '', sortOrder: 2, rules: { match: 'all', conditions: [{ field: 'pinned', op: 'is', value: true }] } },
    ]),
  ),
};
const notes = { count: mock(() => Promise.resolve(5)) };

mock.module('@server/prisma', () => ({ prisma: { notebook, smartNotebook, notes } }));
mock.module('@prisma/client', () => ({ Prisma: {} }));
function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { smartNotebookRouter } = await import('../../../routerTrpc/smartNotebook');

describe('smartNotebook.list', () => {
  test('fetches notebook tree only once regardless of smart notebook count', async () => {
    const res = await (smartNotebookRouter as any).list._resolver({ input: undefined, ctx: { id: '7' } });
    expect(res).toHaveLength(3);
    expect(res.map((r: any) => r.noteCount)).toEqual([5, 5, 5]);
    expect(notebook.findMany).toHaveBeenCalledTimes(1);
    expect(notes.count).toHaveBeenCalledTimes(3);
  });
});
