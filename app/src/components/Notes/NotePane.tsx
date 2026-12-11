import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useEffect, useRef, useState } from 'react';
import { reaction } from 'mobx';
import dayjs from 'dayjs';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Spinner, Tooltip } from '@heroui/react';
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
import { eventBus } from '@/lib/event';
import { noteOutline } from '@shared/lib/noteOutline';
import { appendTag, countWords, extractTags, removeTag } from '@shared/lib/noteStats';
import { NoteAiPanel } from './NoteAiPanel';
import { TagBar } from './TagBar';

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
  const [aiOpen, setAiOpen] = useState(false);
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
      if (!note || note.id !== loadedId || note.content.trimEnd() === lastSaved.trimEnd()) return;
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
        // the editor normalizes whitespace when it loads a note; that alone is not an edit
        if (content == null || content.trimEnd() === lastSaved.trimEnd()) return;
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
      <div className={`flex flex-col items-center justify-center gap-3 bg-surface text-subtle ${className ?? ''}`}>
        <Icon icon="hugeicons:note-edit" width={48} />
        <div className="text-sm">{t('select-a-note')}</div>
      </div>
    );
  }

  const note = loadedId === noteId ? blinko.curSelectedNote : null;
  const listItem = ws.items.find((i) => i.id === noteId);
  const isTop = listItem?.isTop ?? note?.isTop ?? false;

  const saveLabel =
    ws.saveState === 'saving' || ws.saveState === 'dirty'
      ? t('saving')
      : ws.saveState === 'error'
        ? t('save-failed')
        : note?.updatedAt
          ? `${t('saved')} · ${dayjs(ws.lastSavedAt ?? note.updatedAt).format('MM-DD HH:mm')}`
          : '';

  const nb = note?.notebookId != null ? notebooks.notebookList.value?.find((n) => n.id === note.notebookId) : null;
  const nbParent = nb?.parentId != null ? notebooks.notebookList.value?.find((n) => n.id === nb.parentId) : null;
  const content = note?.content ?? '';
  const tags = extractTags(content);
  const title = listItem?.title || noteOutline(content).title || t('untitled');

  const moveNote = () =>
    note &&
    showMoveToNotebookDialog([note.id!], note.notebookId ?? null, async () => {
      const fresh: any = await api.notes.detail.mutate({ id: note.id! });
      if (blinko.curSelectedNote?.id === fresh?.id) blinko.curSelectedNote!.notebookId = fresh.notebookId;
      ws.load(true);
    });

  const trashNote = () =>
    note &&
    showTipsDialog({
      title: t('move-to-trash'),
      content: t('move-to-trash-confirm'),
      onConfirm: async () => {
        RootStore.Get(DialogStandaloneStore).close();
        await ws.trash(note.id!);
        onBack?.();
      },
    });

  // tags live inline in the Markdown (#tag); edit the text through the editor so autosave picks it up
  const setContent = (next: string) => {
    if (!note || next === content) return;
    eventBus.emit('editor:replace', next);
  };
  const addTags = (names: string[]) => setContent(names.reduce((md, n) => appendTag(md, n), content));

  const crumb = 'text-[12px] text-subtle hover:text-foreground cursor-pointer truncate max-w-[160px]';

  return (
    <div className={`flex min-h-0 bg-surface ${className ?? ''}`}>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 min-h-12 items-center gap-1.5 border-b border-line px-4">
          {onBack && (
            <Button isIconOnly size="sm" variant="light" onPress={onBack}>
              <Icon icon="tabler:arrow-left" width={18} />
            </Button>
          )}
          <div className="flex min-w-0 items-center gap-1.5">
            <span className={crumb} title={t('move-to-notebook')} onClick={moveNote}>
              {nbParent ? `${nbParent.icon ? nbParent.icon + ' ' : ''}${nbParent.name}` : nb ? '' : t('no-notebook')}
            </span>
            {nbParent && <span className="text-[12px] text-subtle/60">/</span>}
            {nb && (
              <span className={crumb} title={t('move-to-notebook')} onClick={moveNote}>
                {nb.icon ? `${nb.icon} ` : ''}
                {nb.name}
              </span>
            )}
            <span className="text-[12px] text-subtle/60">/</span>
            <span className="truncate text-[12px] font-medium text-foreground">{title}</span>
          </div>
          <Tooltip content={saveLabel || t('saved')}>
            <span className="ml-1 flex shrink-0 items-center">
              {ws.saveState === 'saving' || ws.saveState === 'dirty' ? (
                <Icon icon="mingcute:loading-line" width={14} className="animate-spin text-subtle" />
              ) : ws.saveState === 'error' ? (
                <Icon icon="mingcute:warning-line" width={14} className="text-danger" />
              ) : (
                <Icon icon="mingcute:check-line" width={14} className="text-success/80" />
              )}
            </span>
          </Tooltip>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <Tooltip content={isTop ? t('cancel-top') : t('top')}>
              <Button isIconOnly size="sm" variant="light" onPress={() => note && ws.setPinned(note.id!, !isTop)}>
                <Icon icon={isTop ? 'solar:pin-bold' : 'solar:pin-linear'} width={17} className={isTop ? 'text-gold' : 'text-muted2'} />
              </Button>
            </Tooltip>
            <Tooltip content={t('ai-assistant')}>
              <Button isIconOnly size="sm" variant="light" onPress={() => setAiOpen(!aiOpen)}>
                <Icon icon="hugeicons:ai-magic" width={17} className={aiOpen ? 'text-gold' : 'text-muted2'} />
              </Button>
            </Tooltip>
            <Dropdown>
              <DropdownTrigger>
                <Button isIconOnly size="sm" variant="light" aria-label={t('more-actions')}>
                  <Icon icon="mingcute:more-2-fill" width={17} className="text-muted2" />
                </Button>
              </DropdownTrigger>
              <DropdownMenu
                onAction={(k) => {
                  if (k === 'move') moveNote();
                  if (k === 'trash') trashNote();
                }}
              >
                <DropdownItem key="move" startContent={<Icon icon="mingcute:folder-line" width={16} />}>
                  {t('move-to-notebook')}
                </DropdownItem>
                <DropdownItem key="trash" className="text-danger" color="danger" startContent={<Icon icon="hugeicons:delete-02" width={16} />}>
                  {t('move-to-trash')}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </div>
        </div>

        {note && (
          <div className="xishi-note-toolbar flex h-10 min-h-10 items-center border-b border-line px-3 overflow-x-auto hide-scrollbar">
            <div id={`editor-top-toolbar-${note.id}`} className="flex w-full items-center" />
          </div>
        )}
        <div className="relative flex-1 min-h-0 overflow-hidden">
          {loading && !note ? (
            <div className="flex justify-center pt-16">
              <Spinner />
            </div>
          ) : note ? (
            <div className="flex h-full flex-col">
              <div className="mx-auto w-full max-w-[860px] px-6 md:px-12 pt-5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-subtle">
                  <span>{t('words-count', { count: countWords(content) })}</span>
                  <span>·</span>
                  <span>
                    {t('created-at-label')} {dayjs(note.createdAt).format('YYYY/MM/DD HH:mm')}
                  </span>
                  <span>·</span>
                  <span>
                    {t('updated-at-label')} {dayjs(ws.lastSavedAt ?? note.updatedAt).format('YYYY/MM/DD HH:mm')}
                  </span>
                </div>
                <TagBar tags={tags} onAdd={(n) => addTags([n])} onRemove={(n) => setContent(removeTag(content, n))} />
              </div>
              <div className="flex-1 min-h-0 mx-auto w-full max-w-[860px] px-2 md:px-8 xishi-doc-editor">
                <BlinkoEditor key={`ws-editor-${note.id}`} mode="edit" withoutOutline showTopToolbar autoSave onSended={() => ws.load(true)} />
              </div>
            </div>
          ) : null}
          {note && !aiOpen && (
            <button
              aria-label={t('ai-assistant')}
              onClick={() => setAiOpen(true)}
              className="absolute bottom-5 right-5 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-gold text-[var(--x-rail)] shadow-lg shadow-black/30 transition-transform hover:scale-105"
            >
              <Icon icon="hugeicons:ai-magic" width={20} />
            </button>
          )}
        </div>
      </div>
      {note && aiOpen && <NoteAiPanel content={content} onClose={() => setAiOpen(false)} onAddTags={addTags} />}
    </div>
  );
});
