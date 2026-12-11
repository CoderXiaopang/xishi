import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Checkbox, Input } from '@heroui/react';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NotebookStore } from '@/store/notebookStore';
import { PRIORITY_META, TodoStore } from '@/store/todoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';

export type ParsedTask = Awaited<ReturnType<typeof api.todos.parse.mutate>>[number];

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';

/** Ask the AI to split a sentence into tasks. Returns null (with a toast) when it fails. */
export async function parseTasksWithAI(text: string): Promise<ParsedTask[] | null> {
  const toast = RootStore.Get(ToastPlugin);
  const id = toast.loading(i18n.t('ai-parsing-tasks'));
  try {
    return await api.todos.parse.mutate({ text, tz: browserTz() });
  } catch (e: any) {
    const code = e?.data?.code ?? e?.shape?.data?.code;
    if (code === 'UNPROCESSABLE_CONTENT') toast.error(i18n.t('ai-no-tasks-found'));
    else if (code === 'PRECONDITION_FAILED') toast.error(`${i18n.t('ai-not-configured')} (${e?.message ?? ''})`);
    else toast.error(e?.message ?? String(e));
    return null;
  } finally {
    toast.dismiss(id);
  }
}

export const formatParsedWhen = (t: { startAt: Date | null; dueAt: Date | null; allDay: boolean }) => {
  if (!t.dueAt) return '';
  const due = dayjs(t.dueAt);
  if (t.allDay) return due.format('MM-DD');
  if (t.startAt) {
    const start = dayjs(t.startAt);
    return start.isSame(due, 'day') ? `${start.format('MM-DD HH:mm')}–${due.format('HH:mm')}` : `${start.format('MM-DD HH:mm')} – ${due.format('MM-DD HH:mm')}`;
  }
  return due.format('MM-DD HH:mm');
};

/** Review what the AI understood, untick or rename, then add them all. */
const ParsedTasksForm = observer(({ tasks, onDone }: { tasks: ParsedTask[]; onDone?: () => void }) => {
  const { t } = useTranslation();
  const notebooks = RootStore.Get(NotebookStore);
  const [rows, setRows] = useState(tasks.map((x) => ({ ...x, keep: true })));
  const [saving, setSaving] = useState(false);
  const chosen = rows.filter((r) => r.keep && r.title.trim());

  const save = async () => {
    setSaving(true);
    const store = RootStore.Get(TodoStore);
    for (const r of chosen) {
      await store.create({ title: r.title, startAt: r.startAt, dueAt: r.dueAt, allDay: r.allDay, priority: r.priority, notebookId: r.notebookId });
    }
    setSaving(false);
    RootStore.Get(DialogStore).close();
    RootStore.Get(ToastPlugin).success(t('added-n-tasks', { count: chosen.length }));
    onDone?.();
  };

  return (
    <div className="flex flex-col gap-2 pb-2">
      {rows.map((r, i) => {
        const nb = r.notebookId != null ? notebooks.notebookList.value?.find((n) => n.id === r.notebookId)?.name : null;
        return (
          <div key={i} className={`flex items-start gap-2 rounded-xl border border-border/60 px-2 py-1.5 ${r.keep ? '' : 'opacity-50'}`}>
            <Checkbox className="mt-1" size="sm" isSelected={r.keep} onValueChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, keep: v } : x)))} />
            <div className="flex-1 min-w-0">
              <Input
                size="sm"
                variant="underlined"
                value={r.title}
                onValueChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, title: v } : x)))}
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-desc mt-1">
                {r.dueAt ? (
                  <span className="flex items-center gap-1">
                    <Icon icon="solar:calendar-linear" width={12} />
                    {formatParsedWhen(r)}
                  </span>
                ) : (
                  <span>{t('no-date')}</span>
                )}
                {r.priority > 0 && (
                  <span className={`flex items-center gap-0.5 ${PRIORITY_META[r.priority]!.color}`}>
                    <Icon icon={PRIORITY_META[r.priority]!.icon} width={12} />
                    {t(PRIORITY_META[r.priority]!.key)}
                  </span>
                )}
                {nb && (
                  <span className="flex items-center gap-0.5">
                    <Icon icon="mingcute:folder-line" width={12} />
                    {nb}
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div className="text-xs text-desc">{t('ai-parse-review-hint')}</div>
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
          {t('cancel')}
        </Button>
        <Button color="primary" isLoading={saving} isDisabled={!chosen.length} onPress={save}>
          {t('add-n-tasks', { count: chosen.length })}
        </Button>
      </div>
    </div>
  );
});

export function showParsedTasks(tasks: ParsedTask[], onDone?: () => void) {
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'lg',
    title: i18n.t('ai-parse-review-title'),
    content: <ParsedTasksForm tasks={tasks} onDone={onDone} />,
  });
}
