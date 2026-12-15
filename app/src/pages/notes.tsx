import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMediaQuery } from 'usehooks-ts';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { NotebookStore } from '@/store/notebookStore';
import { NoteView, NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { NoteListPane } from '@/components/Notes/NoteListPane';
import { NotePane } from '@/components/Notes/NotePane';

const VIEWS: NoteView[] = ['all', 'recent', 'pinned', 'unfiled', 'starred', 'reminders'];

/** Three-pane notes workspace: sidebar notebook tree | note list | editor. */
const NotesPage = observer(() => {
  const ws = RootStore.Get(NoteWorkspaceStore);
  const blinko = RootStore.Get(BlinkoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isPc = useMediaQuery('(min-width: 768px)');

  const nbParam = params.get('notebookId');
  const notebookId = nbParam ? Number(nbParam) : null;
  const viewParam = params.get('view') as NoteView | null;
  const view: NoteView = viewParam && VIEWS.includes(viewParam) ? viewParam : 'all';
  const shelfId = Number(params.get('shelfId')) || null;
  const smartId = Number(params.get('smartId')) || null;
  const idParam = params.get('id');
  const selectedId = idParam ? Number(idParam) : null;

  const go = (next: { notebookId?: number | null; view?: NoteView; id?: number | null }) => {
    const scopeChange = next.notebookId !== undefined || next.view !== undefined;
    const id = next.id !== undefined ? next.id : selectedId;
    // opening a note keeps the current scope (notebook, view, drawer or smart notebook)
    const q = scopeChange ? new URLSearchParams() : new URLSearchParams(params);
    if (scopeChange) {
      const nb = next.notebookId !== undefined ? next.notebookId : notebookId;
      const v = next.view ?? (next.notebookId !== undefined ? 'all' : view);
      if (nb != null) q.set('notebookId', String(nb));
      else if (v !== 'all') q.set('view', v);
    }
    q.delete('id');
    if (id != null) q.set('id', String(id));
    navigate(`/notes${q.toString() ? `?${q}` : ''}`, { replace: next.id !== undefined && next.notebookId === undefined && next.view === undefined });
  };

  useEffect(() => {
    if (!notebooks.notebookList.value) notebooks.refresh();
  }, []);

  // list scope follows the URL; the sidebar highlights the open notebook
  useEffect(() => {
    blinko.noteListFilterConfig.notebookId = notebookId;
    ws.setScope(notebookId, view, shelfId, smartId);
    ws.setSelecting(false);
    ws.load(true);
  }, [notebookId, view, shelfId, smartId]);

  useEffect(() => () => void (blinko.noteListFilterConfig.notebookId = null), []);

  useEffect(() => {
    ws.selectedId = selectedId;
  }, [selectedId]);

  const showList = isPc || selectedId == null;
  const showNote = isPc || selectedId != null;

  return (
    <div className={`flex h-full min-h-0 ${isPc ? '' : 'pt-16'}`}>
      {showList && (
        <NoteListPane
          className={isPc ? 'w-[320px] shrink-0 border-r border-line bg-list' : 'flex-1 min-w-0 bg-list'}
          onOpen={(id) => go({ id })}
          onOpenNotebook={(nb, v) => go({ notebookId: nb, view: v ?? 'all', id: null })}
        />
      )}
      {showNote && <NotePane className="flex-1 min-w-0" noteId={selectedId} onOpenNote={(id) => go({ id })} onBack={isPc ? undefined : () => go({ id: null })} />}
    </div>
  );
});

export default NotesPage;
