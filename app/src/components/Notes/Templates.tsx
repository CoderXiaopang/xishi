import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownSection, DropdownTrigger, Input, Spinner, Tooltip } from '@heroui/react';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { NotebookStore } from '@/store/notebookStore';
import { TodoStore } from '@/store/todoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { builtinTemplates, dailyTitle, Lang, renderTemplate, TemplateDef, ymd } from '@shared/lib/templates';
import { NoteType } from '@shared/lib/types';

type UserTemplate = Awaited<ReturnType<typeof api.templates.list.query>>[number];

const lang = (): Lang => (i18n.language?.startsWith('zh') ? 'zh' : 'en');

/** Create a note from a template in the current list's notebook and open it. */
export async function createFromTemplate(tpl: { title: string; content: string }, open: (id: number) => void) {
  const ws = RootStore.Get(NoteWorkspaceStore);
  const now = new Date();
  try {
    const note: any = await api.notes.upsert.mutate({
      content: renderTemplate(tpl.content, now, lang()),
      title: renderTemplate(tpl.title, now, lang()).trim(),
      type: NoteType.NOTE,
      ...(ws.notebookId != null ? { notebookId: ws.notebookId } : {}),
    } as any);
    await ws.load(true);
    RootStore.Get(NotebookStore).refresh();
    open(note.id);
  } catch (e: any) {
    RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
  }
}

/** Today's daily note: opened if it exists, else made from the "journal" template (the user's own one wins). */
export async function openDailyNote(open: (id: number) => void, date = new Date()) {
  try {
    const own = await api.templates.list.query().catch(() => [] as UserTemplate[]);
    const builtin = builtinTemplates(lang()).find((t) => t.key === 'daily')!;
    const mine = own.find((t) => t.name === builtin.name || t.name === i18n.t('journal-notebook'));
    const res = await api.templates.daily.mutate({
      date: ymd(date),
      title: dailyTitle(date, lang()),
      content: renderTemplate((mine ?? builtin).content, date, lang()),
      notebookName: i18n.t('journal-notebook'),
    });
    if (res.created) {
      RootStore.Get(NotebookStore).refresh();
      RootStore.Get(NoteWorkspaceStore).load(true);
    }
    open(res.id);
  } catch (e: any) {
    RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
  }
}

/** The new-note button with a menu of templates next to it. */
export const NewNoteButtons = observer(({ onBlank, onOpen }: { onBlank: () => void; onOpen: (id: number) => void }) => {
  const { t } = useTranslation();
  const [own, setOwn] = useState<UserTemplate[] | null>(null);
  const load = () => api.templates.list.query().then(setOwn).catch(() => setOwn([]));
  const builtins = builtinTemplates(lang());

  const items = [
    <DropdownSection key="builtin" title={t('templates-builtin')} showDivider>
      {builtins.map((b) => (
        <DropdownItem key={`b:${b.key}`} startContent={<span className="w-5 text-center">{b.icon}</span>}>
          {b.name}
        </DropdownItem>
      ))}
    </DropdownSection>,
    <DropdownSection key="own" title={t('templates-mine')} showDivider>
      {own === null
        ? [<DropdownItem key="loading" isReadOnly startContent={<Spinner size="sm" />}>{''}</DropdownItem>]
        : own.length
          ? own.map((u) => (
              <DropdownItem key={`u:${u.id}`} startContent={<span className="w-5 text-center">{u.icon || '📄'}</span>}>
                {u.name}
              </DropdownItem>
            ))
          : [
              <DropdownItem key="none" isReadOnly className="text-subtle">
                {t('templates-none')}
              </DropdownItem>,
            ]}
    </DropdownSection>,
    <DropdownSection key="manage">
      <DropdownItem key="manage" startContent={<Icon icon="mingcute:settings-3-line" width={16} />}>
        {t('templates-manage')}
      </DropdownItem>
    </DropdownSection>,
  ];

  return (
    <div className="flex items-center">
      <Tooltip content={t('new-note')}>
        <Button isIconOnly size="sm" variant="light" onPress={onBlank} aria-label={t('new-note')} className="min-w-7 w-7">
          <Icon icon="mingcute:add-line" width={18} className="text-muted2" />
        </Button>
      </Tooltip>
      <Dropdown onOpenChange={(o) => o && load()}>
        <DropdownTrigger>
          <Button isIconOnly size="sm" variant="light" aria-label={t('new-from-template')} className="-ml-1 min-w-5 w-5">
            <Icon icon="mingcute:down-small-line" width={16} className="text-muted2" />
          </Button>
        </DropdownTrigger>
        <DropdownMenu
          aria-label={t('new-from-template')}
          onAction={(k) => {
            const key = String(k);
            if (key === 'manage') return showTemplateManager();
            if (key.startsWith('b:')) return createFromTemplate(builtins.find((b) => `b:${b.key}` === key)!, onOpen);
            const u = own?.find((x) => `u:${x.id}` === key);
            if (u) createFromTemplate(u, onOpen);
          }}
        >
          {items}
        </DropdownMenu>
      </Dropdown>
    </div>
  );
});

const close = () => RootStore.Get(DialogStore).close();

