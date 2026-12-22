import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import dayjs from 'dayjs';
import { Modal, ModalContent, Spinner } from '@heroui/react';
import { api } from '@/lib/trpc';
import { eventBus } from '@/lib/event';
import { RootStore } from '@/store';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { openDailyNote } from '@/components/Notes/Templates';
import { Icon } from '@/components/Common/Iconify/icons';
import { highlightRanges } from '@shared/lib/searchText';
import { noteListOutline } from '@shared/lib/noteOutline';

type Result = Awaited<ReturnType<typeof api.search.all.query>>;
type Hit = Result['hits'][number];
type Kind = Hit['kind'];
type QuickAction = { id: string; icon: string; label: string; hint?: string; run: () => void | Promise<void> };

const KIND_META: Record<Kind, { icon: string; label: string }> = {
  note: { icon: 'hugeicons:note-edit', label: 'search-kind-note' },
  spark: { icon: 'hugeicons:bulb', label: 'search-kind-spark' },
  task: { icon: 'hugeicons:task-done-02', label: 'search-kind-task' },
  project: { icon: 'hugeicons:folder-library', label: 'search-kind-project' },
  file: { icon: 'hugeicons:attachment-01', label: 'search-kind-file' },
  notebook: { icon: 'mingcute:folder-line', label: 'search-kind-notebook' },
};
const FILTERS: (Kind | 'all')[] = ['all', 'note', 'spark', 'task', 'project', 'file', 'notebook'];

