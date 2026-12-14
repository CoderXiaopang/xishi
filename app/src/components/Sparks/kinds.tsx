import { useTranslation } from 'react-i18next';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { SPARK_KINDS, SparkKind } from '@shared/lib/sparks';

export { SPARK_KINDS };
export type { SparkKind };

export const KIND_META: Record<SparkKind, { icon: string; cls: string }> = {
  idea: { icon: 'mingcute:bulb-line', cls: 'text-amber-600 bg-amber-500/10 dark:text-amber-300' },
  question: { icon: 'mingcute:question-line', cls: 'text-sky-600 bg-sky-500/10 dark:text-sky-300' },
  fact: { icon: 'mingcute:book-2-line', cls: 'text-emerald-600 bg-emerald-500/10 dark:text-emerald-300' },
  action: { icon: 'mingcute:check-circle-line', cls: 'text-orange-600 bg-orange-500/10 dark:text-orange-300' },
  quote: { icon: 'mingcute:quote-left-line', cls: 'text-violet-600 bg-violet-500/10 dark:text-violet-300' },
  feeling: { icon: 'mingcute:heart-line', cls: 'text-pink-600 bg-pink-500/10 dark:text-pink-300' },
};
export const PENDING_META = { icon: 'mingcute:time-line', cls: 'text-subtle bg-hover2' };
export const kindMeta = (k: SparkKind | '' | undefined) => (k ? KIND_META[k] : PENDING_META);
export const kindLabelKey = (k: SparkKind | '' | undefined) => (k ? `spark-kind-${k}` : 'spark-kind-pending');

export const KindBadge = ({ kind, size = 'sm' }: { kind: SparkKind | ''; size?: 'sm' | 'xs' }) => {
  const { t } = useTranslation();
  const m = kindMeta(kind);
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md ${size === 'xs' ? 'px-1 py-px text-[10px]' : 'px-1.5 py-0.5 text-[11px]'} font-medium ${m.cls}`}>
      <Icon icon={m.icon} width={size === 'xs' ? 11 : 12} />
      {t(kindLabelKey(kind))}
    </span>
  );
};

/** A kind badge that opens a menu to change the kind. */
export const KindPicker = ({ kind, onChange }: { kind: SparkKind | ''; onChange: (k: SparkKind) => void }) => {
  const { t } = useTranslation();
  return (
    <Dropdown>
      <DropdownTrigger>
        <button className="rounded-md outline-none hover:opacity-80" onClick={(e) => e.stopPropagation()} aria-label={t('spark-change-kind')}>
          <KindBadge kind={kind} />
        </button>
      </DropdownTrigger>
      <DropdownMenu aria-label={t('spark-change-kind')} selectionMode="single" selectedKeys={kind ? [kind] : []} onAction={(k) => onChange(k as SparkKind)}>
        {SPARK_KINDS.map((k) => (
          <DropdownItem key={k} startContent={<Icon icon={KIND_META[k].icon} width={15} />} description={t(`spark-kind-${k}-desc`)}>
            {t(`spark-kind-${k}`)}
          </DropdownItem>
        ))}
      </DropdownMenu>
    </Dropdown>
  );
};
