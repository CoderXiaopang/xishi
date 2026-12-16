import { makeAutoObservable, runInAction } from 'mobx';
import { Store } from './standard/base';
import { StorageState } from './standard/StorageState';
import { RootStore } from './root';
import { ToastPlugin } from './module/Toast/Toast';
import { NotebookStore } from './notebookStore';
import { api } from '@/lib/trpc';
import { NoteType } from '@shared/lib/types';
import { noteListOutline, noteOutline } from '@shared/lib/noteOutline';
import { appendTag, countWords } from '@shared/lib/noteStats';
import i18n from '@/lib/i18n';

export type NoteListItem = Awaited<ReturnType<typeof api.notebooks.noteList.mutate>>['items'][number];
export type NoteView = 'all' | 'recent' | 'pinned' | 'unfiled' | 'starred' | 'reminders';
export type NoteSort = 'updated' | 'created' | 'title';
export type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const PAGE_SIZE = 50;

/** State of the three-pane notes workspace (/notes). */
export class NoteWorkspaceStore implements Store {
  sid = 'NoteWorkspaceStore';

  notebookId: number | null = null;
  /** a drawer: all its notebooks */
  shelfId: number | null = null;
  /** a smart notebook */
  smartId: number | null = null;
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

  /** multi-select mode in the list */
  selecting = false;
  checked: number[] = [];
  /** bumped when the open note was changed elsewhere (e.g. a bulk action) so the editor reloads it */
  openNoteVersion = 0;

  private requestSeq = 0;

  constructor() {
    makeAutoObservable(this);
  }

  get hasMore() {
    return this.view !== 'recent' && this.items.length < this.total;
  }

  setScope(notebookId: number | null, view: NoteView, shelfId: number | null = null, smartId: number | null = null) {
    if (this.notebookId === notebookId && this.view === view && this.shelfId === shelfId && this.smartId === smartId) return false;
    this.notebookId = notebookId;
    this.shelfId = notebookId == null ? shelfId : null;
    this.smartId = notebookId == null && shelfId == null ? smartId : null;
    this.view = notebookId == null && this.shelfId == null && this.smartId == null ? view : 'all';
    return true;
  }

  async load(reset = true) {
    const seq = ++this.requestSeq;
    const page = reset ? 1 : this.page + 1;
    this.loading = true;
    try {
      const res = await api.notebooks.noteList.mutate({
        notebookId: this.notebookId,
        shelfId: this.shelfId,
        smartId: this.smartId,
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

  /** Make the editor load the open note again (after it was changed elsewhere, e.g. a restore). */
  reloadOpenNote() {
    this.openNoteVersion++;
  }

  /** Set or clear the reminder of some notes. */
  async setReminder(ids: number[], remindAt: Date | null) {
    for (const id of ids) this.patchLocal(id, { remindAt });
    try {
      await api.reminders.set.mutate({ noteIds: ids, remindAt });
      if (this.view === 'reminders') await this.load(true);
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }

  /** Keeps the list row in step with the editor without refetching. */
  patchLocal(id: number, patch: Partial<NoteListItem> & { content?: string; explicitTitle?: string }) {
    const item = this.items.find((i) => i.id === id);
    if (!item) return;
    const { content, explicitTitle, ...rest } = patch;
    Object.assign(item, rest, content != null ? { ...noteListOutline(explicitTitle ?? '', content), wordCount: countWords(content) } : {});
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
          isStarred: false,
          color: '',
          wordCount: 0,
          remindAt: null,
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

  async saveTitle(id: number, title: string, content: string) {
    this.saveState = 'saving';
    try {
      const note: any = await api.notes.upsert.mutate({ id, title } as any);
      runInAction(() => {
        this.saveState = 'saved';
        this.lastSavedAt = new Date();
        this.patchLocal(id, { content, explicitTitle: title, updatedAt: new Date(note?.updatedAt ?? Date.now()) });
      });
      return true;
    } catch (e: any) {
      runInAction(() => (this.saveState = 'error'));
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      return false;
    }
  }

  async setFlags(ids: number[], flags: { isStarred?: boolean; color?: string }) {
    if (!ids.length) return;
    try {
      await api.notebooks.setNoteFlags.mutate({ noteIds: ids, ...flags });
      runInAction(() => ids.forEach((id) => this.patchLocal(id, flags)));
      if (this.view === 'starred' && flags.isStarred === false) await this.load(true);
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  }

  /** Copy of a note (text, title, notebook; attachments stay with the original). */
  async duplicate(id: number) {
    try {
      const src: any = await api.notes.detail.mutate({ id });
      if (!src) return null;
      const baseTitle = (src.title || noteOutline(src.content).title || i18n.t('untitled')).slice(0, 480);
      const copy: any = await api.notes.upsert.mutate({
        content: src.content ?? '',
        type: src.type,
        title: `${baseTitle} ${i18n.t('copy-suffix')}`,
        ...(src.notebookId != null ? { notebookId: src.notebookId } : {}),
      } as any);
      if (src.color || src.isStarred) await api.notebooks.setNoteFlags.mutate({ noteIds: [copy.id], color: src.color || undefined, isStarred: src.isStarred || undefined });
      await this.load(true);
      RootStore.Get(NotebookStore).refresh();
      return copy.id as number;
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      return null;
    }
  }

  // ---------- multi-select ----------
  setSelecting(on: boolean) {
    this.selecting = on;
    if (!on) this.checked = [];
  }

  toggleChecked(id: number) {
    this.checked = this.checked.includes(id) ? this.checked.filter((x) => x !== id) : [...this.checked, id];
  }

  checkAll() {
    this.checked = this.checked.length === this.items.length ? [] : this.items.map((i) => i.id);
  }

  async bulkTrash(ids: number[]) {
    if (!ids.length) return;
    await api.notes.trashMany.mutate({ ids });
    runInAction(() => {
      this.items = this.items.filter((i) => !ids.includes(i.id));
      this.total = Math.max(0, this.total - ids.length);
      if (this.selectedId != null && ids.includes(this.selectedId)) this.selectedId = null;
      this.checked = [];
    });
    RootStore.Get(NotebookStore).refresh();
  }

  /** Adds an inline #tag to each note (tags live in the text). Returns how many changed. */
  async bulkTag(ids: number[], tag: string) {
    let changed = 0;
    for (const id of ids) {
      const note: any = await api.notes.detail.mutate({ id });
      if (!note) continue;
      const next = appendTag(note.content ?? '', tag);
      if (next === note.content) continue;
      await api.notes.upsert.mutate({ id, content: next } as any);
      changed++;
    }
    runInAction(() => {
      this.checked = [];
      if (this.selectedId != null && ids.includes(this.selectedId)) this.openNoteVersion++;
    });
    await this.load(true);
    return changed;
  }

  async saveContent(id: number, content: string, explicitTitle = '') {
    this.saveState = 'saving';
    try {
      const note: any = await api.notes.upsert.mutate({ id, content } as any);
      runInAction(() => {
        this.saveState = 'saved';
        this.lastSavedAt = new Date();
        this.patchLocal(id, { content, explicitTitle, updatedAt: new Date(note?.updatedAt ?? Date.now()) });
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
