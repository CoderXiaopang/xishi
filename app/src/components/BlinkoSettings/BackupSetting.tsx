import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button } from '@heroui/react';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NotebookStore } from '@/store/notebookStore';
import { ProjectStore } from '@/store/projectStore';
import { getBlinkoEndpoint } from '@/lib/blinkoEndpoint';
import { downloadFromLink } from '@/lib/tauriHelper';
import { Icon } from '@/components/Common/Iconify/icons';
import { CollapsibleCard } from '@/components/Common/CollapsibleCard';
import { UploadFileWrapper } from '@/components/Common/UploadFile';
import { Item } from './Item';

type Summary = Awaited<ReturnType<typeof api.backup.import.mutate>>;

/** Back up everything as one zip; import a backup, a Markdown folder (Obsidian…) or a .md file. */
export const BackupSetting = observer(() => {
  const { t } = useTranslation();
  const toast = RootStore.Get(ToastPlugin);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [last, setLast] = useState<Summary | null>(null);

  const doExport = async () => {
    setExporting(true);
    try {
      const res = await api.backup.export.mutate();
      downloadFromLink(getBlinkoEndpoint(res.downloadUrl));
      toast.success(t('backup-exported', { notes: res.notes, files: res.attachments }));
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setExporting(false);
    }
  };

  const doImport = async (filePath: string, fileName: string) => {
    if (!/\.(zip|md|markdown)$/i.test(fileName)) return toast.error(t('backup-pick-zip'));
    setImporting(true);
    const tid = toast.loading(t('backup-importing'));
    try {
      const res = await api.backup.import.mutate({ filePath });
      setLast(res);
      toast.success(t('backup-imported', { count: res.notes }));
      await Promise.all([RootStore.Get(NotebookStore).refresh(), RootStore.Get(NotebookStore).refreshShelves(), RootStore.Get(ProjectStore).list.call()]);
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      toast.dismiss(tid);
      setImporting(false);
    }
  };

  return (
    <CollapsibleCard icon="mingcute:safe-box-line" title={t('backup-and-data')}>
      <Item
        type="col"
        leftContent={
          <div className="flex flex-col gap-1">
            <div>{t('backup-export')}</div>
            <div className="text-xs text-desc">{t('backup-export-tip')}</div>
          </div>
        }
        rightContent={
          <div className="flex w-full justify-end">
            <Button color="primary" isLoading={exporting} startContent={!exporting && <Icon icon="mingcute:download-2-line" width={18} />} onPress={doExport}>
              {t('backup-export-button')}
            </Button>
          </div>
        }
      />
      <Item
        type="col"
        leftContent={
          <div className="flex flex-col gap-1">
            <div>{t('backup-import')}</div>
            <div className="text-xs text-desc">{t('backup-import-tip')}</div>
          </div>
        }
        rightContent={
          <div className="flex w-full flex-col items-end gap-2">
            <UploadFileWrapper onUpload={({ filePath, fileName }) => doImport(filePath, fileName)}>
              <Button variant="flat" isLoading={importing} startContent={!importing && <Icon icon="mingcute:upload-2-line" width={18} />}>
                {t('backup-import-button')}
              </Button>
            </UploadFileWrapper>
            {last && (
              <div className="text-right text-xs text-desc">
                {t(last.mode === 'backup' ? 'backup-result-backup' : 'backup-result-markdown', {
                  notes: last.notes,
                  notebooks: last.notebooks,
                  files: last.attachments,
                  tasks: last.tasks,
                  projects: last.projects,
                })}
                {last.skipped.length > 0 && <div className="text-warning">{t('backup-skipped', { count: last.skipped.length })}</div>}
              </div>
            )}
          </div>
        }
      />
    </CollapsibleCard>
  );
});
