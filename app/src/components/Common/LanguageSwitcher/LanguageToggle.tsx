import { observer } from 'mobx-react-lite';
import { useTranslation } from 'react-i18next';
import { Button, Tooltip } from '@heroui/react';
import { RootStore } from '@/store';
import { BaseStore } from '@/store/baseStore';
import { UserStore } from '@/store/user';
import { BlinkoStore } from '@/store/blinkoStore';
import { AppLanguage, normalizeLanguage } from '@/lib/i18n';
import { api } from '@/lib/trpc';

/** Switch the whole UI between 中文 and English; remembered on this device and, when signed in, in the account. */
export async function switchLanguage(i18n: any, lng: AppLanguage) {
  RootStore.Get(BaseStore).changeLanugage(i18n, lng);
  localStorage.setItem('userLanguage', lng);
  if (RootStore.Get(UserStore).isLogin) {
    try {
      await api.config.update.mutate({ key: 'language', value: lng });
      RootStore.Get(BlinkoStore).config.call();
    } catch {
      // the local switch already happened; the account setting will catch up next time
    }
  }
}

export const useAppLanguage = () => {
  const { i18n } = useTranslation();
  const current = normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
  const other: AppLanguage = current === 'zh' ? 'en' : 'zh';
  return { current, other, toggle: () => switchLanguage(i18n, other) };
};

/** Compact "EN / 中" button. */
export const LanguageToggle = observer(({ className }: { className?: string }) => {
  const { current, toggle } = useAppLanguage();
  return (
    <Tooltip content={current === 'zh' ? 'Switch to English' : '切换到中文'}>
      <Button size="sm" variant="light" className={`min-w-0 px-2 font-semibold ${className ?? ''}`} onPress={toggle}>
        {current === 'zh' ? 'EN' : '中'}
      </Button>
    </Tooltip>
  );
});
