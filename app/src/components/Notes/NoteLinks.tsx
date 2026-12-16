import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { LinkStore } from '@/store/linkStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { NoteType } from '@shared/lib/types';

type Links = Awaited<ReturnType<typeof api.links.forNote.query>>;

/** Open a [[link]] by title; a title with no note yet becomes a new note with that title. */
export async function openLinkTitle(title: string, open: (id: number) => void) {
  const links = RootStore.Get(LinkStore);
  await links.ensure(true);
  const id = links.idOf(title);
  if (id) return open(id);
  try {
    const note: any = await api.notes.upsert.mutate({ content: '', title: title.slice(0, 500), type: NoteType.NOTE } as any);
    links.ensure(true);
    RootStore.Get(NoteWorkspaceStore).load(true);
    open(note.id);
  } catch (e: any) {
    RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
  }
}

/** Bottom of a note: the notes it links to, and the notes that link to it. */
export const NoteLinks = observer(({ noteId, onOpen }: { noteId: number; onOpen: (id: number) => void }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const [data, setData] = useState<Links | null>(null);
  const [open, setOpen] = useState(() => localStorage.getItem('xishi-links-open') !== '0');

  // refresh after each save: links change as you type
  useEffect(() => {
    let cancelled = false;
    api.links.forNote
      .query({ noteId })
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setData(null));
    return () => {
      cancelled = true;
    };
  }, [noteId, ws.lastSavedAt?.getTime(), ws.openNoteVersion]);

  if (!data || (!data.outgoing.length && !data.backlinks.length)) return null;
  const toggle = () => {
    setOpen(!open);
    localStorage.setItem('xishi-links-open', open ? '0' : '1');
  };

  return (
    <div className="shrink-0 border-t border-line bg-surface">
      <button onClick={toggle} className="flex w-full items-center gap-3 px-5 py-2 text-[12px] text-subtle hover:text-foreground">
        <Icon icon={open ? 'gravity-ui:caret-down' : 'gravity-ui:caret-right'} width={12} />
        <span className="flex items-center gap-1">
          <Icon icon="mingcute:link-2-line" width={13} />
          {t('links-out', { count: data.outgoing.length })}
        </span>
        <span className="flex items-center gap-1">
          <Icon icon="mingcute:back-2-line" width={13} />
          {t('links-back', { count: data.backlinks.length })}
        </span>
      </button>
      {open && (
        <div className="max-h-[32vh] overflow-y-auto px-5 pb-3">
          {data.outgoing.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {data.outgoing.map((l) => (
                <button
                  key={l.target}
                  onClick={() => (l.noteId ? onOpen(l.noteId) : openLinkTitle(l.target, onOpen))}
                  title={l.noteId ? t('links-open') : t('links-create')}
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[12px] transition-colors ${
                    l.noteId ? 'border-line text-foreground hover:border-gold/60 hover:text-gold' : 'border-dashed border-line text-subtle hover:text-foreground'
                  }`}
                >
                  <Icon icon={l.noteId ? 'hugeicons:note-edit' : 'mingcute:add-line'} width={12} />
                  {l.alias || l.target}
                </button>
              ))}
            </div>
          )}
          {data.backlinks.length > 0 && (
            <div className="flex flex-col gap-1">
              <div className="text-[11px] font-medium text-subtle">{t('links-backlinks-title')}</div>
              {data.backlinks.map((b) => (
                <button key={b.id} onClick={() => onOpen(b.id)} className="rounded-md px-2 py-1.5 text-left hover:bg-hover2">
                  <div className="truncate text-[13px] font-medium">{b.title || t('untitled')}</div>
                  <div className="truncate text-[12px] text-muted2">{b.context}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
