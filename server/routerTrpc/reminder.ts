import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';

export const REMINDER_NOTIFICATION_TYPE = 'reminder';

/** Note reminders. The server job turns due reminders into notifications; the app polls `fired`. */
export const reminderRouter = router({
  /** Set (or clear with null) the reminder of some notes. Not an edit: updatedAt stays. */
  set: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/reminders/set', summary: 'Set or clear note reminders', protect: true, tags: ['Reminder'] } })
    .input(z.object({ noteIds: z.array(z.number().int()).min(1).max(1000), remindAt: z.coerce.date().nullable() }))
    .output(z.object({ count: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const count = await prisma.$executeRaw`
        UPDATE "notes" SET "remindAt" = ${input.remindAt}, "remindedAt" = NULL
        WHERE "id" = ANY(${input.noteIds}::int[]) AND "accountId" = ${accountId}`;
      return { count };
    }),

  /** Reminders that went off after `since`, so the open app can pop them up. */
  fired: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/reminders/fired', summary: 'Reminders that fired recently', protect: true, tags: ['Reminder'] } })
    .input(z.object({ since: z.coerce.date() }))
    .output(z.array(z.object({ id: z.number().int(), title: z.string(), content: z.string(), noteId: z.number().int().nullable(), createdAt: z.date() })))
    .query(async ({ input, ctx }) => {
      const rows = await prisma.notifications.findMany({
        where: { accountId: Number(ctx.id), type: REMINDER_NOTIFICATION_TYPE, createdAt: { gt: input.since } },
        orderBy: { createdAt: 'asc' },
        take: 20,
      });
      return rows.map((r) => ({ id: r.id, title: r.title, content: r.content, noteId: Number((r.metadata as any)?.noteId) || null, createdAt: r.createdAt }));
    }),
});
