import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import Backend from 'i18next-http-backend';
import LanguageDetector from 'i18next-browser-languagedetector';

/** Xishi ships two languages. Anything Chinese (zh, zh-CN, zh-TW…) maps to zh, everything else to en. */
export const SUPPORTED_LANGUAGES = ['zh', 'en'] as const;
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number];
export const normalizeLanguage = (lng?: string | null): AppLanguage => (lng?.toLowerCase().startsWith('zh') ? 'zh' : 'en');
export const browserLanguage = (): AppLanguage => normalizeLanguage(typeof navigator !== 'undefined' ? navigator.language : 'en');

i18n
  // load translation using http -> see /public/locales (i.e. https://github.com/i18next/react-i18next/tree/master/example/react/public/locales)
  // learn more: https://github.com/i18next/i18next-http-backend
  // want your translations to be loaded from a professional CDN? => https://github.com/locize/react-tutorial#step-2---use-the-locize-cdn
  .use(Backend)
  // detect user language
  // learn more: https://github.com/i18next/i18next-browser-languageDetector
  .use(LanguageDetector)
  // pass the i18n instance to react-i18next.
  .use(initReactI18next)
  // init i18next
  // for all options read: https://www.i18next.com/overview/configuration-options
  .init({
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LANGUAGES],
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    // a key that exists with an empty value falls back to English instead of rendering nothing
    returnEmptyString: false,
    debug: false,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    backend: {
      loadPath: '/locales/{{lng}}/{{ns}}.json', // 翻译文件路径
    },
    detection: {
      order: ['querystring', 'cookie', 'localStorage', 'navigator', 'htmlTag'],
      caches: ['localStorage', 'cookie'],
      lookupQuerystring: 'lng',
      lookupCookie: 'i18next',
      lookupLocalStorage: 'i18nextLng',
    }
  });


export default i18n;
// keep dayjs and <html lang> in step with the UI language (also on first detection)
const syncLanguage = (lng?: string) => {
  const l = normalizeLanguage(lng);
  import('dayjs').then(({ default: dayjs }) => dayjs.locale(l));
  if (typeof document === 'undefined') return;
  document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en';
  // the default product name follows the language; a custom title set in settings is left alone
  if (document.title === '夕拾' || document.title === 'Xishi') document.title = l === 'zh' ? '夕拾' : 'Xishi';
};
i18n.on('languageChanged', syncLanguage);
if (i18n.language) syncLanguage(i18n.language);
