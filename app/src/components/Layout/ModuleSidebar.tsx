import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@/components/Common/Iconify/icons';
import { RootStore } from '@/store';
import { UserStore } from '@/store/user';
import { BaseStore } from '@/store/baseStore';
import { BlinkoStore } from '@/store/blinkoStore';
import { eventBus } from '@/lib/event';
import { NotebookPanel } from '../Notebook/NotebookPanel';
import { SmartNotebookPanel } from '../Notebook/SmartNotebooks';
import { openDailyNote } from '../Notes/Templates';
import { TagListPanel } from '../Common/TagListPanel';
import { AppModule } from './AppRail';
import { KIND_META, SPARK_KINDS } from '../Sparks/kinds';

const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

export const navRowClass = (active: boolean) =>
  `flex h-8 items-center gap-2 rounded-md px-2 text-[13px] cursor-pointer select-none transition-colors ${
    active ? 'bg-selected text-foreground font-medium' : 'text-muted2 hover:bg-hover2 hover:text-foreground'
  }`;

const NavRow = ({ icon, label, active, onClick, count }: { icon: string; label: string; active: boolean; onClick: () => void; count?: number }) => (
  <div className={navRowClass(active)} onClick={onClick}>
    <Icon icon={icon} width={16} height={16} className="shrink-0" />
    <span className="truncate">{label}</span>
    {count != null && <span className="ml-auto text-[11px] text-subtle">{count}</span>}
  </div>
);

export const SectionTitle = ({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) => (
  <div className="mt-4 mb-1 flex items-center px-2 text-[11px] font-medium tracking-wide text-subtle">
    <span>{children}</span>
    {action && <span className="ml-auto">{action}</span>}
  </div>
);

/** The second column: account header, search, and the module's own navigation. */
export const ModuleSidebar = observer(({ module }: { module: AppModule }) => {
  const { t } = useTranslation();
  const user = RootStore.Get(UserStore);
  const base = RootStore.Get(BaseStore);
  const blinko = RootStore.Get(BlinkoStore);
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();

  const onNotes = location.pathname === '/notes';
  const view = params.get('view') ?? 'all';
  const nb = params.get('notebookId');
  const path = params.get('path');
  const notesActive = (v: string) => onNotes && !nb && !params.get('shelfId') && !params.get('smartId') && view === v;
  const onSparks = location.pathname === '/sparks';
  const sparkKind = params.get('kind') ?? 'all';
  const sc = blinko.sparkCounts ?? {};

  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col bg-nav border-r border-line/60">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold text-[13px] font-bold text-[var(--x-rail)]">
          {t('app-short-name')}
        </div>
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[13px] font-semibold">{t('app-name')}</div>
          <div className="truncate text-[11px] text-subtle">{user.nickname || user.name}</div>
        </div>
        <button
          title={t('collapse-sidebar')}
          aria-label={t('collapse-sidebar')}
          className="ml-auto rounded-md p-1 text-subtle hover:bg-hover2 hover:text-foreground"
          onClick={() => base.toggleSidebar()}
        >
          <Icon icon="hugeicons:sidebar-left-01" width={16} height={16} />
        </button>
      </div>

      <div className="px-3 pb-1">
        <button
          onClick={() => eventBus.emit('open-global-search')}
          className="flex h-8 w-full items-center gap-2 rounded-md border border-line bg-surface/60 px-2 text-[13px] text-subtle hover:border-gold/50"
        >
          <Icon icon="mingcute:search-line" width={14} />
          <span>{t('search').replace('...', '')}</span>
          <kbd className="ml-auto rounded border border-line px-1 text-[10px]">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-4 hide-scrollbar">
        {module === 'notes' && (
          <>
            <div className="mt-2 flex flex-col gap-0.5">
              <NavRow icon="mingcute:sun-line" label={t('daily-today')} active={false} onClick={() => openDailyNote((id) => navigate(`/notes?id=${id}`))} />
              <NavRow icon="hugeicons:note-01" label={t('all-notes')} active={notesActive('all')} onClick={() => navigate('/notes')} />
              <NavRow icon="mingcute:star-line" label={t('favorites')} active={notesActive('starred')} onClick={() => navigate('/notes?view=starred')} />
              <NavRow icon="hugeicons:clock-01" label={t('recent')} active={notesActive('recent')} onClick={() => navigate('/notes?view=recent')} />
              <NavRow icon="mingcute:alarm-2-line" label={t('reminders')} active={notesActive('reminders')} onClick={() => navigate('/notes?view=reminders')} />
              <NavRow icon="hugeicons:pin" label={t('top')} active={notesActive('pinned')} onClick={() => navigate('/notes?view=pinned')} />
              <NavRow icon="hugeicons:inbox" label={t('unfiled')} active={notesActive('unfiled')} onClick={() => navigate('/notes?view=unfiled')} />
              <NavRow icon="solar:box-broken" label={t('archived')} active={location.pathname === '/' && path === 'archived'} onClick={() => navigate('/?path=archived')} />
              <NavRow icon="hugeicons:delete-02" label={t('trash')} active={location.pathname === '/' && path === 'trash'} onClick={() => navigate('/?path=trash')} />
            </div>
            <div className="xishi-tree mt-2">
              <NotebookPanel />
            </div>
            <div className="xishi-tree">
              <SmartNotebookPanel />
            </div>
            {!!blinko.tagList.value?.listTags?.length && (
              <div className="xishi-tree">
                <TagListPanel />
              </div>
            )}
          </>
        )}

        {module === 'sparks' && (
          <>
            <div className="mt-2 flex flex-col gap-0.5">
              <NavRow icon="hugeicons:inbox" label={t('spark-inbox')} count={sc.all} active={onSparks && sparkKind === 'all'} onClick={() => navigate('/sparks')} />
              <NavRow icon="mingcute:time-line" label={t('spark-kind-pending')} count={sc.pending || undefined} active={onSparks && sparkKind === 'pending'} onClick={() => navigate('/sparks?kind=pending')} />
            </div>
            <SectionTitle>{t('spark-kinds')}</SectionTitle>
            <div className="flex flex-col gap-0.5">
              {SPARK_KINDS.map((k) => (
                <NavRow key={k} icon={KIND_META[k].icon} label={t(`spark-kind-${k}`)} count={sc[k] || undefined} active={onSparks && sparkKind === k} onClick={() => navigate(`/sparks?kind=${k}`)} />
              ))}
            </div>
            <SectionTitle>{t('more')}</SectionTitle>
            <div className="flex flex-col gap-0.5">
              <NavRow icon="mingcute:check-circle-line" label={t('spark-settled')} count={sc.settled || undefined} active={onSparks && sparkKind === 'settled'} onClick={() => navigate('/sparks?kind=settled')} />
              <NavRow icon="mingcute:layout-grid-line" label={t('spark-timeline')} active={location.pathname === '/' && !path} onClick={() => navigate('/')} />
              <NavRow icon="tabler:bulb" label={t('daily-review')} active={location.pathname === '/review'} onClick={() => navigate('/review')} />
              <NavRow icon="solar:box-broken" label={t('archived')} active={path === 'archived'} onClick={() => navigate('/?path=archived')} />
            </div>
          </>
        )}
      </div>
    </aside>
  );
});

/** Modules that show the second column. Others use the full width. */
export const hasModuleSidebar = (m: AppModule) => m === 'notes' || m === 'sparks';
