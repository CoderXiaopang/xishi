import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import filesize from 'filesize';
import { Button, Input, Spinner, Tooltip } from '@heroui/react';
import { PhotoProvider, PhotoView } from 'react-photo-view';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { UserStore } from '@/store/user';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { Icon } from '@/components/Common/Iconify/icons';
import { FileIcons } from '@/components/Common/AttachmentRender/FileIcon';
import { ImageThumbnailRender } from '@/components/Common/AttachmentRender/imageRender';
import { getBlinkoFileUrl } from '@/lib/blinkoEndpoint';
import { downloadFromLink } from '@/lib/tauriHelper';
import { FolderView } from '@/components/BlinkoResource/FolderView';

type Kind = 'all' | 'image' | 'doc' | 'media' | 'other';
type Result = Awaited<ReturnType<typeof api.attachments.center.query>>;
type Item = Result['items'][number];

const KINDS: { key: Kind; label: string; icon: string }[] = [
  { key: 'all', label: 'all', icon: 'hugeicons:attachment-01' },
  { key: 'image', label: 'file-kind-image', icon: 'mingcute:pic-line' },
  { key: 'doc', label: 'file-kind-doc', icon: 'mingcute:document-2-line' },
  { key: 'media', label: 'file-kind-media', icon: 'mingcute:music-2-line' },
  { key: 'other', label: 'file-kind-other', icon: 'mingcute:file-more-line' },
];
const PAGE = 60;
const size = (n: number) => (n > 0 ? filesize(n, { round: 1 }) : '—');

const fileUrl = (path: string) => getBlinkoFileUrl(path, { token: RootStore.Get(UserStore).tokenData.value?.token });

const NoteLink = ({ item }: { item: Item }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!item.noteId) return <span className="text-subtle">{t('attachment-no-note')}</span>;
  return (
    <span
      className="flex min-w-0 items-center gap-1 cursor-pointer text-muted2 hover:text-gold"
      onClick={(e) => (e.stopPropagation(), navigate(`/notes?id=${item.noteId}`))}
      title={t('open-in-notes')}
    >
      <Icon icon="hugeicons:note-edit" width={12} className="shrink-0" />
      <span className="truncate">{item.noteTitle || t('untitled')}</span>
    </span>
  );
};

const Actions = ({ item }: { item: Item }) => {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <Tooltip content={t('download')}>
        <Button isIconOnly size="sm" variant="light" className="h-7 w-7 min-w-7" onPress={() => downloadFromLink(item.path, item.name)} aria-label={t('download')}>
          <Icon icon="mingcute:download-2-line" width={15} />
        </Button>
      </Tooltip>
      <Tooltip content={t('copy-link')}>
        <Button
          isIconOnly
          size="sm"
          variant="light"
          className="h-7 w-7 min-w-7"
          aria-label={t('copy-link')}
          onPress={async () => {
            await navigator.clipboard.writeText(new URL(item.path, window.location.origin).toString());
            RootStore.Get(ToastPlugin).success(t('copied'));
          }}
        >
          <Icon icon="mingcute:link-line" width={15} />
        </Button>
      </Tooltip>
    </div>
  );
};

const ImageCard = ({ item }: { item: Item }) => (
  <div className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface">
    <PhotoView src={fileUrl(item.path)}>
      <div className="aspect-[4/3] cursor-zoom-in overflow-hidden bg-hover2 [&>div]:!h-full [&_img]:!h-full [&_img]:!w-full [&_img]:!rounded-none">
        <ImageThumbnailRender src={item.path} className="!h-full !w-full object-cover transition-transform group-hover:scale-[1.03]" />
      </div>
    </PhotoView>
    <div className="flex flex-col gap-0.5 px-2.5 py-2 text-[12px]">
      <div className="flex items-center gap-1">
        <span className="truncate font-medium" title={item.name}>
          {item.name}
        </span>
        <span className="ml-auto shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
          <Actions item={item} />
        </span>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-subtle">
        <span className="shrink-0">{size(item.size)}</span>
        <span className="min-w-0">
          <NoteLink item={item} />
        </span>
      </div>
    </div>
  </div>
);

const FileRow = ({ item }: { item: Item }) => (
  <div className="group flex items-center gap-3 border-b border-divider2 px-3 py-2.5 hover:bg-hover2">
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-hover2">
      <FileIcons path={item.path} size={20} />
    </div>
    <div className="min-w-0 flex-1">
      <div className="truncate text-[13px] font-medium" title={item.name}>
        {item.name}
      </div>
      <div className="mt-0.5 flex items-center gap-3 text-[11px] text-subtle">
        <span className="uppercase">{item.ext || '—'}</span>
        <span>{size(item.size)}</span>
        <span>{dayjs(item.createdAt).format('YYYY-MM-DD HH:mm')}</span>
        <span className="min-w-0 max-w-[260px]">
          <NoteLink item={item} />
        </span>
      </div>
    </div>
    <div className="opacity-0 group-hover:opacity-100 transition-opacity">
      <Actions item={item} />
    </div>
  </div>
);

