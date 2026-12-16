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
import { TitleInput } from './TitleInput';
import { ColorPicker } from './NoteColor';
import { ReminderButton } from './ReminderButton';
import { showNoteVersions } from './NoteVersions';
import { NoteLinks, openLinkTitle } from './NoteLinks';
import { DailyAgenda, showSaveAsTemplate } from './Templates';
import { linkAtOffset } from '@shared/lib/wikiLinks';
import { showNoteProjects } from '@/components/Projects/ProjectDialogs';
import { exportMarkdown, exportPdf } from './noteExport';
import { BlinkoShareDialog } from '@/components/BlinkoShareDialog';
import { DialogStore } from '@/store/module/Dialog';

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

/**
 * Vditor draws its formatting toolbar inside the editor. Move that element into the
 * fixed toolbar row (its listeners travel with it), and put it back on cleanup so
 * Vditor can tear itself down normally.
 */
function useHoistedFormatToolbar(body: React.RefObject<HTMLDivElement>, slot: React.RefObject<HTMLDivElement>, key: string) {
  useEffect(() => {
    const host = body.current;
    const target = slot.current;
    if (!host || !target) return;
    let moved: { el: HTMLElement; home: HTMLElement; next: Node | null } | null = null;
    const hoist = () => {
      const tb = host.querySelector<HTMLElement>('.vditor-toolbar');
      if (!tb || tb === moved?.el) return;
      restore();
      const home = tb.parentElement as HTMLElement;
      moved = { el: tb, home, next: tb.nextSibling };
      // keep Vditor's theme styles, which are scoped by the editor root's classes
      target.className = `xishi-fmt-slot flex shrink-0 items-center ${Array.from(home.classList).filter((c) => c.startsWith('vditor--') || c.startsWith('vditor-theme')).join(' ')}`;
      target.appendChild(tb);
    };
    const restore = () => {
      if (!moved) return;
      if (moved.home.isConnected) moved.home.insertBefore(moved.el, moved.next && moved.next.parentNode === moved.home ? moved.next : moved.home.firstChild);
      else moved.el.remove();
      moved = null;
    };
    hoist();
    const obs = new MutationObserver(hoist);
    obs.observe(host, { childList: true, subtree: true });
    return () => {
      obs.disconnect();
      restore();
    };
  }, [key]);
}

