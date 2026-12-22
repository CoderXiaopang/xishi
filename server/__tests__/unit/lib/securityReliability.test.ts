import { describe, test, expect, mock } from 'bun:test';
import { mkdtemp, rm, writeFile, utimes, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';

mock.module('@server/prisma', () => ({ prisma: {} }));
mock.module('../../../prisma', () => ({ prisma: {} }));
mock.module('../../../jobs/baseScheduleJob', () => ({ BaseScheduleJob: class {} }));
mock.module('../../../routerTrpc/_app', () => ({ createCaller: () => ({}), userCaller: () => ({}) }));
mock.module('../../../routerTrpc/notification', () => ({ CreateNotification: async () => {} }));
mock.module('../../../routerTrpc/config', () => ({ getGlobalConfig: async () => ({}) }));
mock.module('@server/lib/files', () => ({ FileService: {} }));

const { resolveSafeArchiveTarget } = await import('../../../jobs/dbjob');
const { readEntryBounded } = await import('../../../lib/backup');
const { cleanupExpiredExports } = await import('../../../lib/exportCleanup');

describe('resolveSafeArchiveTarget (Zip Slip protection)', () => {
  const root = path.resolve('/tmp/xishi-root');

  test('allows normal nested paths inside root', () => {
    expect(resolveSafeArchiveTarget(root, 'files/pic.png')).toBe(path.join(root, 'files/pic.png'));
    expect(resolveSafeArchiveTarget(root, 'pgdump/bak.json')).toBe(path.join(root, 'pgdump/bak.json'));
  });

  test('rejects traversal, absolute paths, drive prefixes and null bytes', () => {
    expect(resolveSafeArchiveTarget(root, '../evil.txt')).toBeNull();
    expect(resolveSafeArchiveTarget(root, 'files/../../evil.txt')).toBeNull();
    expect(resolveSafeArchiveTarget(root, '..\\evil.txt')).toBeNull();
    expect(resolveSafeArchiveTarget(root, '/etc/passwd')).toBeNull();
    expect(resolveSafeArchiveTarget(root, 'C:\\Windows\\system32')).toBeNull();
    expect(resolveSafeArchiveTarget(root, 'files/a\0b.txt')).toBeNull();
    expect(resolveSafeArchiveTarget(root, '')).toBeNull();
  });
});

describe('readEntryBounded (zip bomb protection)', () => {
  test('reads entries within the limit and blocks deflate entries that inflate past the cap', () => {
    const zip = new AdmZip();
    const payload = Buffer.alloc(1024 * 64, 'A');
    zip.addFile('big.txt', payload);
    const entry = zip.getEntry('big.txt')!;
    // Spoof header size to pretend it is tiny.
    entry.header.size = 10;

    expect(readEntryBounded(entry, 1024 * 128).length).toBe(payload.length);
    expect(() => readEntryBounded(entry, 1024)).toThrow(/size limit/i);
  });
});

describe('cleanupExpiredExports', () => {
  test('deletes only expired export zips and keeps fresh or unrelated files', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'xishi-cleanup-'));
    try {
      const oldZip = path.join(dir, 'notes_export_11111111-1111-1111-1111-111111111111.zip');
      const freshZip = path.join(dir, 'notes_export_22222222-2222-2222-2222-222222222222.zip');
      const other = path.join(dir, 'keep.txt');
      await Promise.all([writeFile(oldZip, 'old'), writeFile(freshZip, 'new'), writeFile(other, 'ok')]);

      const now = Date.now();
      await utimes(oldZip, new Date(now - 10_000), new Date(now - 10_000));
      await utimes(freshZip, new Date(now - 100), new Date(now - 100));

      const removed = await cleanupExpiredExports(dir, 5_000, now);
      expect(removed).toBe(1);
      const left = (await readdir(dir)).sort();
      expect(left).toEqual([
        'keep.txt',
        'notes_export_22222222-2222-2222-2222-222222222222.zip',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