const AttachmentCenter = observer(({ onFolders }: { onFolders: () => void }) => {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const kind = (params.get('kind') as Kind) || 'all';
  // ?q= comes from the search palette
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [data, setData] = useState<Result | null>(null);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const timer = useRef<any>();

  const setKind = (k: Kind) => {
    const next = new URLSearchParams(params);
    if (k === 'all') next.delete('kind');
    else next.set('kind', k);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let live = true;
    setData(null);
    setPage(1);
    api.attachments.center
      .query({ kind, search: query, page: 1, size: PAGE })
      .then((r) => live && setData(r))
      .catch((e) => RootStore.Get(ToastPlugin).error(e?.message ?? String(e)));
    return () => {
      live = false;
    };
  }, [kind, query]);

  const more = async () => {
    if (!data || loadingMore || data.items.length >= data.total) return;
    setLoadingMore(true);
    try {
      const r = await api.attachments.center.query({ kind, search: query, page: page + 1, size: PAGE });
      setData({ ...r, items: [...data.items, ...r.items] });
      setPage(page + 1);
    } finally {
      setLoadingMore(false);
    }
  };

  const items = data?.items ?? [];
  const images = kind === 'image' ? items : items.filter((i) => i.kind === 'image');
  const files = kind === 'image' ? [] : items.filter((i) => i.kind !== 'image');

  return (
    <div className="flex h-full min-h-0 w-full">
      <aside className="hidden md:flex w-[200px] shrink-0 flex-col gap-0.5 border-r border-line bg-list px-2 py-3">
        <div className="px-2 pb-2 text-[15px] font-semibold">{t('attachment-center')}</div>
        {KINDS.map((k) => (
          <div
            key={k.key}
            onClick={() => setKind(k.key)}
            className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors ${kind === k.key ? 'bg-selected font-medium' : 'text-muted2 hover:bg-hover2'}`}
          >
            <Icon icon={k.icon} width={15} className={kind === k.key ? 'text-gold' : ''} />
            {t(k.label)}
            <span className="ml-auto text-[11px] text-subtle">{data?.counts[k.key] ?? ''}</span>
          </div>
        ))}
        <div className="mt-auto px-2 text-[11px] text-subtle">{data ? t('attachment-total-size', { size: size(data.totalSize) }) : ''}</div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col min-h-0 bg-surface">
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3 md:flex-row md:items-center">
          <div className="flex gap-1 md:hidden overflow-x-auto">
            {KINDS.map((k) => (
              <button
                key={k.key}
                onClick={() => setKind(k.key)}
                className={`shrink-0 rounded-md px-2 py-1 text-[12px] ${kind === k.key ? 'bg-selected font-medium' : 'text-muted2'}`}
              >
                {t(k.label)} {data?.counts[k.key] ?? ''}
              </button>
            ))}
          </div>
          <div className="hidden md:block text-[13px] text-subtle">{data ? t('attachment-count', { count: data.total }) : ''}</div>
          <Input
            size="sm"
            placeholder={t('attachment-search')}
            value={search}
            onValueChange={(v) => {
              setSearch(v);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setQuery(v.trim()), 300);
            }}
            isClearable
            onClear={() => (setSearch(''), setQuery(''))}
            className="md:ml-auto md:w-[260px]"
            classNames={{ inputWrapper: 'h-8 min-h-8 bg-list border border-line shadow-none data-[hover=true]:bg-list group-data-[focus=true]:border-gold/60' }}
            startContent={<Icon icon="mingcute:search-line" width={14} className="text-subtle" />}
          />
          <Button size="sm" variant="light" className="hidden md:flex" onPress={onFolders} startContent={<Icon icon="mingcute:folder-line" width={15} />}>
            {t('attachment-folders')}
          </Button>
        </div>

        <div
          className="flex-1 min-h-0 overflow-y-auto"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollHeight - el.scrollTop - el.clientHeight < 300) more();
          }}
        >
          {!data ? (
            <div className="flex justify-center py-12">
              <Spinner size="sm" />
            </div>
          ) : !items.length ? (
            <div className="py-16 text-center text-[13px] text-subtle">
              <Icon icon="hugeicons:attachment-01" width={28} className="mx-auto mb-2 opacity-60" />
              {query ? t('no-results') : t('attachment-empty')}
            </div>
          ) : (
            <div className="mx-auto max-w-[1100px] px-4 py-4">
              {images.length > 0 && (
                <>
                  {kind === 'all' && <div className="mb-2 text-[12px] font-medium text-subtle">{t('file-kind-image')}</div>}
                  <PhotoProvider>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                      {images.map((i) => (
                        <ImageCard key={i.id} item={i} />
                      ))}
                    </div>
                  </PhotoProvider>
                </>
              )}
              {files.length > 0 && (
                <>
                  {kind === 'all' && images.length > 0 && <div className="mb-2 mt-6 text-[12px] font-medium text-subtle">{t('files')}</div>}
                  <div className="overflow-hidden rounded-lg border border-line">
                    {files.map((i) => (
                      <FileRow key={i.id} item={i} />
                    ))}
                  </div>
                </>
              )}
              {loadingMore && (
                <div className="flex justify-center py-4">
                  <Spinner size="sm" />
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
});

const ResourcesPage = observer(() => {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const folders = params.get('view') === 'folders';
  const toggle = () => {
    const next = new URLSearchParams();
    if (!folders) next.set('view', 'folders');
    setParams(next, { replace: true });
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col pt-14 md:pt-0">
      {folders ? (
        <>
          <div className="flex items-center border-b border-line px-3 py-2">
            <Button size="sm" variant="light" onPress={toggle} startContent={<Icon icon="mingcute:left-line" width={15} />}>
              {t('attachment-center')}
            </Button>
            <span className="text-[13px] text-subtle">/ {t('attachment-folders')}</span>
          </div>
          <div className="flex-1 min-h-0">
            <FolderView />
          </div>
        </>
      ) : (
        <AttachmentCenter onFolders={toggle} />
      )}
    </div>
  );
});

export default ResourcesPage;
