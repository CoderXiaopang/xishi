import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Input, Select, SelectItem, Switch, Textarea } from '@heroui/react';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { NotebookStore } from '@/store/notebookStore';
import { ProjectStore } from '@/store/projectStore';
import { PRIORITY_META, TODO_STATUSES, TodoDraft, TodoItem, TodoStatus, TodoStore } from '@/store/todoStore';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { Icon } from '@/components/Common/Iconify/icons';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import i18n from '@/lib/i18n';

const toInput = (d: Date | string | null | undefined, allDay: boolean) =>
  d ? dayjs(d).format(allDay ? 'YYYY-MM-DD' : 'YYYY-MM-DDTHH:mm') : '';

const fromInput = (v: string, allDay: boolean): Date | null => {
  if (!v) return null;
  const d = dayjs(v);
  if (!d.isValid()) return null;
  return (allDay ? d.hour(12).startOf('hour') : d).toDate();
};

export const PrioritySelect = ({ value, onChange }: { value: number; onChange: (v: number) => void }) => {
  const { t } = useTranslation();
  return (
    <Select
      label={t('priority')}
      size="sm"
      selectedKeys={[String(value)]}
      onSelectionChange={(keys) => onChange(Number(Array.from(keys)[0] ?? 0))}
    >
      {[3, 2, 1, 0].map((p) => (
        <SelectItem key={String(p)} startContent={<Icon icon={PRIORITY_META[p]!.icon} className={PRIORITY_META[p]!.color} width={16} />}>
          {t(PRIORITY_META[p]!.key)}
        </SelectItem>
      ))}
    </Select>
  );
};

