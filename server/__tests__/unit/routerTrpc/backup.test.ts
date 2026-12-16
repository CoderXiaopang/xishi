import { describe, test, expect, mock } from 'bun:test';

/** Backup import only reads a file the caller uploaded. Prisma, files and tRPC are mocked. */

const attachments = { findFirst: mock((_a: any) => Promise.resolve(null as any)) };
const importArchive = mock(() => Promise.resolve({}));
mock.module('@server/prisma', () => ({ prisma: { attachments } }));
mock.module('@server/lib/files', () => ({ FileService: { getFile: mock(() => Promise.resolve({ path: '/tmp/x.zip' })), deleteFile: mock(() => Promise.resolve()) } }));
mock.module('@server/lib/backup', () => ({ exportBackup: mock(), importArchive, importMarkdownFile: mock() }));
mock.module('@server/lib/exportDownload', () => ({ EXPORT_DOWNLOAD_TTL_MS: 1, exportDownloadUrl: mock() }));
function builder(): any {
  const b: any = {};
  b.input = b.output = b.use = b.meta = () => b;
  b.mutation = (r: any) => ({ _resolver: r });
  b.query = (r: any) => ({ _resolver: r });
  return b;
}
mock.module('@server/middleware', () => ({ router: (p: any) => p, authProcedure: builder(), demoAuthMiddleware: {} }));

const { backupRouter } = await import('../../../routerTrpc/backup');
const call = (input: any) => (backupRouter as any).import._resolver({ input, ctx: { id: '7' } });

describe('backup import', () => {
  test("someone else's upload, or an attached file, is refused", async () => {
    await expect(call({ filePath: '/api/file/x.zip' })).rejects.toThrow('Upload not found');
    expect(attachments.findFirst.mock.calls[0]![0].where).toEqual({ path: '/api/file/x.zip', accountId: 7, noteId: null });
    expect(importArchive).not.toHaveBeenCalled();
  });

  test('only zip and Markdown files', async () => {
    attachments.findFirst.mockImplementationOnce(() => Promise.resolve({ id: 1, name: 'db.sqlite' }));
    await expect(call({ filePath: '/api/file/db.sqlite' })).rejects.toThrow('Choose a .zip or .md file');
  });
});
