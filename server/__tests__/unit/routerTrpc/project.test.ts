import { describe, test, expect, mock, beforeEach } from 'bun:test';

/** Projects: ownership checks on every write, and set-note-projects only touching your own projects. Prisma and tRPC are mocked. */

const m = () => mock((_a?: any) => Promise.resolve(null as any));
const project = { findFirst: m(), findMany: m(), create: m(), update: m(), delete: m() };
const projectNote = { createMany: m(), deleteMany: m(), findMany: m(), groupBy: m() };
const projectLink = { findFirst: m(), create: m(), deleteMany: m(), findMany: m() };
const notes = { findMany: m() };
const todo = { findMany: m(), groupBy: m() };
const attachments = { findMany: m() };
const $transaction = mock((ops: any[]) => Promise.all(ops));
mock.module('@server/prisma', () => ({ prisma: { project, projectNote, projectLink, notes, todo, attachments, $transaction } }));

function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { projectRouter } = await import('../../../routerTrpc/project');
const ctx = { id: '7' };
const call = (name: string, input: any) => (projectRouter as any)[name]._resolver({ input, ctx });

beforeEach(() => {
  for (const t of [project, projectNote, projectLink, notes, todo, attachments]) for (const fn of Object.values(t)) (fn as any).mockReset();
});

describe('projects', () => {
  test("can't add notes to someone else's project", async () => {
    project.findFirst.mockImplementationOnce(() => Promise.resolve(null));
    await expect(call('addNotes', { projectId: 3, noteIds: [1] })).rejects.toThrow('Project not found');
    expect(project.findFirst.mock.calls[0]![0].where).toEqual({ id: 3, accountId: 7 });
    expect(projectNote.createMany).not.toHaveBeenCalled();
  });

  test('only your own notes are added', async () => {
    project.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 3 }));
    notes.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 1 }]));
    projectNote.createMany.mockImplementationOnce(() => Promise.resolve({ count: 1 }));
    await call('addNotes', { projectId: 3, noteIds: [1, 99] });
    expect(notes.findMany.mock.calls[0]![0].where).toEqual({ id: { in: [1, 99] }, accountId: 7 });
    expect(projectNote.createMany.mock.calls[0]![0].data).toEqual([{ projectId: 3, noteId: 1 }]);
  });

  test("setting a note's projects ignores projects that are not yours", async () => {
    notes.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 5 }]));
    project.findMany.mockImplementationOnce(() => Promise.resolve([{ id: 1 }, { id: 2 }]));
    const out = await call('setNoteProjects', { noteId: 5, projectIds: [2, 42] });
    expect(out).toEqual([2]);
    expect(projectNote.deleteMany.mock.calls[0]![0].where).toEqual({ noteId: 5, projectId: { in: [1] } });
    expect(projectNote.createMany.mock.calls[0]![0].data).toEqual([{ projectId: 2, noteId: 5 }]);
  });

  test('links must be web links', async () => {
    project.findFirst.mockImplementation(() => Promise.resolve({ id: 3 }));
    await expect(call('addLink', { projectId: 3, url: 'javascript:alert(1)', title: '' })).rejects.toThrow('Not a web link');
    projectLink.create.mockImplementationOnce(() => Promise.resolve({ id: 8 }));
    await call('addLink', { projectId: 3, url: 'figma.com/file/abc', title: '设计稿' });
    expect(projectLink.create.mock.calls[0]![0].data).toMatchObject({ projectId: 3, url: 'https://figma.com/file/abc', title: '设计稿', sortOrder: 0 });
  });

  test('removing a link is scoped to your projects', async () => {
    projectLink.deleteMany.mockImplementationOnce(() => Promise.resolve({ count: 0 }));
    await expect(call('removeLink', { id: 8 })).rejects.toThrow('Link not found');
    expect(projectLink.deleteMany.mock.calls[0]![0].where).toEqual({ id: 8, project: { accountId: 7 } });
  });

  test('list counts notes, links and done tasks', async () => {
    project.findMany.mockImplementationOnce(() =>
      Promise.resolve([{ id: 1, name: 'A', icon: '', color: '', description: '', status: 'active', dueAt: null, sortOrder: 0, createdAt: new Date(), updatedAt: new Date(), _count: { links: 2, todos: 4 } }]),
    );
    projectNote.groupBy.mockImplementationOnce(() => Promise.resolve([{ projectId: 1, _count: { _all: 3 } }]));
    todo.groupBy.mockImplementationOnce(() => Promise.resolve([{ projectId: 1, _count: { _all: 1 } }]));
    const [p] = await call('list', undefined);
    expect(p).toMatchObject({ id: 1, noteCount: 3, linkCount: 2, todoCount: 4, todoDone: 1 });
  });
});
