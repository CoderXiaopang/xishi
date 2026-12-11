import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { reaction } from 'mobx';
import dayjs from 'dayjs';
import { Button, Spinner, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { NotebookStore } from '@/store/notebookStore';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { BlinkoEditor } from '@/components/BlinkoEditor';
import { Icon } from '@/components/Common/Iconify/icons';
import { showMoveToNotebookDialog } from '@/components/Notebook/NotebookDialogs';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { api } from '@/lib/trpc';
import { _ } from '@/lib/lodash';

const AUTOSAVE_MS = 1200;
const VIEW_MODE_KEY = 'blinko-editor-view-mode';

/** Rich (WYSIWYG) editing while the workspace is open, restoring the user's choice afterwards. */
function useWysiwygWhileMounted() {
  const original = useRef<string | null>(null);
  if (original.current === null) {
    original.current = localStorage.getItem(VIEW_MODE_KEY) ?? '';
    localStorage.setItem(VIEW_MODE_KEY, 'wysiwyg');
  }
  useEffect(
    () => () => {
      if (original.current) localStorage.setItem(VIEW_MODE_KEY, original.current);
      else localStorage.removeItem(VIEW_MODE_KEY);
    },
    [],
  );
}

export const NotePane = observer(({ noteId, onBack, className }: { noteId: number | null; onBack?: () => void; className?: string }) => {
  const { t } = useTranslation();
  const blinko = RootStore.Get(BlinkoStore);
  const ws = RootStore.Get(NoteWorkspaceStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  useWysiwygWhileMounted();

  // load the note into the shared "currently edited" slot the editor works on
  useEffect(() => {
    if (noteId == null) {
      setLoadedId(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api.notes.detail
      .mutate({ id: noteId })
      .then((note: any) => {
        if (cancelled || !note) return;
        // drop any stale local draft: the workspace saves continuously
        blinko.editContentStorage.removeByFind((d) => Number(d.id) === noteId);
        blinko.curSelectedNote = _.cloneDeep(note);
        ws.saveState = 'idle';
        setLoadedId(noteId);
      })
      .catch(() => !cancelled && setLoadedId(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [noteId]);

  // debounced auto-save of whatever the editor writes into curSelectedNote.content
  useEffect(() => {
    if (loadedId == null) return;
    let lastSaved = blinko.curSelectedNote?.content ?? '';
    let timer: any;
    const flush = () => {
      clearTimeout(timer);
      const note = blinko.curSelectedNote;
      if (!note || note.id !== loadedId || note.content === lastSaved) return;
      const content = note.content;
      ws.saveContent(loadedId, content).then((ok) => {
        if (!ok) return;
        lastSaved = content;
        blinko.editContentStorage.removeByFind((d) => Number(d.id) === loadedId);
      });
    };
    const dispose = reaction(
      () => (blinko.curSelectedNote?.id === loadedId ? blinko.curSelectedNote?.content : undefined),
      (content) => {
        if (content == null || content === lastSaved) return;
        ws.saveState = 'dirty';
        clearTimeout(timer);
        timer = setTimeout(flush, AUTOSAVE_MS);
      },
    );
    const onLeave = () => flush();
    window.addEventListener('beforeunload', onLeave);
    return () => {
      dispose();
      window.removeEventListener('beforeunload', onLeave);
      flush(); // save before switching notes
    };
  }, [loadedId]);

  if (noteId == null) {
    return (
      <div className={`flex flex-col items-center justify-center gap-3 text-desc ${className ?? ''}`}>
        <Icon icon="hugeicons:note-edit" width={48} />
        <div className="text-sm">{t('select-a-note')}</div>
      </div>
    );
  }

  const note = loadedId === noteId ? blinko.curSelectedNote : null;
  const listItem = ws.items.find((i) => i.id === noteId);
  const nbName = note?.notebookId != null ? notebooks.notebookList.value?.find((n) => n.id === note.notebookId)?.name : null;
  const isTop = listItem?.isTop ?? note?.isTop ?? false;

  const saveLabel =
    ws.saveState === 'saving' || ws.saveState === 'dirty'
      ? t('saving')
      : ws.saveState === 'error'
        ? t('save-failed')
        : note?.updatedAt
          ? `${t('saved')} · ${dayjs(ws.lastSavedAt ?? note.updatedAt).format('MM-DD HH:mm')}`
          : '';

  return (
    <div className={`flex flex-col min-h-0 ${className ?? ''}`}>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border/60 min-h-[48px]">
        {onBack && (
          <Button isIconOnly size="sm" variant="light" onPress={onBack}>
            <Icon icon="tabler:arrow-left" width={18} />
          </Button>
        )}
        <Button
          size="sm"
          variant="light"
          className="text-desc max-w-[220px] min-w-[76px] shrink"
          startContent={<Icon icon="mingcute:folder-line" width={15} />}
          onPress={() =>
            note &&
            showMoveToNotebookDialog([note.id!], note.notebookId ?? null, async () => {
              const fresh: any = await api.notes.detail.mutate({ id: note.id! });
              if (blinko.curSelectedNote?.id === fresh?.id) blinko.curSelectedNote!.notebookId = fresh.notebookId;
              ws.load(true);
            })
          }
        >
          <span className="truncate">{nbName ?? t('no-notebook')}</span>
        </Button>
        <span className={`text-xs whitespace-nowrap hidden 2xl:inline ${ws.saveState === 'error' ? 'text-danger' : 'text-ignore'}`}>{saveLabel}</span>
        {/* narrow screens: just a dot for the save state */}
        <span
          title={saveLabel}
          className={`2xl:hidden w-1.5 h-1.5 rounded-full shrink-0 ${ws.saveState === 'error' ? 'bg-danger' : ws.saveState === 'saving' || ws.saveState === 'dirty' ? 'bg-warning animate-pulse' : 'bg-success/70'}`}
        />
        <div className="ml-auto flex items-center gap-1 shrink-0">
          {note && <div id={`editor-top-toolbar-${note.id}`} className="flex items-center" />}
          <Tooltip content={isTop ? t('cancel-top') : t('top')}>
            <Button isIconOnly size="sm" variant="light" onPress={() => note && ws.setPinned(note.id!, !isTop)}>
              <Icon icon={isTop ? 'solar:pin-bold' : 'solar:pin-linear'} width={17} className={isTop ? 'text-primary' : ''} />
            </Button>
          </Tooltip>
          <Tooltip content={t('move-to-trash')}>
            <Button
              isIconOnly
              size="sm"
              variant="light"
              onPress={() =>
                note &&
                showTipsDialog({
                  title: t('move-to-trash'),
                  content: t('move-to-trash-confirm'),
                  onConfirm: async () => {
                    RootStore.Get(DialogStandaloneStore).close();
                    await ws.trash(note.id!);
                    onBack?.();
                  },
                })
              }
            >
              <Icon icon="hugeicons:delete-02" width={17} />
            </Button>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {loading && !note ? (
          <div className="flex justify-center pt-16">
            <Spinner />
          </div>
        ) : note ? (
          <div className="h-full max-w-[920px] mx-auto px-2 md:px-6 pt-2 xishi-doc-editor">
            <BlinkoEditor key={`ws-editor-${note.id}`} mode="edit" withoutOutline showTopToolbar onSended={() => ws.load(true)} />
          </div>
        ) : null}
      </div>
    </div>
  );
});
