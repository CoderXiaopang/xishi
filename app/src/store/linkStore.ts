import { makeAutoObservable, runInAction } from 'mobx';
import { Store } from './standard/base';
import { api } from '@/lib/trpc';
import { normTitle } from '@shared/lib/wikiLinks';

const STALE_MS = 30_000;

/** Note titles for [[link]] autocomplete and for opening a link by its title. */
export class LinkStore implements Store {
  sid = 'LinkStore';
  titles: { id: number; title: string }[] = [];
  private loadedAt = 0;
  private pending: Promise<void> | null = null;

  constructor() {
    makeAutoObservable(this);
  }

  /** Reload when older than a few seconds; the hint uses whatever is loaded meanwhile. */
  ensure(force = false) {
    if (!force && Date.now() - this.loadedAt < STALE_MS) return this.pending ?? Promise.resolve();
    this.loadedAt = Date.now();
    this.pending = api.links.titles
      .query()
      .then((t) => runInAction(() => (this.titles = t)))
      .catch(() => {})
      .finally(() => (this.pending = null));
    return this.pending;
  }

  search(q: string, limit = 8) {
    const k = normTitle(q);
    const list = this.titles.filter((t) => !k || normTitle(t.title).includes(k));
    // titles that start with what was typed come first
    return list.sort((a, b) => Number(normTitle(b.title).startsWith(k)) - Number(normTitle(a.title).startsWith(k))).slice(0, limit);
  }

  idOf(title: string) {
    const k = normTitle(title);
    return this.titles.find((t) => normTitle(t.title) === k)?.id ?? null;
  }
}
