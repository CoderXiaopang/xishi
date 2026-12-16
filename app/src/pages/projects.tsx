import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { reaction } from 'mobx';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useMediaQuery } from 'usehooks-ts';
import dayjs from 'dayjs';
import filesize from 'filesize';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Spinner, Tooltip } from '@heroui/react';
import { PhotoProvider, PhotoView } from 'react-photo-view';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { UserStore } from '@/store/user';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { ProjectDetail, ProjectItem, ProjectStatus, ProjectStore } from '@/store/projectStore';
import { PRIORITY_META, TodoStore } from '@/store/todoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { showTipsDialog } from '@/components/Common/TipsDialog';
import { FileIcons } from '@/components/Common/AttachmentRender/FileIcon';
import { ImageThumbnailRender } from '@/components/Common/AttachmentRender/imageRender';
import { getBlinkoFileUrl } from '@/lib/blinkoEndpoint';
import { showTaskEditor } from '@/components/Todo/TaskEditor';
import { showLinkForm, showNotePicker, showProjectForm } from '@/components/Projects/ProjectDialogs';
import { fileKind } from '@shared/lib/fileKind';
import { linkHost, projectProgress } from '@shared/lib/projects';
import { NoteType } from '@shared/lib/types';

type Tab = 'docs' | 'tasks' | 'files' | 'links';
type Filter = 'active' | 'done' | 'archived';

