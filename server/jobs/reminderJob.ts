import { BaseScheduleJob } from './baseScheduleJob';
import { prisma } from '@server/prisma';
import { noteListOutline } from '@shared/lib/noteOutline';
import { REMINDER_NOTIFICATION_TYPE } from '../routerTrpc/reminder';

export const REMINDER_TASK_NAME = 'xishi-note-reminders';

/** Every minute: due note reminders become notifications (once per reminder time). */
export class ReminderJob extends BaseScheduleJob {
  protected static taskName = REMINDER_TASK_NAME;
  protected static cronSchedule = '* * * * *';

  protected static async RunTask() {
    return fireDueReminders(new Date());
  }

  static async setup() {
    await this.Start(undefined, false);
  }
}

export async function fireDueReminders(now: Date) {
  const due = await prisma.notes.findMany({
    where: {
      isRecycle: false,
      accountId: { not: null },
      remindAt: { lte: now },
      // remindedAt is cleared whenever the time changes, so null means "not sent yet"
      remindedAt: null,
    },
    select: { id: true, title: true, content: true, accountId: true, remindAt: true },
    take: 500,
  });
  for (const n of due) {
    const o = noteListOutline(n.title ?? '', n.content);
    // claim it first, so two runs never send the same reminder twice
    // (raw SQL: sending a reminder is not an edit, updatedAt stays)
    const claimed = await prisma.$executeRaw`UPDATE "notes" SET "remindedAt" = ${now} WHERE "id" = ${n.id} AND "remindedAt" IS NULL AND "remindAt" = ${n.remindAt}`;
    if (!claimed) continue;
    await prisma.notifications.create({
      data: {
        type: REMINDER_NOTIFICATION_TYPE,
        title: o.title || o.snippet.slice(0, 60) || '⏰',
        content: o.snippet.slice(0, 200),
        metadata: { noteId: n.id, remindAt: n.remindAt },
        accountId: n.accountId!,
      },
    });
  }
  return { fired: due.length };
}
