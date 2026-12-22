import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { KIND_META, SPARK_KINDS, SparkKind } from './kinds';
import { VoiceRecordButton } from '@/components/Common/VoiceRecordButton';

const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);

/** The box at the top of the inbox: type a thought, optionally pick its kind, ⌘↩ to keep it. */
export const SparkCapture = ({ onSave }: { onSave: (content: string, kind?: SparkKind) => Promise<boolean> }) => {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<SparkKind | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 320)}px`;
  };

  const save = async () => {
    const content = text.trim();
    if (!content || busy) return;
    setBusy(true);
    try {
      if (await onSave(content, kind ?? undefined)) {
        setText('');
        setKind(null);
        requestAnimationFrame(grow);
      }
    } finally {
      setBusy(false);
      ref.current?.focus();
    }
  };

  const isWide = typeof window !== 'undefined' && window.innerWidth >= 768;

  return (
    <div className="rounded-2xl border border-line bg-surface px-4 pt-3 pb-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus-within:border-primary/50 transition-colors">
      <textarea
        ref={ref}
        rows={2}
        value={text}
        autoFocus={isWide}
        placeholder={t('spark-capture-placeholder')}
        onChange={(e) => (setText(e.target.value), grow())}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
        className="w-full resize-none bg-transparent text-[15px] leading-6 outline-none placeholder:text-subtle"
      />
      <div className="mt-2 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto hide-scrollbar pr-1">
          <button
            onClick={() => setKind(null)}
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] transition-colors ${kind === null ? 'bg-selected text-foreground font-medium' : 'text-subtle hover:bg-hover2'}`}
            title={t('spark-kind-auto-desc')}
          >
            <Icon icon="mingcute:sparkles-line" width={12} className="mr-0.5 inline -mt-px" />
            {t('spark-kind-auto')}
          </button>
          {SPARK_KINDS.map((k) => (
            <button
              key={k}
              onClick={() => setKind(kind === k ? null : k)}
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] transition-colors ${kind === k ? `${KIND_META[k].cls} font-medium` : 'text-subtle hover:bg-hover2'}`}
            >
              <Icon icon={KIND_META[k].icon} width={12} className="mr-0.5 inline -mt-px" />
              {t(`spark-kind-${k}`)}
            </button>
          ))}
        </div>
        <span className="hidden sm:inline text-[11px] text-subtle shrink-0">{isMac ? '⌘↩' : 'Ctrl+↩'}</span>
        <VoiceRecordButton
          onResult={(spoken) => {
            setText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
            requestAnimationFrame(grow);
          }}
        />
        <Button size="sm" color="primary" className="h-7 min-w-0 shrink-0 rounded-full px-3.5" isDisabled={!text.trim()} isLoading={busy} onPress={save}>
          {t('spark-save')}
        </Button>
      </div>
    </div>
  );
};
