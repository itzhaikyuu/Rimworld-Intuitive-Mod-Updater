import React, { createContext, useContext, useMemo } from 'react';
import en from './locales/en.json';
import zh from './locales/zh.json';
import ru from './locales/ru.json';
import es from './locales/es.json';
import de from './locales/de.json';
import ja from './locales/ja.json';

export type LanguageId = 'en' | 'zh' | 'ru' | 'es' | 'de' | 'ja';

export const SUPPORTED_LANGUAGES: { id: LanguageId; label: string }[] = [
  { id: 'en', label: 'EN — English' },
  { id: 'zh', label: 'CH — 简体中文' },
  { id: 'ru', label: 'RU — Русский' },
  { id: 'es', label: 'ES — Español' },
  { id: 'de', label: 'DE — Deutsch' },
  { id: 'ja', label: 'JP — 日本語' },
];

type TranslationDict = typeof en;

const LOCALES: Record<LanguageId, TranslationDict> = {
  en,
  zh,
  ru,
  es,
  de,
  ja,
};

function getNestedValue(obj: unknown, path: string): string | undefined {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

interface I18nContextValue {
  language: LanguageId;
  t: (key: string, fallback?: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: (key, fallback) => getNestedValue(en, key) ?? fallback ?? key,
});

export const I18nProvider: React.FC<{
  language?: LanguageId;
  children: React.ReactNode;
}> = ({ language = 'en', children }) => {
  const value = useMemo<I18nContextValue>(() => {
    const dict = LOCALES[language] ?? en;
    return {
      language,
      t: (key: string, fallback?: string) =>
        getNestedValue(dict, key) ?? getNestedValue(en, key) ?? fallback ?? key,
    };
  }, [language]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useTranslation() {
  return useContext(I18nContext);
}
