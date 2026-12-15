import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Drawers, smart notebooks, reminders: ownership checks and the reminder job. Prisma and tRPC are mocked. */

const m = () => mock((_a?: any) => Promise.resolve(null as any));
const notes = { findMany: m(), findFirst: m(), count: m() };
const notebook = { findMany: m(), findFirst: m(), count: m(), updateMany: m(), update: m(), create: m() };
const shelf = { findFirst: m(), findMany: m(), create: m(), update: m(), delete: m() };
const smartNotebook = { findFirst: m(), findMany: m(), create: m(), update: m(), deleteMany: m() };
const notifications = { create: m(), findMany: m() };
const executeRaw = mock((..._a: any[]) => Promise.resolve(1));
mock.module('@prisma/client', () => ({ Prisma: {} }));
mock.module('@server/prisma', () => ({ prisma: { notes, notebook, shelf, smartNotebook, notifications, $executeRaw: executeRaw } }));
mock.module('../../../jobs/baseScheduleJob', () => ({ BaseScheduleJob: class {} }));

function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { shelfRouter } = await import('../../../routerTrpc/shelf');
const { smartNotebookRouter } = await import('../../../routerTrpc/smartNotebook');
const { notebookRouter } = await import('../../../routerTrpc/notebook');
const { fireDueReminders } = await import('../../../jobs/reminderJob');
const ctx = { id: '7' };
const call = (r: any, name: string, input: any) => r[name]._resolver({ input, ctx });

beforeEach(() => {
  for (const t of [notes, notebook, shelf, smartNotebook, notifications]) for (const fn of Object.values(t)) (fn as any).mockReset();
  notebook.findMany.mockImplementation(() => Promise.resolve([]));
  notes.findMany.mockImplementation(() => Promise.resolve([]));
  notes.count.mockImplementation(() => Promise.resolve(0));
  executeRaw.mockReset();
  executeRaw.mockImplementation(() => Promise.resolve(1));
});

describe('drawers', () => {
  test('deleting a drawer keeps its notebooks', async () => {
    shelf.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 3 }));
    await call(shelfRouter, 'delete', { id: 3 });
    expect(notebook.updateMany.mock.calls[0]![0]).toEqual({ where: { shelfId: 3, accountId: 7 }, data: { shelfId: null } });
    expect(shelf.delete).toHaveBeenCalled();
  });

  test("cannot put a notebook in someone else's drawer", async () => {
    notebook.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 1, parentId: null, shelfId: null }]));
    shelf.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call(notebookRouter, 'update', { id: 1, shelfId: 99 })).rejects.toThrow('Drawer not found');
    expect(notebook.update).not.toHaveBeenCalled();
  });

  test('the drawer view lists notes from its notebooks and their sub-notebooks', async () => {
    notebook.findMany.mockImplementation(() =>
      Promise.resolve([
        { id: 1, parentId: null, shelfId: 5 },
        { id: 2, parentId: 1, shelfId: null },
        { id: 3, parentId: null, shelfId: null },
      ]),
    );
    await call(notebookRouter, 'noteList', { notebookId: null, shelfId: 5, smartId: null, view: 'all', includeSubNotebooks: true, searchText: '', sort: 'updated', page: 1, size: 50 });
    expect(notes.findMany.mock.calls[0]![0].where.notebookId).toEqual({ in: [1, 2] });
  });
});

describe('smart notebooks', () => {
  test('rules may only point at your own notebooks', async () => {
    notebook.count.mockImplementationOnce(() => Promise.resolve(0));
    await expect(
      call(smartNotebookRouter, 'create', { name: 'x', icon: '', rules: { match: 'all', conditions: [{ field: 'notebook', op: 'in', value: 42 }] } }),
    ).rejects.toThrow('Notebook not found');
    expect(smartNotebook.create).not.toHaveBeenCalled();
  });

  test('a smart list filters by its rules, scoped to the account', async () => {
    smartNotebook.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 9, rules: { match: 'all', conditions: [{ field: 'starred', op: 'is', value: true }] } }));
    await call(notebookRouter, 'noteList', { notebookId: null, shelfId: null, smartId: 9, view: 'all', includeSubNotebooks: true, searchText: '', sort: 'updated', page: 1, size: 50 });
    expect(smartNotebook.findFirst.mock.calls[0]![0].where).toEqual({ id: 9, accountId: 7 });
    const where = notes.findMany.mock.calls[0]![0].where;
    expect(where.accountId).toBe(7);
    expect(JSON.stringify(where.AND)).toContain('"isStarred":true');
  });
});

describe('reminder job', () => {
  test('sends each due reminder once, as a notification for its owner', async () => {
    const at = new Date('2026-12-15T09:00:00Z');
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 1, title: '供应商会议', content: '带合同', accountId: 7, remindAt: at },
        { id: 2, title: '', content: 'already claimed', accountId: 7, remindAt: at },
      ]),
    );
    executeRaw.mockImplementationOnce(() => Promise.resolve(1)).mockImplementationOnce(() => Promise.resolve(0));
    await fireDueReminders(new Date('2026-12-15T09:00:30Z'));
    expect(notes.findMany.mock.calls[0]![0].where).toMatchObject({ remindedAt: null, isRecycle: false });
    expect(notifications.create).toHaveBeenCalledTimes(1);
    expect(notifications.create.mock.calls[0]![0].data).toMatchObject({ type: 'reminder', title: '供应商会议', accountId: 7, metadata: { noteId: 1 } });
  });
});
