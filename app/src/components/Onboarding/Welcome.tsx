import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Modal, ModalContent } from '@heroui/react';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { UserStore } from '@/store/user';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NotebookStore } from '@/store/notebookStore';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { ProjectStore } from '@/store/projectStore';
import { BlinkoStore } from '@/store/blinkoStore';
import { Icon } from '@/components/Common/Iconify/icons';

const FEATURES: { icon: string; key: string }[] = [
  { icon: 'hugeicons:note-edit', key: 'welcome-f-notes' },
  { icon: 'hugeicons:bulb', key: 'welcome-f-sparks' },
  { icon: 'hugeicons:folder-library', key: 'welcome-f-projects' },
  { icon: 'mingcute:link-2-line', key: 'welcome-f-links' },
  { icon: 'mingcute:search-line', key: 'welcome-f-search' },
  { icon: 'mingcute:safe-box-line', key: 'welcome-f-backup' },
];

/** Shown once to an account with no notes: what is where, and an offer of sample content. */
export const Welcome = observer(() => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const user = RootStore.Get(UserStore);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const key = `xishi-welcome-${user.id}`;

  useEffect(() => {
    if (!user.isLogin || !user.id || localStorage.getItem(key)) return;
    api.onboarding.status
      .query()
      .then((s) => s.notes === 0 && setOpen(true))
      .catch(() => {});
  }, [user.isLogin, user.id]);

  const done = () => {
    localStorage.setItem(key, '1');
    setOpen(false);
  };

  const addSamples = async () => {
    setAdding(true);
    try {
      const res = await api.onboarding.sample.mutate({ lang: i18n.language?.startsWith('zh') ? 'zh' : 'en' });
      await Promise.all([
        RootStore.Get(NotebookStore).refresh(),
        RootStore.Get(NotebookStore).refreshShelves(),
        RootStore.Get(ProjectStore).list.call(),
        RootStore.Get(BlinkoStore).tagList.call(),
      ]);
      RootStore.Get(NoteWorkspaceStore).load(true);
      done();
      navigate(`/notes?id=${res.welcomeNoteId}`);
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <Modal isOpen={open} onOpenChange={(o) => !o && done()} size="xl" backdrop="blur" classNames={{ base: 'bg-surface border border-line' }}>
      <ModalContent>
        <div className="flex flex-col gap-5 p-7">
          <div className="flex items-center gap-3">
            <img src="/logo.png" alt="" className="h-11 w-11 rounded-xl" />
            <div>
              <div className="text-[20px] font-bold">{t('welcome-title')}</div>
              <div className="text-[13px] text-muted2">{t('welcome-subtitle')}</div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.key} className="flex items-start gap-2.5 rounded-lg border border-line px-3 py-2.5">
                <Icon icon={f.icon} width={18} className="mt-0.5 shrink-0 text-gold" />
                <div className="text-[13px] leading-snug">
                  <div className="font-medium">{t(`${f.key}`)}</div>
                  <div className="text-[12px] text-subtle">{t(`${f.key}-d`)}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="flat" onPress={done}>
              {t('welcome-blank')}
            </Button>
            <Button color="primary" isLoading={adding} startContent={!adding && <Icon icon="mingcute:sparkles-line" width={16} />} onPress={addSamples}>
              {t('welcome-samples')}
            </Button>
          </div>
        </div>
      </ModalContent>
    </Modal>
  );
});
