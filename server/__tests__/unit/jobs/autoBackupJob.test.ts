import { describe, test, expect, mock } from 'bun:test';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

mock.module('@server/prisma', () => ({ prisma: { accounts: { findMany: async () => [] } } }));
mock.module('@server/lib/backup', () => ({ exportBackup: async () => ({ path: '', notes: 0, attachments: 0 }) }));
mock.module('../../../jobs/baseScheduleJob', () => ({ BaseScheduleJob: class {} }));

const { pruneAutoBackups } = await import('../../../jobs/autoBackupJob');

describe('pruneAutoBackups', () => {
  test('keeps only the newest N daily auto-backups and leaves unrelated files untouched', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'xishi-autobak-'));
    try {
      const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
      for (const day of days) await writeFile(path.join(dir, `xishi-auto-${day}.zip`), day);
      await writeFile(path.join(dir, 'manual-backup.zip'), 'keep');

      const removed = await pruneAutoBackups(dir, 3);
      expect(removed).toBe(2);
      const remaining = (await readdir(dir)).sort();
      expect(remaining).toEqual([
        'manual-backup.zip',
        'xishi-auto-2026-12-03.zip',
        'xishi-auto-2026-12-04.zip',
        'xishi-auto-2026-12-05.zip',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
