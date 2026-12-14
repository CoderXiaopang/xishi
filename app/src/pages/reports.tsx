import { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Input, Spinner, Tooltip } from '@heroui/react';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { BlinkoStore } from '@/store/blinkoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { MarkdownRender } from '@/components/Common/MarkdownRender';
import { WeeklyReportButton } from '@/components/Todo/WeeklyReport';
import { lineDiff, diffStats, DiffLine } from '@shared/lib/lineDiff';

type Report = Awaited<ReturnType<typeof api.weeklyReport.list.query>>[number];
type Period = Report['period'];
type Filter = 'all' | Period;

const PERIOD_LABEL: Record<Period, string> = { week: 'report-kind-week', month: 'report-kind-month', custom: 'report-kind-custom' };
const PERIOD_ICON: Record<Period, string> = { week: 'solar:calendar-linear', month: 'solar:calendar-minimalistic-linear', custom: 'solar:calendar-search-linear' };

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
const uiLang = (): 'zh' | 'en' => (i18n.language?.startsWith('zh') ? 'zh' : 'en');
const fmtTime = (d: Date | string) => dayjs(d).format('YYYY-MM-DD HH:mm');

/** Strip the hidden marker so it never shows up in a view or a diff. */
const visible = (md: string) => md.replace(/\n*<!--\s*xishi:weekly-report[^>]*-->\s*$/m, '').trimEnd();

/** Blank lines and trailing spaces are layout, not content: leave them out of a comparison. */
const forDiff = (md: string) => md.split('\n').map((l) => l.trimEnd()).filter(Boolean).join('\n');

const contentCache = new Map<number, string>();
async function loadContent(id: number): Promise<string> {
  if (contentCache.has(id)) return contentCache.get(id)!;
  const note: any = await api.notes.detail.mutate({ id });
  const c = visible(note?.content ?? '');
  contentCache.set(id, c);
  return c;
}

const DiffView = ({ lines }: { lines: DiffLine[] }) => (
  <div className="font-mono text-[13px] leading-[22px] rounded-lg border border-line overflow-hidden">
    {lines.map((l, i) => (
      <div
        key={i}
        className={`flex gap-2 px-3 whitespace-pre-wrap break-all ${/^#{1,6}\s/.test(l.text) && i > 0 ? 'mt-3' : ''} ${
          l.op === 'add' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : l.op === 'del' ? 'bg-red-500/10 text-red-700 dark:text-red-300 line-through decoration-red-400/50' : 'text-muted2'
        }`}
      >
        <span className="w-3 shrink-0 select-none opacity-70">{l.op === 'add' ? '+' : l.op === 'del' ? '−' : ''}</span>
        <span className="min-w-0 flex-1">{l.text || ' '}</span>
      </div>
    ))}
  </div>
);