/** "Save as template" from a note. */
const SaveForm = ({ title, content }: { title: string; content: string }) => {
  const { t } = useTranslation();
  const [name, setName] = useState(title || '');
  const [icon, setIcon] = useState('📄');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const res = await api.templates.save.mutate({ name: name.trim(), icon: [...icon.trim()].slice(0, 2).join(''), title, content });
      RootStore.Get(ToastPlugin).success(t(res.replaced ? 'template-replaced' : 'template-saved'));
      close();
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 pb-3">
      <div className="flex gap-2">
        <Input size="sm" label={t('project-icon')} value={icon} onValueChange={setIcon} className="w-20" />
        <Input size="sm" autoFocus label={t('template-name')} value={name} onValueChange={setName} onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()} />
      </div>
      <div className="text-[12px] text-subtle">{t('template-vars-hint', { date: '{{date}}', time: '{{time}}', weekday: '{{weekday}}', week: '{{week}}', interpolation: { escapeValue: false } })}</div>
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={close}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={!name.trim()} isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
};

export const showSaveAsTemplate = (title: string, content: string) =>
  RootStore.Get(DialogStore).setData({ isOpen: true, size: 'md', title: i18n.t('save-as-template'), content: <SaveForm title={title} content={content} /> });

const Manager = () => {
  const { t } = useTranslation();
  const [list, setList] = useState<UserTemplate[] | null>(null);
  const load = () => api.templates.list.query().then(setList).catch(() => setList([]));
  useEffect(() => void load(), []);
  const remove = async (id: number) => {
    try {
      await api.templates.delete.mutate({ id });
      load();
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  };
  const row = (tpl: TemplateDef | UserTemplate, removable: boolean) => (
    <div key={'key' in tpl ? tpl.key : tpl.id} className="group flex items-center gap-3 border-b border-divider2 px-3 py-2 last:border-b-0">
      <span className="w-6 text-center text-[16px]">{tpl.icon || '📄'}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{tpl.name}</div>
        <div className="truncate text-[11px] text-subtle">{tpl.content.replace(/\s+/g, ' ').slice(0, 80)}</div>
      </div>
      {removable ? (
        <button className="rounded p-1 text-subtle opacity-0 hover:text-danger group-hover:opacity-100" onClick={() => remove((tpl as UserTemplate).id)} aria-label={t('delete')}>
          <Icon icon="mingcute:delete-2-line" width={15} />
        </button>
      ) : (
        <span className="text-[11px] text-subtle">{t('templates-builtin')}</span>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-3 pb-3">
      <div className="text-[12px] text-subtle">{t('templates-manage-hint')}</div>
      <div className="overflow-hidden rounded-lg border border-line">
        {list === null ? (
          <div className="flex justify-center py-6">
            <Spinner size="sm" />
          </div>
        ) : (
          [...list.map((u) => row(u, true)), ...builtinTemplates(lang()).map((b) => row(b, false))]
        )}
      </div>
    </div>
  );
};

export const showTemplateManager = () =>
  RootStore.Get(DialogStore).setData({ isOpen: true, size: 'lg', title: i18n.t('templates-manage'), content: <Manager /> });

/** On a daily note: that day's tasks (tick them off here) and a quick add. */
export const DailyAgenda = observer(({ date }: { date: string }) => {
  const { t } = useTranslation();
  const todos = RootStore.Get(TodoStore);
  const [items, setItems] = useState<Awaited<ReturnType<typeof api.todos.list.mutate>> | null>(null);
  const [title, setTitle] = useState('');
  const day = dayjs(date);
  const load = () =>
    api.todos.list
      .mutate({ from: day.startOf('day').toDate(), to: day.endOf('day').toDate() })
      .then(setItems)
      .catch(() => setItems([]));
  useEffect(() => void load(), [date, todos.items.length]);

  const add = async () => {
    if (!title.trim()) return;
    await todos.create({ title, dueAt: day.hour(12).toDate(), allDay: true });
    setTitle('');
    load();
  };
  const toggle = async (id: number, done: boolean) => {
    await todos.update(id, { status: done ? 'todo' : 'done' });
    load();
  };

  return (
    <div className="mt-3 rounded-lg border border-line bg-hover2/40 px-3 py-2">
      <div className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-subtle">
        <Icon icon="hugeicons:task-done-02" width={13} />
        {t(day.isSame(dayjs(), 'day') ? 'daily-tasks-today' : 'daily-tasks-day')}
        <span className="text-subtle/70">{items ? items.length : ''}</span>
      </div>
      {items?.map((x) => (
        <div key={x.id} className="flex items-center gap-2 py-0.5 text-[13px]">
          <button
            onClick={() => toggle(x.id, x.status === 'done')}
            aria-label={t('toggle-done')}
            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-[1.5px] ${x.status === 'done' ? 'border-gold bg-gold text-[var(--x-rail)]' : 'border-subtle hover:border-gold'}`}
          >
            {x.status === 'done' && <Icon icon="mingcute:check-line" width={10} />}
          </button>
          <span className={x.status === 'done' ? 'text-subtle line-through' : ''}>{x.title}</span>
        </div>
      ))}
      <input
        className="mt-1 h-7 w-full bg-transparent text-[13px] outline-none placeholder:text-subtle"
        placeholder={t('daily-add-task')}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
      />
    </div>
  );
});
