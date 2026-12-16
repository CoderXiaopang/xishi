/** A web link as typed by a person: add https:// when missing; only http(s) is accepted. */
export function normalizeLinkUrl(raw: string): string | null {
  let s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Short label for a link: its host without www. */
export function linkHost(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Share of tasks done, 0..1 (0 when there are none). */
export function projectProgress(done: number, total: number) {
  return total > 0 ? Math.min(1, done / total) : 0;
}
