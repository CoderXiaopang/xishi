import { describe, test, expect, mock, beforeEach } from 'bun:test';

const notes = { findMany: mock((_a: any) => Promise.resolve([] as any[])) };
const todo = {
  findMany: mock((_a: any) => Promise.resolve([] as any[])),
  updateMany: mock((_a: any) => Promise.resolve({ count: 0 })),
};
const notifications = { create: mock((_a: any) => Promise.resolve({ id: 1 })) };
const $executeRaw = mock((..._a: any[]) => Promise.resolve(0));
const $transaction = mock((fn: any) => fn({ $executeRaw, notifications, todo }));
const pushReminderWebhook = mock((..._a: any[]) => Promise.resolve());

mock.module('@server/prisma', () => ({
  prisma: { notes, todo, notifications, $executeRaw, $transaction },
}));
mock.module('../../../routerTrpc/reminder', () => ({
  REMINDER_NOTIFICATION_TYPE: 'reminder',
  TODO_REMINDER_NOTIFICATION_TYPE: 'todo_reminder',
}));
mock.module('../../../lib/webhookPush', () => ({ pushReminderWebhook }));
mock.module('../../../jobs/baseScheduleJob', () => ({ BaseScheduleJob: class {} }));

const { fireDueReminders } = await import('../../../jobs/reminderJob');

describe('fireDueReminders', () => {
  beforeEach(() => {
    notes.findMany.mockReset();
    notes.findMany.mockImplementation(() => Promise.resolve([]));
    todo.findMany.mockReset();
    todo.findMany.mockImplementation(() => Promise.resolve([]));
    todo.updateMany.mockReset();
    todo.updateMany.mockImplementation(() => Promise.resolve({ count: 0 }));
    notifications.create.mockReset();
    $executeRaw.mockReset();
    pushReminderWebhook.mockReset();
    $transaction.mockReset();
    $transaction.mockImplementation((fn: any) => fn({ $executeRaw, notifications, todo }));
  });

  test('atomically claims notes and todos, pushes webhooks, and counts only sent reminders', async () => {
    const at = new Date('2026-12-19T08:00:00Z');
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([
        { id: 1, title: 'One', content: 'first', accountId: 7, remindAt: at },
        { id: 2, title: 'Two', content: 'second', accountId: 7, remindAt: at },
      ]),
    );
    todo.findMany.mockImplementationOnce(() =>
      Promise.resolve([{ id: 9, title: 'Ship feature', description: 'today', accountId: 7, dueAt: at }]),
    );
    $executeRaw.mockImplementationOnce(() => Promise.resolve(1)).mockImplementationOnce(() => Promise.resolve(0));
    todo.updateMany.mockImplementationOnce(() => Promise.resolve({ count: 1 }));
    notifications.create.mockImplementation(() => Promise.resolve({ id: 10 }));

    const res = await fireDueReminders(new Date('2026-12-19T08:01:00Z'));
    expect(res).toEqual({ fired: 2 });
    expect(notifications.create).toHaveBeenCalledTimes(2);
    expect(pushReminderWebhook).toHaveBeenCalledTimes(2);
    expect(pushReminderWebhook.mock.calls[0]![1]).toBe('note');
    expect(pushReminderWebhook.mock.calls[1]![1]).toBe('todo');
  });

  test('rolls back claim if notification creation fails', async () => {
    const at = new Date('2026-12-19T08:00:00Z');
    notes.findMany.mockImplementationOnce(() =>
      Promise.resolve([{ id: 3, title: 'Fail', content: 'boom', accountId: 7, remindAt: at }]),
    );
    $executeRaw.mockImplementationOnce(() => Promise.resolve(1));
    notifications.create.mockImplementationOnce(() => Promise.reject(new Error('DB down')));

    await expect(fireDueReminders(new Date('2026-12-19T08:01:00Z'))).rejects.toThrow('DB down');
    expect(pushReminderWebhook).not.toHaveBeenCalled();
  });
});
