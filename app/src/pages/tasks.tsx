import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { useMediaQuery } from 'usehooks-ts';
import { Button, Input, Tab, Tabs, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { TodoStore, TodoView } from '@/store/todoStore';
import { NotebookStore } from '@/store/notebookStore';
import { ScrollArea } from '@/components/Common/ScrollArea';
import { Icon } from '@/components/Common/Iconify/icons';
import { eventBus } from '@/lib/event';
import { showTaskEditor } from '@/components/Todo/TaskEditor';
import { TaskBoardView, TaskCalendarView, TaskListView } from '@/components/Todo/TaskViews';
import { WeeklyReportButton } from '@/components/Todo/WeeklyReport';
import { parseQuickAdd } from '@/lib/quickDate';
import { parseTasksWithAI, showParsedTasks } from '@/components/Todo/AiTaskParse';
import { VoiceRecordButton } from '@/components/Common/VoiceRecordButton';


const Page = observer(() => {
  const { t } = useTranslation();
  const isPc = useMediaQuery('(min-width: 768px)');
  const store = RootStore.Get(TodoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [quick, setQuick] = useState('');
  const view = isPc ? ((store.view.value ?? 'list') as TodoView) : 'list';

  // ?id= (from the search palette) opens that task
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    store.load().then(() => {
      const id = Number(params.get('id'));
      const item = id ? store.items.find((x) => x.id === id) : null;
      if (item) {
        showTaskEditor(item);
        setParams({}, { replace: true });
      }
    });
    notebooks.refresh();
  }, [params.get('id')]);

  const [parsing, setParsing] = useState(false);
  const submitWithAI = async () => {
    const text = quick.trim();
    if (!text || parsing) return;
    setParsing(true);
    const tasks = await parseTasksWithAI(text);
    setParsing(false);
    if (tasks) showParsedTasks(tasks, () => setQuick(''));
  };

  const submitQuick = async () => {
    const { title, dueAt } = parseQuickAdd(quick.trim());
    if (!title) return;
    setQuick('');
    await store.create({ title, dueAt: dueAt ?? null, allDay: true });
  };

  return (
    <div className="flex h-full flex-col bg-secondbackground">
      {/* Mobile: clean single Things-3 style header */}
      {!isPc && (
        <header className="flex h-[52px] shrink-0 items-center justify-between border-b border-border/70 bg-background/90 px-4 backdrop-blur-xl">
          <div className="flex items-baseline gap-2">
            <h1 className="text-[17px] font-semibold tracking-tight text-foreground">待办</h1>
            <span className="text-[12px] text-desc">{store.openCount} 项未完成</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => eventBus.emit('open-global-search')}
              aria-label={t('search')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/80 active:bg-hover"
            >
              <Icon icon="lets_icons:search" width={18} />
            </button>
            <button
              type="button"
              onClick={() => showTaskEditor()}
              aria-label={t('new-task')}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-primary active:bg-primary/10"
            >
              <Icon icon="tabler:plus" width={20} />
            </button>
          </div>
        </header>
      )}

      <ScrollArea className="flex-1 px-4 md:px-6 pb-8">
        {/* Desktop toolbar */}
        {isPc && (
          <div className="flex flex-wrap items-center gap-2 py-3 sticky top-0 z-10 bg-secondbackground/85 backdrop-blur">
            <Tabs size="sm" selectedKey={view} onSelectionChange={(k) => store.view.setValue(k as TodoView)}>
              <Tab key="list" title={<div className="flex items-center gap-1"><Icon icon="solar:list-check-linear" width={16} />{t('view-list')}</div>} />
              <Tab key="board" title={<div className="flex items-center gap-1"><Icon icon="solar:widget-4-linear" width={16} />{t('view-board')}</div>} />
              <Tab key="calendar" title={<div className="flex items-center gap-1"><Icon icon="solar:calendar-linear" width={16} />{t('view-calendar')}</div>} />
            </Tabs>
            <Input
              size="sm"
              className="w-[180px]"
              placeholder={t('search')}
              value={store.searchText}
              onValueChange={(v) => (store.searchText = v)}
              startContent={<Icon icon="mingcute:search-line" width={14} />}
              isClearable
              onClear={() => (store.searchText = '')}
            />
            <div className="ml-auto flex gap-2">
              <WeeklyReportButton />
              <Button size="sm" variant="light" onPress={() => store.importLegacy()} startContent={<Icon icon="solar:import-linear" width={16} />}>
                {t('import-legacy-todos')}
              </Button>
              <Button size="sm" color="primary" onPress={() => showTaskEditor()} startContent={<Icon icon="mingcute:add-line" width={16} />}>
                {t('new-task')}
              </Button>
            </div>
          </div>
        )}

        <div className={!isPc ? 'pt-3' : ''}>
          <div className="mb-4 flex max-w-[860px] items-center gap-2 rounded-xl border border-border/80 bg-card px-3 h-11 shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus-within:border-primary/50 transition-colors">
            <Icon icon="mingcute:add-circle-line" width={18} className="shrink-0 text-desc" />
            <input
              type="text"
              className="min-w-0 flex-1 bg-transparent text-[14px] text-foreground placeholder:text-ignore outline-none"
              placeholder={isPc ? t('quick-add-task-placeholder') : '添加一条待办，回车保存…'}
              value={quick}
              onChange={(e) => setQuick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                if (e.metaKey || e.ctrlKey) submitWithAI();
                else submitQuick();
              }}
            />
            <div className="flex shrink-0 items-center gap-0.5">
              <VoiceRecordButton
                onResult={(spoken) => setQuick((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))}
              />
              {quick.trim() && (
                <Tooltip content={t('ai-parse-tooltip')}>
                  <Button size="sm" variant="light" isLoading={parsing} onPress={submitWithAI} startContent={!parsing && <Icon icon="mingcute:sparkles-line" width={15} />} className="min-w-0 h-7 px-2 text-xs">
                    {t('ai-parse')}
                  </Button>
                </Tooltip>
              )}
            </div>
          </div>
        </div>

        {!store.loading && store.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-desc">
            <Icon icon="solar:checklist-minimalistic-linear" width={44} />
            <div className="text-sm">{t('no-tasks')}</div>
          </div>
        ) : view === 'board' ? (
          <TaskBoardView />
        ) : view === 'calendar' ? (
          <TaskCalendarView />
        ) : (
          <TaskListView />
        )}
      </ScrollArea>
    </div>
  );
});

export default Page;
