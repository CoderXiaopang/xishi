import { describe, test, expect, mock } from 'bun:test';

const noteTemplate = { findFirst: mock((_a: any) => Promise.resolve(null as any)), update: mock(() => Promise.resolve({})), create: mock(() => Promise.resolve({ id: 5 })), deleteMany: mock(() => Promise.resolve({ count: 0 })), findMany: mock() };
const notebook = { findFirst: mock((_a: any) => Promise.resolve(null as any)), create: mock((_a: any) => Promise.resolve({ id: 11 })) };
const $queryRaw = mock((..._a: any[]) => Promise.resolve([] as any[]));
const upsert = mock((_a: any) => Promise.resolve({ id: 99 }));
mock.module('@server/prisma', () => ({ prisma: { noteTemplate, notebook, $queryRaw } }));
mock.module('../../../routerTrpc/_app', () => ({ userCaller: () => ({ notes: { upsert } }) }));
function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));
const { templateRouter } = await import('../../../routerTrpc/templates');
const call = (name: string, input: any) => (templateRouter as any)[name]._resolver({ input, ctx: { id: '7' } });

describe('templates and daily notes', () => {
  test('saving a template with an existing name replaces it', async () => {
    noteTemplate.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 3 }));
    expect(await call('save', { name: '周会', icon: '', title: '', content: 'x' })).toEqual({ id: 3, replaced: true });
    expect(noteTemplate.findFirst.mock.calls[0]![0].where).toEqual({ accountId: 7, name: '周会' });
  });

  test('deleting is scoped to the account', async () => {
    await expect(call('delete', { id: 3 })).rejects.toThrow('Template not found');
    expect((noteTemplate.deleteMany.mock.calls[0] as any)[0].where).toEqual({ id: 3, accountId: 7 });
  });

  test('the daily note is reused when it exists', async () => {
    $queryRaw.mockImplementationOnce(() => Promise.resolve([{ id: 42 }]));
    expect(await call('daily', { date: '2026-12-16', title: 't', content: 'c', notebookName: '日记' })).toEqual({ id: 42, created: false });
    expect(upsert).not.toHaveBeenCalled();
  });

  test('otherwise it is created in a journal notebook, tagged with its date', async () => {
    const res = await call('daily', { date: '2026-12-16', title: '2026-12-16 星期三', content: 'c', notebookName: '日记' });
    expect(res).toEqual({ id: 99, created: true });
    expect(notebook.create.mock.calls[0]![0].data).toMatchObject({ name: '日记', accountId: 7 });
    expect(upsert.mock.calls[0]![0]).toMatchObject({ title: '2026-12-16 星期三', notebookId: 11, metadata: { xishiDaily: '2026-12-16' } });
  });
});
