import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { Button, Input, Spinner, Tooltip } from '@heroui/react';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { BlinkoStore } from '@/store/blinkoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { eventBus } from '@/lib/event';
import { MarkdownRender } from '@/components/Common/MarkdownRender';
import { SparkCapture } from '@/components/Sparks/SparkCapture';
import { SparkDetail, SparkItem } from '@/components/Sparks/SparkDetail';
import { KindPicker, SPARK_KINDS, SparkKind, kindLabelKey } from '@/components/Sparks/kinds';
import { sparkPlainText } from '@shared/lib/sparks';

type Filter = 'all' | 'pending' | 'settled' | SparkKind;
const PAGE = 40;

export const sparkFilterTitle = (f: Filter) => (f === 'all' ? 'spark-inbox' : f === 'settled' ? 'spark-settled' : kindLabelKey(f === 'pending' ? '' : f));

function when(d: string | Date) {
  const t = dayjs(d);
  if (t.isSame(dayjs(), 'day')) return t.format('HH:mm');
  return t.format(t.year() === dayjs().year() ? 'MM-DD HH:mm' : 'YYYY-MM-DD');
}

const SparkCard = ({
  s,
  active,
  selecting,
  checked,
  onOpen,
  onKind,
}: {
  s: SparkItem;
  active: boolean;
  selecting: boolean;
  checked: boolean;
  onOpen: () => void;
  onKind: (k: SparkKind) => void;
}) => {
  const { t } = useTranslation();
  return (
    <div
      onClick={onOpen}
      className={`group relative cursor-pointer rounded-xl border px-4 py-3 transition-colors ${
        active ? 'border-gold/60 bg-selected' : checked ? 'border-gold/40 bg-hover2' : 'border-line bg-surface hover:border-gold/30'
      }`}
    >
      <div className="mb-1.5 flex items-center gap-2">
        {selecting && (
          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${checked ? 'border-gold bg-gold text-[var(--x-rail)]' : 'border-line'}`}>
            {checked && <Icon icon="mingcute:check-line" width={12} />}
          </span>
        )}
        <KindPicker kind={s.kind} onChange={onKind} />
        {s.isTop && <Icon icon="solar:pin-bold" width={12} className="text-gold" />}
        <span className="ml-auto text-[11px] text-subtle">{when(s.createdAt)}</span>
      </div>
      <div className="xishi-spark-body max-h-[220px] overflow-hidden text-[14px] [&_p]:my-0">
        <MarkdownRender content={s.content} />
      </div>
      {(s.linkCount > 0 || s.settledNoteId) && (
        <div className="mt-2 flex items-center gap-3 text-[11px] text-subtle">
          {s.linkCount > 0 && (
            <span className="flex items-center gap-0.5">
              <Icon icon="mingcute:link-line" width={12} />
              {t('spark-link-count', { count: s.linkCount })}
            </span>
          )}
          {s.settledNoteId && (
            <span className="flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
              <Icon icon="mingcute:check-circle-line" width={12} />
              {t('spark-settled')}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

const SparksPage = observer(() => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = (params.get('kind') as Filter) || 'all';
  const openId = Number(params.get('id')) || null;
  const toast = RootStore.Get(ToastPlugin);

  const [items, setItems] = useState<SparkItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<number[]>([]);
  const [opened, setOpened] = useState<SparkItem | null>(null);
  const [sorting, setSorting] = useState(false);
  const timer = useRef<any>();

  const setParam = (k: string, v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const load = async (reset = true) => {
    const p = reset ? 1 : page + 1;
    const r: any = await api.sparks.list.query({ kind: filter, search: query, page: p, size: PAGE });
    setItems((cur) => (reset ? r.items : [...(cur ?? []), ...r.items]));
    setTotal(r.total);
    setPage(p);
    RootStore.Get(BlinkoStore).setSparkCounts(r.counts);
  };

  useEffect(() => {
    setItems(null);
    setSelecting(false);
    setChecked([]);
    load(true).catch((e) => toast.error(e?.message ?? String(e)));
  }, [filter, query]);

  // the open spark: from the list, or fetched on its own (a link from elsewhere)
  useEffect(() => {
    if (!openId) return setOpened(null);
    const inList = items?.find((s) => s.id === openId);
    if (inList) return setOpened(inList);
    if (opened?.id === openId) return;
    api.notes.detail
      .mutate({ id: openId })
      .then((n: any) =>
        n && n.type === 0
          ? setOpened({ id: n.id, content: n.content, kind: n.sparkKind ?? '', settledNoteId: n.settledNoteId ?? null, isTop: n.isTop, createdAt: n.createdAt, updatedAt: n.updatedAt, tags: [], linkCount: 0 })
          : navigate(`/notes?id=${openId}`),
      )
      .catch(() => setParam('id', null));
  }, [openId, items]);

  // sidebar counts, refreshed quietly after anything that moves a spark between kinds
  const refreshCounts = () => api.sparks.list.query({ kind: 'all', size: 1 }).then((r: any) => RootStore.Get(BlinkoStore).setSparkCounts(r.counts));

  const patch = (p: Partial<SparkItem> & { id: number }) => {
    setItems((cur) => cur?.map((s) => (s.id === p.id ? { ...s, ...p } : s)) ?? cur);
    setOpened((o) => (o && o.id === p.id ? { ...o, ...p } : o));
    if (p.kind !== undefined || p.settledNoteId !== undefined) refreshCounts();
  };

  const capture = async (content: string, kind?: SparkKind) => {
    try {
      const s: any = await api.sparks.capture.mutate({ content, kind });
      if (filter === 'all' || filter === s.kind || (filter === 'pending' && !s.kind)) {
        setItems((cur) => [s, ...(cur ?? [])]);
        setTotal((n) => n + 1);
      }
      refreshCounts();
      if (s.suggested > 0) toast.success(t('spark-saved-related', { count: s.suggested }));
      else toast.success(t('spark-saved'));
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
      return false;
    }
  };

  const changeKind = async (s: SparkItem, kind: SparkKind) => {
    patch({ id: s.id, kind });
    await api.sparks.update.mutate({ id: s.id, kind });
  };

  const removeFromList = (ids: number[]) => {
    setItems((cur) => cur?.filter((s) => !ids.includes(s.id)) ?? cur);
    setTotal((n) => Math.max(0, n - ids.length));
    if (openId && ids.includes(openId)) setParam('id', null);
    setChecked([]);
    setSelecting(false);
    refreshCounts();
  };

  const settle = async (ids: number[]) => {
    try {
      const { noteId } = await api.sparks.settle.mutate({ ids });
      if (filter !== 'settled') removeFromList(ids);
      toast.success(t('spark-settled-done', { count: ids.length }));
      navigate(`/notes?id=${noteId}`);
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    }
  };

  const trash = async (ids: number[]) => {
    await api.notes.trashMany.mutate({ ids });
    removeFromList(ids);
    toast.success(t('spark-trashed', { count: ids.length }));
  };

  const toTask = async (s: SparkItem) => {
    const title = sparkPlainText(s.content).slice(0, 200) || t('untitled');
    try {
      await api.todos.create.mutate({ title, noteId: s.id });
      if (!s.kind || s.kind !== 'action') changeKind(s, 'action');
      toast.success(t('spark-task-created'));
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    }
  };

  const sortAll = async () => {
    setSorting(true);
    try {
      const r = await api.sparks.classify.mutate({});
      toast.success(r.count ? t(r.byAi ? 'spark-sorted-ai' : 'spark-sorted-rules', { count: r.count }) : t('spark-sorted-none'));
      await load(true);
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setSorting(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full">
      <section className={`flex min-w-0 flex-1 flex-col min-h-0 bg-list ${opened ? 'hidden md:flex' : 'flex'}`}>
        <div className="flex h-[52px] md:h-auto shrink-0 items-center gap-2 border-b border-line bg-background/90 backdrop-blur-xl px-4 md:px-5 md:py-3">
          <div className="flex items-baseline gap-2 leading-tight">
            <div className="text-[17px] md:text-[15px] font-semibold tracking-tight">{t(sparkFilterTitle(filter))}</div>
            <div className="text-[12px] md:text-[11px] text-subtle">{t('spark-count', { count: total })}</div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {/* Mobile: clean single search icon */}
            <button
              type="button"
              onClick={() => eventBus.emit('open-global-search')}
              aria-label={t('search')}
              className="flex md:hidden h-8 w-8 items-center justify-center rounded-lg text-foreground/80 active:bg-hover"
            >
              <Icon icon="lets_icons:search" width={18} />
            </button>

            {/* Desktop: full inline search + multi-select */}
            <Input
              size="sm"
              placeholder={t('search-in-list')}
              value={search}
              onValueChange={(v) => {
                setSearch(v);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setQuery(v.trim()), 300);
              }}
              isClearable
              onClear={() => (setSearch(''), setQuery(''))}
              className="hidden md:flex w-[180px]"
              classNames={{ inputWrapper: 'h-8 min-h-8 bg-surface border border-line shadow-none data-[hover=true]:bg-surface group-data-[focus=true]:border-gold/60' }}
              startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />}
            />
            {filter === 'pending' && (
              <Button size="sm" variant="flat" isLoading={sorting} onPress={sortAll} startContent={!sorting && <Icon icon="mingcute:sparkles-line" width={15} />}>
                {t('spark-sort-all')}
              </Button>
            )}
            <Tooltip content={t('multi-select')}>
              <Button isIconOnly size="sm" variant="light" className="hidden md:flex" onPress={() => (setSelecting(!selecting), setChecked([]))} aria-label={t('multi-select')}>
                <Icon icon="mingcute:checkbox-line" width={17} className={selecting ? 'text-gold' : 'text-muted2'} />
              </Button>
            </Tooltip>
          </div>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (items && items.length < total && el.scrollHeight - el.scrollTop - el.clientHeight < 300) load(false);
          }}
        >
          <div className="mx-auto flex max-w-[720px] flex-col gap-3 px-4 py-3 md:px-6 md:py-4 pb-6">
            <div className="flex gap-1.5 overflow-x-auto hide-scrollbar md:hidden pb-0.5">
              {(['all', 'pending', ...SPARK_KINDS, 'settled'] as Filter[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setParam('kind', f === 'all' ? null : f)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[12px] transition-colors ${
                    filter === f
                      ? 'bg-primary text-primary-foreground font-medium'
                      : 'bg-surface border border-line text-muted2'
                  }`}
                >
                  {t(sparkFilterTitle(f))}
                </button>
              ))}
            </div>
            {filter !== 'settled' && <SparkCapture onSave={capture} />}
            {items === null ? (
              <div className="flex justify-center py-10">
                <Spinner size="sm" />
              </div>
            ) : items.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-subtle">
                <Icon icon="hugeicons:bulb" width={28} className="mx-auto mb-2 opacity-60" />
                {query ? t('no-results') : filter === 'all' ? t('spark-empty') : t('spark-empty-filter')}
              </div>
            ) : (
              items.map((s) => (
                <SparkCard
                  key={s.id}
                  s={s}
                  active={s.id === openId}
                  selecting={selecting}
                  checked={checked.includes(s.id)}
                  onOpen={() => (selecting ? setChecked((c) => (c.includes(s.id) ? c.filter((x) => x !== s.id) : [...c, s.id])) : setParam('id', String(s.id)))}
                  onKind={(k) => changeKind(s, k)}
                />
              ))
            )}
          </div>
        </div>

        {selecting && (
          <div className="flex items-center gap-2 border-t border-line bg-surface px-4 py-2 text-[12px]">
            <span className="whitespace-nowrap text-muted2">{t('selected-count', { count: checked.length })}</span>
            <div className="ml-auto flex items-center gap-1">
              <Button size="sm" variant="flat" isDisabled={!checked.length} onPress={() => settle(checked)} startContent={<Icon icon="hugeicons:note-edit" width={15} />}>
                {checked.length > 1 ? t('spark-merge-settle') : t('spark-settle')}
              </Button>
              <Button size="sm" variant="light" className="text-danger" isDisabled={!checked.length} onPress={() => trash(checked)} startContent={<Icon icon="hugeicons:delete-02" width={15} />}>
                {t('move-to-trash')}
              </Button>
              <Button size="sm" variant="light" onPress={() => (setSelecting(false), setChecked([]))}>
                {t('done')}
              </Button>
            </div>
          </div>
        )}
      </section>

      {opened && (
        <div className="flex w-full md:w-[380px] shrink-0 border-l border-line">
          <SparkDetail
            spark={opened}
            onChanged={patch}
            onOpenSpark={(id) => setParam('id', String(id))}
            onClose={() => setParam('id', null)}
            onSettle={settle}
            onToTask={toTask}
            onTrash={trash}
            onLinkDelta={(ids, d) => {
              const bump = (s: SparkItem) => (ids.includes(s.id) ? { ...s, linkCount: Math.max(0, s.linkCount + d) } : s);
              setItems((cur) => cur?.map(bump) ?? cur);
              setOpened((o) => (o ? bump(o) : o));
            }}
          />
        </div>
      )}
    </div>
  );
});

export default SparksPage;
