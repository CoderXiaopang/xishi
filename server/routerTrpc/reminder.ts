import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { prisma } from '@server/prisma';
import { getWebhookConfig, isSafeWebhookUrl, saveWebhookConfig, sendWebhookMessage, webhookConfigSchema } from '@server/lib/webhookPush';

export const REMINDER_NOTIFICATION_TYPE = 'reminder';
export const TODO_REMINDER_NOTIFICATION_TYPE = 'todo_reminder';

/** Note & todo reminders, snooze actions, and optional webhook push settings. */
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

  /** Snooze a note reminder to a new timestamp (resets remindedAt). */
  snoozeNote: authProcedure
    .use(demoAuthMiddleware)
    .input(z.object({ noteId: z.number().int(), remindAt: z.coerce.date() }))
    .output(z.object({ ok: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const count = await prisma.$executeRaw`
        UPDATE "notes" SET "remindAt" = ${input.remindAt}, "remindedAt" = NULL
        WHERE "id" = ${input.noteId} AND "accountId" = ${accountId}`;
      return { ok: Number(count) > 0 };
    }),

  /** Snooze a todo due reminder to a new timestamp (resets remindedAt). */
  snoozeTodo: authProcedure
    .use(demoAuthMiddleware)
    .input(z.object({ todoId: z.number().int(), dueAt: z.coerce.date() }))
    .output(z.object({ ok: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const res = await prisma.todo.updateMany({
        where: { id: input.todoId, accountId },
        data: { dueAt: input.dueAt, allDay: false, remindedAt: null },
      });
      return { ok: res.count > 0 };
    }),

  /** Reminders (notes and todos) that went off after `since`, so the open app can pop them up. */
  fired: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/reminders/fired', summary: 'Reminders that fired recently', protect: true, tags: ['Reminder'] } })
    .input(z.object({ since: z.coerce.date() }))
    .output(
      z.array(
        z.object({
          id: z.number().int(),
          kind: z.enum(['note', 'todo']),
          title: z.string(),
          content: z.string(),
          noteId: z.number().int().nullable(),
          todoId: z.number().int().nullable(),
          createdAt: z.date(),
        }),
      ),
    )
    .query(async ({ input, ctx }) => {
      const rows = await prisma.notifications.findMany({
        where: {
          accountId: Number(ctx.id),
          type: { in: [REMINDER_NOTIFICATION_TYPE, TODO_REMINDER_NOTIFICATION_TYPE] },
          createdAt: { gt: input.since },
        },
        orderBy: { createdAt: 'asc' },
        take: 20,
      });
      return rows.map((r) => {
        const meta = (r.metadata as any) ?? {};
        const isTodo = r.type === TODO_REMINDER_NOTIFICATION_TYPE;
        return {
          id: r.id,
          kind: isTodo ? ('todo' as const) : ('note' as const),
          title: r.title,
          content: r.content,
          noteId: Number(meta.noteId) || null,
          todoId: Number(meta.todoId) || null,
          createdAt: r.createdAt,
        };
      });
    }),

  getWebhook: authProcedure
    .input(z.void())
    .output(webhookConfigSchema)
    .query(async ({ ctx }) => getWebhookConfig(Number(ctx.id))),

  saveWebhook: authProcedure
    .use(demoAuthMiddleware)
    .input(webhookConfigSchema)
    .output(webhookConfigSchema)
    .mutation(async ({ input, ctx }) => {
      if (input.enabled && !isSafeWebhookUrl(input.url)) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Please enter a valid public http(s) webhook URL' });
      }
      if (input.enabled && input.provider === 'telegram' && !input.telegramChatId) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Telegram chat ID is required' });
      }
      return saveWebhookConfig(Number(ctx.id), input);
    }),

  testWebhook: authProcedure
    .use(demoAuthMiddleware)
    .input(webhookConfigSchema)
    .output(z.object({ ok: z.boolean(), error: z.string().optional() }))
    .mutation(async ({ input }) => sendWebhookMessage(input, '夕拾 Xishi 测试提醒', 'Webhook 推送配置成功！')),
});
