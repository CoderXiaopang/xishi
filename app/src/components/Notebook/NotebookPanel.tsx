import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import TreeView, { flattenTree } from 'react-accessible-treeview';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { useMediaQuery } from 'usehooks-ts';
import { Icon } from '@/components/Common/Iconify/icons';
import { SideBarItem } from '@/components/Layout';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { BaseStore } from '@/store/baseStore';
import { NOTEBOOK_DROP_ATTR, NotebookStore, NotebookTreeNode, ShelfItem, notebookIdAtPoint } from '@/store/notebookStore';
import { eventBus } from '@/lib/event';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { showMoveToShelfDialog, showNotebookIconDialog, showNotebookNameDialog } from './NotebookDialogs';

const NotebookIcon = ({ icon, open }: { icon?: string; open?: boolean }) =>
  icon ? (
    icon.includes(':') ? <Icon icon={icon} width="16" height="16" /> : <span className="w-4 text-center text-[13px]">{icon}</span>
  ) : (
    <Icon icon={open ? 'mdi:folder-open-outline' : 'mdi:folder-outline'} width="16" height="16" />
  );

type RowActions = {
  openNotebook: (id: number) => void;
  createNotebook: (parentId: number | null) => void;
  renameNotebook: (id: number, current: string) => void;
  deleteNotebook: (id: number, name: string) => void;
  moveToShelf: (id: number) => void;
  closeOnMobile: () => void;
  theme?: string;
};

