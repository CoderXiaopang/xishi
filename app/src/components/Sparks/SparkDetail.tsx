import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { Button, Input, Spinner, Tooltip } from '@heroui/react';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';
import { KindBadge, KindPicker, SparkKind } from './kinds';

export type SparkItem = {
  id: number;
  content: string;
  kind: SparkKind | '';
  settledNoteId: number | null;
  isTop: boolean;
  createdAt: string | Date;
  updatedAt: string | Date;
  tags: string[];
  linkCount: number;
};

type Link = {
  linkId: number;
  status: 'confirmed' | 'suggested';
  score: number | null;
  origin: string;
  note: { id: number; isSpark: boolean; kind: SparkKind | ''; title: string; snippet: string; createdAt: string | Date };
};

const LinkRow = ({ link, onOpen, actions }: { link: Link; onOpen: () => void; actions: React.ReactNode }) => {
  const { t } = useTranslation();
  const n = link.note;
  return (
    <div className="group flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-hover2 cursor-pointer" onClick={onOpen}>
      <div className="mt-0.5">{n.isSpark ? <KindBadge kind={n.kind} size="xs" /> : <Icon icon="hugeicons:note-edit" width={14} className="text-gold" />}</div>
      <div className="min-w-0 flex-1">
        <div className="line-clamp-2 text-[13px] leading-5 break-all">{n.title || n.snippet || t('untitled')}</div>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-subtle">
          <span>{n.isSpark ? t('spark') : t('note')}</span>
          <span>{dayjs(n.createdAt).format('MM-DD')}</span>
          {link.status === 'suggested' && link.score != null && <span>{t('spark-similarity', { n: Math.round(link.score * 100) })}</span>}
        </div>
      </div>
      <div className="flex shrink-0 items-center" onClick={(e) => e.stopPropagation()}>
        {actions}
      </div>
    </div>
  );
};

