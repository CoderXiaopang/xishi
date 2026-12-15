import i18n from '@/lib/i18n';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Input, Spinner, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { NoteListItem, NoteSort, NoteView, NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { NotebookStore } from '@/store/notebookStore';
import { BaseStore } from '@/store/baseStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { showMoveToNotebookDialog } from '@/components/Notebook/NotebookDialogs';
import { ColorDot } from './NoteColor';
import { BulkBar } from './BulkBar';
import { showSmartNotebookDialog } from '@/components/Notebook/SmartNotebooks';

export function formatListTime(d: Date | string) {
  const t = dayjs(d);
  const now = dayjs();
  if (t.isSame(now, 'day')) return t.format('HH:mm');
  if (t.isSame(now.subtract(1, 'day'), 'day')) return `${i18nYesterday()} ${t.format('HH:mm')}`;
  return t.format(t.year() === now.year() ? 'MM-DD' : 'YYYY-MM-DD');
}
const i18nYesterday = () => i18n.t('yesterday');

/** Reminder time, short: today 14:00 · tomorrow 09:00 · 12-20 09:00 */
export function formatRemindTime(d: Date | string) {
  const t = dayjs(d);
  const now = dayjs();
  if (t.isSame(now, 'day')) return t.format('HH:mm');
  if (t.isSame(now.add(1, 'day'), 'day')) return `${i18n.t('tomorrow')} ${t.format('HH:mm')}`;
  return t.format(t.year() === now.year() ? 'MM-DD HH:mm' : 'YYYY-MM-DD HH:mm');
}

const NoteRow = observer(({ item, selected, onOpen, onDuplicate }: { item: NoteListItem; selected: boolean; onOpen: () => void; onDuplicate: () => void }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const checked = ws.checked.includes(item.id);
  return (
    <div
      onClick={() => (ws.selecting ? ws.toggleChecked(item.id) : onOpen())}
      className={`group relative min-w-0 cursor-pointer border-b border-divider2 px-4 py-3 transition-colors ${selected ? 'bg-selected' : 'hover:bg-hover2'}`}
    >
      {selected && !ws.selecting && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-gold" />}
      <div className="flex items-center gap-1.5 pr-5">
        {ws.selecting && (
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-gold bg-gold text-[var(--x-rail)]' : 'border-line'}`}>
            {checked && <Icon icon="mingcute:check-line" width={12} />}
          </span>
        )}
        <ColorDot color={item.color} />
        {item.isTop && <Icon icon="solar:pin-bold" width={12} className="text-gold shrink-0" />}
        {item.type === 0 && <Icon icon="hugeicons:bulb" width={12} className="text-gold/80 shrink-0" />}
        <div className={`truncate text-[14px] font-semibold ${item.title ? '' : 'text-subtle italic font-normal'}`}>{item.title || t('untitled')}</div>
        {item.isStarred && <Icon icon="mingcute:star-fill" width={12} className="ml-auto shrink-0 text-gold" />}
      </div>
      {item.snippet && <div className="text-[12px] leading-[18px] text-muted2 mt-1 line-clamp-2 break-all">{item.snippet}</div>}
      <div className="flex items-center gap-2 mt-1.5 text-[11px] text-subtle">
        <span>{formatListTime(ws.sort.value === 'created' ? item.createdAt : item.updatedAt)}</span>
        {item.remindAt && (
          <span className={`flex items-center gap-0.5 ${new Date(item.remindAt) < new Date() ? 'text-danger' : 'text-gold'}`} title={t('reminder')}>
            <Icon icon="mingcute:alarm-2-line" width={11} />
            {formatRemindTime(item.remindAt)}
          </span>
        )}
        {item.wordCount > 0 && <span className="ml-auto order-last">{t('words-count', { count: item.wordCount })}</span>}
        {item.notebookName && ws.notebookId == null && (
          <span className="flex items-center gap-0.5 truncate">
            <Icon icon="mingcute:folder-line" width={11} />
            {item.notebookName}
          </span>
        )}
      </div>
      <div className="absolute right-2 top-2.5 opacity-0 group-hover:opacity-100 transition-opacity data-[hidden=true]:hidden" data-hidden={ws.selecting} onClick={(e) => e.stopPropagation()}>
        <Dropdown>
          <DropdownTrigger>
            <Button isIconOnly size="sm" variant="light" className="min-w-6 w-6 h-6">
              <Icon icon="mingcute:more-2-fill" width={14} />
            </Button>
          </DropdownTrigger>
          <DropdownMenu
            onAction={(key) => {
              if (key === 'pin') ws.setPinned(item.id, !item.isTop);
              if (key === 'star') ws.setFlags([item.id], { isStarred: !item.isStarred });
              if (key === 'duplicate') onDuplicate();
              if (key === 'move') showMoveToNotebookDialog([item.id], item.notebookId, () => ws.load(true));
              if (key === 'trash') ws.trash(item.id);
            }}
          >
            <DropdownItem key="pin" startContent={<Icon icon={item.isTop ? 'solar:pin-broken' : 'solar:pin-linear'} width={16} />}>
              {item.isTop ? t('cancel-top') : t('top')}
            </DropdownItem>
            <DropdownItem key="star" startContent={<Icon icon={item.isStarred ? 'mingcute:star-fill' : 'mingcute:star-line'} width={16} />}>
              {item.isStarred ? t('unstar') : t('star')}
            </DropdownItem>
            <DropdownItem key="move" startContent={<Icon icon="mingcute:folder-line" width={16} />}>
              {t('move-to-notebook')}
            </DropdownItem>
            <DropdownItem key="duplicate" startContent={<Icon icon="hugeicons:copy-01" width={16} />}>
              {t('duplicate-note')}
            </DropdownItem>
            <DropdownItem key="trash" className="text-danger" color="danger" startContent={<Icon icon="hugeicons:delete-02" width={16} />}>
              {t('move-to-trash')}
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>
    </div>
  );
});

const VIEW_TITLE: Record<string, string> = { all: 'all-notes', recent: 'recent', pinned: 'top', unfiled: 'unfiled', starred: 'favorites', reminders: 'reminders' };

const SORT_LABEL: Record<NoteSort, string> = { updated: 'sort-by-updated', created: 'sort-by-created', title: 'sort-by-title' };

export const NoteListPane = observer(({ onOpen, onOpenNotebook, className }: { onOpen: (id: number) => void; onOpenNotebook: (id: number | null, view?: NoteView) => void; className?: string }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const notebooks = RootStore.Get(NotebookStore);
  const base = RootStore.Get(BaseStore);
  const [search, setSearch] = useState(ws.searchText);
  const timer = useRef<any>();

  useEffect(() => setSearch(ws.searchText), [ws.notebookId, ws.view]);

  const current = ws.notebookId != null ? notebooks.notebookList.value?.find((n) => n.id === ws.notebookId) : null;
  const children = ws.notebookId != null ? (notebooks.notebookList.value ?? []).filter((n) => n.parentId === ws.notebookId) : [];
  const parent = current?.parentId != null ? notebooks.notebookList.value?.find((n) => n.id === current.parentId) : null;
  const shelf = ws.shelfId != null ? notebooks.shelfList.value?.find((s) => s.id === ws.shelfId) : null;
  const smart = ws.smartId != null ? notebooks.smartList.value?.find((s) => s.id === ws.smartId) : null;

  const onSearch = (v: string) => {
    setSearch(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      ws.searchText = v;
      ws.load(true);
    }, 300);
  };

  const create = async () => {
    const id = await ws.createNote();
    if (id) onOpen(id);
  };

  return (
    <div className={`flex flex-col min-h-0 ${className ?? ''}`}>
      <div className="flex flex-col gap-2 border-b border-line px-4 pt-3 pb-3">
        <div className="flex items-center gap-2 min-h-8">
          {base.isSidebarCollapsed && (
            <Tooltip content={t('expand-sidebar')}>
              <Button isIconOnly size="sm" variant="light" onPress={() => base.toggleSidebar()}>
                <Icon icon="hugeicons:sidebar-left-01" width={16} className="text-muted2" />
              </Button>
            </Tooltip>
          )}
          <div className="min-w-0 leading-tight">
            {parent && (
              <div className="text-[11px] text-subtle cursor-pointer hover:text-foreground truncate" onClick={() => onOpenNotebook(parent.id)}>
                {parent.icon ? `${parent.icon} ` : ''}
                {parent.name} /
              </div>
            )}
            <div className="text-[15px] font-semibold truncate">
              {current
                ? `${current.icon ? `${current.icon} ` : ''}${current.name}`
                : shelf
                ? shelf.name
                : smart
                ? smart.name
                : t(VIEW_TITLE[ws.view] ?? 'all-notes')}
            </div>
            <div className="text-[11px] text-subtle">{t('notes-count', { count: ws.total })}</div>
          </div>
          <div className="ml-auto flex items-center gap-0.5">
            {smart && (
              <Tooltip content={t('smart-edit')}>
                <Button isIconOnly size="sm" variant="light" onPress={() => showSmartNotebookDialog(smart)} aria-label={t('smart-edit')}>
                  <Icon icon="mingcute:filter-2-line" width={17} className="text-muted2" />
                </Button>
              </Tooltip>
            )}
            <Dropdown>
              <DropdownTrigger>
                <Button isIconOnly size="sm" variant="light">
                  <Tooltip content={t(SORT_LABEL[(ws.sort.value ?? 'updated') as NoteSort])}>
                    <Icon icon="mingcute:sort-descending-line" width={17} className="text-muted2" />
                  </Tooltip>
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                selectionMode="single"
                selectedKeys={[ws.sort.value ?? 'updated']}
                onAction={(k) => {
                  ws.sort.setValue(k as NoteSort);
                  ws.load(true);
                }}
              >
                {(['updated', 'created', 'title'] as NoteSort[]).map((s) => (
                  <DropdownItem key={s}>{t(SORT_LABEL[s])}</DropdownItem>
                ))}
              </DropdownMenu>
            </Dropdown>
            <Tooltip content={t('multi-select')}>
              <Button isIconOnly size="sm" variant="light" onPress={() => ws.setSelecting(!ws.selecting)} aria-label={t('multi-select')}>
                <Icon icon="mingcute:checkbox-line" width={17} className={ws.selecting ? 'text-gold' : 'text-muted2'} />
              </Button>
            </Tooltip>
            <Tooltip content={t('new-note')}>
              <Button isIconOnly size="sm" variant="light" onPress={create}>
                <Icon icon="mingcute:add-line" width={18} className="text-muted2" />
              </Button>
            </Tooltip>
          </div>
        </div>
        <Input
          size="sm"
          placeholder={t('search-in-list')}
          value={search}
          onValueChange={onSearch}
          isClearable
          onClear={() => onSearch('')}
          classNames={{ inputWrapper: 'h-8 min-h-8 bg-surface border border-line shadow-none data-[hover=true]:bg-surface group-data-[focus=true]:border-gold/60' }}
          startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />}
        />
      </div>

      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden pb-4">
        {children.map((nb) => (
          <div key={nb.id} onClick={() => onOpenNotebook(nb.id)} className="flex items-center gap-2 border-b border-divider2 px-4 py-2.5 cursor-pointer hover:bg-hover2">
            <span className="text-lg leading-none">{nb.icon || <Icon icon="mingcute:folder-fill" width={18} className="text-amber-500" />}</span>
            <span className="text-sm truncate">{nb.name}</span>
            <span className="ml-auto text-xs text-desc">{nb.noteCount}</span>
          </div>
        ))}
        {ws.items.map((item) => (
          <NoteRow
            key={item.id}
            item={item}
            selected={ws.selectedId === item.id}
            onOpen={() => onOpen(item.id)}
            onDuplicate={async () => {
              const id = await ws.duplicate(item.id);
              if (id) onOpen(id);
            }}
          />
        ))}
        {ws.loading && (
          <div className="flex justify-center py-4">
            <Spinner size="sm" />
          </div>
        )}
        {!ws.loading && ws.items.length === 0 && children.length === 0 && (
          <div className="flex flex-col items-center gap-2 py-12 text-desc text-sm">
            <Icon icon="hugeicons:note" width={36} />
            {ws.searchText ? t('no-search-results') : t('notebook-empty')}
            {!ws.searchText && (
              <Button size="sm" variant="flat" color="primary" onPress={create}>
                {t('new-note')}
              </Button>
            )}
          </div>
        )}
        {ws.hasMore && !ws.loading && (
          <Button size="sm" variant="light" fullWidth onPress={() => ws.load(false)}>
            {t('load-more')}
          </Button>
        )}
      </div>
      {ws.selecting && <BulkBar />}
    </div>
  );
});
