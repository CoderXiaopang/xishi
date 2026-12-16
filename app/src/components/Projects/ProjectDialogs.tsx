import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Checkbox, Input, Spinner, Textarea } from '@heroui/react';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { ProjectItem, ProjectStore } from '@/store/projectStore';
import { Icon } from '@/components/Common/Iconify/icons';

const close = () => RootStore.Get(DialogStore).close();

/** Create or edit a project: icon, name, description, due date. */
const ProjectForm = observer(({ existing, onCreated }: { existing?: ProjectItem; onCreated?: (id: number) => void }) => {
  const { t } = useTranslation();
  const store = RootStore.Get(ProjectStore);
  const [icon, setIcon] = useState(existing?.icon ?? '📁');
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [due, setDue] = useState(existing?.dueAt ? dayjs(existing.dueAt).format('YYYY-MM-DD') : '');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    const dueAt = due ? dayjs(due).hour(12).toDate() : null;
    const payload = { name: name.trim(), icon: [...icon.trim()].slice(0, 2).join(''), description, dueAt };
    const res: any = existing ? await store.update({ id: existing.id, ...payload }) : await store.create(payload);
    setSaving(false);
    if (res) {
      close();
      if (!existing) onCreated?.(res.id);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-3">
      <div className="flex gap-2">
        <Input size="sm" label={t('project-icon')} value={icon} onValueChange={setIcon} className="w-20" maxLength={8} />
        <Input
          size="sm"
          autoFocus
          label={t('project-name')}
          value={name}
          onValueChange={setName}
          maxLength={255}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && save()}
        />
      </div>
      <Textarea size="sm" label={t('project-description')} value={description} onValueChange={setDescription} minRows={2} maxRows={6} />
      <Input size="sm" type="date" label={t('project-due')} value={due} onValueChange={setDue} placeholder=" " />
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={close}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={!name.trim()} isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
});

export const showProjectForm = (existing?: ProjectItem, onCreated?: (id: number) => void) =>
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'md',
    title: i18n.t(existing ? 'project-edit' : 'project-new'),
    content: <ProjectForm existing={existing} onCreated={onCreated} />,
  });

type NoteRow = Awaited<ReturnType<typeof api.notebooks.noteList.mutate>>['items'][number];

/** Search notes and add the ticked ones to a project. */
const NotePicker = observer(({ projectId, already }: { projectId: number; already: number[] }) => {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<NoteRow[] | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const timer = useRef<any>();

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api.notebooks.noteList
        .mutate({ notebookId: null, view: 'all', searchText: q, sort: 'updated', page: 1, size: 40 } as any)
        .then((r) => setRows(r.items))
        .catch(() => setRows([]));
    }, 250);
  }, [q]);

  const add = async () => {
    if (!picked.length) return;
    setSaving(true);
    await RootStore.Get(ProjectStore).addNotes(projectId, picked);
    setSaving(false);
    close();
  };

  return (
    <div className="flex flex-col gap-2 pb-3">
      <Input size="sm" autoFocus placeholder={t('search-notes')} value={q} onValueChange={setQ} startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />} />
      <div className="h-[46vh] overflow-y-auto rounded-lg border border-line">
        {rows === null ? (
          <div className="flex justify-center py-10">
            <Spinner size="sm" />
          </div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-[13px] text-subtle">{t('no-results')}</div>
        ) : (
          rows.map((n) => {
            const isIn = already.includes(n.id);
            return (
              <label key={n.id} className={`flex cursor-pointer items-start gap-2 border-b border-divider2 px-3 py-2 hover:bg-hover2 ${isIn ? 'opacity-50' : ''}`}>
                <Checkbox
                  size="sm"
                  className="mt-0.5"
                  isDisabled={isIn}
                  isSelected={isIn || picked.includes(n.id)}
                  onValueChange={(v) => setPicked((p) => (v ? [...p, n.id] : p.filter((x) => x !== n.id)))}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{n.title || n.snippet || t('untitled')}</div>
                  <div className="truncate text-[11px] text-subtle">
                    {isIn ? t('project-already-in') : `${dayjs(n.updatedAt).format('MM-DD HH:mm')}${n.notebookName ? ` · ${n.notebookName}` : ''}`}
                  </div>
                </div>
              </label>
            );
          })
        )}
      </div>
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto text-[12px] text-subtle">{picked.length ? t('project-picked', { count: picked.length }) : ''}</span>
        <Button variant="flat" onPress={close}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={!picked.length} isLoading={saving} onPress={add}>
          {t('project-add-notes')}
        </Button>
      </div>
    </div>
  );
});

