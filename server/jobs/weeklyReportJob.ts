import { BaseScheduleJob } from './baseScheduleJob';
import { isReportDue, reportWeekFor } from '../lib/weeklyReport';
import { generateWeeklyReport, listEnabledSettings, saveSettings } from '../lib/weeklyReportService';

export const WEEKLY_REPORT_TASK_NAME = 'xishi-weekly-report';

/**
 * Runs hourly and writes a report for every user whose configured weekday/hour
 * (in their own time zone) has arrived and who has no report for that week yet.
 */
export class WeeklyReportJob extends BaseScheduleJob {
  protected static taskName = WEEKLY_REPORT_TASK_NAME;
  protected static cronSchedule = '5 * * * *';

  protected static async RunTask() {
    const now = new Date();
    const results: Record<number, string> = {};
    for (const { accountId, settings } of await listEnabledSettings()) {
      if (!isReportDue(now, settings)) continue;
      const range = reportWeekFor(now, settings.tz);
      try {
        const res = await generateWeeklyReport({ accountId, range, lang: settings.lang, tz: settings.tz, notebookId: settings.notebookId });
        results[accountId] = res.empty ? 'empty' : `note ${res.noteId}`;
      } catch (e: any) {
        // Leave lastWeekKey alone so the next hourly run retries.
        results[accountId] = `error: ${e?.message ?? e}`;
        continue;
      }
      await saveSettings(accountId, { lastWeekKey: range.key } as any);
    }
    return results;
  }

  /** Register the worker and the hourly schedule (idempotent). */
  static async setup() {
    await this.Start(undefined, false);
  }
}
