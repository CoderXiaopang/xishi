import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import dayjs from 'dayjs';
import { Button, Popover, PopoverContent, PopoverTrigger, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { NoteWorkspaceStore } from '@/store/noteWorkspaceStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { ReminderPreset, reminderPresetTime } from '@shared/lib/smartRules';
import { formatRemindTime } from './NoteListPane';

const PRESETS: { key: ReminderPreset; icon: string }[] = [
  { key: 'in-1h', icon: 'mingcute:time-line' },
  { key: 'tonight', icon: 'mingcute:moon-line' },
  { key: 'tomorrow', icon: 'mingcute:sun-line' },
  { key: 'next-week', icon: 'mingcute:calendar-line' },
];

/** Bell in the note header: quick picks, a custom time, or clear. */
export const ReminderButton = observer(({ noteId, remindAt, onChange }: { noteId: number; remindAt: Date | string | null; onChange: (d: Date | null) => void }) => {
  const { t } = useTranslation();
  const ws = RootStore.Get(NoteWorkspaceStore);
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const overdue = remindAt && new Date(remindAt) < new Date();

  const set = async (d: Date | null) => {
    setOpen(false);
    // ask once, so reminders can show up even when the tab is in the background
    if (d && typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    onChange(d);
    await ws.setReminder([noteId], d);
  };

  return (
    <Popover placement="bottom-end" isOpen={open} onOpenChange={(o) => (setOpen(o), o && setCustom(dayjs(remindAt ?? reminderPresetTime('tomorrow')).format('YYYY-MM-DDTHH:mm')))}>
      <Tooltip content={remindAt ? t('reminder-at', { time: formatRemindTime(remindAt) }) : t('reminder-set')}>
        <div className="flex">
          <PopoverTrigger>
            <Button isIconOnly={!remindAt} size="sm" variant="light" className={remindAt ? 'min-w-0 px-1.5' : ''} aria-label={t('reminder-set')}>
              <Icon icon={remindAt ? 'mingcute:alarm-2-fill' : 'mingcute:alarm-2-line'} width={17} className={overdue ? 'text-danger' : remindAt ? 'text-gold' : 'text-muted2'} />
              {remindAt && <span className={`text-[12px] ${overdue ? 'text-danger' : 'text-gold'}`}>{formatRemindTime(remindAt)}</span>}
            </Button>
          </PopoverTrigger>
        </div>
      </Tooltip>
      <PopoverContent className="w-[240px] p-2">
        <div className="flex w-full flex-col gap-0.5">
          <div className="px-2 pb-1 text-[12px] font-medium text-subtle">{t('reminder-set')}</div>
          {PRESETS.map((p) => {
            const at = reminderPresetTime(p.key);
            return (
              <button key={p.key} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover2" onClick={() => set(at)}>
                <Icon icon={p.icon} width={15} className="text-muted2" />
                {t(`reminder-${p.key}`)}
                <span className="ml-auto text-[11px] text-subtle">{formatRemindTime(at)}</span>
              </button>
            );
          })}
          <div className="mt-1 flex items-center gap-1 border-t border-line px-1 pt-2">
            <input
              type="datetime-local"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-surface px-1.5 text-[12px] outline-none focus:border-gold/60"
            />
            <Button size="sm" color="primary" className="h-8 min-w-0 px-2" isDisabled={!custom} onPress={() => set(new Date(custom))}>
              {t('confirm')}
            </Button>
          </div>
          {remindAt && (
            <button className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-danger hover:bg-hover2" onClick={() => set(null)}>
              <Icon icon="mingcute:close-circle-line" width={15} />
              {t('reminder-clear')}
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
});
