import { makeAutoObservable } from 'mobx';
import { Store } from './standard/base';
import { PromiseCall, PromiseState } from './standard/PromiseState';
import { api } from '@/lib/trpc';

export type NotebookItem = Awaited<ReturnType<typeof api.notebooks.list.query>>[number];
export type ShelfItem = Awaited<ReturnType<typeof api.shelves.list.query>>[number];
export type SmartNotebookItem = Awaited<ReturnType<typeof api.smartNotebooks.list.query>>[number];

export type NotebookTreeNode = {
  id: number;
  name: string;
  children: NotebookTreeNode[];
  metadata: { icon: string; color: string; noteCount: number; parentId: number | null; sortOrder: number; shelfId: number | null };
};

/** HTML attribute that marks a sidebar notebook row as a drop target for dragged notes. */
export const NOTEBOOK_DROP_ATTR = 'data-notebook-drop-id';

/** Returns the notebook id under a screen point, or null when there is none. */
export function notebookIdAtPoint(x: number, y: number): number | null {
  if (typeof document === 'undefined' || !document.elementsFromPoint) return null;
  for (const el of document.elementsFromPoint(x, y)) {
    const target = (el as HTMLElement).closest?.(`[${NOTEBOOK_DROP_ATTR}]`);
    if (target) {
      const id = Number(target.getAttribute(NOTEBOOK_DROP_ATTR));
      return Number.isFinite(id) ? id : null;
    }
  }
  return null;
}

export class NotebookStore implements Store {
  sid = 'NotebookStore';

  /** Notebook currently hovered while a note card is being dragged. */
  dragHoverId: number | null = null;
  isDraggingNote = false;

  notebookList = new PromiseState({
    function: async () => api.notebooks.list.query(),
  });

  shelfList = new PromiseState({
    function: async () => api.shelves.list.query(),
  });

  smartList = new PromiseState({
    function: async () => api.smartNotebooks.list.query(),
  });

  constructor() {
    makeAutoObservable(this);
  }

  get tree(): NotebookTreeNode[] {
    const list = this.notebookList.value ?? [];
    const byParent = new Map<number | null, NotebookItem[]>();
    for (const nb of list) {
      const key = nb.parentId ?? null;
      byParent.set(key, [...(byParent.get(key) ?? []), nb]);
    }
    const build = (parentId: number | null, seen: Set<number>): NotebookTreeNode[] =>
      (byParent.get(parentId) ?? [])
        .filter((nb) => !seen.has(nb.id))
        .map((nb) => {
          const nextSeen = new Set(seen).add(nb.id);
          return {
            id: nb.id,
            name: nb.name,
            children: build(nb.id, nextSeen),
            metadata: { icon: nb.icon, color: nb.color, noteCount: nb.noteCount, parentId: nb.parentId, sortOrder: nb.sortOrder, shelfId: nb.shelfId ?? null },
          };
        });
    return build(null, new Set());
  }

  /** Top-level notebooks of one drawer (null = not in any drawer), with their sub-trees. */
  treeOf(shelfId: number | null): NotebookTreeNode[] {
    const known = new Set((this.shelfList.value ?? []).map((s) => s.id));
    // a notebook whose drawer is gone shows among the ungrouped ones
    return this.tree.filter((n) => {
      const own = n.metadata.shelfId != null && known.has(n.metadata.shelfId) ? n.metadata.shelfId : null;
      return own === shelfId;
    });
  }

  shelfNoteCount(shelfId: number) {
    const sum = (nodes: NotebookTreeNode[]): number => nodes.reduce((a, n) => a + n.metadata.noteCount + sum(n.children), 0);
    return sum(this.treeOf(shelfId));
  }

  async refreshShelves() {
    await Promise.all([this.shelfList.call(), this.smartList.call()]);
  }

  async createShelf(name: string) {
    const res = await PromiseCall(api.shelves.create.mutate({ name }));
    await this.shelfList.call();
    return res;
  }

  async updateShelf(params: { id: number; name?: string; icon?: string; sortOrder?: number }) {
    const res = await PromiseCall(api.shelves.update.mutate(params));
    await this.shelfList.call();
    return res;
  }

  async removeShelf(id: number) {
    const res = await PromiseCall(api.shelves.delete.mutate({ id }));
    await Promise.all([this.shelfList.call(), this.refresh()]);
    return res;
  }

  async moveShelf(id: number, direction: -1 | 1) {
    const list = [...(this.shelfList.value ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const i = list.findIndex((s) => s.id === id);
    const j = i + direction;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j]!, list[i]!];
    await Promise.all(list.map((s, k) => (s.sortOrder === k ? null : api.shelves.update.mutate({ id: s.id, sortOrder: k }))));
    await this.shelfList.call();
  }

  async removeSmart(id: number) {
    const res = await PromiseCall(api.smartNotebooks.delete.mutate({ id }));
    await this.smartList.call();
    return res;
  }

  get options(): { id: number; label: string }[] {
    const result: { id: number; label: string }[] = [];
    const walk = (nodes: NotebookTreeNode[], prefix: string) => {
      for (const node of nodes) {
        const label = prefix ? `${prefix} / ${node.name}` : node.name;
        result.push({ id: node.id, label });
        walk(node.children, label);
      }
    };
    walk(this.tree, '');
    return result;
  }

  findById(id: number | null | undefined) {
    if (id == null) return undefined;
    return this.notebookList.value?.find((nb) => nb.id === id);
  }

  siblingsOf(id: number) {
    const nb = this.findById(id);
    if (!nb) return [];
    return (this.notebookList.value ?? []).filter((x) => (x.parentId ?? null) === (nb.parentId ?? null));
  }

  async refresh() {
    await this.notebookList.call();
  }

  async create(name: string, parentId: number | null = null, shelfId: number | null = null) {
    const res = await PromiseCall(api.notebooks.create.mutate({ name, parentId, shelfId }));
    await this.refresh();
    return res;
  }

  async update(params: { id: number; name?: string; icon?: string; color?: string; parentId?: number | null; sortOrder?: number; shelfId?: number | null }) {
    const res = await PromiseCall(api.notebooks.update.mutate(params));
    await this.refresh();
    return res;
  }

  async remove(id: number) {
    const res = await PromiseCall(api.notebooks.delete.mutate({ id }));
    await this.refresh();
    return res;
  }

  /** Swaps the notebook with its previous (-1) or next (+1) sibling. */
  async move(id: number, direction: -1 | 1) {
    const siblings = this.siblingsOf(id).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
    const index = siblings.findIndex((x) => x.id === id);
    const other = siblings[index + direction];
    if (index < 0 || !other) return;
    // Re-number the whole sibling group so equal sortOrders cannot make swaps a no-op.
    const reordered = [...siblings];
    [reordered[index], reordered[index + direction]] = [reordered[index + direction]!, reordered[index]!];
    await Promise.all(
      reordered.map((nb, i) => (nb.sortOrder === i ? null : api.notebooks.update.mutate({ id: nb.id, sortOrder: i }))),
    );
    await this.refresh();
  }

  async moveNotes(noteIds: number[], notebookId: number | null) {
    if (noteIds.length === 0) return;
    const res = await PromiseCall(api.notebooks.moveNotes.mutate({ noteIds, notebookId }));
    await this.refresh();
    return res;
  }
}
