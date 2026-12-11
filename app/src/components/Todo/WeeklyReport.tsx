import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button, Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Select, SelectItem, Switch } from '@heroui/react';
import { RootStore } from '@/store';
import { DialogStore } from '@/store/module/Dialog';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { NotebookStore } from '@/store/notebookStore';
import { BlinkoStore } from '@/store/blinkoStore';
import { Icon } from '@/components/Common/Iconify/icons';
import { api } from '@/lib/trpc';
import i18n from '@/lib/i18n';

type Settings = Awaited<ReturnType<typeof api.weeklyReport.getSettings.query>>;

const browserTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';
const uiLang = (): 'zh' | 'en' => (i18n.language?.startsWith('zh') ? 'zh' : 'en');

const SettingsForm = observer(() => {
  const { t } = useTranslation();
  const notebooks = RootStore.Get(NotebookStore);
  const [s, setS] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.weeklyReport.getSettings.query().then(setS);
  }, []);
  if (!s) return <div className="py-8 text-center text-desc">…</div>;

  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  const weekdayFmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'long' });
  // 2024-01-01 was a Monday
  const weekdays = Array.from({ length: 7 }, (_, i) => ({ key: String(i + 1), label: weekdayFmt.format(new Date(2024, 0, 1 + i)) }));

  const save = async () => {
    setSaving(true);
    try {
      const { lastWeekKey, ...rest } = s;
      await api.weeklyReport.updateSettings.mutate({ ...rest, tz: browserTz() });
      RootStore.Get(ToastPlugin).success(t('update-successfully'));
      RootStore.Get(DialogStore).close();
    } catch (e: any) {
      RootStore.Get(ToastPlugin).error(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-2">
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">{t('weekly-report-auto')}</div>
          <div className="text-xs text-desc">{t('weekly-report-auto-desc')}</div>
        </div>
        <Switch size="sm" isSelected={s.enabled} onValueChange={(v) => set({ enabled: v })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select size="sm" label={t('weekly-report-weekday')} selectedKeys={[String(s.weekday)]} onSelectionChange={(k) => set({ weekday: Number(Array.from(k)[0] ?? 5) })}>
          {weekdays.map((w) => (
            <SelectItem key={w.key}>{w.label}</SelectItem>
          ))}
        </Select>
        <Select size="sm" label={t('weekly-report-hour')} selectedKeys={[String(s.hour)]} onSelectionChange={(k) => set({ hour: Number(Array.from(k)[0] ?? 18) })}>
          {Array.from({ length: 24 }, (_, h) => (
            <SelectItem key={String(h)}>{`${String(h).padStart(2, '0')}:00`}</SelectItem>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select size="sm" label={t('weekly-report-lang')} selectedKeys={[s.lang]} onSelectionChange={(k) => set({ lang: (Array.from(k)[0] as 'zh' | 'en') ?? 'zh' })}>
          <SelectItem key="zh">中文</SelectItem>
          <SelectItem key="en">English</SelectItem>
        </Select>
        <Select
          size="sm"
          label={t('weekly-report-notebook')}
          selectedKeys={[s.notebookId == null ? 'none' : String(s.notebookId)]}
          onSelectionChange={(k) => {
            const v = Array.from(k)[0];
            set({ notebookId: !v || v === 'none' ? null : Number(v) });
          }}
          items={[{ value: 'none', label: t('no-notebook') }, ...notebooks.options.map((o) => ({ value: String(o.id), label: o.label }))]}
        >
          {(o) => <SelectItem key={o.value}>{o.label}</SelectItem>}
        </Select>
      </div>
      <div className="text-xs text-desc">
        {t('weekly-report-tz')}: {browserTz()}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="flat" onPress={() => RootStore.Get(DialogStore).close()}>
          {t('cancel')}
        </Button>
        <Button color="primary" isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </div>
  );
});

export const WeeklyReportButton = observer(() => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const generate = async (weekOffset: number) => {
    setBusy(true);
    const toast = RootStore.Get(ToastPlugin);
    const id = toast.loading(t('weekly-report-generating'));
    try {
      const res = await api.weeklyReport.generate.mutate({ weekOffset, lang: uiLang(), tz: browserTz() });
      if (res.empty || !res.noteId) {
        toast.error(t('weekly-report-empty', { label: res.label }));
        return;
      }
      toast.success(t('weekly-report-done', { label: res.label }));
      RootStore.Get(BlinkoStore).updateTicker++;
      navigate(`/detail?id=${res.noteId}`);
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      toast.dismiss(id);
      setBusy(false);
    }
  };

  return (
    <Dropdown>
      <DropdownTrigger>
        <Button size="sm" variant="flat" isLoading={busy} startContent={!busy && <Icon icon="mingcute:sparkles-line" width={16} />}>
          {t('weekly-report')}
        </Button>
      </DropdownTrigger>
      <DropdownMenu
        onAction={(key) => {
          if (key === 'this') generate(0);
          else if (key === 'last') generate(-1);
          else RootStore.Get(DialogStore).setData({ isOpen: true, size: 'md', title: t('weekly-report-settings'), content: <SettingsForm /> });
        }}
      >
        <DropdownItem key="this" startContent={<Icon icon="mingcute:sparkles-line" width={16} />}>
          {t('weekly-report-this-week')}
        </DropdownItem>
        <DropdownItem key="last" startContent={<Icon icon="mingcute:history-line" width={16} />}>
          {t('weekly-report-last-week')}
        </DropdownItem>
        <DropdownItem key="settings" startContent={<Icon icon="hugeicons:settings-01" width={16} />}>
          {t('weekly-report-settings')}
        </DropdownItem>
      </DropdownMenu>
    </Dropdown>
  );
});
