import React, { useEffect, useState } from 'react';
import { Button, Badge } from '@heroui/react';
import { Icon } from '@/components/Common/Iconify/icons';
import { UserStore } from '@/store/user';
import { observer } from 'mobx-react-lite';
import { RootStore } from '@/store';
import { BlinkoStore } from '@/store/blinkoStore';
import { useTranslation } from 'react-i18next';
import { BaseStore } from '@/store/baseStore';
import { ScrollArea } from '../Common/ScrollArea';
import { BlinkoRightClickMenu } from '@/components/BlinkoRightClickMenu';
import { useMediaQuery } from 'usehooks-ts';
import { push as Menu } from 'react-burger-menu';
import { eventBus } from '@/lib/event';
import AiWritePop from '../Common/PopoverFloat/aiWritePop';
import { Sidebar } from './Sidebar';
import { ReminderWatcher } from '@/components/Notes/ReminderWatcher';
import { SearchPalette } from '@/components/Search/SearchPalette';
import { Welcome } from '@/components/Onboarding/Welcome';
import { AppRail, moduleOf } from './AppRail';
import { ModuleSidebar, hasModuleSidebar } from './ModuleSidebar';
import { MobileNavBar } from './MobileNavBar';
import FilterPop from '../Common/PopoverFloat/filterPop';
import { api } from '@/lib/trpc';
import { showTipsDialog } from '../Common/TipsDialog';
import { DialogStandaloneStore } from '@/store/module/DialogStandalone';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { BarSearchInput } from './BarSearchInput';
import { QuickCaptureButton } from '../QuickCapture';
import { BlinkoNotification } from '@/components/BlinkoNotification';
import { AiStore } from '@/store/aiStore';
import { useLocation, useSearchParams, Link } from 'react-router-dom';

export const SideBarItem = 'px-2 h-8 flex flex-row items-center cursor-pointer gap-2 text-[13px] text-muted2 hover:text-foreground hover:bg-hover2 rounded-md !transition-colors ';

export const getFixedHeaderBackground = () => {
  return 'var(--header)';
};

