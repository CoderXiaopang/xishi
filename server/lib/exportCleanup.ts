import fs from 'fs';
import path from 'path';
import { TEMP_PATH } from '@shared/lib/pathConstant';
import { EXPORT_DOWNLOAD_TTL_MS } from './exportDownload';

const EXPORT_ZIP_PATTERN = /^notes_export_[a-f0-9-]{36}\.zip$/;

/**
 * Remove expired temporary export archives from `tempDir`.
 * Runs on startup and before/after exports so restarts never leak zips on disk.
 */
export async function cleanupExpiredExports(tempDir = TEMP_PATH, ttlMs = EXPORT_DOWNLOAD_TTL_MS, now = Date.now()) {
  let entries: string[];
  try {
    entries = await fs.promises.readdir(tempDir);
  } catch (err: any) {
    if (err?.code === 'ENOENT') return 0;
    throw err;
  }

  let removed = 0;
  for (const name of entries) {
    if (!EXPORT_ZIP_PATTERN.test(name)) continue;
    const fullPath = path.join(tempDir, name);
    try {
      const st = await fs.promises.stat(fullPath);
      if (st.isFile() && now - st.mtimeMs >= ttlMs) {
        await fs.promises.unlink(fullPath);
        removed++;
      }
    } catch (err: any) {
      if (err?.code !== 'ENOENT') {
        console.warn('[backup] failed to clean expired export', fullPath, err?.message ?? err);
      }
    }
  }
  return removed;
}
