import { DiffLine } from '@shared/lib/lineDiff';

/** Line diff: added lines green, removed lines red and struck through. */
export const DiffView = ({ lines }: { lines: DiffLine[] }) => (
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