/** One tree row. An observer of its own so selection and drag-hover state re-render it. */
const NotebookRow = observer(
  ({ id, name, meta, isBranch, isExpanded, level, nodeProps, onToggle, actions }: {
    id: number;
    name: string;
    meta: { icon?: string; color?: string; noteCount?: number; parentId?: number | null };
    isBranch: boolean;
    isExpanded: boolean;
    level: number;
    nodeProps: any;
    onToggle: (e: any) => void;
    actions: RowActions;
  }) => {
    const { t } = useTranslation();
    const notebooks = RootStore.Get(NotebookStore);
    const blinko = RootStore.Get(BlinkoStore);
    const { openNotebook, createNotebook, renameNotebook, deleteNotebook, moveToShelf, closeOnMobile, theme } = actions;
    const isSelected = blinko.noteListFilterConfig.notebookId === id;
    const isDropTarget = notebooks.isDraggingNote && notebooks.dragHoverId === id;
    return (
      <div {...nodeProps} style={{ paddingLeft: 16 * (level - 1) }}>
        <div
          {...{ [NOTEBOOK_DROP_ATTR]: id }}
          title={notebooks.isDraggingNote ? t('drop-to-move-to-notebook') : name}
          className={`${SideBarItem} relative group !gap-1 ${isSelected ? '!bg-selected !text-foreground font-medium' : ''} ${
            isDropTarget ? 'ring-2 ring-gold bg-gold-soft' : ''
          }`}
          onClick={() => {
            openNotebook(id);
            closeOnMobile();
          }}
          onDoubleClick={() => renameNotebook(id, name)}
        >
          <span
            className={`flex w-4 shrink-0 justify-center ${isBranch ? '' : 'invisible'}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggle(e);
            }}
          >
            <Icon icon={isExpanded ? 'gravity-ui:caret-down' : 'gravity-ui:caret-right'} width="14" height="14" />
          </span>
          <span style={meta?.color ? { color: meta.color } : undefined}>
            <NotebookIcon icon={meta?.icon} open={isExpanded} />
          </span>
          <span className="truncate font-normal">{name}</span>
          {(meta?.noteCount ?? 0) > 0 && <span className="ml-auto text-[11px] text-subtle group-hover:hidden">{meta.noteCount}</span>}

          <span className="ml-auto hidden items-center group-hover:flex">
            <span
              role="button"
              aria-label={t('new-sub-notebook')}
              title={t('new-sub-notebook')}
              className="rounded p-0.5 hover:bg-default-200"
              onClick={(e) => {
                e.stopPropagation();
                createNotebook(id);
              }}
            >
              <Icon icon="mdi:plus" width="16" height="16" />
            </span>
            <Dropdown>
              <DropdownTrigger>
                <span role="button" aria-label="more" className="rounded p-0.5 hover:bg-default-200" onClick={(e) => e.stopPropagation()}>
                  <Icon icon="ri:more-fill" width="16" height="16" />
                </span>
              </DropdownTrigger>
              <DropdownMenu aria-label="Notebook actions">
                <DropdownItem key="sub" startContent={<Icon icon="mdi:folder-plus-outline" width="18" />} onPress={() => createNotebook(id)}>
                  {t('new-sub-notebook')}
                </DropdownItem>
                <DropdownItem key="rename" startContent={<Icon icon="ic:outline-drive-file-rename-outline" width="18" />} onPress={() => renameNotebook(id, name)}>
                  {t('rename')}
                </DropdownItem>
                <DropdownItem key="icon" startContent={<Icon icon="gg:smile" width="18" />} onPress={() => { closeOnMobile(); showNotebookIconDialog(id, theme); }}>
                  {t('change-icon')}
                </DropdownItem>
                <DropdownItem key="up" startContent={<Icon icon="icon-park-outline:up-one" width="18" />} onPress={() => notebooks.move(id, -1)}>
                  {t('move-up')}
                </DropdownItem>
                <DropdownItem key="down" startContent={<Icon icon="icon-park-outline:down-one" width="18" />} onPress={() => notebooks.move(id, 1)}>
                  {t('move-down')}
                </DropdownItem>
                {meta?.parentId == null ? (
                  <DropdownItem key="shelf" startContent={<Icon icon="mingcute:inbox-line" width="18" />} onPress={() => moveToShelf(id)}>
                    {t('move-to-drawer')}
                  </DropdownItem>
                ) : null}
                {meta?.parentId != null ? (
                  <DropdownItem key="top" startContent={<Icon icon="mdi:arrow-collapse-left" width="18" />} onPress={() => notebooks.update({ id, parentId: null })}>
                    {t('move-to-top-level')}
                  </DropdownItem>
                ) : null}
                <DropdownItem key="delete" className="text-danger" color="danger" startContent={<Icon icon="mingcute:delete-2-line" width="18" />} onPress={() => deleteNotebook(id, name)}>
                  {t('delete')}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </span>
        </div>
      </div>
    );
  },
);

/** A notebook tree (one drawer's, or the ungrouped one). */
const NotebookTree = observer(({ nodes, actions }: { nodes: NotebookTreeNode[]; actions: RowActions }) =>
  nodes.length === 0 ? null : (
    <TreeView
      className="mb-1"
      data={flattenTree({ name: '', children: nodes as any })}
      aria-label="notebook tree"
      clickAction="FOCUS"
      multiSelect={false}
      nodeRenderer={({ element, isBranch, isExpanded, getNodeProps, level, handleExpand }) => (
        <NotebookRow
          id={Number(element.id)}
          name={element.name}
          meta={element.metadata as any}
          isBranch={isBranch}
          isExpanded={isExpanded}
          level={level}
          nodeProps={getNodeProps({ onClick: () => {} })}
          onToggle={handleExpand}
          actions={actions}
        />
      )}
    />
  ),
);

const COLLAPSED_KEY = 'xishi-collapsed-drawers';
const readCollapsed = (): number[] => {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSED_KEY) || '[]');
  } catch {
    return [];
  }
};

/** A drawer: a header you can fold, open (all its notes), rename or delete, and its notebooks. */
const ShelfSection = observer(({ shelf, actions, onCreateNotebook }: { shelf: ShelfItem; actions: RowActions; onCreateNotebook: (shelfId: number) => void }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const notebooks = RootStore.Get(NotebookStore);
  const [collapsed, setCollapsed] = useState(() => readCollapsed().includes(shelf.id));
  const active = Number(params.get('shelfId')) === shelf.id;
  const nodes = notebooks.treeOf(shelf.id);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    const set = new Set(readCollapsed());
    next ? set.add(shelf.id) : set.delete(shelf.id);
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...set]));
  };
  return (
    <div className="mt-3">
      <div
        className={`${SideBarItem} group !gap-1 ${active ? '!bg-selected !text-foreground font-medium' : ''}`}
        onClick={() => {
          navigate(`/notes?shelfId=${shelf.id}`);
          actions.closeOnMobile();
        }}
        onDoubleClick={() => showNotebookNameDialog({ title: t('rename'), defaultValue: shelf.name, onSave: (name) => notebooks.updateShelf({ id: shelf.id, name }) })}
      >
        <span className="flex w-4 shrink-0 justify-center" onClick={(e) => (e.stopPropagation(), toggle())}>
          <Icon icon={collapsed ? 'gravity-ui:caret-right' : 'gravity-ui:caret-down'} width="14" height="14" />
        </span>
        <Icon icon="mingcute:inbox-line" width="16" height="16" className="text-gold" />
        <span className="truncate font-medium">{shelf.name}</span>
        <span className="ml-auto text-[11px] text-subtle group-hover:hidden">{notebooks.shelfNoteCount(shelf.id) || ''}</span>
        <span className="ml-auto hidden items-center group-hover:flex">
          <span role="button" title={t('new-notebook')} className="rounded p-0.5 hover:bg-default-200" onClick={(e) => (e.stopPropagation(), onCreateNotebook(shelf.id))}>
            <Icon icon="mdi:plus" width="16" height="16" />
          </span>
          <Dropdown>
            <DropdownTrigger>
              <span role="button" aria-label="more" className="rounded p-0.5 hover:bg-default-200" onClick={(e) => e.stopPropagation()}>
                <Icon icon="ri:more-fill" width="16" height="16" />
              </span>
            </DropdownTrigger>
            <DropdownMenu aria-label="Drawer actions">
              <DropdownItem key="nb" startContent={<Icon icon="mdi:folder-plus-outline" width="18" />} onPress={() => onCreateNotebook(shelf.id)}>
                {t('new-notebook')}
              </DropdownItem>
              <DropdownItem
                key="rename"
                startContent={<Icon icon="ic:outline-drive-file-rename-outline" width="18" />}
                onPress={() => showNotebookNameDialog({ title: t('rename'), defaultValue: shelf.name, onSave: (name) => notebooks.updateShelf({ id: shelf.id, name }) })}
              >
                {t('rename')}
              </DropdownItem>
              <DropdownItem key="up" startContent={<Icon icon="icon-park-outline:up-one" width="18" />} onPress={() => notebooks.moveShelf(shelf.id, -1)}>
                {t('move-up')}
              </DropdownItem>
              <DropdownItem key="down" startContent={<Icon icon="icon-park-outline:down-one" width="18" />} onPress={() => notebooks.moveShelf(shelf.id, 1)}>
                {t('move-down')}
              </DropdownItem>
              <DropdownItem
                key="delete"
                className="text-danger"
                color="danger"
                startContent={<Icon icon="mingcute:delete-2-line" width="18" />}
                onPress={() =>
                  showTipsDialog({
                    title: t('confirm-to-delete'),
                    content: t('delete-drawer-confirm', { name: shelf.name }),
                    onConfirm: async () => {
                      await notebooks.removeShelf(shelf.id);
                      RootStore.Get(DialogStandaloneStore).close();
                      if (active) navigate('/notes', { replace: true });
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
      {!collapsed && (nodes.length ? <div className="pl-3"><NotebookTree nodes={nodes} actions={actions} /></div> : (
        <div className="pl-9 py-1 text-[12px] text-subtle cursor-pointer hover:text-foreground" onClick={() => onCreateNotebook(shelf.id)}>
          {t('drawer-empty')}
        </div>
      ))}
    </div>
  );
});

export const NotebookPanel = observer(() => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { theme } = useTheme();
  const isPc = useMediaQuery('(min-width: 768px)');
  const notebooks = RootStore.Get(NotebookStore);
  const blinko = RootStore.Get(BlinkoStore);
  const base = RootStore.Get(BaseStore);

  useEffect(() => {
    if (!notebooks.shelfList.value) notebooks.refreshShelves();
  }, []);

  // While a note card is dragged, track which notebook row is under the pointer.
  useEffect(() => {
    if (!notebooks.isDraggingNote) return;
    const onMove = (e: PointerEvent | TouchEvent) => {
      const p = 'touches' in e ? e.touches[0] : e;
      if (p) notebooks.dragHoverId = notebookIdAtPoint(p.clientX, p.clientY);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('touchmove', onMove);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('touchmove', onMove);
      notebooks.dragHoverId = null;
    };
  }, [notebooks.isDraggingNote]);

  const closeOnMobile = () => {
    if (!isPc) eventBus.emit('close-sidebar');
  };

  const createNotebook = (parentId: number | null) => {
    closeOnMobile();
    showNotebookNameDialog({
      title: t(parentId == null ? 'new-notebook' : 'new-sub-notebook'),
      onSave: (name) => notebooks.create(name, parentId),
    });
  };

  const renameNotebook = (id: number, current: string) => {
    closeOnMobile();
    showNotebookNameDialog({ title: t('rename'), defaultValue: current, onSave: (name) => notebooks.update({ id, name }) });
  };

  const deleteNotebook = (id: number, name: string) => {
    closeOnMobile();
    showTipsDialog({
      title: t('confirm-to-delete'),
      content: t('delete-notebook-confirm', { name }),
      onConfirm: async () => {
        await notebooks.remove(id);
        RootStore.Get(DialogStandaloneStore).close();
        if (blinko.noteListFilterConfig.notebookId === id) navigate('/notes', { replace: true });
      },
    });
  };

  const openNotebook = (id: number) => {
    // @ts-ignore same pattern as the tag panel
    base.currentRouter = blinko.allTagRouter;
    navigate('/notes?notebookId=' + id);
  };

  const moveToShelf = (id: number) => {
    closeOnMobile();
    showMoveToShelfDialog(id);
  };

  const createShelf = () => {
    closeOnMobile();
    showNotebookNameDialog({ title: t('new-drawer'), onSave: (name) => notebooks.createShelf(name) });
  };

  const actions: RowActions = { openNotebook, createNotebook, renameNotebook, deleteNotebook, moveToShelf, closeOnMobile, theme };
  const shelves = [...(notebooks.shelfList.value ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const loose = notebooks.treeOf(null);

  return (
    <>
      {shelves.map((sh) => (
        <ShelfSection key={sh.id} shelf={sh} actions={actions} onCreateNotebook={(shelfId) => {
          closeOnMobile();
          showNotebookNameDialog({ title: t('new-notebook'), onSave: (name) => notebooks.create(name, null, shelfId) });
        }} />
      ))}

      <div className="ml-2 mt-4 mb-1 flex items-center text-[11px] font-medium tracking-wide text-subtle group/nbhead">
        <span>{shelves.length ? t('other-notebooks') : t('notebooks')}</span>
        <Dropdown>
          <DropdownTrigger>
            <button aria-label={t('new-notebook')} title={t('new-notebook')} className="ml-auto mr-1 rounded p-0.5 opacity-60 hover:opacity-100 hover:bg-default-100">
              <Icon icon="mdi:plus" width="16" height="16" />
            </button>
          </DropdownTrigger>
          <DropdownMenu aria-label={t('new-notebook')}>
            <DropdownItem key="nb" startContent={<Icon icon="mdi:folder-plus-outline" width="18" />} onPress={() => createNotebook(null)}>
              {t('new-notebook')}
            </DropdownItem>
            <DropdownItem key="drawer" startContent={<Icon icon="mingcute:inbox-line" width="18" />} onPress={createShelf}>
              {t('new-drawer')}
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>

      {loose.length === 0 && shelves.length === 0 ? (
        <button className={`${SideBarItem} text-sm opacity-60 font-normal mb-2`} onClick={() => createNotebook(null)}>
          <Icon icon="mdi:folder-plus-outline" width="20" height="20" />
          <span>{t('new-notebook')}</span>
        </button>
      ) : (
        <NotebookTree nodes={loose} actions={actions} />
      )}
    </>
  );
});
