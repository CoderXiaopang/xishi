import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { KIND_META, SPARK_KINDS, SparkKind } from './kinds';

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

  return (
    <div className="rounded-xl border border-line bg-surface px-4 pt-3 pb-2 shadow-sm focus-within:border-gold/60 transition-colors">
      <textarea
        ref={ref}
        rows={2}
        value={text}
        autoFocus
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
      <div className="mt-1 flex items-center gap-1">
        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setKind(null)}
            className={`rounded-md px-1.5 py-0.5 text-[11px] transition-colors ${kind === null ? 'bg-selected text-foreground font-medium' : 'text-subtle hover:bg-hover2'}`}
            title={t('spark-kind-auto-desc')}
          >
            <Icon icon="mingcute:sparkles-line" width={12} className="mr-0.5 inline -mt-px" />
            {t('spark-kind-auto')}
          </button>
          {SPARK_KINDS.map((k) => (
            <button
              key={k}
              onClick={() => setKind(kind === k ? null : k)}
              className={`rounded-md px-1.5 py-0.5 text-[11px] transition-colors ${kind === k ? `${KIND_META[k].cls} font-medium` : 'text-subtle hover:bg-hover2'}`}
            >
              <Icon icon={KIND_META[k].icon} width={12} className="mr-0.5 inline -mt-px" />
              {t(`spark-kind-${k}`)}
            </button>
          ))}
        </div>
        <span className="ml-auto hidden sm:inline text-[11px] text-subtle">{isMac ? '⌘↩' : 'Ctrl+↩'}</span>
        <Button size="sm" color="primary" className="h-7 min-w-0 px-3" isDisabled={!text.trim()} isLoading={busy} onPress={save}>
          {t('spark-save')}
        </Button>
      </div>
    </div>
  );
};
