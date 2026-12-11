import { useEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { makeAutoObservable, runInAction } from 'mobx';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { Store } from '@/store/standard/base';
import { StorageState } from '@/store/standard/StorageState';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { BlinkoStore } from '@/store/blinkoStore';
import { TodoStore } from '@/store/todoStore';
import { UserStore } from '@/store/user';
import { Icon } from '@/components/Common/Iconify/icons';
import { api } from '@/lib/trpc';
import { parseQuickAdd } from '@/lib/quickDate';
import { NoteType } from '@shared/lib/types';
import { formatParsedWhen, parseTasksWithAI } from '@/components/Todo/AiTaskParse';

export type CaptureKind = 'spark' | 'task' | 'note';
const KINDS: CaptureKind[] = ['spark', 'task', 'note'];
const KIND_META: Record<CaptureKind, { icon: string; label: string }> = {
  spark: { icon: 'basil:lightning-outline', label: 'blinko' },
  task: { icon: 'solar:bill-check-linear', label: 'todo' },
  note: { icon: 'hugeicons:note', label: 'note' },
};

type Captured = { key: number; kind: CaptureKind; id: number; text: string; due?: Date; when?: string };

/** Global quick capture: Option/Alt + N from anywhere, Enter saves and keeps the box open. */
export class QuickCaptureStore implements Store {
  sid = 'QuickCaptureStore';
  isOpen = false;
  kind = new StorageState<CaptureKind>({ key: 'xishi-capture-kind', default: 'spark' });
  draft = new StorageState<string>({ key: 'xishi-capture-draft', default: '' });
  saving = false;
  captured: Captured[] = [];
  private seq = 0;

  constructor() {
    makeAutoObservable(this);
  }

  open(kind?: CaptureKind) {
    if (kind) this.kind.setValue(kind);
    this.captured = [];
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
  }

  cycleKind(dir = 1) {
    const i = KINDS.indexOf((this.kind.value ?? 'spark') as CaptureKind);
    this.kind.setValue(KINDS[(i + dir + KINDS.length) % KINDS.length]!);
  }

  async save() {
    const raw = (this.draft.value ?? '').trim();
    if (!raw || this.saving) return;
    const kind = (this.kind.value ?? 'spark') as CaptureKind;
    this.saving = true;
    try {
      let item: Captured;
      if (kind === 'task') {
        const { title, dueAt } = parseQuickAdd(raw.replace(/\s*\n\s*/g, ' '));
        const todo = await RootStore.Get(TodoStore).create({ title, dueAt: dueAt ?? null, allDay: true });
        if (!todo) throw new Error('');
        item = { key: ++this.seq, kind, id: todo.id, text: title, due: dueAt };
      } else {
        const note: any = await api.notes.upsert.mutate({ content: raw, type: kind === 'note' ? NoteType.NOTE : NoteType.BLINKO } as any);
        item = { key: ++this.seq, kind, id: note.id, text: raw };
        RootStore.Get(BlinkoStore).updateTicker++;
      }
      runInAction(() => {
        this.captured.unshift(item);
        this.draft.setValue('');
      });
    } catch (e: any) {
      // the text stays in the (persisted) draft, nothing is lost
      if (e?.message) RootStore.Get(ToastPlugin).error(e.message);
    } finally {
      runInAction(() => (this.saving = false));
    }
  }

  /** Task mode, Cmd/Ctrl+Enter: let the AI split the text into tasks and add them all (each undoable). */
  async saveWithAI() {
    const raw = (this.draft.value ?? '').trim();
    if (!raw || this.saving) return;
    this.saving = true;
    try {
      const tasks = await parseTasksWithAI(raw);
      if (!tasks) return;
      const todos = RootStore.Get(TodoStore);
      const added: Captured[] = [];
      for (const t of tasks) {
        const todo = await todos.create({ title: t.title, startAt: t.startAt, dueAt: t.dueAt, allDay: t.allDay, priority: t.priority, notebookId: t.notebookId });
        if (todo) added.push({ key: ++this.seq, kind: 'task', id: todo.id, text: t.title, when: formatParsedWhen(t) });
      }
      runInAction(() => {
        this.captured.unshift(...added.reverse());
        if (added.length) this.draft.setValue('');
      });
    } finally {
      runInAction(() => (this.saving = false));
    }
  }

  async undo(item: Captured) {
    try {
      if (item.kind === 'task') await RootStore.Get(TodoStore).remove(item.id);
      else {
        await api.notes.upsert.mutate({ id: item.id, isRecycle: true } as any);
        RootStore.Get(BlinkoStore).updateTicker++;
      }
      runInAction(() => (this.captured = this.captured.filter((c) => c.key !== item.key)));
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }
}

export const isQuickCaptureHotkey = (e: KeyboardEvent) => e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyN';

export const QuickCaptureButton = observer(() => {
  const { t } = useTranslation();
  return (
    <Tooltip content={`${t('quick-capture')} (${navigator.platform.includes('Mac') ? '⌥' : 'Alt+'}N)`}>
      <Button isIconOnly size="sm" variant="light" className="mt-[2px]" onPress={() => RootStore.Get(QuickCaptureStore).open()}>
        <Icon icon="mingcute:quill-pen-line" width={20} height={20} />
      </Button>
    </Tooltip>
  );
});

export const QuickCapture = observer(() => {
  const { t } = useTranslation();
  const store = RootStore.Get(QuickCaptureStore);
  const user = RootStore.Get(UserStore);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const kind = (store.kind.value ?? 'spark') as CaptureKind;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!user.isLogin) return;
      if (isQuickCaptureHotkey(e)) {
        e.preventDefault();
        store.isOpen ? store.close() : store.open();
      }
      else if (e.key === 'Escape' && store.isOpen && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        store.close();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    if (store.isOpen) setTimeout(() => inputRef.current?.focus(), 30);
  }, [store.isOpen, kind]);

  // grow with the text, up to a limit
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 260) + 'px';
    el.style.overflowY = el.scrollHeight > 260 ? 'auto' : 'hidden';
  }, [store.draft.value, store.isOpen]);

  if (!store.isOpen) return null;

  const preview = kind === 'task' ? parseQuickAdd((store.draft.value ?? '').trim()) : null;

  return (
    <div className="fixed inset-0 z-[3000] flex items-start justify-center pt-[12vh] px-3 bg-black/40 backdrop-blur-sm" onMouseDown={() => store.close()}>
      <div className="w-full max-w-[620px] rounded-2xl bg-background shadow-2xl border border-border overflow-hidden" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-1 px-3 pt-3">
          {KINDS.map((k) => (
            <button
              key={k}
              onClick={() => store.kind.setValue(k)}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs transition-colors ${k === kind ? 'bg-primary/15 text-primary font-semibold' : 'text-desc hover:bg-hover'}`}
            >
              <Icon icon={KIND_META[k].icon} width={14} />
              {t(KIND_META[k].label)}
            </button>
          ))}
          <span className="ml-auto text-[11px] text-ignore">{t('quick-capture')}</span>
        </div>
        <textarea
          ref={inputRef}
          rows={1}
          value={store.draft.value ?? ''}
          onChange={(e) => store.draft.setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && kind === 'task') {
              e.preventDefault();
              store.saveWithAI();
            } else if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              store.save();
            } else if (e.key === 'Tab') {
              e.preventDefault();
              store.cycleKind(e.shiftKey ? -1 : 1);
            }
          }}
          placeholder={t(`quick-capture-placeholder-${kind}`)}
          className="w-full resize-none bg-transparent outline-none px-4 py-3 text-lg leading-relaxed placeholder:text-ignore"
        />
        {preview?.dueAt && (
          <div className="px-4 -mt-1 pb-2 text-xs text-primary flex items-center gap-1">
            <Icon icon="solar:calendar-linear" width={12} />
            {t('due-date')}: {dayjs(preview.dueAt).format('YYYY-MM-DD')}
          </div>
        )}
        {store.captured.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pb-3 max-h-[140px] overflow-y-auto">
            {store.captured.map((c) => (
              <span key={c.key} className="flex items-center gap-1 rounded-full bg-default-100 pl-2 pr-1 py-0.5 text-xs max-w-[260px]">
                <Icon icon={KIND_META[c.kind].icon} width={12} className="shrink-0 text-desc" />
                <span className="truncate">{c.text.replace(/\s+/g, ' ')}</span>
                {(c.when || c.due) && <span className="text-desc shrink-0">{c.when || dayjs(c.due).format('MM-DD')}</span>}
                <Tooltip content={t('undo')}>
                  <button className="shrink-0 rounded-full p-0.5 hover:bg-default-200" onClick={() => store.undo(c)}>
                    <Icon icon="mingcute:close-line" width={12} />
                  </button>
                </Tooltip>
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 px-4 py-2 border-t border-border/60 text-[11px] text-ignore">
          <span>↵ {t('save')}</span>
          <span>⇧↵ {t('new-line')}</span>
          <span>Tab {t('switch-type')}</span>
          {kind === 'task' && <span>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+'}↵ {t('ai-parse')}</span>}
          <span>Esc {t('close')}</span>
          {store.saving && <span className="ml-auto text-primary">{t('saving')}</span>}
          {!store.saving && store.captured.length > 0 && <span className="ml-auto">{t('captured-n', { count: store.captured.length })}</span>}
        </div>
      </div>
    </div>
  );
});
