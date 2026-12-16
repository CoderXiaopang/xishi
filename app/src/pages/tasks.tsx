import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Button, Input, Tab, Tabs, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { TodoStore, TodoView } from '@/store/todoStore';
import { NotebookStore } from '@/store/notebookStore';
import { ScrollArea } from '@/components/Common/ScrollArea';
import { Icon } from '@/components/Common/Iconify/icons';
import { showTaskEditor } from '@/components/Todo/TaskEditor';
import { TaskBoardView, TaskCalendarView, TaskListView } from '@/components/Todo/TaskViews';
import { WeeklyReportButton } from '@/components/Todo/WeeklyReport';
import { parseQuickAdd } from '@/lib/quickDate';
import { parseTasksWithAI, showParsedTasks } from '@/components/Todo/AiTaskParse';


const Page = observer(() => {
  const { t } = useTranslation();
  const store = RootStore.Get(TodoStore);
  const notebooks = RootStore.Get(NotebookStore);
  const [quick, setQuick] = useState('');
  const view = (store.view.value ?? 'list') as TodoView;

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
    <ScrollArea className="h-full px-4 md:px-6 pb-8">
      <div className="flex flex-wrap items-center gap-2 py-3 sticky top-0 z-10 bg-background/80 backdrop-blur">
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

      <Input
        className="mb-4 max-w-[860px]"
        variant="bordered"
        placeholder={t('quick-add-task-placeholder')}
        value={quick}
        onValueChange={setQuick}
        startContent={<Icon icon="mingcute:add-circle-line" width={18} className="text-desc" />}
        endContent={
          <Tooltip content={t('ai-parse-tooltip')}>
            <Button size="sm" variant="light" isLoading={parsing} isDisabled={!quick.trim()} onPress={submitWithAI} startContent={!parsing && <Icon icon="mingcute:sparkles-line" width={15} />} className="min-w-0 h-7 px-2 text-xs">
              {t('ai-parse')}
            </Button>
          </Tooltip>
        }
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          if (e.metaKey || e.ctrlKey) submitWithAI();
          else submitQuick();
        }}
      />

      {!store.loading && store.items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-16 text-desc">
          <Icon icon="solar:checklist-minimalistic-linear" width={48} />
          <div>{t('no-tasks')}</div>
        </div>
      ) : view === 'board' ? (
        <TaskBoardView />
      ) : view === 'calendar' ? (
        <TaskCalendarView />
      ) : (
        <TaskListView />
      )}
    </ScrollArea>
  );
});

export default Page;
