import { makeAutoObservable, runInAction } from 'mobx';
import { Store } from './standard/base';
import { StorageState } from './standard/StorageState';
import { RootStore } from './root';
import { ToastPlugin } from './module/Toast/Toast';
import { NotebookStore } from './notebookStore';
import { api } from '@/lib/trpc';
import { NoteType } from '@shared/lib/types';
import { noteOutline } from '@shared/lib/noteOutline';

export type NoteListItem = Awaited<ReturnType<typeof api.notebooks.noteList.mutate>>['items'][number];
export type NoteView = 'all' | 'recent' | 'pinned' | 'unfiled';
export type NoteSort = 'updated' | 'created' | 'title';
export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const PAGE_SIZE = 50;

/** State of the three-pane notes workspace (/notes). */
export class NoteWorkspaceStore implements Store {
  sid = 'NoteWorkspaceStore';

  notebookId: number | null = null;
  view: NoteView = 'all';
  searchText = '';
  sort = new StorageState<NoteSort>({ key: 'xishi-note-sort', default: 'updated' });

  items: NoteListItem[] = [];
  total = 0;
  page = 1;
  loading = false;
  selectedId: number | null = null;
  saveState: SaveState = 'idle';
  lastSavedAt: Date | null = null;

  private requestSeq = 0;

  constructor() {
    makeAutoObservable(this);
  }

  get hasMore() {
    return this.view !== 'recent' && this.items.length < this.total;
  }

  setScope(notebookId: number | null, view: NoteView) {
    if (this.notebookId === notebookId && this.view === view) return false;
    this.notebookId = notebookId;
    this.view = notebookId == null ? view : 'all';
    return true;
  }

  async load(reset = true) {
    const seq = ++this.requestSeq;
    const page = reset ? 1 : this.page + 1;
    this.loading = true;
    try {
      const res = await api.notebooks.noteList.mutate({
        notebookId: this.notebookId,
        view: this.view,
        searchText: this.searchText,
        sort: (this.sort.value ?? 'updated') as NoteSort,
        page,
        size: PAGE_SIZE,
      });
      if (seq !== this.requestSeq) return;
      runInAction(() => {
        this.items = reset ? res.items : [...this.items, ...res.items.filter((i) => !this.items.some((x) => x.id === i.id))];
        this.total = res.total;
        this.page = page;
      });
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      if (seq === this.requestSeq) runInAction(() => (this.loading = false));
    }
  }

  /** Keeps the list row in step with the editor without refetching. */
  patchLocal(id: number, patch: Partial<NoteListItem> & { content?: string }) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    const { content, ...rest } = patch;
    Object.assign(item, rest, content != null ? noteOutline(content) : {});
  }

  async createNote() {
    try {
      const note: any = await api.notes.upsert.mutate({
        content: '',
        type: NoteType.NOTE,
        ...(this.notebookId != null ? { notebookId: this.notebookId } : {}),
      } as any);
      const nb = this.notebookId != null ? RootStore.Get(NotebookStore).notebookList.value?.find((n) => n.id === this.notebookId) : null;
      runInAction(() => {
        this.items.unshift({
          id: note.id,
          title: '',
          snippet: '',
          type: NoteType.NOTE,
          isTop: false,
          notebookId: this.notebookId,
          notebookName: nb?.name ?? null,
          createdAt: new Date(note.createdAt ?? Date.now()),
          updatedAt: new Date(note.updatedAt ?? Date.now()),
        });
        this.total++;
      });
      RootStore.Get(NotebookStore).refresh();
      return note.id as number;
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      return null;
    }
  }

  async saveContent(id: number, content: string) {
    this.saveState = 'saving';
    try {
      const note: any = await api.notes.upsert.mutate({ id, content } as any);
      runInAction(() => {
        this.saveState = 'saved';
        this.lastSavedAt = new Date();
        this.patchLocal(id, { content, updatedAt: new Date(note?.updatedAt ?? Date.now()) });
      });
      return true;
    } catch (e: any) {
      runInAction(() => (this.saveState = 'error'));
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      return false;
    }
  }

  async setPinned(id: number, isTop: boolean) {
    await api.notes.upsert.mutate({ id, isTop } as any);
    runInAction(() => this.patchLocal(id, { isTop }));
  }

  async moveTo(id: number, notebookId: number | null) {
    await RootStore.Get(NotebookStore).moveNotes([id], notebookId);
    const nb = notebookId != null ? RootStore.Get(NotebookStore).notebookList.value?.find((n) => n.id === notebookId) : null;
    runInAction(() => this.patchLocal(id, { notebookId, notebookName: nb?.name ?? null }));
    // it may no longer belong to the current list
    await this.load(true);
  }

  async trash(id: number) {
    await api.notes.upsert.mutate({ id, isRecycle: true } as any);
    runInAction(() => {
      const idx = this.items.findIndex((i) => i.id === id);
      if (idx >= 0) this.items.splice(idx, 1);
      this.total = Math.max(0, this.total - 1);
      if (this.selectedId === id) this.selectedId = null;
    });
    RootStore.Get(NotebookStore).refresh();
  }
}