/** Right-hand pane: the open spark, its kind, and what it relates to. */
export const SparkDetail = ({
  spark,
  onChanged,
  onOpenSpark,
  onClose,
  onSettle,
  onToTask,
  onTrash,
  onLinkDelta,
}: {
  spark: SparkItem;
  /** a link to or from these sparks was added (+1) or removed (-1) */
  onLinkDelta: (ids: number[], delta: number) => void;
  onChanged: (s: Partial<SparkItem> & { id: number }) => void;
  onOpenSpark: (id: number) => void;
  onClose: () => void;
  onSettle: (ids: number[]) => void;
  onToTask: (s: SparkItem) => void;
  onTrash: (ids: number[]) => void;
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState(spark.content);
  const [links, setLinks] = useState<Link[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ id: number; title: string; snippet: string; type: number }[]>([]);
  const timer = useRef<any>();
  const toast = RootStore.Get(ToastPlugin);

  const loadLinks = () => api.sparks.links.query({ id: spark.id }).then((r: any) => setLinks(r)).catch(() => setLinks([]));

  useEffect(() => {
    setText(spark.content);
    setLinks(null);
    setPicking(false);
    loadLinks();
  }, [spark.id]);

  const saveText = async () => {
    const content = text.trim();
    if (!content || content === spark.content.trim()) return;
    try {
      const r: any = await api.sparks.update.mutate({ id: spark.id, content });
      onChanged(r);
      loadLinks();
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    }
  };

  const setKind = async (kind: SparkKind) => {
    onChanged({ id: spark.id, kind });
    await api.sparks.update.mutate({ id: spark.id, kind });
  };

  const setLink = async (l: Link, status: 'confirmed' | 'dismissed' | 'removed') => {
    setLinks((ls) => (ls ?? []).flatMap((x) => (x.linkId !== l.linkId ? [x] : status === 'confirmed' ? [{ ...x, status: 'confirmed' as const }] : [])));
    await api.sparks.setLink.mutate({ linkId: l.linkId, status });
    if (status === 'confirmed') onLinkDelta([spark.id, l.note.id], 1);
    if (status === 'removed') onLinkDelta([spark.id, l.note.id], -1);
  };

  const search = (v: string) => {
    setQ(v);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      if (!v.trim()) return setResults([]);
      const r = await api.notebooks.noteList.mutate({ searchText: v.trim(), size: 8 });
      setResults(r.items.filter((i) => i.id !== spark.id));
    }, 250);
  };

  const addLink = async (targetId: number) => {
    try {
      await api.sparks.addLink.mutate({ sourceId: spark.id, targetId });
      setPicking(false);
      setQ('');
      setResults([]);
      onLinkDelta([spark.id, targetId], 1);
      loadLinks();
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    }
  };

  const open = (l: Link) => (l.note.isSpark ? onOpenSpark(l.note.id) : navigate(`/notes?id=${l.note.id}`));
  const confirmed = (links ?? []).filter((l) => l.status === 'confirmed');
  const suggested = (links ?? []).filter((l) => l.status === 'suggested');
  const iconBtn = 'h-7 w-7 min-w-7';

  return (
    <section className="flex h-full min-h-0 w-full flex-col bg-surface">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line px-3">
        <Button isIconOnly size="sm" variant="light" className="md:hidden" onPress={onClose} aria-label={t('back')}>
          <Icon icon="mingcute:left-line" width={18} />
        </Button>
        <KindPicker kind={spark.kind} onChange={setKind} />
        <span className="ml-1 text-[11px] text-subtle">{dayjs(spark.createdAt).format('YYYY-MM-DD HH:mm')}</span>
        <div className="ml-auto flex items-center">
          <Tooltip content={t('spark-to-task')}>
            <Button isIconOnly size="sm" variant="light" className={iconBtn} onPress={() => onToTask(spark)} aria-label={t('spark-to-task')}>
              <Icon icon="hugeicons:task-done-02" width={16} />
            </Button>
          </Tooltip>
          {!spark.settledNoteId && (
            <Tooltip content={t('spark-settle')}>
              <Button isIconOnly size="sm" variant="light" className={iconBtn} onPress={() => onSettle([spark.id])} aria-label={t('spark-settle')}>
                <Icon icon="hugeicons:note-edit" width={16} />
              </Button>
            </Tooltip>
          )}
          <Tooltip content={t('move-to-trash')}>
            <Button isIconOnly size="sm" variant="light" className={`${iconBtn} text-danger`} onPress={() => onTrash([spark.id])} aria-label={t('move-to-trash')}>
              <Icon icon="hugeicons:delete-02" width={16} />
            </Button>
          </Tooltip>
          <Button isIconOnly size="sm" variant="light" className={`${iconBtn} hidden md:flex`} onPress={onClose} aria-label={t('close')}>
            <Icon icon="mingcute:close-line" width={16} />
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4">
        {spark.settledNoteId && (
          <div className="mb-3 flex items-center gap-2 rounded-lg border border-line bg-list px-3 py-2 text-[12px]">
            <Icon icon="mingcute:check-circle-line" width={14} className="text-emerald-500" />
            <span className="text-muted2">{t('spark-settled-into')}</span>
            <span className="cursor-pointer text-gold hover:underline" onClick={() => navigate(`/notes?id=${spark.settledNoteId}`)}>
              {t('open-in-notes')}
            </span>
            <Button
              size="sm"
              variant="light"
              className="ml-auto h-6 min-w-0 px-2 text-[12px]"
              onPress={async () => {
                await api.sparks.unsettle.mutate({ ids: [spark.id] });
                onChanged({ id: spark.id, settledNoteId: null });
              }}
            >
              {t('spark-unsettle')}
            </Button>
          </div>
        )}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={saveText}
          onKeyDown={(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && (e.currentTarget as HTMLTextAreaElement).blur()}
          rows={Math.min(14, Math.max(4, text.split('\n').length + 1))}
          className="w-full resize-none rounded-lg bg-transparent text-[15px] leading-7 outline-none"
        />

        <div className="mt-5 flex items-center text-[12px] font-medium text-subtle">
          <Icon icon="mingcute:link-line" width={14} className="mr-1" />
          {t('spark-linked')}
          <span className="ml-1">{confirmed.length || ''}</span>
          <Button size="sm" variant="light" className="ml-auto h-6 min-w-0 px-2 text-[12px]" onPress={() => setPicking(!picking)} startContent={<Icon icon="mingcute:add-line" width={13} />}>
            {t('spark-link-add')}
          </Button>
        </div>
        {picking && (
          <div className="mt-1 rounded-lg border border-line p-2">
            <Input
              size="sm"
              autoFocus
              placeholder={t('spark-link-search')}
              value={q}
              onValueChange={search}
              classNames={{ inputWrapper: 'h-8 min-h-8 bg-list border border-line shadow-none' }}
              startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />}
            />
            {results.map((r) => (
              <div key={r.id} className="mt-1 flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] hover:bg-hover2" onClick={() => addLink(r.id)}>
                <Icon icon={r.type === 0 ? 'hugeicons:bulb' : 'hugeicons:note-edit'} width={13} className="shrink-0 text-gold" />
                <span className="truncate">{r.title || r.snippet || t('untitled')}</span>
              </div>
            ))}
          </div>
        )}
        {links === null ? (
          <div className="py-4">
            <Spinner size="sm" />
          </div>
        ) : confirmed.length === 0 && !picking ? (
          <div className="px-2 py-2 text-[12px] text-subtle">{t('spark-linked-empty')}</div>
        ) : (
          confirmed.map((l) => (
            <LinkRow
              key={l.linkId}
              link={l}
              onOpen={() => open(l)}
              actions={
                <Tooltip content={t('spark-link-remove')}>
                  <Button isIconOnly size="sm" variant="light" className="h-6 w-6 min-w-6 opacity-0 group-hover:opacity-100" onPress={() => setLink(l, 'removed')} aria-label={t('spark-link-remove')}>
                    <Icon icon="mingcute:close-line" width={13} />
                  </Button>
                </Tooltip>
              }
            />
          ))
        )}

        {suggested.length > 0 && (
          <>
            <div className="mt-5 mb-1 flex items-center text-[12px] font-medium text-subtle">
              <Icon icon="mingcute:sparkles-line" width={14} className="mr-1 text-gold" />
              {t('spark-suggested')}
            </div>
            {suggested.map((l) => (
              <LinkRow
                key={l.linkId}
                link={l}
                onOpen={() => open(l)}
                actions={
                  <>
                    <Tooltip content={t('spark-link-confirm')}>
                      <Button isIconOnly size="sm" variant="light" className="h-6 w-6 min-w-6 text-emerald-600" onPress={() => setLink(l, 'confirmed')} aria-label={t('spark-link-confirm')}>
                        <Icon icon="mingcute:check-line" width={14} />
                      </Button>
                    </Tooltip>
                    <Tooltip content={t('spark-link-dismiss')}>
                      <Button isIconOnly size="sm" variant="light" className="h-6 w-6 min-w-6 text-subtle" onPress={() => setLink(l, 'dismissed')} aria-label={t('spark-link-dismiss')}>
                        <Icon icon="mingcute:close-line" width={14} />
                      </Button>
                    </Tooltip>
                  </>
                }
              />
            ))}
          </>
        )}
      </div>
    </section>
  );
};
