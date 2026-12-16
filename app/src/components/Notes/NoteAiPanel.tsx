import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button, Textarea } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { MarkdownRender } from '@/components/Common/MarkdownRender';
import { streamApi } from '@/lib/trpc';
import { eventBus } from '@/lib/event';
import { RewriteSection } from './AiRewrite';

type Turn = { role: 'user' | 'ai'; text: string; label?: string };

const QUICK_ACTIONS: { key: string; icon: string; prompt: (lang: string) => string }[] = [
  { key: 'ai-summarize-note', icon: 'hugeicons:note-01', prompt: (l) => `Summarize this note in a few bullet points. Reply in ${l}.` },
  { key: 'ai-action-items', icon: 'hugeicons:task-done-01', prompt: (l) => `List the follow-ups and action items in this note as a Markdown checklist (- [ ] ...). Reply in ${l}. If there are none, say so in one line.` },
  { key: 'ai-suggest-tags', icon: 'hugeicons:tag-01', prompt: (l) => `Suggest 3 to 6 short tags for this note. Reply with only the tags, each written as #tag, separated by spaces. Use ${l}.` },
  { key: 'ai-translate-en', icon: 'hugeicons:translate', prompt: () => 'Translate this note into English. Keep the Markdown structure. Output only the translation.' },
  { key: 'ai-translate-zh', icon: 'hugeicons:translate', prompt: () => 'Translate this note into Simplified Chinese. Keep the Markdown structure. Output only the translation.' },
  { key: 'ai-continue-writing', icon: 'hugeicons:quill-write-02', prompt: (l) => `Continue writing this note naturally from where it ends, in the same style. Output only the new text, in ${l}.` },
];

/** Right-hand AI panel for the open note: one-click actions and free questions, with the note as context. */
export const NoteAiPanel = observer(({ noteId, content, onClose, onAddTags }: { noteId: number; content: string; onClose: () => void; onAddTags: (tags: string[]) => void }) => {
  const { t, i18n } = useTranslation();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const lang = i18n.language?.startsWith('zh') ? 'Simplified Chinese' : 'English';

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [turns]);

  const ask = async (prompt: string, label: string) => {
    if (busy) return;
    abort.current = new AbortController();
    setBusy(true);
    setTurns((ts) => [...ts, { role: 'user', text: label }, { role: 'ai', text: '' }]);
    const append = (delta: string) =>
      setTurns((ts) => {
        const next = ts.slice();
        next[next.length - 1] = { ...next[next.length - 1], text: next[next.length - 1].text + delta };
        return next;
      });
    try {
      const res = await streamApi.ai.writing.mutate({ question: prompt, type: 'custom', content }, { signal: abort.current.signal });
      for await (const item of res as any) {
        if (item.type === 'error') {
          append(`\n\n⚠️ ${(item.error as any)?.message || (item.error as any)?.name || t('ai-unavailable')}`);
          break;
        }
        if (item.type === 'text-delta') append(item.textDelta ?? item.text ?? '');
      }
    } catch (e: any) {
      if (e?.name !== 'AbortError') append(`⚠️ ${t('ai-unavailable')}`);
    } finally {
      setBusy(false);
    }
  };

  const send = () => {
    const q = question.trim();
    if (!q) return;
    setQuestion('');
    ask(`${q}\n\nAnswer based on the note below. Reply in ${lang}.`, q);
  };

  const tagsIn = (text: string) => Array.from(new Set(Array.from(text.matchAll(/#([^\s#,，。]+)/g)).map((m) => m[1])));

  return (
    <aside className="flex h-full w-[360px] shrink-0 flex-col border-l border-line bg-list">
      <div className="flex items-center gap-2 border-b border-line px-4 h-12">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gold-soft text-gold">
          <Icon icon="hugeicons:ai-magic" width={16} />
        </div>
        <div className="leading-tight">
          <div className="text-[13px] font-semibold">{t('ai-assistant')}</div>
          <div className="text-[11px] text-subtle">{t('ai-panel-subtitle')}</div>
        </div>
        <button aria-label={t('close')} className="ml-auto rounded-md p-1 text-subtle hover:bg-hover2 hover:text-foreground" onClick={onClose}>
          <Icon icon="mingcute:close-line" width={16} />
        </button>
      </div>

      <RewriteSection noteId={noteId} content={content} />

      <div ref={scroller} className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
        <div className="grid grid-cols-2 gap-2">
          {QUICK_ACTIONS.map((a) => (
            <button
              key={a.key}
              disabled={busy || !content.trim()}
              onClick={() => ask(a.prompt(lang), t(a.key))}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left text-[12px] text-muted2 transition-colors hover:border-gold/60 hover:text-foreground disabled:opacity-50"
            >
              <Icon icon={a.icon} width={14} className="shrink-0 text-gold" />
              <span className="truncate">{t(a.key)}</span>
            </button>
          ))}
        </div>

        {turns.length === 0 && <div className="mt-6 text-center text-[12px] text-subtle">{t('ai-panel-empty')}</div>}

        <div className="mt-4 flex flex-col gap-3">
          {turns.map((turn, i) =>
            turn.role === 'user' ? (
              <div key={i} className="self-end max-w-[85%] rounded-lg bg-gold-soft px-3 py-1.5 text-[12px]">
                {turn.text}
              </div>
            ) : (
              <div key={i} className="rounded-lg border border-line bg-surface p-3 text-[13px]">
                {turn.text ? <MarkdownRender content={turn.text} /> : <span className="text-subtle animate-pulse">{t('thinking')}</span>}
                {turn.text && !turn.text.startsWith('⚠️') && !(busy && i === turns.length - 1) && (
                  <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2">
                    <Button size="sm" variant="light" className="h-7 text-[12px]" startContent={<Icon icon="hugeicons:file-import" width={14} />} onPress={() => eventBus.emit('editor:insert', `\n${turn.text}\n`)}>
                      {t('insert-into-note')}
                    </Button>
                    <Button size="sm" variant="light" className="h-7 text-[12px]" startContent={<Icon icon="hugeicons:copy-01" width={14} />} onPress={() => navigator.clipboard?.writeText(turn.text)}>
                      {t('copy')}
                    </Button>
                    {tagsIn(turn.text).length > 0 && (
                      <Button size="sm" variant="light" className="h-7 text-[12px]" startContent={<Icon icon="hugeicons:tag-01" width={14} />} onPress={() => onAddTags(tagsIn(turn.text))}>
                        {t('apply-tags')}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ),
          )}
        </div>
      </div>

      <div className="border-t border-line p-3">
        <Textarea
          minRows={2}
          maxRows={6}
          value={question}
          onValueChange={setQuestion}
          placeholder={t('ai-ask-about-note')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !(e.nativeEvent as any).isComposing) {
              e.preventDefault();
              send();
            }
          }}
          endContent={
            busy ? (
              <Button isIconOnly size="sm" variant="light" onPress={() => abort.current?.abort()} aria-label={t('stop')}>
                <Icon icon="mingcute:stop-circle-line" width={18} />
              </Button>
            ) : (
              <Button isIconOnly size="sm" color="primary" isDisabled={!question.trim()} onPress={send} aria-label={t('send')}>
                <Icon icon="mingcute:arrow-up-line" width={16} />
              </Button>
            )
          }
        />
      </div>
    </aside>
  );
});
