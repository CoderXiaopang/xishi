import { useEffect, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button, Input, Select, SelectItem, Switch } from '@heroui/react';
import { api } from '@/lib/trpc';
import { RootStore } from '@/store';
import { ToastPlugin } from '@/store/module/Toast/Toast';
import { CollapsibleCard } from '@/components/Common/CollapsibleCard';
import { Item } from './Item';

type Provider = 'feishu' | 'dingtalk' | 'telegram' | 'generic';

const PROVIDER_LABELS: Record<Provider, string> = {
  feishu: '飞书 / Lark',
  dingtalk: '钉钉 DingTalk',
  telegram: 'Telegram Bot',
  generic: 'Generic JSON',
};

export const WebhookReminderSetting = observer(() => {
  const { t } = useTranslation();
  const toast = RootStore.Get(ToastPlugin);
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<Provider>('feishu');
  const [url, setUrl] = useState('');
  const [telegramChatId, setTelegramChatId] = useState('');
  const [notifyNotes, setNotifyNotes] = useState(true);
  const [notifyTodos, setNotifyTodos] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    api.reminders.getWebhook
      .query()
      .then((cfg) => {
        setEnabled(cfg.enabled);
        setProvider(cfg.provider);
        setUrl(cfg.url);
        setTelegramChatId(cfg.telegramChatId);
        setNotifyNotes(cfg.notifyNotes);
        setNotifyTodos(cfg.notifyTodos);
      })
      .catch(() => {});
  }, []);

  const payload = () => ({ enabled, provider, url: url.trim(), telegramChatId: telegramChatId.trim(), notifyNotes, notifyTodos });

  const save = async () => {
    setSaving(true);
    try {
      await api.reminders.saveWebhook.mutate(payload());
      toast.success(t('saved'));
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const res = await api.reminders.testWebhook.mutate(payload());
      if (res.ok) toast.success(t('webhook-test-ok'));
      else toast.error(res.error || t('webhook-test-fail'));
    } catch (e: any) {
      toast.error(e?.message ?? String(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <CollapsibleCard icon="mingcute:notification-line" title={t('webhook-reminder-title')}>
      <Item
        leftContent={
          <div className="flex flex-col gap-0.5">
            <div>{t('webhook-enable')}</div>
            <div className="text-xs text-desc">{t('webhook-enable-tip')}</div>
          </div>
        }
        rightContent={<Switch isSelected={enabled} onValueChange={setEnabled} />}
      />
      <Item
        leftContent={<div>{t('webhook-provider')}</div>}
        rightContent={
          <Select
            selectedKeys={[provider]}
            onChange={(e) => setProvider((e.target.value || 'feishu') as Provider)}
            className="w-[220px]"
            size="sm"
          >
            {(Object.keys(PROVIDER_LABELS) as Provider[]).map((k) => (
              <SelectItem key={k}>{PROVIDER_LABELS[k]}</SelectItem>
            ))}
          </Select>
        }
      />
      <Item
        type="col"
        leftContent={<div>{t('webhook-url')}</div>}
        rightContent={
          <Input
            size="sm"
            value={url}
            onValueChange={setUrl}
            placeholder={provider === 'telegram' ? 'https://api.telegram.org/bot<TOKEN>/sendMessage' : 'https://...'}
          />
        }
      />
      {provider === 'telegram' && (
        <Item
          type="col"
          leftContent={<div>{t('webhook-telegram-chat')}</div>}
          rightContent={<Input size="sm" value={telegramChatId} onValueChange={setTelegramChatId} placeholder="123456789" />}
        />
      )}
      <Item leftContent={<div>{t('webhook-notify-notes')}</div>} rightContent={<Switch size="sm" isSelected={notifyNotes} onValueChange={setNotifyNotes} />} />
      <Item leftContent={<div>{t('webhook-notify-todos')}</div>} rightContent={<Switch size="sm" isSelected={notifyTodos} onValueChange={setNotifyTodos} />} />
      <div className="flex justify-end gap-2 pt-2">
        <Button size="sm" variant="flat" isLoading={testing} isDisabled={!url.trim()} onPress={test}>
          {t('webhook-test')}
        </Button>
        <Button size="sm" color="primary" isLoading={saving} onPress={save}>
          {t('save')}
        </Button>
      </div>
    </CollapsibleCard>
  );
});