const ReportsPage = observer(() => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [content, setContent] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<number | null>(null);
  const [diff, setDiff] = useState<DiffLine[] | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const ticker = RootStore.Get(BlinkoStore).updateTicker;

  const selectedId = Number(params.get('id')) || null;
  const select = (id: number | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set('id', String(id));
    else next.delete('id');
    setParams(next, { replace: true });
  };

  const reload = async () => {
    try {
      setReports(await api.weeklyReport.list.query());
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      setReports([]);
    }
  };
  useEffect(() => {
    reload();
  }, [ticker]);

  const selected = reports?.find((r) => r.id === selectedId) ?? null;

  // pick the newest report when nothing (valid) is selected, on desktop only
  useEffect(() => {
    if (reports && reports.length && !selected && window.innerWidth >= 768) select(reports[0]!.id);
  }, [reports, selectedId]);

  useEffect(() => {
    setContent(null);
    setCompareId(null);
    if (selectedId) loadContent(selectedId).then(setContent).catch(() => setContent(''));
  }, [selectedId]);

  useEffect(() => {
    setDiff(null);
    if (!compareId || !selectedId) return;
    Promise.all([loadContent(compareId), loadContent(selectedId)]).then(([a, b]) => setDiff(lineDiff(forDiff(a), forDiff(b))));
  }, [compareId, selectedId]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (reports ?? []).filter((r) => (filter === 'all' || r.period === filter) && (!q || r.title.toLowerCase().includes(q) || r.label.includes(q)));
  }, [reports, filter, search]);

  // group versions of the same period together, newest period first
  const groups = useMemo(() => {
    const m = new Map<string, Report[]>();
    for (const r of shown) m.set(r.key, [...(m.get(r.key) ?? []), r]);
    return [...m.values()];
  }, [shown]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, week: 0, month: 0, custom: 0 };
    for (const r of reports ?? []) (c.all++, c[r.period]++);
    return c;
  }, [reports]);

  // what the open report can be compared with: its other versions, and the period before it
  const compareTargets = useMemo(() => {
    if (!selected || !reports) return { versions: [] as Report[], previous: null as Report | null };
    const versions = reports.filter((r) => r.key === selected.key && r.id !== selected.id);
    const previous = reports.find((r) => r.period === selected.period && new Date(r.from) < new Date(selected.from)) ?? null;
    return { versions, previous };
  }, [selected, reports]);

  const versionNo = (r: Report) => {
    const all = (reports ?? []).filter((x) => x.key === r.key).sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
    return { n: all.findIndex((x) => x.id === r.id) + 1, of: all.length };
  };

  const regenerate = async () => {
    if (!selected) return;
    setRegenerating(true);
    const toast = RootStore.Get(ToastPlugin);
    const tid = toast.loading(t('weekly-report-generating'));
    try {
      const res = await api.weeklyReport.generate.mutate({ period: selected.period, key: selected.key, lang: uiLang(), tz: browserTz() });
      if (res.empty || !res.noteId) toast.error(t('weekly-report-empty', { label: res.label }));
      else {
        const old = selected.id;
        await reload();
        select(res.noteId);
        setTimeout(() => setCompareId(old), 0);
        toast.success(t('report-regenerated'));
      }
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      toast.dismiss(tid);
      setRegenerating(false);
    }
  };

  const stats = diff ? diffStats(diff) : null;

  // flat list: HeroUI menus do not take conditional children
  const compareMenu = [
    ...compareTargets.versions.map((r) => (
      <DropdownItem key={r.id} description={fmtTime(r.createdAt)} startContent={<Icon icon="mingcute:history-line" width={14} />}>
        {t('report-compare-with-version', { n: versionNo(r).n })}
      </DropdownItem>
    )),
    ...(compareTargets.previous
      ? [
          <DropdownItem key={compareTargets.previous.id} description={compareTargets.previous.label} startContent={<Icon icon="mingcute:arrow-left-line" width={14} />}>
            {t('report-compare-previous')}
          </DropdownItem>,
        ]
      : []),
    ...(compareId ? [<DropdownItem key="off" startContent={<Icon icon="mingcute:close-line" width={14} />}>{t('report-compare-off')}</DropdownItem>] : []),
  ];
  if (!compareMenu.length) compareMenu.push(<DropdownItem key="nothing" isReadOnly className="text-subtle">{t('report-compare-none')}</DropdownItem>);
  const compared = compareId ? reports?.find((r) => r.id === compareId) : null;

  const listPane = (
    <section className={`flex w-full md:w-[320px] shrink-0 flex-col min-h-0 border-r border-line bg-list ${selected ? 'hidden md:flex' : 'flex'}`}>
      <div className="flex flex-col gap-2 border-b border-line px-4 pt-3 pb-3">
        <div className="flex items-center gap-2 min-h-8">
          <div className="min-w-0 leading-tight">
            <div className="text-[15px] font-semibold">{t('report-library')}</div>
            <div className="text-[11px] text-subtle">{t('report-count', { count: counts.all })}</div>
          </div>
          <div className="ml-auto">
            <WeeklyReportButton label={t('report-new')} onDone={async (id) => (await reload(), select(id))} />
          </div>
        </div>
        <div className="flex gap-1">
          {(['all', 'week', 'month', 'custom'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-2 py-1 text-[12px] transition-colors ${filter === f ? 'bg-selected text-foreground font-medium' : 'text-muted2 hover:bg-hover2'}`}
            >
              {f === 'all' ? t('all') : t(PERIOD_LABEL[f])}
              <span className="ml-1 text-subtle">{counts[f]}</span>
            </button>
          ))}
        </div>
        <Input
          size="sm"
          placeholder={t('search-in-list')}
          value={search}
          onValueChange={setSearch}
          isClearable
          onClear={() => setSearch('')}
          classNames={{ inputWrapper: 'h-8 min-h-8 bg-surface border border-line shadow-none data-[hover=true]:bg-surface group-data-[focus=true]:border-gold/60' }}
          startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />}
        />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto pb-4">
        {reports === null && (
          <div className="flex justify-center py-10">
            <Spinner size="sm" />
          </div>
        )}
        {reports && groups.length === 0 && (
          <div className="px-6 py-12 text-center text-[13px] text-subtle">
            <Icon icon="hugeicons:file-02" width={28} className="mx-auto mb-2 opacity-60" />
            {reports.length ? t('no-results') : t('report-library-empty')}
          </div>
        )}
        {groups.map((g) => {
          const head = g[0]!;
          return (
            <div key={head.key} className="border-b border-divider2">
              {g.map((r, i) => {
                const active = r.id === selectedId;
                const v = versionNo(r);
                return (
                  <div
                    key={r.id}
                    onClick={() => select(r.id)}
                    className={`relative cursor-pointer px-4 ${i === 0 ? 'py-3' : 'py-2 pl-9'} transition-colors ${active ? 'bg-selected' : 'hover:bg-hover2'}`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-gold" />}
                    {i === 0 ? (
                      <>
                        <div className="flex items-center gap-1.5">
                          <Icon icon={PERIOD_ICON[r.period]} width={14} className="shrink-0 text-gold" />
                          <div className="truncate text-[14px] font-semibold">{r.title}</div>
                          {r.isStarred && <Icon icon="mingcute:star-fill" width={12} className="ml-auto shrink-0 text-gold" />}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-subtle">
                          <span className="rounded bg-hover2 px-1.5 py-px">{t(PERIOD_LABEL[r.period])}</span>
                          <span>{fmtTime(r.createdAt)}</span>
                          {v.of > 1 && <span>{t('report-version', { n: v.n })}</span>}
                          <span className="ml-auto">{t('words-count', { count: r.wordCount })}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-2 text-[12px] text-muted2">
                        <Icon icon="mingcute:history-line" width={12} className="shrink-0 text-subtle" />
                        <span>{t('report-version', { n: v.n })}</span>
                        <span className="text-subtle">{fmtTime(r.createdAt)}</span>
                        <span className="ml-auto text-[11px] text-subtle">{t('words-count', { count: r.wordCount })}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );

  const detailPane = selected ? (
    <section className="flex min-w-0 flex-1 flex-col min-h-0 bg-surface">
      <div className="flex items-center gap-1 border-b border-line px-4 h-12 shrink-0">
        <Button isIconOnly size="sm" variant="light" className="md:hidden" onPress={() => select(null)} aria-label={t('back')}>
          <Icon icon="mingcute:left-line" width={18} />
        </Button>
        <div className="min-w-0 truncate text-[13px] text-subtle">
          {t('report-library')} / <span className="text-foreground">{selected.title}</span>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <Dropdown>
            <DropdownTrigger>
              <Button size="sm" variant={compareId ? 'flat' : 'light'} startContent={<Icon icon="mingcute:git-compare-line" width={15} />}>
                {t('report-compare')}
              </Button>
            </DropdownTrigger>
            <DropdownMenu aria-label={t('report-compare')} onAction={(k) => k !== 'nothing' && setCompareId(k === 'off' ? null : Number(k))}>
              {compareMenu}
            </DropdownMenu>
          </Dropdown>
          <Tooltip content={t('report-regenerate-desc')}>
            <Button size="sm" variant="light" isLoading={regenerating} onPress={regenerate} startContent={!regenerating && <Icon icon="mingcute:refresh-2-line" width={15} />}>
              {t('report-regenerate')}
            </Button>
          </Tooltip>
          <Tooltip content={t('open-in-notes')}>
            <Button isIconOnly size="sm" variant="light" onPress={() => navigate(`/notes?id=${selected.id}`)} aria-label={t('open-in-notes')}>
              <Icon icon="hugeicons:share-05" width={16} />
            </Button>
          </Tooltip>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-[820px] px-6 md:px-10 py-8">
          <div className="mb-1 flex items-center gap-2 text-[12px] text-subtle">
            <span className="rounded bg-hover2 px-1.5 py-px">{t(PERIOD_LABEL[selected.period])}</span>
            <span>{selected.label}</span>
            <span>·</span>
            <span>{t('report-generated-at', { time: fmtTime(selected.createdAt) })}</span>
            <span>·</span>
            <span>{t('words-count', { count: selected.wordCount })}</span>
          </div>
          {compareId ? (
            <>
              <div className="my-4 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-list px-3 py-2 text-[12px]">
                <Icon icon="mingcute:git-compare-line" width={14} className="text-gold" />
                <span className="text-muted2">
                  {t('report-comparing', {
                    old: compared ? (compared.key === selected.key ? t('report-version', { n: versionNo(compared).n }) : compared.title) : '',
                  })}
                </span>
                {stats && (
                  <span className="ml-auto flex gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400">+{stats.added}</span>
                    <span className="text-red-600 dark:text-red-400">−{stats.removed}</span>
                  </span>
                )}
                <Button size="sm" variant="light" className="h-6 min-w-0 px-2" onPress={() => setCompareId(null)}>
                  {t('report-compare-off')}
                </Button>
              </div>
              {diff ? stats && !stats.added && !stats.removed ? <div className="py-6 text-center text-subtle text-[13px]">{t('report-no-diff')}</div> : <DiffView lines={diff} /> : <Spinner size="sm" />}
            </>
          ) : content === null ? (
            <div className="flex justify-center py-10">
              <Spinner size="sm" />
            </div>
          ) : (
            <div className="xishi-report-body">
              <MarkdownRender content={content} largeSpacing />
            </div>
          )}
        </div>
      </div>
    </section>
  ) : (
    <section className="hidden md:flex flex-1 items-center justify-center bg-surface text-[13px] text-subtle">
      <div className="text-center">
        <Icon icon="hugeicons:file-02" width={28} className="mx-auto mb-2 opacity-60" />
        {t('report-pick')}
      </div>
    </section>
  );

  return (
    <div className="flex h-full min-h-0 w-full pt-14 md:pt-0">
      {listPane}
      {detailPane}
    </div>
  );
});

export default ReportsPage;
