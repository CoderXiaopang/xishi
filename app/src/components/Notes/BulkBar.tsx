import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button, Input, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { RootStore } from '@/store';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { showMoveToNotebookDialog } from '@/components/Notebook/NotebookDialogs';
import { ColorPicker } from './NoteColor';

/** Bottom bar of the note list while selecting several notes. */
export const BulkBar = observer(() => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const toast = RootStore.Get(ToastPlugin);
  const ids = ws.checked;
  const none = ids.length === 0;
  const [tag, setTag] = useState('');
  const [tagOpen, setTagOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const addTag = () =>
    run(async () => {
      const name = tag.trim().replace(/^#/, '');
      if (!name) return;
      setTagOpen(false);
      setTag('');
      const n = await ws.bulkTag(ids, name);
      toast.success(t('bulk-tagged', { count: n }));
    });

  const iconBtn = 'min-w-8 w-8 h-8';

  return (
    <div className="flex items-center gap-1 border-t border-line bg-nav px-3 py-2">
      <button className="whitespace-nowrap text-[12px] text-muted2 hover:text-foreground" onClick={() => ws.checkAll()}>
        {ws.checked.length === ws.items.length && ws.items.length > 0 ? t('select-none') : t('select-all')}
      </button>
      <span className="ml-1 whitespace-nowrap text-[12px] text-subtle">{t('selected-count', { count: ids.length })}</span>
      <div className="ml-auto flex items-center">
        <Tooltip content={t('star')}>
          <Button isIconOnly size="sm" variant="light" className={iconBtn} isDisabled={none || busy} onPress={() => run(() => ws.setFlags(ids, { isStarred: true }))}>
            <Icon icon="mingcute:star-line" width={16} />
          </Button>
        </Tooltip>
        <Popover placement="top">
          <PopoverTrigger>
            <Button isIconOnly size="sm" variant="light" className={iconBtn} isDisabled={none || busy} aria-label={t('color-label')}>
              <Icon icon="mingcute:palette-line" width={16} />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-2">
            <ColorPicker value="" onChange={(c) => run(() => ws.setFlags(ids, { color: c }))} />
          </PopoverContent>
        </Popover>
        <Popover placement="top" isOpen={tagOpen} onOpenChange={setTagOpen}>
          <PopoverTrigger>
            <Button isIconOnly size="sm" variant="light" className={iconBtn} isDisabled={none || busy} aria-label={t('add-tag')}>
              <Icon icon="mingcute:hashtag-line" width={16} />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[220px] p-2">
            <Input
              autoFocus
              size="sm"
              value={tag}
              onValueChange={setTag}
              placeholder={t('add-tag')}
              startContent={<span className="text-subtle">#</span>}
              onKeyDown={(e) => e.key === 'Enter' && !(e.nativeEvent as any).isComposing && addTag()}
            />
          </PopoverContent>
        </Popover>
        <Tooltip content={t('move-to-notebook')}>
          <Button
            isIconOnly
            size="sm"
            variant="light"
            className={iconBtn}
            isDisabled={none || busy}
            onPress={() =>
              // the dialog moves the notes itself; afterwards refresh the list
              showMoveToNotebookDialog(ids, null, () => {
                ws.setSelecting(false);
                ws.load(true);
              })
            }
          >
            <Icon icon="mingcute:folder-line" width={16} />
          </Button>
        </Tooltip>
        <Tooltip content={t('move-to-trash')}>
          <Button
            isIconOnly
            size="sm"
            variant="light"
            className={`${iconBtn} text-danger`}
            isDisabled={none || busy}
            onPress={() =>
              showTipsDialog({
                title: t('move-to-trash'),
                content: t('bulk-trash-confirm', { count: ids.length }),
                onConfirm: async () => {
                  RootStore.Get(DialogStandaloneStore).close();
                  await run(() => ws.bulkTrash(ids));
                },
              })
            }
          >
            <Icon icon="hugeicons:delete-02" width={16} />
          </Button>
        </Tooltip>
        <Button size="sm" variant="light" className="h-8 min-w-0 px-2 text-[12px]" onPress={() => ws.setSelecting(false)}>
          {t('done')}
        </Button>
      </div>
    </div>
  );
});
