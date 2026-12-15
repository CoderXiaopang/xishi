import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Input } from '@heroui/react';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NotebookStore, SmartNotebookItem } from '@/store/notebookStore';
import { BlinkoStore } from '@/store/blinkoStore';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { SideBarItem } from '@/components/Layout';
import { NOTE_COLORS } from '@/components/Notes/NoteColor';
import { SMART_FIELDS, SmartCondition, SmartField, SmartRules } from '@shared/lib/smartRules';

const selectCls = 'h-8 rounded-md border border-line bg-surface px-2 text-[13px] outline-none focus:border-gold/60';

const OPS: Record<SmartField, string[]> = {
  tag: ['has', 'not'],
  text: ['contains', 'not'],
  notebook: ['in', 'not'],
  color: ['is', 'not'],
  starred: ['is'],
  pinned: ['is'],
  updated: ['within', 'before'],
  created: ['within', 'before'],
  type: ['is'],
  attachment: ['has', 'none'],
  reminder: ['has', 'none'],
};

/** A fresh condition for a field, with a sensible default value. */
function blank(field: SmartField, notebookId?: number): SmartCondition {
  switch (field) {
    case 'tag':
    case 'text':
      return { field, op: OPS[field][0] as any, value: '' } as SmartCondition;
    case 'notebook':
      return { field, op: 'in', value: notebookId ?? 0 };
    case 'color':
      return { field, op: 'is', value: 'red' };
    case 'starred':
    case 'pinned':
      return { field, op: 'is', value: true };
    case 'updated':
    case 'created':
      return { field, op: 'within', value: 7 };
    case 'type':
      return { field, op: 'is', value: 'note' };
    case 'attachment':
    case 'reminder':
      return { field, op: 'has' };
  }
}

const valid = (c: SmartCondition) => (c.field === 'tag' || c.field === 'text' ? !!c.value.trim() : c.field === 'notebook' ? c.value > 0 : true);

