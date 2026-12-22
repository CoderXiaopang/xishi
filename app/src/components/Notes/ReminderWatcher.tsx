import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { api } from '@/lib/trpc';
import { eventBus } from '@/lib/event';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { UserStore } from '@/store/user';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { Icon } from '@/components/Common/Iconify/icons';

const POLL_MS = 60_000;

type FiredReminder = {
  id: number;
  kind: 'note' | 'todo';
  title: string;
  content: string;
  noteId: number | null;
  todoId: number | null;
  createdAt: Date;
};

/**
 * While the app is open, pops up note & todo reminders as they go off (the server job
 * records them as notifications), lets the user snooze them, and opens them on click.
 */
export const ReminderWatcher = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const since = useRef(new Date());

  useEffect(() => {
    const open = (id: number) => navigate(`/notes?id=${id}`);
    eventBus.on('xishi:open-note', open);
    return () => void eventBus.off('xishi:open-note', open);
  }, [navigate]);

  useEffect(() => {
    let stopped = false;

    const openTarget = (r: FiredReminder) => {
      if (r.kind === 'todo' && r.todoId) navigate(`/tasks?id=${r.todoId}`);
      else if (r.noteId) navigate(`/notes?id=${r.noteId}`);
    };

    const snooze = async (r: FiredReminder, until: Date, toastId: string) => {
      const toast = RootStore.Get(ToastPlugin);
      toast.dismiss(toastId);
      try {
        if (r.kind === 'todo' && r.todoId) {
          await api.reminders.snoozeTodo.mutate({ todoId: r.todoId, dueAt: until });
        } else if (r.noteId) {
          await api.reminders.snoozeNote.mutate({ noteId: r.noteId, remindAt: until });
        }
        toast.success(t('reminder-snoozed', { time: dayjs(until).format('MM-DD HH:mm') }));
      } catch (e: any) {
        toast.error(e?.message ?? String(e));
      }
    };

    const show = (r: FiredReminder) => {
      const toast = RootStore.Get(ToastPlugin);
      const isTodo = r.kind === 'todo';
      toast.custom(
        (tt: any) => (
          <div
            className={`flex w-[340px] flex-col gap-2 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg ${tt.visible ? 'animate-in fade-in' : 'opacity-0'}`}
          >
            <div
              className="flex cursor-pointer items-start gap-3"
              onClick={() => {
                toast.dismiss(tt.id);
                openTarget(r);
              }}
            >
              <Icon
                icon={isTodo ? 'mingcute:checkbox-line' : 'mingcute:alarm-2-fill'}
                width={20}
                className="mt-0.5 shrink-0 text-gold"
              />
              <div className="min-w-0 flex-1">
                <div className="text-[12px] text-subtle">{t(isTodo ? 'todo-reminder' : 'reminder')}</div>
                <div className="truncate text-[14px] font-semibold">{r.title}</div>
                {r.content && <div className="line-clamp-2 text-[12px] text-muted2">{r.content}</div>}
              </div>
            </div>
            <div className="flex items-center gap-1.5 border-t border-divider2 pt-2 text-[11px]">
              <span className="text-subtle">{t('reminder-snooze')}</span>
              <button
                type="button"
                className="rounded-md bg-hover2 px-2 py-0.5 hover:bg-selected"
                onClick={() => snooze(r, dayjs().add(15, 'minute').toDate(), tt.id)}
              >
                {t('reminder-snooze-15m')}
              </button>
              <button
                type="button"
                className="rounded-md bg-hover2 px-2 py-0.5 hover:bg-selected"
                onClick={() => snooze(r, dayjs().add(1, 'hour').toDate(), tt.id)}
              >
                {t('reminder-snooze-1h')}
              </button>
              <button
                type="button"
                className="rounded-md bg-hover2 px-2 py-0.5 hover:bg-selected"
                onClick={() => snooze(r, dayjs().add(1, 'day').hour(9).minute(0).second(0).toDate(), tt.id)}
              >
                {t('reminder-snooze-tomorrow')}
              </button>
            </div>
          </div>
        ),
        { duration: 30_000, position: 'top-right' },
      );
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        const n = new Notification(`${isTodo ? '✅' : '⏰'} ${r.title}`, {
          body: r.content || undefined,
          tag: `xishi-${r.kind}-reminder-${r.todoId ?? r.noteId}`,
        });
        n.onclick = () => {
          window.focus();
          openTarget(r);
          n.close();
        };
      }
    };

    const tick = async () => {
      if (stopped || !RootStore.Get(UserStore).isLogin) return;
      try {
        const fired = await api.reminders.fired.query({ since: since.current });
        for (const r of fired) {
          since.current = new Date(r.createdAt);
          show(r);
        }
        if (fired.some((r) => r.kind === 'note')) {
          const ws = RootStore.Get(NoteWorkspaceStore);
          if (ws.view === 'reminders') ws.load(true);
        }
      } catch {
        /* offline or signed out: try again next minute */
      }
    };

    const timer = setInterval(tick, POLL_MS);
    const onVisible = () => !document.hidden && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return null;
};
