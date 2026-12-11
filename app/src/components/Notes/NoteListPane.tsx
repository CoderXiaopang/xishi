import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Input, Spinner, Tab, Tabs, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { NoteListItem, NoteSort, NoteView, NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { NotebookStore } from '@/store/notebookStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { showMoveToNotebookDialog } from '@/components/Notebook/NotebookDialogs';

export function formatListTime(d: Date | string) {
  const t = dayjs(d);
  const now = dayjs();
  if (t.isSame(now, 'day')) return t.format('HH:mm');
  if (t.isSame(now.subtract(1, 'day'), 'day')) return `${i18nYesterday()} ${t.format('HH:mm')}`;
  return t.format(t.year() === now.year() ? 'MM-DD' : 'YYYY-MM-DD');
}
const i18nYesterday = () => (document.documentElement.lang?.startsWith('zh') ? '昨天' : 'Yesterday');

const NoteRow = observer(({ item, selected, onOpen }: { item: NoteListItem; selected: boolean; onOpen: () => void }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  return (
    <div
      onClick={onOpen}
      className={`group relative min-w-0 cursor-pointer rounded-xl px-3 py-2.5 mb-1 transition-colors ${selected ? 'bg-primary/15' : 'hover:bg-hover'}`}
    >
      <div className="flex items-center gap-1.5">
        {item.isTop && <Icon icon="solar:pin-bold" width={12} className="text-primary shrink-0" />}
        <div className={`truncate text-sm font-semibold ${item.title ? '' : 'text-desc italic font-normal'}`}>{item.title || t('untitled')}</div>
      </div>
      {item.snippet && <div className="text-xs text-desc mt-0.5 line-clamp-2 break-all">{item.snippet}</div>}
      <div className="flex items-center gap-2 mt-1 text-[11px] text-ignore">
        <span>{formatListTime(ws.sort.value === 'created' ? item.createdAt : item.updatedAt)}</span>
        {item.notebookName && ws.notebookId == null && (
          <span className="flex items-center gap-0.5 truncate">
            <Icon icon="mingcute:folder-line" width={11} />
            {item.notebookName}
          </span>
        )}
        {item.type === 0 && (
          <span className="flex items-center gap-0.5">
            <Icon icon="basil:lightning-outline" width={11} />
            {t('blinko')}
          </span>
        )}
      </div>
      <div className="absolute right-1.5 top-1.5 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
        <Dropdown>
          <DropdownTrigger>
            <Button isIconOnly size="sm" variant="light" className="min-w-6 w-6 h-6">
              <Icon icon="mingcute:more-2-fill" width={14} />
            </Button>
          </DropdownTrigger>
          <DropdownMenu
            onAction={(key) => {
              if (key === 'pin') ws.setPinned(item.id, !item.isTop);
              if (key === 'move') showMoveToNotebookDialog([item.id], item.notebookId, () => ws.load(true));
              if (key === 'trash') ws.trash(item.id);
            }}
          >
            <DropdownItem key="pin" startContent={<Icon icon={item.isTop ? 'solar:pin-broken' : 'solar:pin-linear'} width={16} />}>
              {item.isTop ? t('cancel-top') : t('top')}
            </DropdownItem>
            <DropdownItem key="move" startContent={<Icon icon="mingcute:folder-line" width={16} />}>
              {t('move-to-notebook')}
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

const SORT_LABEL: Record<NoteSort, string> = { updated: 'sort-by-updated', created: 'sort-by-created', title: 'sort-by-title' };

export const NoteListPane = observer(({ onOpen, onOpenNotebook, className }: { onOpen: (id: number) => void; onOpenNotebook: (id: number | null, view?: NoteView) => void; className?: string }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [search, setSearch] = useState(ws.searchText);
  const timer = useRef<any>();

  useEffect(() => setSearch(ws.searchText), [ws.notebookId, ws.view]);

  const current = ws.notebookId != null ? notebooks.notebookList.value?.find((n) => n.id === ws.notebookId) : null;
  const children = ws.notebookId != null ? (notebooks.notebookList.value ?? []).filter((n) => n.parentId === ws.notebookId) : [];
  const parent = current?.parentId != null ? notebooks.notebookList.value?.find((n) => n.id === current.parentId) : null;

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
      <div className="px-3 pt-3 pb-2 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          {current ? (
            <div className="flex items-center gap-1 min-w-0">
              {parent && (
                <span className="text-xs text-desc cursor-pointer hover:text-primary truncate" onClick={() => onOpenNotebook(parent.id)}>
                  {parent.name} /
                </span>
              )}
              <span className="text-base font-bold truncate">
                {current.icon ? `${current.icon} ` : ''}
                {current.name}
              </span>
            </div>
          ) : (
            <span className="text-base font-bold">{t('notes')}</span>
          )}
          <span className="text-xs text-desc">{ws.view === 'recent' ? '' : ws.total}</span>
          <div className="ml-auto flex items-center">
            <Dropdown>
              <DropdownTrigger>
                <Button isIconOnly size="sm" variant="light">
                  <Tooltip content={t(SORT_LABEL[(ws.sort.value ?? 'updated') as NoteSort])}>
                    <Icon icon="mingcute:sort-descending-line" width={18} />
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
            <Tooltip content={t('new-note')}>
              <Button isIconOnly size="sm" color="primary" variant="flat" onPress={create}>
                <Icon icon="mingcute:add-line" width={18} />
              </Button>
            </Tooltip>
          </div>
        </div>
        {ws.notebookId == null && (
          <Tabs size="sm" fullWidth selectedKey={ws.view} onSelectionChange={(k) => onOpenNotebook(null, k as NoteView)}>
            <Tab key="all" title={t('all')} />
            <Tab key="recent" title={t('recent')} />
            <Tab key="pinned" title={t('top')} />
            <Tab key="unfiled" title={t('unfiled')} />
          </Tabs>
        )}
        <Input
          size="sm"
          placeholder={t('search-in-list')}
          value={search}
          onValueChange={onSearch}
          isClearable
          onClear={() => onSearch('')}
          startContent={<Icon icon="mingcute:search-line" width={14} />}
        />
      </div>

      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-2 pb-4">
        {children.map((nb) => (
          <div key={nb.id} onClick={() => onOpenNotebook(nb.id)} className="flex items-center gap-2 rounded-xl px-3 py-2 mb-1 cursor-pointer hover:bg-hover">
            <span className="text-lg leading-none">{nb.icon || <Icon icon="mingcute:folder-fill" width={18} className="text-amber-500" />}</span>
            <span className="text-sm truncate">{nb.name}</span>
            <span className="ml-auto text-xs text-desc">{nb.noteCount}</span>
          </div>
        ))}
        {ws.items.map((item) => (
          <NoteRow key={item.id} item={item} selected={ws.selectedId === item.id} onOpen={() => onOpen(item.id)} />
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
    </div>
  );
});