const ConditionRow = observer(({ c, onChange, onRemove }: { c: SmartCondition; onChange: (c: SmartCondition) => void; onRemove: () => void }) => {
  const { t } = useTranslation();
  const notebooks = RootStore.Get(NotebookStore);
  const tags = RootStore.Get(BlinkoStore).tagList.value?.falttenTags ?? [];
  const set = (patch: any) => onChange({ ...c, ...patch } as SmartCondition);

  let value: React.ReactNode = null;
  switch (c.field) {
    case 'tag':
      value = (
        <>
          <input list="xishi-tag-names" className={`${selectCls} min-w-0 flex-1`} value={c.value} placeholder={t('smart-tag-placeholder')} onChange={(e) => set({ value: e.target.value })} />
          <datalist id="xishi-tag-names">
            {tags.map((tg: any) => (
              <option key={tg.id} value={tg.name} />
            ))}
          </datalist>
        </>
      );
      break;
    case 'text':
      value = <input className={`${selectCls} min-w-0 flex-1`} value={c.value} placeholder={t('smart-text-placeholder')} onChange={(e) => set({ value: e.target.value })} />;
      break;
    case 'notebook':
      value = (
        <select className={`${selectCls} min-w-0 flex-1`} value={c.value} onChange={(e) => set({ value: Number(e.target.value) })}>
          <option value={0} disabled>
            {t('select-notebook')}
          </option>
          {notebooks.options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case 'color':
      value = (
        <select className={`${selectCls} flex-1`} value={c.value} onChange={(e) => set({ value: e.target.value })}>
          {NOTE_COLORS.map((col) => (
            <option key={col.key} value={col.key}>
              {t(`color-${col.key}`)}
            </option>
          ))}
        </select>
      );
      break;
    case 'starred':
    case 'pinned':
      value = (
        <select className={`${selectCls} flex-1`} value={String(c.value)} onChange={(e) => set({ value: e.target.value === 'true' })}>
          <option value="true">{t('smart-yes')}</option>
          <option value="false">{t('smart-no')}</option>
        </select>
      );
      break;
    case 'updated':
    case 'created':
      value = (
        <span className="flex flex-1 items-center gap-1 text-[13px]">
          <input type="number" min={1} max={3650} className={`${selectCls} w-20`} value={c.value} onChange={(e) => set({ value: Math.max(1, Math.min(3650, Number(e.target.value) || 1)) })} />
          {t('smart-days')}
        </span>
      );
      break;
    case 'type':
      value = (
        <select className={`${selectCls} flex-1`} value={c.value} onChange={(e) => set({ value: e.target.value })}>
          <option value="note">{t('note')}</option>
          <option value="spark">{t('spark')}</option>
        </select>
      );
      break;
    default:
      value = <span className="flex-1" />;
  }

  return (
    <div className="flex items-center gap-1.5">
      <select
        className={`${selectCls} w-[104px] shrink-0`}
        value={c.field}
        onChange={(e) => onChange(blank(e.target.value as SmartField, notebooks.options[0]?.id))}
      >
        {SMART_FIELDS.map((f) => (
          <option key={f} value={f}>
            {t(`smart-field-${f}`)}
          </option>
        ))}
      </select>
      {OPS[c.field].length > 1 ? (
        <select className={`${selectCls} w-[92px] shrink-0`} value={c.op} onChange={(e) => set({ op: e.target.value })}>
          {OPS[c.field].map((op) => (
            <option key={op} value={op}>
              {t(`smart-op-${c.field}-${op}`)}
            </option>
          ))}
        </select>
      ) : (
        <span className="w-[92px] shrink-0 px-2 text-[13px] text-muted2">{t(`smart-op-${c.field}-${c.op}`)}</span>
      )}
      {value}
      <button className="rounded p-1 text-subtle hover:bg-hover2 hover:text-danger" onClick={onRemove} aria-label={t('delete')}>
        <Icon icon="mingcute:close-line" width={14} />
      </button>
    </div>
  );
});

const SmartEditor = observer(({ existing }: { existing?: SmartNotebookItem }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notebooks = RootStore.Get(NotebookStore);
  const [name, setName] = useState(existing?.name ?? '');
  const [rules, setRules] = useState<SmartRules>(existing?.rules ?? { match: 'all', conditions: [blank('tag')] });
  const [count, setCount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const timer = useRef<any>();
  const ok = name.trim() && rules.conditions.length > 0 && rules.conditions.every(valid);

  useEffect(() => {
    if (!RootStore.Get(BlinkoStore).tagList.value) RootStore.Get(BlinkoStore).tagList.call();
  }, []);

  // live count of matching notes while editing
  useEffect(() => {
    clearTimeout(timer.current);
    if (!rules.conditions.length || !rules.conditions.every(valid)) return setCount(null);
    timer.current = setTimeout(() => {
      api.smartNotebooks.preview
        .mutate({ rules })
        .then((r) => setCount(r.count))
        .catch(() => setCount(null));
    }, 350);
  }, [JSON.stringify(rules)]);

  const save = async () => {
    if (!ok || saving) return;
    setSaving(true);
    try {
      const res = existing
        ? await api.smartNotebooks.update.mutate({ id: existing.id, name: name.trim(), rules })
        : await api.smartNotebooks.create.mutate({ name: name.trim(), rules });
      await notebooks.smartList.call();
      RootStore.Get(DialogStore).close();
      navigate(`/notes?smartId=${res.id}`);
      if (existing) RootStore.Get(NoteWorkspaceStore).load(true);
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-3">
      <Input size="sm" autoFocus label={t('smart-name')} value={name} onValueChange={setName} maxLength={255} />
      <div className="flex items-center gap-2 text-[13px]">
        <span className="text-muted2">{t('smart-match-prefix')}</span>
        <select className={selectCls} value={rules.match} onChange={(e) => setRules({ ...rules, match: e.target.value as any })}>
          <option value="all">{t('smart-match-all')}</option>
          <option value="any">{t('smart-match-any')}</option>
        </select>
        <span className="text-muted2">{t('smart-match-suffix')}</span>
      </div>
      <div className="flex flex-col gap-1.5">
        {rules.conditions.map((c, i) => (
          <ConditionRow
            key={i}
            c={c}
            onChange={(nc) => setRules({ ...rules, conditions: rules.conditions.map((x, j) => (j === i ? nc : x)) })}
            onRemove={() => setRules({ ...rules, conditions: rules.conditions.filter((_, j) => j !== i) })}
          />
        ))}
      </div>
      <div className="flex items-center">
        <Button
          size="sm"
          variant="light"
          isDisabled={rules.conditions.length >= 20}
          startContent={<Icon icon="mingcute:add-line" width={14} />}
          onPress={() => setRules({ ...rules, conditions: [...rules.conditions, blank('updated')] })}
        >
          {t('smart-add-condition')}
        </Button>
        <span className="ml-auto text-[12px] text-subtle">{count == null ? '' : t('smart-match-count', { count })}</span>
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={!ok} isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
});

export const showSmartNotebookDialog = (existing?: SmartNotebookItem) =>
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'xl',
    title: i18n.t(existing ? 'smart-edit' : 'smart-new'),
    content: <SmartEditor existing={existing} />,
  });

/** Sidebar section: the smart notebooks with their match counts. */
export const SmartNotebookPanel = observer(({ onNavigate }: { onNavigate?: () => void }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const notebooks = RootStore.Get(NotebookStore);
  const list = notebooks.smartList.value ?? [];
  const activeId = Number(params.get('smartId')) || null;

  return (
    <>
      <div className="ml-2 mt-4 mb-1 flex items-center text-[11px] font-medium tracking-wide text-subtle">
        <span>{t('smart-notebooks')}</span>
        <button aria-label={t('smart-new')} title={t('smart-new')} className="ml-auto mr-1 rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-default-100" onClick={() => showSmartNotebookDialog()}>
          <Icon icon="mdi:plus" width="16" height="16" />
        </button>
      </div>
      {list.length === 0 ? (
        <button className={`${SideBarItem} text-[12px] opacity-60 font-normal`} onClick={() => showSmartNotebookDialog()}>
          <Icon icon="mingcute:filter-2-line" width="16" height="16" />
          <span>{t('smart-empty')}</span>
        </button>
      ) : (
        list.map((s) => (
          <div
            key={s.id}
            className={`${SideBarItem} group !gap-1 ${activeId === s.id ? '!bg-selected !text-foreground font-medium' : ''}`}
            onClick={() => (navigate(`/notes?smartId=${s.id}`), onNavigate?.())}
          >
            <span className="w-4" />
            <Icon icon="mingcute:filter-2-line" width="16" height="16" className="text-gold" />
            <span className="truncate font-normal">{s.name}</span>
            <span className="ml-auto text-[11px] text-subtle group-hover:hidden">{s.noteCount || ''}</span>
            <span className="ml-auto hidden group-hover:flex" onClick={(e) => e.stopPropagation()}>
              <Dropdown>
                <DropdownTrigger>
                  <span role="button" aria-label="more" className="rounded p-0.5 hover:bg-default-200">
                    <Icon icon="ri:more-fill" width="16" height="16" />
                  </span>
                </DropdownTrigger>
                <DropdownMenu aria-label="Smart notebook actions">
                  <DropdownItem key="edit" startContent={<Icon icon="mingcute:edit-2-line" width="18" />} onPress={() => showSmartNotebookDialog(s)}>
                    {t('smart-edit')}
                  </DropdownItem>
                  <DropdownItem
                    key="delete"
                    className="text-danger"
                    color="danger"
                    startContent={<Icon icon="mingcute:delete-2-line" width="18" />}
                    onPress={() =>
                      showTipsDialog({
                        title: t('confirm-to-delete'),
                        content: t('smart-delete-confirm', { name: s.name }),
                        onConfirm: async () => {
                          await notebooks.removeSmart(s.id);
                          RootStore.Get(DialogStandaloneStore).close();
                          if (activeId === s.id) navigate('/notes', { replace: true });
                        },
                      })
                    }
                  >
                    {t('delete')}
                  </DropdownItem>
                </DropdownMenu>
              </Dropdown>
            </span>
          </div>
        ))
      )}
    </>
  );
});
