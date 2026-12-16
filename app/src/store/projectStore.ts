import { makeAutoObservable, runInAction } from 'mobx';
import { Store } from './standard/base';
import { PromiseState } from './standard/PromiseState';
import { RootStore } from './root';
import { ToastPlugin } from './module/Toast/Toast';
import { api } from '@/lib/trpc';

export type ProjectItem = Awaited<ReturnType<typeof api.projects.list.query>>[number];
export type ProjectDetail = Awaited<ReturnType<typeof api.projects.detail.query>>;
export type ProjectStatus = ProjectItem['status'];

/** Projects: the list (with counts) and the one that is open. */
export class ProjectStore implements Store {
  sid = 'ProjectStore';

  list = new PromiseState({ function: async () => api.projects.list.query() });
  detail: ProjectDetail | null = null;
  detailLoading = false;
  private seq = 0;

  constructor() {
    makeAutoObservable(this);
  }

  get active() {
    return (this.list.value ?? []).filter((p) => p.status === 'active');
  }

  async loadDetail(id: number | null) {
    const seq = ++this.seq;
    if (id == null) {
      this.detail = null;
      return;
    }
    if (this.detail?.id !== id) this.detailLoading = true;
    try {
      const d = await api.projects.detail.query({ id });
      if (seq === this.seq) runInAction(() => (this.detail = d));
    } catch (e: any) {
      if (seq === this.seq) runInAction(() => (this.detail = null));
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      if (seq === this.seq) runInAction(() => (this.detailLoading = false));
    }
  }

  /** Reload the list and the open project. */
  async refresh() {
    await Promise.all([this.list.call(), this.detail ? this.loadDetail(this.detail.id) : null]);
  }

  private async run<T>(p: Promise<T>) {
    try {
      const r = await p;
      await this.refresh();
      return r;
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
      return undefined;
    }
  }

  create(input: { name: string; icon?: string; description?: string }) {
    return this.run(api.projects.create.mutate(input as any));
  }
  update(input: { id: number; name?: string; icon?: string; color?: string; description?: string; status?: ProjectStatus; dueAt?: Date | null }) {
    return this.run(api.projects.update.mutate(input));
  }
  remove(id: number) {
    return this.run(api.projects.delete.mutate({ id }));
  }
  addNotes(projectId: number, noteIds: number[]) {
    return this.run(api.projects.addNotes.mutate({ projectId, noteIds }));
  }
  removeNote(projectId: number, noteId: number) {
    return this.run(api.projects.removeNote.mutate({ projectId, noteId }));
  }
  addLink(projectId: number, url: string, title: string) {
    return this.run(api.projects.addLink.mutate({ projectId, url, title }));
  }
  removeLink(id: number) {
    return this.run(api.projects.removeLink.mutate({ id }));
  }
}
