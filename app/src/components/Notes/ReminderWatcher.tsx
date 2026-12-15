import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/trpc';
import { eventBus } from '@/lib/event';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { UserStore } from '@/store/user';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { Icon } from '@/components/Common/Iconify/icons';

const POLL_MS = 60_000;

/**
 * While the app is open, pops up note reminders as they go off (the server job
 * records them as notifications), and opens the note on click.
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
    const tick = async () => {
      if (stopped || !RootStore.Get(UserStore).isLogin) return;
      try {
        const fired = await api.reminders.fired.query({ since: since.current });
        for (const r of fired) {
          since.current = new Date(r.createdAt);
          show(r);
        }
        if (fired.length) {
          const ws = RootStore.Get(NoteWorkspaceStore);
          if (ws.view === 'reminders') ws.load(true);
        }
      } catch {
        /* offline or signed out: try again next minute */
      }
    };

    const show = (r: { title: string; content: string; noteId: number | null }) => {
      const toast = RootStore.Get(ToastPlugin);
      toast.custom(
        (tt: any) => (
          <div
            className={`flex w-[320px] cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-lg ${tt.visible ? 'animate-in fade-in' : 'opacity-0'}`}
            onClick={() => {
              toast.dismiss(tt.id);
              if (r.noteId) navigate(`/notes?id=${r.noteId}`);
            }}
          >
            <Icon icon="mingcute:alarm-2-fill" width={20} className="mt-0.5 shrink-0 text-gold" />
            <div className="min-w-0">
              <div className="text-[12px] text-subtle">{t('reminder')}</div>
              <div className="truncate text-[14px] font-semibold">{r.title}</div>
              {r.content && <div className="line-clamp-2 text-[12px] text-muted2">{r.content}</div>}
            </div>
          </div>
        ),
        { duration: 30_000, position: 'top-right' },
      );
      // a system notification too, when the page is in the background and the user allowed it
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
        const n = new Notification(`⏰ ${r.title}`, { body: r.content || undefined, tag: `xishi-reminder-${r.noteId}` });
        n.onclick = () => {
          window.focus();
          if (r.noteId) navigate(`/notes?id=${r.noteId}`);
          n.close();
        };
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
