import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Input, Popover, PopoverContent, PopoverTrigger } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';

/** Tag chips above the note body, with "+ Tag" to pick an existing tag or create one. */
export const TagBar = observer(({ tags, onAdd, onRemove }: { tags: string[]; onAdd: (name: string) => void; onRemove: (name: string) => void }) => {
  const { t } = useTranslation();
  const blinko = RootStore.Get(BlinkoStore);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  const all: string[] = (blinko.tagList.value?.pathTags as string[] | undefined) ?? (blinko.tagList.value?.listTags ?? []).map((x: any) => x.name);
  const query = q.trim().replace(/^#/, '');
  const options = all.filter((n) => !tags.includes(n) && (!query || n.toLowerCase().includes(query.toLowerCase()))).slice(0, 8);

  const pick = (name: string) => {
    if (!name) return;
    onAdd(name);
    setQ('');
    setOpen(false);
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span key={tag} className="group flex h-6 items-center gap-1 rounded-md bg-gold-soft px-2 text-[12px] text-gold">
          <span>#{tag}</span>
          <button aria-label={t('delete')} className="hidden group-hover:inline text-gold/70 hover:text-gold" onClick={() => onRemove(tag)}>
            <Icon icon="mingcute:close-line" width={11} />
          </button>
        </span>
      ))}
      <Popover placement="bottom-start" isOpen={open} onOpenChange={setOpen}>
        <PopoverTrigger>
          <button className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[12px] text-subtle hover:bg-hover2 hover:text-foreground">
            <Icon icon="mingcute:add-line" width={12} />
            {t('add-tag')}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[220px] p-2">
          <Input
            autoFocus
            size="sm"
            value={q}
            onValueChange={setQ}
            placeholder={t('search-tags')}
            startContent={<span className="text-subtle">#</span>}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) pick(query || options[0]);
            }}
          />
          <div className="mt-1 flex w-full flex-col">
            {options.map((n) => (
              <button key={n} className="truncate rounded px-2 py-1 text-left text-[13px] hover:bg-hover2" onClick={() => pick(n)}>
                #{n}
              </button>
            ))}
            {query && !all.includes(query) && (
              <button className="truncate rounded px-2 py-1 text-left text-[13px] text-gold hover:bg-hover2" onClick={() => pick(query)}>
                {t('create-tag')} #{query}
              </button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
});
