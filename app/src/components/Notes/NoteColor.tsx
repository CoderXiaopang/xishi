import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/Common/Iconify/icons';

/** Colour labels for notes. Stored by key so the palette can change without migrating data. */
export const NOTE_COLORS: { key: string; hex: string }[] = [
  { key: 'red', hex: '#E5484D' },
  { key: 'orange', hex: '#F08C2E' },
  { key: 'yellow', hex: '#E3B33B' },
  { key: 'green', hex: '#3FA66B' },
  { key: 'blue', hex: '#3E8ED0' },
  { key: 'purple', hex: '#8E5CD9' },
  { key: 'gray', hex: '#8A847C' },
];

export const noteColorHex = (key?: string | null) => NOTE_COLORS.find((c) => c.key === key)?.hex ?? null;

export const ColorDot = ({ color, size = 8 }: { color?: string | null; size?: number }) => {
  const hex = noteColorHex(color);
  return hex ? <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: hex }} /> : null;
};

export const ColorPicker = ({ value, onChange }: { value: string; onChange: (key: string) => void }) => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-1.5">
      <button
        title={t('no-color')}
        aria-label={t('no-color')}
        onClick={() => onChange('')}
        className={`flex h-5 w-5 items-center justify-center rounded-full border border-line text-subtle ${!value ? 'ring-2 ring-gold ring-offset-1 ring-offset-content1' : ''}`}
      >
        <Icon icon="mingcute:forbid-circle-line" width={12} />
      </button>
      {NOTE_COLORS.map((c) => (
        <button
          key={c.key}
          title={t(`color-${c.key}`)}
          aria-label={t(`color-${c.key}`)}
          onClick={() => onChange(c.key)}
          className={`h-5 w-5 rounded-full ${value === c.key ? 'ring-2 ring-gold ring-offset-1 ring-offset-content1' : ''}`}
          style={{ background: c.hex }}
        />
      ))}
    </div>
  );
};