export const NotePane = observer(({ noteId, onBack, onOpenNote, className }: { noteId: number | null; onBack?: () => void; onOpenNote?: (id: number) => void; className?: string }) => {
  const { t } = useTranslation();
  const blinko = RootStore.Get(BlinkoStore);
  const ws = RootStore.Get(NoteWorkspaceStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [loadedId, setLoadedId] = useState<number | null>(null);
  // bumps on every (re)load so autosave starts from what was just loaded
  const [loadSeq, setLoadSeq] = useState(0);
  const [loading, setLoading] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const fmtSlot = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useHoistedFormatToolbar(bodyRef, fmtSlot, `${loadedId}-${ws.openNoteVersion}`);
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
        setLoadSeq((n) => n + 1);
      })
      .catch(() => !cancelled && setLoadedId(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [noteId, ws.openNoteVersion]);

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
      ws.saveContent(loadedId, content, note.title ?? '').then((ok) => {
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
  }, [loadedId, loadSeq]);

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
  const title = note?.title || listItem?.title || noteOutline(content).title || t('untitled');

  const moveNote = () =>
    note &&
    showMoveToNotebookDialog([note.id!], note.notebookId ?? null, async () => {
      const fresh: any = await api.notes.detail.mutate({ id: note.id! });
      if (blinko.curSelectedNote?.id === fresh?.id) blinko.curSelectedNote!.notebookId = fresh.notebookId;
      ws.load(true);
    });

  const openVersions = () => {
    if (!note) return;
    const id = note.id!;
    showNoteVersions({
      noteId: id,
      current: content,
      currentTitle: note.title ?? '',
      onRestored: () => {
        ws.reloadOpenNote();
        ws.load(true);
      },
    });
  };

  const openShare = () => {
    if (!note) return;
    RootStore.Get(DialogStore).setData({
      isOpen: true,
      size: 'md',
      title: t('share'),
      content: (
        <BlinkoShareDialog
          defaultSettings={{
            shareUrl: note.shareEncryptedUrl ? `${window.location.origin}/share/${note.shareEncryptedUrl}` : undefined,
            expiryDate: note.shareExpiryDate ?? undefined,
            password: note.sharePassword ?? '',
            isShare: note.isShare,
          }}
        />
      ),
    });
  };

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

  const isStarred = listItem?.isStarred ?? note?.isStarred ?? false;
  const color = listItem?.color ?? note?.color ?? '';
  const setFlags = (flags: { isStarred?: boolean; color?: string }) => {
    if (!note) return;
    Object.assign(blinko.curSelectedNote!, flags);
    ws.setFlags([note.id!], flags);
  };
  const duplicate = async () => {
    if (!note) return;
    const id = await ws.duplicate(note.id!);
    if (id) onOpenNote?.(id);
  };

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
            {note && (
              <ReminderButton
                noteId={note.id!}
                remindAt={listItem ? listItem.remindAt : ((note as any).remindAt ?? null)}
                onChange={(d) => ((blinko.curSelectedNote as any).remindAt = d)}
              />
            )}
            <Tooltip content={isStarred ? t('unstar') : t('star')}>
              <Button isIconOnly size="sm" variant="light" onPress={() => setFlags({ isStarred: !isStarred })}>
                <Icon icon={isStarred ? 'mingcute:star-fill' : 'mingcute:star-line'} width={17} className={isStarred ? 'text-gold' : 'text-muted2'} />
              </Button>
            </Tooltip>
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
                  if (k === 'duplicate') duplicate();
                  if (k === 'history') openVersions();
                  if (k === 'template') note && showSaveAsTemplate(note.title ?? '', content);
                  if (k === 'project') note && showNoteProjects(note.id!);
                  if (k === 'share') openShare();
                  if (k === 'export-md') note && exportMarkdown(note.title ?? '', content, title);
                  if (k === 'export-pdf') note && exportPdf(note.title ?? '', content, title);
                }}
              >
                <DropdownItem key="color" isReadOnly className="cursor-default data-[hover=true]:bg-transparent" textValue="color">
                  <div className="text-[12px] text-subtle mb-1.5">{t('color-label')}</div>
                  <ColorPicker value={color} onChange={(c) => setFlags({ color: c })} />
                </DropdownItem>
                <DropdownItem key="move" startContent={<Icon icon="mingcute:folder-line" width={16} />}>
                  {t('move-to-notebook')}
                </DropdownItem>
                <DropdownItem key="duplicate" startContent={<Icon icon="hugeicons:copy-01" width={16} />}>
                  {t('duplicate-note')}
                </DropdownItem>
                <DropdownItem key="project" startContent={<Icon icon="hugeicons:folder-library" width={16} />}>
                  {t('add-to-project')}
                </DropdownItem>
                <DropdownItem key="template" startContent={<Icon icon="mingcute:layout-3-line" width={16} />}>
                  {t('save-as-template')}
                </DropdownItem>
                <DropdownItem key="history" startContent={<Icon icon="mingcute:history-line" width={16} />}>
                  {t('version-history')}
                </DropdownItem>
                <DropdownItem key="share" startContent={<Icon icon="mingcute:share-forward-line" width={16} />}>
                  {t('share')}
                </DropdownItem>
                <DropdownItem key="export-md" startContent={<Icon icon="mingcute:markdown-line" width={16} />}>
                  {t('export-markdown')}
                </DropdownItem>
                <DropdownItem key="export-pdf" showDivider startContent={<Icon icon="mingcute:pdf-line" width={16} />}>
                  {t('export-pdf')}
                </DropdownItem>
                <DropdownItem key="trash" className="text-danger" color="danger" startContent={<Icon icon="hugeicons:delete-02" width={16} />}>
                  {t('move-to-trash')}
                </DropdownItem>
              </DropdownMenu>
            </Dropdown>
          </div>
        </div>

        {note && (
          <div className="xishi-note-toolbar flex h-10 min-h-10 items-center gap-1 border-b border-line px-3 overflow-x-auto hide-scrollbar">
            {/* the editor's formatting buttons are moved here, so there is one toolbar row */}
            <div ref={fmtSlot} className="xishi-fmt-slot flex shrink-0 items-center" />
            <span className="mx-1 h-4 w-px shrink-0 bg-line" />
            <div id={`editor-top-toolbar-${note.id}`} className="flex min-w-0 flex-1 items-center" />
          </div>
        )}
        <div className="relative flex-1 min-h-0 overflow-hidden">
          {loading && !note ? (
            <div className="flex justify-center pt-16">
              <Spinner />
            </div>
          ) : note ? (
            <div className="flex h-full flex-col">
              <div className="mx-auto w-full max-w-[860px] px-6 md:px-12 pt-6">
                <TitleInput
                  key={`title-${note.id}-${loadSeq}`}
                  initial={note.title ?? ''}
                  placeholder={noteOutline(content).title || t('untitled')}
                  onSave={(v) => {
                    // may run after switching notes (unmount flush): only touch this note
                    const id = note.id!;
                    const cur = blinko.curSelectedNote?.id === id ? blinko.curSelectedNote : null;
                    if (cur) cur.title = v;
                    return ws.saveTitle(id, v, cur?.content ?? content);
                  }}
                />
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-subtle">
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
                {(note as any).metadata?.xishiDaily && <DailyAgenda date={(note as any).metadata.xishiDaily} />}
              </div>
              <div
                ref={bodyRef}
                className="flex-1 min-h-0 mx-auto w-full max-w-[860px] px-2 md:px-8 xishi-doc-editor"
                onClickCapture={(e) => {
                  // Cmd/Ctrl+click on a [[link]] opens that note
                  if (!(e.metaKey || e.ctrlKey)) return;
                  const pos = (document as any).caretRangeFromPoint?.(e.clientX, e.clientY) as Range | undefined;
                  const node = pos?.startContainer;
                  if (!node || node.nodeType !== Node.TEXT_NODE) return;
                  const link = linkAtOffset(node.textContent ?? '', pos!.startOffset);
                  if (!link) return;
                  e.preventDefault();
                  e.stopPropagation();
                  openLinkTitle(link.target, (id) => onOpenNote?.(id));
                }}
              >
                <BlinkoEditor key={`ws-editor-${note.id}-${ws.openNoteVersion}`} mode="edit" withoutOutline showTopToolbar autoSave onSended={() => ws.load(true)} />
              </div>
              <NoteLinks noteId={note.id!} onOpen={(id) => onOpenNote?.(id)} />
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
      {note && aiOpen && <NoteAiPanel noteId={note.id!} content={content} onClose={() => setAiOpen(false)} onAddTags={addTags} />}
    </div>
  );
});
