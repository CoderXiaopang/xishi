import { BaseScheduleJob } from './baseScheduleJob';
import { prisma } from '@server/prisma';
import { noteListOutline } from '@shared/lib/noteOutline';
import { REMINDER_NOTIFICATION_TYPE, TODO_REMINDER_NOTIFICATION_TYPE } from '../routerTrpc/reminder';
import { pushReminderWebhook } from '../lib/webhookPush';

export const REMINDER_TASK_NAME = 'xishi-note-reminders';

/** Every minute: due note and todo reminders become notifications (and optional webhook pushes). */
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
  const dueNotes = await prisma.notes.findMany({
    where: {
      isRecycle: false,
      accountId: { not: null },
      remindAt: { lte: now },
      remindedAt: null,
    },
    select: { id: true, title: true, content: true, accountId: true, remindAt: true },
    take: 500,
  });

  let fired = 0;
  for (const n of dueNotes) {
    const o = noteListOutline(n.title ?? '', n.content);
    const title = o.title || o.snippet.slice(0, 60) || '⏰';
    const content = o.snippet.slice(0, 200);
    // Claim and insert the notification atomically so a failed notification never drops a reminder.
    const sent = await prisma.$transaction(async (tx) => {
      const claimed = await tx.$executeRaw`UPDATE "notes" SET "remindedAt" = ${now} WHERE "id" = ${n.id} AND "remindedAt" IS NULL AND "remindAt" = ${n.remindAt}`;
      if (!claimed) return false;
      await tx.notifications.create({
        data: {
          type: REMINDER_NOTIFICATION_TYPE,
          title,
          content,
          metadata: { noteId: n.id, remindAt: n.remindAt },
          accountId: n.accountId!,
        },
      });
      return true;
    });
    if (sent) {
      fired++;
      await pushReminderWebhook(n.accountId!, 'note', title, content);
    }
  }

  // Due todo reminders (only when todo model is present in Prisma client/mocks)
  const todoDelegate = (prisma as any).todo;
  if (todoDelegate?.findMany) {
    const dueTodos = await todoDelegate.findMany({
      where: {
        status: { not: 'done' },
        dueAt: { lte: now },
        remindedAt: null,
      },
      select: { id: true, title: true, description: true, accountId: true, dueAt: true },
      take: 500,
    });
    for (const t of dueTodos) {
      const title = String(t.title || '✅');
      const content = String(t.description ?? '').slice(0, 200);
      const sent = await prisma.$transaction(async (tx) => {
        const res = await tx.todo.updateMany({
          where: { id: t.id, remindedAt: null, dueAt: t.dueAt, status: { not: 'done' } },
          data: { remindedAt: now },
        });
        if (!res.count) return false;
        await tx.notifications.create({
          data: {
            type: TODO_REMINDER_NOTIFICATION_TYPE,
            title,
            content,
            metadata: { todoId: t.id, dueAt: t.dueAt },
            accountId: t.accountId,
          },
        });
        return true;
      });
      if (sent) {
        fired++;
        await pushReminderWebhook(t.accountId, 'todo', title, content);
      }
    }
  }

  return { fired };
}
