import fs from 'fs';
import path from 'path';
import { BaseScheduleJob } from './baseScheduleJob';
import { prisma } from '@server/prisma';
import { exportBackup } from '@server/lib/backup';
import { EXPORT_BAKUP_PATH, UPLOAD_FILE_PATH } from '@shared/lib/pathConstant';

export const AUTO_BACKUP_TASK_NAME = 'xishi-auto-backup';
export const DEFAULT_RETENTION_DAYS = 7;

const AUTO_BACKUP_PATTERN = /^xishi-auto-\d{4}-\d{2}-\d{2}\.zip$/;

/** Keep only the newest `keep` auto-backup archives in `dir`. */
export async function pruneAutoBackups(dir: string, keep = DEFAULT_RETENTION_DAYS): Promise<number> {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(dir);
  } catch (err: any) {
    if (err?.code === 'ENOENT') return 0;
    throw err;
  }
  const files = entries.filter((name) => AUTO_BACKUP_PATTERN.test(name)).sort().reverse();
  let removed = 0;
  for (const name of files.slice(Math.max(0, keep))) {
    try {
      await fs.promises.unlink(path.join(dir, name));
      removed++;
    } catch (err: any) {
      if (err?.code !== 'ENOENT') {
        console.warn('[auto-backup] failed to prune old archive', name, err?.message ?? err);
      }
    }
  }
  return removed;
}

/** Daily rolling backup (v2 Markdown + manifest) for every account, retaining the last 7 snapshots. */
export async function runAutoBackups(now = new Date(), baseDir = path.join(EXPORT_BAKUP_PATH, 'auto'), keep = DEFAULT_RETENTION_DAYS) {
  const day = now.toISOString().slice(0, 10);
  const accounts = await prisma.accounts.findMany({ select: { id: true } });
  const results: Record<number, string> = {};

  for (const acc of accounts) {
    const accountDir = path.join(baseDir, String(acc.id));
    await fs.promises.mkdir(accountDir, { recursive: true });
    const target = path.join(accountDir, `xishi-auto-${day}.zip`);
    try {
      const res = await exportBackup(acc.id);
      const src = path.join(UPLOAD_FILE_PATH, res.path);
      try {
        await fs.promises.rename(src, target);
      } catch (err: any) {
        if (err?.code === 'EXDEV') {
          await fs.promises.copyFile(src, target);
          await fs.promises.unlink(src).catch(() => {});
        } else {
          throw err;
        }
      }
      await pruneAutoBackups(accountDir, keep);
      results[acc.id] = `ok (${res.notes} notes, ${res.attachments} files)`;
    } catch (err: any) {
      console.error(`[${AUTO_BACKUP_TASK_NAME}] account ${acc.id} backup failed:`, err);
      results[acc.id] = `error: ${err?.message ?? err}`;
    }
  }
  return results;
}

/** Scheduled daily at 03:00 UTC. */
export class AutoBackupJob extends BaseScheduleJob {
  protected static taskName = AUTO_BACKUP_TASK_NAME;
  protected static cronSchedule = '0 3 * * *';

  protected static async RunTask() {
    return runAutoBackups();
  }

  static async setup() {
    await this.Start(undefined, false);
  }
}
