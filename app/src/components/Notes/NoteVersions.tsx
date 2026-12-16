import { useEffect, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Spinner } from '@heroui/react';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';
import { DiffView } from '@/components/Common/DiffView';
import { MarkdownRender } from '@/components/Common/MarkdownRender';
import { diffStats, lineDiff } from '@shared/lib/lineDiff';

type Version = Awaited<ReturnType<typeof api.noteVersions.list.query>>[number];

const fmt = (d: Date | string) => {
  const t = dayjs(d);
  return t.isSame(dayjs(), 'day') ? t.format('HH:mm') : t.format(t.year() === dayjs().year() ? 'MM-DD HH:mm' : 'YYYY-MM-DD HH:mm');
};

/** Version list on the left; the chosen version, or its changes up to now, on the right. */
const VersionsPanel = observer(({ noteId, current, currentTitle, onRestored }: { noteId: number; current: string; currentTitle: string; onRestored: () => void }) => {
  const { t } = useTranslation();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<'diff' | 'view'>('diff');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    api.noteVersions.list
      .query({ noteId })
      .then((v) => {
        setVersions(v);
        setSelected(v[0]?.version ?? null);
      })
      .catch((e) => {
        RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
        setVersions([]);
      });
  }, [noteId]);

  const v = versions?.find((x) => x.version === selected) ?? null;
  // from that version to what the note says now
  const diff = useMemo(() => (v ? lineDiff(v.content, current) : null), [v, current]);
  const stats = diff ? diffStats(diff) : null;
  const titleChanged = v && v.title !== currentTitle;

  const restore = async () => {
    if (!v || restoring) return;
    setRestoring(true);
    try {
      await api.noteVersions.restore.mutate({ noteId, version: v.version });
      RootStore.Get(ToastPlugin).success(t('version-restored'));
      RootStore.Get(DialogStore).close();
      onRestored();
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setRestoring(false);
    }
  };

  if (!versions) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Spinner size="sm" />
      </div>
    );
  }
  if (!versions.length) {
    return (
      <div className="flex h-[40vh] flex-col items-center justify-center gap-2 text-subtle">
        <Icon icon="mingcute:history-line" width={36} />
        <div className="text-sm">{t('no-versions')}</div>
        <div className="max-w-[360px] text-center text-[12px]">{t('no-versions-hint')}</div>
      </div>
    );
  }

  return (
    <div className="flex h-[66vh] min-h-0 gap-4 pb-4">
      <div className="flex w-[200px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-line pr-3">
        <div className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] text-subtle">
          <Icon icon="mingcute:edit-2-line" width={14} />
          {t('version-current')}
        </div>
        {versions.map((x) => (
          <button
            key={x.version}
            onClick={() => setSelected(x.version)}
            className={`flex flex-col items-start rounded-md px-2.5 py-2 text-left transition-colors ${selected === x.version ? 'bg-selected' : 'hover:bg-hover2'}`}
          >
            <span className="text-[13px] font-medium">{fmt(x.createdAt)}</span>
            <span className="text-[11px] text-subtle">
              {t('version-n', { n: x.version })} · {t('words-count', { count: x.wordCount })}
            </span>
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mb-3 flex items-center gap-2">
          <div className="flex rounded-lg bg-default-100 p-0.5 text-[12px]">
            {(['diff', 'view'] as const).map((k) => (
              <button key={k} onClick={() => setMode(k)} className={`rounded-md px-2.5 py-1 ${mode === k ? 'bg-surface font-medium shadow-sm' : 'text-muted2'}`}>
                {t(k === 'diff' ? 'version-changes' : 'version-content')}
              </button>
            ))}
          </div>
          {mode === 'diff' && stats && (
            <span className="text-[12px] text-subtle">
              <span className="text-emerald-600 dark:text-emerald-400">+{stats.added}</span> <span className="text-red-500">−{stats.removed}</span> {t('version-since')}
            </span>
          )}
          <Button size="sm" color="primary" className="ml-auto" isLoading={restoring} startContent={!restoring && <Icon icon="mingcute:history-anticlockwise-line" width={15} />} onPress={restore}>
            {t('version-restore')}
          </Button>
        </div>
        {titleChanged && (
          <div className="mb-2 text-[12px] text-subtle">
            {t('version-title-was')} <span className="text-foreground">{v!.title || t('untitled')}</span>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {mode === 'diff' ? (
            stats && !stats.added && !stats.removed ? (
              <div className="py-8 text-center text-[13px] text-subtle">{t('version-same')}</div>
            ) : (
              diff && <DiffView lines={diff} />
            )
          ) : (
            v && <MarkdownRender content={v.content} />
          )}
        </div>
      </div>
    </div>
  );
});

export const showNoteVersions = (opts: { noteId: number; current: string; currentTitle: string; onRestored: () => void }) =>
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: '4xl',
    title: i18n.t('version-history'),
    content: <VersionsPanel {...opts} />,
  });