export const CommonLayout = observer(({ children, header }: { children?: React.ReactNode; header?: React.ReactNode }) => {
  const [isClient, setClient] = useState(false);
  const [isOpen, setisOpen] = useState(false);

  const isPc = useMediaQuery('(min-width: 768px)');
  const { t } = useTranslation();
  const user = RootStore.Get(UserStore);
  const blinkoStore = RootStore.Get(BlinkoStore);
  const base = RootStore.Get(BaseStore);
  const location = useLocation()
  const [searchParams] = useSearchParams()
  blinkoStore.use();
  user.use();
  base.useInitApp();


  useEffect(() => {
    if (isPc) setisOpen(false);
  }, [isPc]);

  useEffect(() => {
    setClient(true);
    eventBus.on('close-sidebar', () => {
      setisOpen(false);
    });
  }, []);


  const currentModule = moduleOf(location.pathname, searchParams.get('path'));
  const showModuleSidebar = isPc && hasModuleSidebar(currentModule) && !base.isSidebarCollapsed;
  // On desktop, workspace pages draw their own headers.
  // On mobile, the 4 primary tabs (/sparks, /tasks, /notes, /me) each draw their own single native header (no double headers!).
  const mobileOwnHeader = !isPc && ['/sparks', '/tasks', '/notes', '/me'].includes(location.pathname);
  const bareHeader = mobileOwnHeader || (isPc && ['/notes', '/reports', '/resources', '/sparks', '/projects'].includes(location.pathname));

  if (!isClient) return <></>;

  if (
    location.pathname == '/signin' ||
    location.pathname == '/quicknote' ||
    location.pathname == '/quickai' ||
    location.pathname == '/quicktool' ||
    location.pathname == '/signup' ||
    location.pathname == '/api-doc' ||
    location.pathname.includes('/share') ||
    location.pathname == '/editor' ||
    location.pathname == '/oauth-callback' ||
    location.pathname.includes('/ai-share')
  ) {
    return <>{children}</>;
  }

  return (
    <div className={`flex w-full h-mobile-full overflow-x-hidden`} id="outer-container">
      <AiWritePop />
      <ReminderWatcher />
      <SearchPalette />
      <Welcome />

      <Menu style={{
        bmMenuWrap: {
          transition: 'all .3s'
        }
      }} disableAutoFocus onClose={() => setisOpen(false)} onOpen={setisOpen} isOpen={isOpen} pageWrapId={'page-wrap'} outerContainerId={'outer-container'}>
        <Sidebar onItemClick={() => setisOpen(false)} />
      </Menu>

      {isPc && <AppRail />}
      {showModuleSidebar && <ModuleSidebar module={currentModule} />}

      <main
        id="page-wrap"
        className={`flex min-w-0 flex-1 overflow-y-hidden w-full flex-col ${bareHeader ? '' : 'gap-y-1'} bg-secondbackground`}
      >
        {/* nav bar  */}
        {!bareHeader && <header
          className={`blinko-mobile-header relative flex items-center justify-between gap-2 overflow-hidden ${
            isPc
              ? 'h-14 min-h-14 px-4 border-b border-border/60 bg-background/80 backdrop-blur-md'
              : 'h-[52px] min-h-[52px] px-3 border-b border-border/70 bg-background/92 backdrop-blur-xl shrink-0 z-20'
          }`}
        >
          <div className="flex max-w-full items-center gap-2 w-full z-[1]">
            {!isPc && (
              <Link to="/me" className="flex items-center justify-center w-8 h-8 -ml-1 rounded-lg text-foreground/80 active:bg-hover">
                <Icon height={20} icon="tabler:chevron-left" width={20} />
              </Link>
            )}
            <div className="flex flex-1 items-center justify-between min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                {isPc && hasModuleSidebar(currentModule) && base.isSidebarCollapsed && (
                  <Button isIconOnly size="sm" variant="light" aria-label={t('expand-sidebar')} onPress={() => base.toggleSidebar()}>
                    <Icon className="text-default-500" icon="hugeicons:sidebar-left-01" width={18} height={18} />
                  </Button>
                )}
                <div className="flex flex-row items-center gap-1.5 min-w-0">
                  <div className="text-[16px] md:text-[15px] font-semibold tracking-tight text-foreground truncate select-none">
                    {location.pathname == '/ai'
                      ? !!RootStore.Get(AiStore).currentConversation.value?.title
                        ? RootStore.Get(AiStore).currentConversation.value?.title
                        : t(base.currentTitle)
                      : t(base.currentTitle)}
                  </div>
                  {searchParams.get('path') != 'trash' ? (
                    <Icon
                      className="cursor-pointer hover:rotate-180 !transition-all hidden md:block"
                      onClick={() => {
                        blinkoStore.refreshData();
                        blinkoStore.updateTicker++;
                      }}
                      icon="fluent:arrow-sync-12-filled"
                      width="20"
                      height="20"
                    />
                  ) : (
                    <Icon
                      className="cursor-pointer !transition-all text-red-500"
                      onClick={() => {
                        showTipsDialog({
                          size: 'sm',
                          title: t('confirm-to-delete'),
                          content: t('this-operation-removes-the-associated-label-and-cannot-be-restored-please-confirm'),
                          onConfirm: async () => {
                            await RootStore.Get(ToastPlugin).promise(api.notes.clearRecycleBin.mutate(), {
                              loading: t('in-progress'),
                              success: <b>{t('your-changes-have-been-saved')}</b>,
                              error: <b>{t('operation-failed')}</b>,
                            });
                            blinkoStore.refreshData();
                            RootStore.Get(DialogStandaloneStore).close();
                          },
                        });
                      }}
                      icon="mingcute:delete-2-line"
                      width="20"
                      height="20"
                    />
                  )}
                </div>
                {!base.isOnline && (
                  <Badge color="warning" variant="flat" className="animate-pulse">
                    <div className="flex text-sm items-center gap-1 text-yellow-500">
                      <span>{t('offline-status')}</span>
                    </div>
                  </Badge>
                )}
              </div>
              <div className="flex items-center justify-center gap-1 md:gap-3 w-auto shrink-0">
                <BarSearchInput isPc={isPc} />
                <FilterPop />
                {isPc && !blinkoStore.config.value?.isCloseDailyReview && <Badge size="sm" className="shrink-0" content={blinkoStore.dailyReviewNoteList.value?.length} color="warning">
                  <Link to="/review">
                    <Button
                      as="a"
                      className="mt-[2px]"
                      isIconOnly
                      size="sm"
                      variant="light"
                    >
                      <Icon className="cursor-pointer text-default-600" icon="tabler:bulb" width="20" height="20" />
                    </Button>
                  </Link>
                </Badge>}
                {!isPc && <BlinkoNotification />}
              </div>
            </div>
          </div>
          {header}
        </header>}



        {/* backdrop */}
        <ScrollArea onBottom={() => { }} className={`${isPc && !bareHeader ? 'h-[calc(100%_-_56px)]' : !isPc && !bareHeader ? 'h-[calc(100%_-_52px)]' : 'h-full'} !overflow-y-auto overflow-x-hidden`}>
          <div className={`relative flex h-full w-full flex-col layout-container ${!isPc ? 'pb-[68px]' : ''}`}>
            {children}
          </div>
        </ScrollArea>

        <MobileNavBar onItemClick={() => setisOpen(false)} />
        <BlinkoRightClickMenu />
      </main>
    </div>
  );
});