const TaskEditorForm = observer(({ item, preset }: { item?: TodoItem; preset?: Partial<TodoDraft> }) => {
  const { t } = useTranslation();
  const store = RootStore.Get(TodoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const projects = RootStore.Get(ProjectStore);
  useEffect(() => {
    if (!projects.list.value) projects.list.call();
  }, []);
  const [allDay, setAllDay] = useState(item?.allDay ?? preset?.allDay ?? true);
  const [form, setForm] = useState({
    title: item?.title ?? preset?.title ?? '',
    description: item?.description ?? '',
    status: (item?.status ?? preset?.status ?? 'todo') as TodoStatus,
    priority: item?.priority ?? preset?.priority ?? 0,
    startAt: toInput(item?.startAt ?? preset?.startAt, allDay),
    dueAt: toInput(item?.dueAt ?? preset?.dueAt, allDay),
    notebookId: item?.notebookId ?? preset?.notebookId ?? null,
    projectId: (item as any)?.projectId ?? preset?.projectId ?? null,
  });
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const switchAllDay = (v: boolean) => {
    const conv = (s: string) => toInput(fromInput(s, allDay), v);
    setForm((f) => ({ ...f, startAt: conv(f.startAt), dueAt: conv(f.dueAt) }));
    setAllDay(v);
  };

  const save = async () => {
    if (!form.title.trim()) return;
    setSaving(true);
    const draft: TodoDraft = {
      title: form.title,
      description: form.description,
      status: form.status,
      priority: form.priority,
      startAt: fromInput(form.startAt, allDay),
      dueAt: fromInput(form.dueAt, allDay),
      allDay,
      notebookId: form.notebookId,
      projectId: form.projectId,
    };
    const ok = item ? await store.update(item.id, draft) : await store.create(draft);
    setSaving(false);
    if (ok) RootStore.Get(DialogStore).close();
  };

  const remove = () =>
    showTipsDialog({
      title: t('delete-task'),
      content: t('delete-task-confirm', { title: item!.title }),
      onConfirm: async () => {
        await store.remove(item!.id);
        RootStore.Get(DialogStandaloneStore).close();
        RootStore.Get(DialogStore).close();
      },
    });

  const dateType = allDay ? 'date' : 'datetime-local';

  return (
    <div className="flex flex-col gap-4 pb-1">
      {/* Linear / Things 3 style borderless multi-line title + description */}
      <div className="rounded-xl border border-border/80 bg-secondbackground/60 p-3.5 focus-within:border-primary/40 transition-colors">
        <textarea
          autoFocus
          rows={2}
          value={form.title}
          placeholder={t('task-title')}
          onChange={(e) => set({ title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              save();
            }
          }}
          className="w-full resize-none bg-transparent text-[16px] font-semibold leading-snug text-foreground outline-none placeholder:text-ignore"
        />
        <textarea
          rows={3}
          value={form.description}
          placeholder={t('task-description') || '添加详细说明或备注…'}
          onChange={(e) => set({ description: e.target.value })}
          className="mt-2 w-full resize-none border-t border-border/60 bg-transparent pt-2 text-[13px] leading-relaxed text-foreground/90 outline-none placeholder:text-ignore"
        />
      </div>

      {/* Compact pill selectors for Status & Priority */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-desc">{t('status')}</span>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {TODO_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => set({ status: s })}
                className={`rounded-lg py-1.5 text-[12px] transition-all ${
                  form.status === s
                    ? 'bg-card text-foreground font-medium shadow-xs'
                    : 'text-desc hover:text-foreground'
                }`}
              >
                {t(`status-${s}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-desc">{t('priority')}</span>
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
            {[0, 1, 2, 3].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => set({ priority: p })}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[12px] transition-all ${
                  form.priority === p
                    ? 'bg-card text-foreground font-medium shadow-xs'
                    : 'text-desc hover:text-foreground'
                }`}
              >
                {p > 0 && <Icon icon={PRIORITY_META[p]!.icon} className={PRIORITY_META[p]!.color} width={13} />}
                <span>{t(PRIORITY_META[p]!.key)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Schedule & Organization */}
      <div className="rounded-xl border border-border/70 bg-secondbackground/40 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-medium text-desc">{t('all-day')}</span>
          <Switch size="sm" isSelected={allDay} onValueChange={switchAllDay} />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Input
            size="sm"
            variant="bordered"
            type={dateType}
            label={t('start-date')}
            placeholder=" "
            classNames={{ inputWrapper: 'bg-card border-border/80 shadow-none' }}
            value={form.startAt}
            onValueChange={(v) => set({ startAt: v })}
          />
          <Input
            size="sm"
            variant="bordered"
            type={dateType}
            label={t('due-date')}
            placeholder=" "
            classNames={{ inputWrapper: 'bg-card border-border/80 shadow-none' }}
            value={form.dueAt}
            onValueChange={(v) => set({ dueAt: v })}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <Select
            label={t('projects')}
            size="sm"
            variant="bordered"
            classNames={{ trigger: 'bg-card border-border/80 shadow-none' }}
            selectedKeys={[form.projectId == null ? 'none' : String(form.projectId)]}
            onSelectionChange={(keys) => {
              const k = Array.from(keys)[0];
              set({ projectId: !k || k === 'none' ? null : Number(k) });
            }}
            items={[
              { value: 'none', label: t('no-project') },
              ...(projects.list.value ?? [])
                .filter((p) => p.status === 'active' || p.id === form.projectId)
                .map((p) => ({ value: String(p.id), label: `${p.icon || '📁'} ${p.name}` })),
            ]}
          >
            {(o) => <SelectItem key={o.value}>{o.label}</SelectItem>}
          </Select>
          <Select
            label={t('notebooks')}
            size="sm"
            variant="bordered"
            classNames={{ trigger: 'bg-card border-border/80 shadow-none' }}
            selectedKeys={[form.notebookId == null ? 'none' : String(form.notebookId)]}
            onSelectionChange={(keys) => {
              const k = Array.from(keys)[0];
              set({ notebookId: !k || k === 'none' ? null : Number(k) });
            }}
            items={[{ value: 'none', label: t('no-notebook') }, ...notebooks.options.map((o) => ({ value: String(o.id), label: o.label }))]}
          >
            {(o) => <SelectItem key={o.value}>{o.label}</SelectItem>}
          </Select>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-border/70 pt-3">
        {item ? (
          <Button size="sm" color="danger" variant="light" startContent={<Icon icon="hugeicons:delete-02" width={15} />} onPress={remove}>
            {t('delete')}
          </Button>
        ) : (
          <span className="text-[11px] text-ignore">⌘↩ 保存</span>
        )}
        <div className="flex gap-2">
          <Button size="sm" variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
            {t('cancel')}
          </Button>
          <Button size="sm" color="primary" isLoading={saving} isDisabled={!form.title.trim()} onPress={save}>
            {t('save')}
          </Button>
        </div>
      </div>
    </div>
  );
});

export function showTaskEditor(item?: TodoItem, preset?: Partial<TodoDraft>) {
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'lg',
    title: item ? i18n.t('edit-task') : i18n.t('new-task'),
    content: <TaskEditorForm item={item} preset={preset} />,
  });
}
