import { describe, test, expect, mock, beforeEach } from 'bun:test';

const attachments = { findMany: mock((_a: any) => Promise.resolve([] as any[])) };
const deleteFile = mock((_p: string) => Promise.resolve());
mock.module('@server/prisma', () => ({ prisma: { attachments } }));
mock.module('../../../prisma', () => ({ prisma: { attachments } }));
mock.module('../../../lib/files', () => ({ FileService: { deleteFile } }));
mock.module('@prisma/client', () => ({ Prisma: { sql: () => ({}) } }));

function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('../../../middleware', () => ({ router: (p: any) => p, authProcedure: builder() }));

const { attachmentsRouter } = await import('../../../routerTrpc/attachment');
const callCenter = (input: any) => (attachmentsRouter as any).center._resolver({ input: { kind: 'all', source: 'all', minSize: 0, sort: 'newest', search: '', page: 1, size: 60, ...input }, ctx: { id: '7' } });

describe('attachments center & orphan cleanup', () => {
  beforeEach(() => {
    attachments.findMany.mockReset();
    deleteFile.mockReset();
  });

  test('computes source counts, storage breakdown, filters by size/source and sorts largest first', async () => {
    const now = new Date();
    attachments.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 1, name: 'small.png', path: '/api/file/1.png', size: 1000, type: 'image/png', noteId: 10, createdAt: now, note: { id: 10, type: 1, title: 'Doc', content: '', isRecycle: false, notebook: null } },
        { id: 2, name: 'big.mp4', path: '/api/file/2.mp4', size: 12 * 1024 * 1024, type: 'video/mp4', noteId: 11, createdAt: now, note: { id: 11, type: 0, title: '', content: 'spark', isRecycle: false, notebook: null } },
        { id: 3, name: 'orphan.pdf', path: '/api/file/3.pdf', size: 2 * 1024 * 1024, type: 'application/pdf', noteId: null, createdAt: now, note: null },
      ]),
    );
    const res = await callCenter({ minSize: 1024 * 1024, sort: 'largest' });
    expect(res.sourceCounts).toEqual({ all: 3, note: 1, spark: 1, orphan: 1 });
    expect(res.orphanSize).toBe(2 * 1024 * 1024);
    expect(res.sizeByKind.media).toBe(12 * 1024 * 1024);
    expect(res.items.map((i: any) => i.id)).toEqual([2, 3]);
  });

  test('deleteOrphans scopes to accountId and removes unlinked files', async () => {
    attachments.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 3, path: '/api/file/3.pdf', size: 2048 },
        { id: 4, path: '/api/file/4.png', size: 1024 },
      ]),
    );
    const res = await (attachmentsRouter as any).deleteOrphans._resolver({ input: undefined, ctx: { id: '7' } });
    expect(attachments.findMany.mock.calls[0]![0].where.accountId).toBe(7);
    expect(deleteFile).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ deleted: 2, freedBytes: 3072 });
  });
});