const Mark = ({ text, terms }: { text: string; terms: string[] }) => {
  const ranges = highlightRanges(text, terms);
  if (!ranges.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let at = 0;
  ranges.forEach(([s, e], i) => {
    if (s > at) parts.push(text.slice(at, s));
    parts.push(
      <mark key={i} className="rounded-sm bg-gold/30 px-0.5 text-foreground">
        {text.slice(s, e)}
      </mark>,
    );
    at = e;
  });
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
};

/** ⌘K / Ctrl+K: search across everything, run quick actions, or switch to AI semantic search. */
export const SearchPalette = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [semantic, setSemantic] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(0);
  const seq = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const actions = useMemo<QuickAction[]>(
    () => [
      {
        id: 'new-note',
        icon: 'mingcute:add-line',
        label: t('cmd-new-note'),
        run: async () => {
          navigate('/notes');
          await RootStore.Get(NoteWorkspaceStore).createNote();
        },
      },
      {
        id: 'daily-note',
        icon: 'mingcute:calendar-line',
        label: t('cmd-daily-note'),
        run: async () => {
          await openDailyNote((id) => navigate(`/notes?id=${id}`));
        },
      },
      { id: 'sparks', icon: 'hugeicons:bulb', label: t('cmd-open-sparks'), run: () => navigate('/sparks') },
      { id: 'tasks', icon: 'hugeicons:task-done-02', label: t('cmd-open-tasks'), run: () => navigate('/tasks') },
      { id: 'ai', icon: 'hugeicons:ai-beautify', label: t('cmd-open-ai'), run: () => navigate('/ai') },
      { id: 'resources', icon: 'hugeicons:attachment-01', label: t('attachment-center'), run: () => navigate('/resources') },
      {
        id: 'toggle-theme',
        icon: theme === 'dark' ? 'mingcute:sun-line' : 'mingcute:moon-line',
        label: t(theme === 'dark' ? 'cmd-theme-light' : 'cmd-theme-dark'),
        run: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
      },
      { id: 'settings', icon: 'mingcute:settings-3-line', label: t('cmd-open-settings'), run: () => navigate('/settings') },
    ],
    [t, navigate, theme, setTheme],
  );

  const isActionMode = q.trim().startsWith('>');
  const visibleActions = useMemo(() => {
    const raw = q.trim();
    if (!raw) return actions;
    if (!raw.startsWith('>')) return [];
    const needle = raw.slice(1).trim().toLowerCase();
    return needle ? actions.filter((a) => a.label.toLowerCase().includes(needle)) : actions;
  }, [q, actions]);

  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    eventBus.on('open-global-search', show);
    window.addEventListener('keydown', onKey);
    return () => {
      eventBus.off('open-global-search', show);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    if (!query || isActionMode) {
      setRes(null);
      setLoading(false);
      setSel(0);
      return;
    }
    const my = ++seq.current;
    setLoading(true);
    const timer = setTimeout(() => {
      if (semantic) {
        api.notes.list
          .mutate({ searchText: query, isUseAiQuery: true, page: 1, size: 20 })
          .then((notes: any[]) => {
            if (my !== seq.current) return;
            const hits: Hit[] = (notes ?? []).map((n: any) => {
              const o = noteListOutline(n.title ?? '', n.content ?? '');
              return {
                kind: n.type === 0 ? 'spark' : 'note',
                id: n.id,
                title: o.title,
                snippet: o.snippet,
                meta: '',
                noteId: n.id,
                updatedAt: n.updatedAt ? new Date(n.updatedAt) : null,
              };
            });
            setRes({ terms: [], hits, counts: hits.length ? { note: hits.length } : {} });
            setSel(0);
          })
          .catch(() => my === seq.current && setRes(null))
          .finally(() => my === seq.current && setLoading(false));
      } else {
        api.search.all
          .query({ q: query, kinds: kind === 'all' ? undefined : [kind], limit: 30 })
          .then((r) => my === seq.current && (setRes(r), setSel(0)))
          .catch(() => my === seq.current && setRes(null))
          .finally(() => my === seq.current && setLoading(false));
      }
    }, semantic ? 350 : 180);
    return () => clearTimeout(timer);
  }, [q, kind, semantic, isActionMode, open]);

  const hits = res?.hits ?? [];
  const total = useMemo(() => Object.values(res?.counts ?? {}).reduce((a, b) => a + b, 0), [res]);
  const showingActions = !q.trim() || isActionMode;
  const itemCount = showingActions ? visibleActions.length : hits.length;

  const go = (h: Hit) => {
    setOpen(false);
    if (h.kind === 'note' || h.kind === 'spark') navigate(h.kind === 'note' ? `/notes?id=${h.id}` : `/sparks?id=${h.id}`);
    else if (h.kind === 'task') navigate(`/tasks?id=${h.id}`);
    else if (h.kind === 'project') navigate(`/projects?id=${h.id}`);
    else if (h.kind === 'notebook') navigate(`/notes?notebookId=${h.id}`);
    else if (h.kind === 'file') navigate(h.noteId ? `/notes?id=${h.noteId}` : `/resources?q=${encodeURIComponent(h.title)}`);
  };

  const runAction = (a: QuickAction) => {
    setOpen(false);
    setQ('');
    void a.run();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((s) => Math.min(Math.max(0, itemCount - 1), s + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((s) => Math.max(0, s - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (showingActions && visibleActions[sel]) runAction(visibleActions[sel]!);
      else if (!showingActions && hits[sel]) go(hits[sel]!);
    } else if (e.key === 'Tab' && !showingActions) {
      e.preventDefault();
      if (semantic) {
        setSemantic(false);
        return;
      }
      const i = FILTERS.indexOf(kind);
      setKind(FILTERS[(i + (e.shiftKey ? FILTERS.length - 1 : 1)) % FILTERS.length]!);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <Modal isOpen={open} onOpenChange={setOpen} size="2xl" placement="top" hideCloseButton backdrop="blur" classNames={{ base: 'mt-[10vh] bg-surface border border-line' }}>
      <ModalContent>
        <div className="flex flex-col" onKeyDown={onKeyDown}>
          <div className="flex items-center gap-2 border-b border-line px-4">
            <Icon icon={semantic ? 'mingcute:sparkles-line' : 'mingcute:search-line'} width={18} className={semantic ? 'text-gold' : 'text-subtle'} />
            <input
              ref={inputRef}
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t(semantic ? 'search-semantic-placeholder' : 'search-placeholder')}
              className="h-12 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-subtle"
            />
            {loading && <Spinner size="sm" />}
            <kbd className="rounded bg-hover2 px-1.5 py-0.5 text-[11px] text-subtle">Esc</kbd>
          </div>
          <div className="flex gap-1 overflow-x-auto border-b border-line px-3 py-2 hide-scrollbar">
            <button
              tabIndex={-1}
              onClick={() => (setSemantic((s) => !s), inputRef.current?.focus())}
              className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors ${semantic ? 'bg-gold/20 font-medium text-gold' : 'text-muted2 hover:bg-hover2'}`}
            >
              <Icon icon="mingcute:sparkles-line" width={13} />
              {t('search-semantic')}
            </button>
            <div className="mx-1 w-px self-stretch bg-divider2" />
            {!semantic &&
              FILTERS.map((f) => (
                <button
                  key={f}
                  tabIndex={-1}
                  onClick={() => (setKind(f), inputRef.current?.focus())}
                  className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] transition-colors ${kind === f ? 'bg-selected font-medium text-foreground' : 'text-muted2 hover:bg-hover2'}`}
                >
                  {f !== 'all' && <Icon icon={KIND_META[f].icon} width={13} />}
                  {t(f === 'all' ? 'all' : KIND_META[f].label)}
                  {res && kind === 'all' && f !== 'all' && res.counts[f] ? <span className="text-subtle">{res.counts[f]}</span> : null}
                  {res && kind === 'all' && f === 'all' && total ? <span className="text-subtle">{total}</span> : null}
                </button>
              ))}
          </div>
          <div ref={listRef} className="max-h-[56vh] min-h-[120px] overflow-y-auto p-2">
            {showingActions ? (
              visibleActions.length ? (
                <div>
                  <div className="px-3 pb-1 pt-1 text-[11px] font-medium text-subtle">{t('cmd-quick-actions')}</div>
                  {visibleActions.map((a, i) => (
                    <div
                      key={a.id}
                      data-i={i}
                      onMouseMove={() => setSel(i)}
                      onClick={() => runAction(a)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-[14px] ${i === sel ? 'bg-selected' : ''}`}
                    >
                      <Icon icon={a.icon} width={16} className="shrink-0 text-subtle" />
                      <span className="truncate">{a.label}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-3 py-8 text-center text-[13px] text-subtle">{t('no-results')}</div>
              )
            ) : res && !hits.length && !loading ? (
              <div className="px-3 py-8 text-center text-[13px] text-subtle">{t('no-results')}</div>
            ) : (
              hits.map((h, i) => (
                <div
                  key={`${h.kind}-${h.id}`}
                  data-i={i}
                  onMouseMove={() => setSel(i)}
                  onClick={() => go(h)}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 ${i === sel ? 'bg-selected' : ''}`}
                >
                  <Icon icon={KIND_META[h.kind].icon} width={16} className="mt-0.5 shrink-0 text-subtle" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-medium">
                      <Mark text={h.title || t('untitled')} terms={res?.terms ?? []} />
                    </div>
                    {h.snippet && (
                      <div className="line-clamp-1 text-[12px] text-muted2">
                        <Mark text={h.snippet} terms={res?.terms ?? []} />
                      </div>
                    )}
                  </div>
                  <div className="shrink-0 text-right text-[11px] text-subtle">
                    <div>{t(KIND_META[h.kind].label)}</div>
                    {h.kind === 'note' && h.meta ? <div className="max-w-[120px] truncate">{h.meta}</div> : h.updatedAt ? <div>{dayjs(h.updatedAt).format('MM-DD')}</div> : null}
                  </div>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center gap-3 border-t border-line px-4 py-2 text-[11px] text-subtle">
            <span>↑↓ {t('search-key-move')}</span>
            <span>↵ {t('search-key-open')}</span>
            <span>Tab {t('search-key-filter')}</span>
            <span className="ml-auto">{t('cmd-prefix-hint')}</span>
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
};