export const showNotePicker = (projectId: number, already: number[]) =>
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'lg',
    title: i18n.t('project-add-notes'),
    content: <NotePicker projectId={projectId} already={already} />,
  });

/** From a note: tick the projects it belongs to. */
const NoteProjects = observer(({ noteId }: { noteId: number }) => {
  const { t } = useTranslation();
  const store = RootStore.Get(ProjectStore);
  const [sel, setSel] = useState<number[] | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!store.list.value) store.list.call();
    api.projects.ofNote.query({ noteId }).then(setSel).catch(() => setSel([]));
  }, [noteId]);

  const list = (store.list.value ?? []).filter((p) => p.status !== 'archived' || sel?.includes(p.id));

  const save = async () => {
    if (!sel) return;
    setSaving(true);
    try {
      await api.projects.setNoteProjects.mutate({ noteId, projectIds: sel });
      await store.refresh();
      close();
      RootStore.Get(ToastPlugin).success(t('saved'));
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 pb-3">
      {sel === null ? (
        <div className="flex justify-center py-8">
          <Spinner size="sm" />
        </div>
      ) : list.length === 0 ? (
        <div className="py-6 text-center text-[13px] text-subtle">{t('project-none-yet')}</div>
      ) : (
        <div className="flex max-h-[50vh] flex-col overflow-y-auto">
          {list.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-hover2">
              <Checkbox size="sm" isSelected={sel.includes(p.id)} onValueChange={(v) => setSel((s) => (v ? [...(s ?? []), p.id] : (s ?? []).filter((x) => x !== p.id)))} />
              <span className="w-5 text-center">{p.icon || '📁'}</span>
              <span className="truncate text-[13px]">{p.name}</span>
            </label>
          ))}
        </div>
      )}
      <div className="flex items-center justify-end gap-2">
        <Button
          size="sm"
          variant="light"
          className="mr-auto"
          startContent={<Icon icon="mingcute:add-line" width={14} />}
          onPress={() => showProjectForm(undefined, () => setTimeout(() => showNoteProjects(noteId), 0))}
        >
          {t('project-new')}
        </Button>
        <Button variant="flat" onPress={close}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={sel === null} isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
});

export const showNoteProjects = (noteId: number) =>
  RootStore.Get(DialogStore).setData({
    isOpen: true,
    size: 'sm',
    title: i18n.t('add-to-project'),
    content: <NoteProjects noteId={noteId} />,
  });

/** Add a link: address and an optional name. */
const LinkForm = ({ projectId }: { projectId: number }) => {
  const { t } = useTranslation();
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!url.trim() || saving) return;
    setSaving(true);
    const ok = await RootStore.Get(ProjectStore).addLink(projectId, url, title);
    setSaving(false);
    if (ok) close();
  };
  return (
    <div className="flex flex-col gap-3 pb-3">
      <Input size="sm" autoFocus label={t('project-link-url')} placeholder="https://" value={url} onValueChange={setUrl} onKeyDown={(e) => e.key === 'Enter' && save()} />
      <Input size="sm" label={t('project-link-title')} value={title} onValueChange={setTitle} onKeyDown={(e) => e.key === 'Enter' && save()} />
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={close}>
          {t('cancel')}
        </Button>
        <Button color="primary" isDisabled={!url.trim()} isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
};

export const showLinkForm = (projectId: number) =>
  RootStore.Get(DialogStore).setData({ isOpen: true, size: 'md', title: i18n.t('project-add-link'), content: <LinkForm projectId={projectId} /> });
