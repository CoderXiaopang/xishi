import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { eventBus } from '@/lib/event';

const SAVE_MS = 800;

/**
 * The note's own title, above the body. Empty means "use the first line",
 * which is shown as the placeholder. Saves while typing and on blur.
 */
export const TitleInput = ({ initial, placeholder, onSave }: { initial: string; placeholder: string; onSave: (title: string) => Promise<boolean> | void }) => {
  const [value, setValue] = useState(initial);
  const saved = useRef(initial);
  const timer = useRef<any>();
  const ref = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(initial);
  latest.current = value;

  const flush = (v = latest.current) => {
    clearTimeout(timer.current);
    const next = v.replace(/\s+/g, ' ').trim();
    if (next === saved.current) return;
    saved.current = next;
    onSave(next);
  };

  // grow with the text instead of scrolling
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  // switching notes or closing the pane saves what was typed
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      maxLength={500}
      placeholder={placeholder}
      spellCheck={false}
      className="w-full resize-none overflow-hidden bg-transparent text-[28px] font-bold leading-[1.3] tracking-tight text-foreground outline-none placeholder:text-subtle/70"
      onChange={(e) => {
        const v = e.target.value.replace(/\n/g, '');
        setValue(v);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => flush(v), SAVE_MS);
      }}
      onBlur={() => flush()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) {
          e.preventDefault();
          flush();
          eventBus.emit('editor:focus');
        }
      }}
    />
  );
};
