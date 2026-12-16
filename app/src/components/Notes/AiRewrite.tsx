import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Spinner } from '@heroui/react';
import { streamApi, api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { eventBus } from '@/lib/event';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';
import { DiffSegment, applySegments, diffSegments } from '@shared/lib/lineDiff';

const MODES: { key: string; prompt: string }[] = [
  { key: 'rewrite-polish', prompt: 'Polish the wording so it reads smoothly and clearly. Keep the meaning, the facts and the structure.' },
  { key: 'rewrite-shorten', prompt: 'Make it shorter and tighter. Remove repetition and filler; keep every point.' },
  { key: 'rewrite-expand', prompt: 'Expand it with useful detail and explanation where it is thin. Do not invent facts.' },
  { key: 'rewrite-formal', prompt: 'Rewrite it in a more formal, professional tone.' },
  { key: 'rewrite-casual', prompt: 'Rewrite it in a friendlier, more conversational tone.' },
  { key: 'rewrite-fix', prompt: 'Only fix typos, grammar and punctuation. Change nothing else.' },
];

const RULES =
  'Rewrite the note below. Keep its Markdown (headings, lists, checkboxes, links, #tags, [[links]]) and its language unless told otherwise. ' +
  'Keep line breaks where the structure stays the same, so changes can be reviewed line by line. Output only the rewritten note, with no preamble or explanation.';

/** Ask the AI for a rewrite of the whole note; resolves with the new text (or null when it failed). */
async function rewriteWithAI(content: string, instruction: string, signal: AbortSignal): Promise<string | null> {
  let out = '';
  try {
    const res = await streamApi.ai.writing.mutate({ question: `${instruction}\n\n${RULES}`, type: 'custom', content }, { signal });
    for await (const item of res as any) {
      if (item.type === 'error') throw new Error((item.error as any)?.message || (item.error as any)?.name || 'AI error');
      if (item.type === 'text-delta') out += item.textDelta ?? item.text ?? '';
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') return null;
    RootStore.Get(ToastPlugin).error(`${i18n.t('ai-unavailable')}${e?.message ? ` (${e.message})` : ''}`);
    return null;
  }
  // models sometimes wrap the answer in a code fence
  const fenced = /^```(?:markdown|md)?\n([\s\S]*?)\n```\s*$/.exec(out.trim());
  return (fenced ? fenced[1]! : out).trim();
}

/** In the AI panel: pick how to rewrite the note; the result is reviewed change by change. */
export const RewriteSection = ({ noteId, content }: { noteId: number; content: string }) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const abort = useRef<AbortController | null>(null);

  const run = async (key: string, instruction: string) => {
    if (busy || !content.trim()) return;
    abort.current = new AbortController();
    setBusy(key);
    const next = await rewriteWithAI(content, instruction, abort.current.signal);
    setBusy(null);
    if (next == null) return;
    if (next.trim() === content.trim()) return RootStore.Get(ToastPlugin).success(t('rewrite-no-change'));
    showRewriteReview(noteId, content, next);
  };

  return (
    <div className="border-b border-line px-4 py-3">
      <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-subtle">
        <Icon icon="mingcute:magic-2-line" width={13} />
        {t('rewrite-title')}
        {busy && (
          <button className="ml-auto flex items-center gap-1 text-[11px] hover:text-danger" onClick={() => abort.current?.abort()}>
            <Spinner size="sm" className="scale-75" />
            {t('cancel')}
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MODES.map((m) => (
          <button
            key={m.key}
            disabled={!!busy}
            onClick={() => run(m.key, m.prompt)}
            className={`rounded-md border border-line px-2 py-1 text-[12px] transition-colors hover:border-gold/60 hover:text-gold disabled:opacity-50 ${busy === m.key ? 'border-gold/60 text-gold' : ''}`}
          >
            {t(m.key)}
          </button>
        ))}
      </div>
      <Input
        size="sm"
        className="mt-2"
        placeholder={t('rewrite-custom')}
        value={custom}
        onValueChange={setCustom}
        isDisabled={!!busy}
        onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && custom.trim() && run('custom', custom.trim())}
        classNames={{ inputWrapper: 'h-8 min-h-8 bg-surface border border-line shadow-none' }}
      />
    </div>
  );
};

const CONTEXT = 2;

/** Each change is shown old → new and can be kept or dropped; unchanged parts are folded. */
const Review = ({ noteId, before, after }: { noteId: number; before: string; after: string }) => {
  const { t } = useTranslation();
  const segs = useMemo(() => diffSegments(before, after), [before, after]);
  const changes = segs.filter((s): s is Extract<DiffSegment, { kind: 'change' }> => s.kind === 'change');
  const [taken, setTaken] = useState<Set<number>>(() => new Set(changes.map((c) => c.id)));
  const [applying, setApplying] = useState(false);
  const toggle = (id: number) => setTaken((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])));

  const apply = async () => {
    setApplying(true);
    try {
      // keep what the note said before, so the rewrite can be undone from Version history
      await api.noteVersions.snapshot.mutate({ noteId }).catch(() => {});
      eventBus.emit('editor:replace', applySegments(segs, taken));
      RootStore.Get(DialogStore).close();
      RootStore.Get(ToastPlugin).success(t('rewrite-applied', { count: taken.size }));
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-3">
      <div className="flex items-center gap-2 text-[12px] text-subtle">
        <span>{t('rewrite-changes', { count: changes.length })}</span>
        <button className="ml-auto hover:text-foreground" onClick={() => setTaken(new Set(changes.map((c) => c.id)))}>
          {t('rewrite-take-all')}
        </button>
        <span>·</span>
        <button className="hover:text-foreground" onClick={() => setTaken(new Set())}>
          {t('rewrite-drop-all')}
        </button>
      </div>
      <div className="max-h-[60vh] overflow-y-auto rounded-lg border border-line font-mono text-[13px] leading-[22px]">
        {segs.map((s, i) => {
          if (s.kind === 'same') {
            const lines = s.lines;
            const first = i === 0;
            const last = i === segs.length - 1;
            const head = first ? [] : lines.slice(0, CONTEXT);
            const tail = last ? [] : lines.slice(Math.max(head.length, lines.length - CONTEXT));
            const hidden = lines.length - head.length - tail.length;
            return (
              <div key={i} className="text-muted2">
                {head.map((l, j) => (
                  <div key={`h${j}`} className="whitespace-pre-wrap break-all px-3 pl-9">
                    {l || ' '}
                  </div>
                ))}
                {hidden > 0 && <div className="px-3 pl-9 text-[11px] text-subtle">⋯ {t('rewrite-unchanged', { count: hidden })}</div>}
                {tail.map((l, j) => (
                  <div key={`t${j}`} className="whitespace-pre-wrap break-all px-3 pl-9">
                    {l || ' '}
                  </div>
                ))}
              </div>
            );
          }
          const on = taken.has(s.id);
          return (
            <div key={i} className={`relative my-1 border-y border-line/60 ${on ? '' : 'opacity-60'}`}>
              <button
                onClick={() => toggle(s.id)}
                aria-label={on ? t('rewrite-drop') : t('rewrite-take')}
                title={on ? t('rewrite-drop') : t('rewrite-take')}
                className={`absolute left-2 top-1 flex h-5 w-5 items-center justify-center rounded border ${on ? 'border-gold bg-gold text-[var(--x-rail)]' : 'border-subtle text-transparent'}`}
              >
                <Icon icon="mingcute:check-line" width={12} />
              </button>
              {s.old.map((l, j) => (
                <div key={`o${j}`} className={`whitespace-pre-wrap break-all px-3 pl-9 ${on ? 'bg-red-500/10 text-red-700 line-through decoration-red-400/50 dark:text-red-300' : 'text-foreground'}`}>
                  {l || ' '}
                </div>
              ))}
              {s.next.map((l, j) => (
                <div key={`n${j}`} className={`whitespace-pre-wrap break-all px-3 pl-9 ${on ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'text-subtle line-through'}`}>
                  {l || ' '}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[12px] text-subtle">{t('rewrite-undo-hint')}</span>
        <Button variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
          {t('cancel')}
        </Button>
        <Button color="primary" isLoading={applying} isDisabled={!taken.size} onPress={apply}>
          {t('rewrite-apply', { count: taken.size })}
        </Button>
      </div>
    </div>
  );
};

export const showRewriteReview = (noteId: number, before: string, after: string) =>
  RootStore.Get(DialogStore).setData({ isOpen: true, size: '4xl', title: i18n.t('rewrite-review'), content: <Review noteId={noteId} before={before} after={after} /> });

// dev only: lets the review be opened without an AI model configured
if (import.meta.env.DEV && typeof window !== 'undefined') (window as any).__xishiRewriteReview = showRewriteReview;