const STATUS_META: Record<ProjectStatus, { label: string; cls: string }> = {
  active: { label: 'project-status-active', cls: 'bg-gold/15 text-gold' },
  done: { label: 'project-status-done', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  archived: { label: 'project-status-archived', cls: 'bg-hover2 text-subtle' },
};

const fileUrl = (path: string) => getBlinkoFileUrl(path, { token: RootStore.Get(UserStore).tokenData.value?.token });
const dueLabel = (d: Date | string) => dayjs(d).format(dayjs(d).year() === dayjs().year() ? 'MM-DD' : 'YYYY-MM-DD');

const Progress = ({ done, total, className = '' }: { done: number; total: number; className?: string }) => (
  <div className={`h-1.5 overflow-hidden rounded-full bg-hover2 ${className}`}>
    <div className="h-full rounded-full bg-gold transition-all" style={{ width: `${Math.round(projectProgress(done, total) * 100)}%` }} />
  </div>
);

const ProjectRow = ({ p, active, onClick }: { p: ProjectItem; active: boolean; onClick: () => void }) => {
  const { t } = useTranslation();
  return (
    <div onClick={onClick} className={`relative cursor-pointer border-b border-divider2 px-4 py-3 transition-colors ${active ? 'bg-selected' : 'hover:bg-hover2'}`}>
      {active && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-gold" />}
      <div className="flex items-center gap-2">
        <span className="w-5 shrink-0 text-center text-[15px]">{p.icon || '📁'}</span>
        <span className="truncate text-[14px] font-semibold">{p.name}</span>
        {p.dueAt && p.status === 'active' && (
          <span className={`ml-auto shrink-0 text-[11px] ${dayjs(p.dueAt).isBefore(dayjs(), 'day') ? 'text-danger' : 'text-subtle'}`}>{dueLabel(p.dueAt)}</span>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 pl-7 text-[11px] text-subtle">
        <Progress done={p.todoDone} total={p.todoCount} className="w-16" />
        <span>{p.todoCount ? `${p.todoDone}/${p.todoCount}` : t('project-no-tasks')}</span>
        <span className="ml-auto flex items-center gap-2">
          <span className="flex items-center gap-0.5">
            <Icon icon="hugeicons:note-edit" width={11} />
            {p.noteCount}
          </span>
          <span className="flex items-center gap-0.5">
            <Icon icon="mingcute:link-line" width={11} />
            {p.linkCount}
          </span>
        </span>
      </div>
    </div>
  );
};

const Docs = observer(({ d }: { d: ProjectDetail }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const store = RootStore.Get(ProjectStore);
  const newDoc = async () => {
    try {
      const note: any = await api.notes.upsert.mutate({ content: '', type: NoteType.NOTE } as any);
      await store.addNotes(d.id, [note.id]);
      navigate(`/notes?id=${note.id}`);
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    }
  };
  return (
    <div>
      <div className="mb-2 flex gap-2">
        <Button size="sm" variant="flat" startContent={<Icon icon="mingcute:add-line" width={14} />} onPress={newDoc}>
          {t('project-new-doc')}
        </Button>
        <Button size="sm" variant="light" startContent={<Icon icon="mingcute:link-2-line" width={14} />} onPress={() => showNotePicker(d.id, d.notes.map((n) => n.id))}>
          {t('project-add-notes')}
        </Button>
      </div>
      {d.notes.length === 0 ? (
        <Empty icon="hugeicons:note-edit" text={t('project-docs-empty')} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line">
          {d.notes.map((n) => (
            <div key={n.id} onClick={() => navigate(`/notes?id=${n.id}`)} className="group flex cursor-pointer items-start gap-3 border-b border-divider2 px-4 py-3 last:border-b-0 hover:bg-hover2">
              <Icon icon="hugeicons:note-edit" width={16} className="mt-0.5 shrink-0 text-subtle" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium">{n.title || t('untitled')}</div>
                {n.snippet && <div className="mt-0.5 line-clamp-1 text-[12px] text-muted2">{n.snippet}</div>}
                <div className="mt-1 text-[11px] text-subtle">
                  {dayjs(n.updatedAt).format('MM-DD HH:mm')}
                  {n.notebookName ? ` · ${n.notebookName}` : ''}
                </div>
              </div>
              <Tooltip content={t('project-remove-note')}>
                <button
                  className="rounded p-1 text-subtle opacity-0 hover:bg-default-200 hover:text-danger group-hover:opacity-100"
                  onClick={(e) => (e.stopPropagation(), store.removeNote(d.id, n.id))}
                  aria-label={t('project-remove-note')}
                >
                  <Icon icon="mingcute:close-line" width={14} />
                </button>
              </Tooltip>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

const Tasks = observer(({ d }: { d: ProjectDetail }) => {
  const { t } = useTranslation();
  const todos = RootStore.Get(TodoStore);
  const [title, setTitle] = useState('');
  const open = d.todos.filter((x) => x.status !== 'done');
  const done = d.todos.filter((x) => x.status === 'done');
  const add = async () => {
    if (!title.trim()) return;
    await todos.create({ title, projectId: d.id });
    setTitle('');
  };
  const row = (x: ProjectDetail['todos'][number]) => (
    <div key={x.id} className="group flex items-center gap-3 border-b border-divider2 px-4 py-2.5 last:border-b-0 hover:bg-hover2">
      <button
        onClick={() => todos.update(x.id, { status: x.status === 'done' ? 'todo' : 'done' })}
        aria-label={t('toggle-done')}
        className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${x.status === 'done' ? 'border-gold bg-gold text-[var(--x-rail)]' : 'border-subtle hover:border-gold'}`}
      >
        {x.status === 'done' && <Icon icon="mingcute:check-line" width={12} />}
      </button>
      <div className="min-w-0 flex-1 cursor-pointer" onClick={() => showTaskEditor(x as any)}>
        <div className={`truncate text-[14px] ${x.status === 'done' ? 'text-subtle line-through' : ''}`}>{x.title}</div>
        <div className="flex items-center gap-2 text-[11px]">
          {x.priority > 0 && <Icon icon={PRIORITY_META[x.priority]!.icon} width={12} className={PRIORITY_META[x.priority]!.color} />}
          {x.dueAt && <span className={x.status !== 'done' && dayjs(x.dueAt).isBefore(dayjs(), 'day') ? 'text-danger' : 'text-subtle'}>{dueLabel(x.dueAt)}</span>}
          {x.status === 'doing' && <span className="rounded bg-gold/15 px-1 text-gold">{t('status-doing')}</span>}
        </div>
      </div>
    </div>
  );
  return (
    <div>
      <div className="mb-3 flex items-center gap-2 rounded-lg border border-line bg-surface px-3">
        <Icon icon="mingcute:add-circle-line" width={16} className="text-subtle" />
        <input
          className="h-10 min-w-0 flex-1 bg-transparent text-[14px] outline-none"
          placeholder={t('project-add-task')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && add()}
        />
        <Button size="sm" variant="light" onPress={() => showTaskEditor(undefined, { projectId: d.id })}>
          {t('project-task-details')}
        </Button>
      </div>
      {d.todos.length === 0 ? (
        <Empty icon="hugeicons:task-done-02" text={t('project-tasks-empty')} />
      ) : (
        <div className="flex flex-col gap-4">
          {open.length > 0 && <div className="overflow-hidden rounded-lg border border-line">{open.map(row)}</div>}
          {done.length > 0 && (
            <div>
              <div className="mb-1.5 text-[12px] text-subtle">{t('project-done-count', { count: done.length })}</div>
              <div className="overflow-hidden rounded-lg border border-line">{done.map(row)}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

const Files = ({ d }: { d: ProjectDetail }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const images = d.files.filter((f) => fileKind(f.name || f.path) === 'image');
  const others = d.files.filter((f) => fileKind(f.name || f.path) !== 'image');
  if (!d.files.length) return <Empty icon="hugeicons:attachment-01" text={t('project-files-empty')} />;
  return (
    <div className="flex flex-col gap-5">
      {images.length > 0 && (
        <PhotoProvider>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {images.map((f) => (
              <PhotoView key={f.id} src={fileUrl(f.path)}>
                <div className="cursor-zoom-in overflow-hidden rounded-lg border border-line bg-surface">
                  <div className="aspect-[4/3] overflow-hidden bg-hover2 [&>div]:!h-full [&_img]:!h-full [&_img]:!w-full [&_img]:!rounded-none">
                    <ImageThumbnailRender src={f.path} className="!h-full !w-full object-cover" />
                  </div>
                  <div className="truncate px-2 py-1.5 text-[12px]">{f.name}</div>
                </div>
              </PhotoView>
            ))}
          </div>
        </PhotoProvider>
      )}
      {others.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-line">
          {others.map((f) => (
            <div key={f.id} className="flex items-center gap-3 border-b border-divider2 px-3 py-2.5 last:border-b-0 hover:bg-hover2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-hover2">
                <FileIcons path={f.path} size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <a href={fileUrl(f.path)} target="_blank" rel="noreferrer" className="block truncate text-[13px] font-medium hover:text-gold">
                  {f.name}
                </a>
                <div className="text-[11px] text-subtle">
                  {f.size > 0 ? filesize(f.size, { round: 1 }) : '—'} · {dayjs(f.createdAt).format('MM-DD HH:mm')}
                </div>
              </div>
              {f.noteId && (
                <Button size="sm" variant="light" onPress={() => navigate(`/notes?id=${f.noteId}`)}>
                  {t('open-in-notes')}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const Links = observer(({ d }: { d: ProjectDetail }) => {
  const { t } = useTranslation();
  const store = RootStore.Get(ProjectStore);
  return (
    <div>
      <div className="mb-2">
        <Button size="sm" variant="flat" startContent={<Icon icon="mingcute:add-line" width={14} />} onPress={() => showLinkForm(d.id)}>
          {t('project-add-link')}
        </Button>
      </div>
      {d.links.length === 0 ? (
        <Empty icon="mingcute:link-line" text={t('project-links-empty')} />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line">
          {d.links.map((l) => (
            <div key={l.id} className="group flex items-center gap-3 border-b border-divider2 px-4 py-2.5 last:border-b-0 hover:bg-hover2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-hover2">
                <Icon icon="mingcute:earth-2-line" width={16} className="text-muted2" />
              </div>
              <a href={l.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1">
                <div className="truncate text-[14px] font-medium hover:text-gold">{l.title || linkHost(l.url)}</div>
                <div className="truncate text-[11px] text-subtle">{l.url}</div>
              </a>
              <button
                className="rounded p-1 text-subtle opacity-0 hover:bg-default-200 hover:text-danger group-hover:opacity-100"
                onClick={() => store.removeLink(l.id)}
                aria-label={t('delete')}
              >
                <Icon icon="mingcute:close-line" width={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
});

const Empty = ({ icon, text }: { icon: string; text: string }) => (
  <div className="rounded-lg border border-dashed border-line py-12 text-center text-[13px] text-subtle">
    <Icon icon={icon} width={26} className="mx-auto mb-2 opacity-60" />
    {text}
  </div>
);

const Detail = observer(({ onBack }: { onBack?: () => void }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const store = RootStore.Get(ProjectStore);
  const [tab, setTab] = useState<Tab>('docs');
  const d = store.detail;
  const item = store.list.value?.find((p) => p.id === d?.id);
  if (!d) return null;
  const done = d.todos.filter((x) => x.status === 'done').length;

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'docs', label: 'project-tab-docs', count: d.notes.length },
    { key: 'tasks', label: 'project-tab-tasks', count: d.todos.length },
    { key: 'files', label: 'project-tab-files', count: d.files.length },
    { key: 'links', label: 'project-tab-links', count: d.links.length },
  ];

  const setStatus = (status: ProjectStatus) => store.update({ id: d.id, status });
  const remove = () =>
    showTipsDialog({
      title: t('confirm-to-delete'),
      content: t('project-delete-confirm', { name: d.name }),
      onConfirm: async () => {
        await store.remove(d.id);
        RootStore.Get(DialogStandaloneStore).close();
        navigate('/projects', { replace: true });
      },
    });

  return (
    <div className="mx-auto w-full max-w-[920px] px-6 py-6 md:px-10">
      <div className="flex items-start gap-3">
        {onBack && (
          <Button isIconOnly size="sm" variant="light" onPress={onBack} className="-ml-2">
            <Icon icon="tabler:arrow-left" width={18} />
          </Button>
        )}
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-hover2 text-[26px]">{d.icon || '📁'}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-[24px] font-bold leading-tight">{d.name}</h1>
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${STATUS_META[d.status].cls}`}>{t(STATUS_META[d.status].label)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-subtle">
            {d.dueAt && (
              <span className={d.status === 'active' && dayjs(d.dueAt).isBefore(dayjs(), 'day') ? 'text-danger' : ''}>
                <Icon icon="mingcute:calendar-line" width={12} className="mr-0.5 inline" />
                {t('project-due-on', { date: dueLabel(d.dueAt) })}
              </span>
            )}
            <span>{t('project-created-on', { date: dayjs(d.createdAt).format('YYYY-MM-DD') })}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" variant="flat" className="min-w-0 px-2 md:px-3" aria-label={t('edit')} startContent={<Icon icon="mingcute:edit-2-line" width={14} />} onPress={() => item && showProjectForm(item)}>
            <span className="hidden md:inline">{t('edit')}</span>
          </Button>
          <Dropdown>
            <DropdownTrigger>
              <Button isIconOnly size="sm" variant="light" aria-label={t('more-actions')}>
                <Icon icon="mingcute:more-2-fill" width={17} className="text-muted2" />
              </Button>
            </DropdownTrigger>
            <DropdownMenu
              aria-label="project actions"
              onAction={(k) => {
                if (k === 'delete') remove();
                else setStatus(k as ProjectStatus);
              }}
              disabledKeys={[d.status]}
            >
              <DropdownItem key="active" startContent={<Icon icon="mingcute:play-circle-line" width={16} />}>
                {t('project-mark-active')}
              </DropdownItem>
              <DropdownItem key="done" startContent={<Icon icon="mingcute:check-circle-line" width={16} />}>
                {t('project-mark-done')}
              </DropdownItem>
              <DropdownItem key="archived" showDivider startContent={<Icon icon="mingcute:box-3-line" width={16} />}>
                {t('project-archive')}
              </DropdownItem>
              <DropdownItem key="delete" className="text-danger" color="danger" startContent={<Icon icon="mingcute:delete-2-line" width={16} />}>
                {t('delete')}
              </DropdownItem>
            </DropdownMenu>
          </Dropdown>
        </div>
      </div>

      {d.description && <p className="mt-4 whitespace-pre-wrap text-[14px] leading-relaxed text-muted2">{d.description}</p>}

      <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="col-span-2 rounded-lg border border-line bg-surface px-4 py-3">
          <div className="flex items-center justify-between text-[12px] text-subtle">
            <span>{t('project-progress')}</span>
            <span className="text-foreground">{d.todos.length ? `${Math.round(projectProgress(done, d.todos.length) * 100)}%` : '—'}</span>
          </div>
          <Progress done={done} total={d.todos.length} className="mt-2" />
          <div className="mt-1.5 text-[11px] text-subtle">{t('project-tasks-done', { done, total: d.todos.length })}</div>
        </div>
        <Stat label={t('project-tab-docs')} value={d.notes.length} />
        <Stat label={t('project-tab-files')} value={d.files.length} />
      </div>

      <div className="mt-6 flex gap-1 border-b border-line">
        {tabs.map((x) => (
          <button
            key={x.key}
            onClick={() => setTab(x.key)}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] transition-colors ${tab === x.key ? 'border-gold font-medium text-foreground' : 'border-transparent text-muted2 hover:text-foreground'}`}
          >
            {t(x.label)}
            <span className="ml-1 text-subtle">{x.count}</span>
          </button>
        ))}
      </div>
      <div className="pt-4">
        {tab === 'docs' && <Docs d={d} />}
        {tab === 'tasks' && <Tasks d={d} />}
        {tab === 'files' && <Files d={d} />}
        {tab === 'links' && <Links d={d} />}
      </div>
    </div>
  );
});

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-lg border border-line bg-surface px-4 py-3">
    <div className="text-[12px] text-subtle">{label}</div>
    <div className="mt-1 text-[22px] font-semibold leading-none">{value}</div>
  </div>
);

/** Projects: a list on the left, the open project with its documents, tasks, files and links on the right. */
const ProjectsPage = observer(() => {
  const { t } = useTranslation();
  const store = RootStore.Get(ProjectStore);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const selectedId = Number(params.get('id')) || null;
  const [filter, setFilter] = useState<Filter>('active');
  const isPc = useMediaQuery('(min-width: 768px)');

  useEffect(() => {
    store.list.call();
  }, []);

  useEffect(() => {
    store.loadDetail(selectedId);
  }, [selectedId]);

  // tasks changed anywhere (checkbox, editor): refresh the open project and the counts
  useEffect(
    () =>
      reaction(
        () => RootStore.Get(TodoStore).items.map((x) => `${x.id}:${x.status}:${x.projectId}:${x.title}:${x.dueAt}:${x.priority}`).join('|'),
        () => store.refresh(),
        { delay: 150 },
      ),
    [],
  );

  // notes edited elsewhere show up when coming back
  useEffect(() => {
    if (selectedId) store.loadDetail(selectedId);
  }, [RootStore.Get(NoteWorkspaceStore).openNoteVersion]);

  const all = store.list.value;
  const shown = (all ?? []).filter((p) => p.status === filter);
  const counts = { active: 0, done: 0, archived: 0 } as Record<Filter, number>;
  for (const p of all ?? []) counts[p.status]++;

  const open = (id: number) => navigate(`/projects?id=${id}`);

  const listPane = (
    <section className={`flex w-full md:w-[320px] shrink-0 flex-col min-h-0 border-r border-line bg-list ${selectedId ? 'hidden md:flex' : 'flex'}`}>
      <div className="flex flex-col gap-2 border-b border-line px-4 pt-3 pb-3">
        <div className="flex min-h-8 items-center gap-2">
          <div className="min-w-0 leading-tight">
            <div className="text-[15px] font-semibold">{t('projects')}</div>
            <div className="text-[11px] text-subtle">{t('project-count', { count: all?.length ?? 0 })}</div>
          </div>
          <Button size="sm" variant="flat" className="ml-auto" startContent={<Icon icon="mingcute:add-line" width={14} />} onPress={() => showProjectForm(undefined, open)}>
            {t('project-new')}
          </Button>
        </div>
        <div className="flex gap-1">
          {(['active', 'done', 'archived'] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-2 py-1 text-[12px] transition-colors ${filter === f ? 'bg-selected font-medium text-foreground' : 'text-muted2 hover:bg-hover2'}`}
            >
              {t(STATUS_META[f].label)}
              <span className="ml-1 text-subtle">{counts[f]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {all === undefined || all === null ? (
          <div className="flex justify-center py-10">
            <Spinner size="sm" />
          </div>
        ) : shown.length === 0 ? (
          <div className="px-6 py-12 text-center text-[13px] text-subtle">
            <Icon icon="mingcute:folder-2-line" width={28} className="mx-auto mb-2 opacity-60" />
            {all.length ? t('project-none-here') : t('project-empty')}
          </div>
        ) : (
          shown.map((p) => <ProjectRow key={p.id} p={p} active={p.id === selectedId} onClick={() => open(p.id)} />)
        )}
      </div>
    </section>
  );

  const detailPane = selectedId ? (
    <section className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-surface">
      {store.detailLoading && !store.detail ? (
        <div className="flex justify-center pt-20">
          <Spinner size="sm" />
        </div>
      ) : (
        <Detail onBack={isPc ? undefined : () => navigate('/projects')} />
      )}
    </section>
  ) : (
    <section className="hidden flex-1 items-center justify-center bg-surface text-[13px] text-subtle md:flex">
      <div className="text-center">
        <Icon icon="mingcute:folder-2-line" width={28} className="mx-auto mb-2 opacity-60" />
        {t('project-pick')}
      </div>
    </section>
  );

  return (
    <div className="flex h-full min-h-0 w-full pt-14 md:pt-0">
      {listPane}
      {detailPane}
    </div>
  );
});

export default ProjectsPage;
