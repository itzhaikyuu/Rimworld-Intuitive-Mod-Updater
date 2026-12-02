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
  { id: 'zh', label: 'ZH — 简体中文' },
  { id: 'ru', label: 'RU — Русский' },
  { id: 'es', label: 'ES — Español' },
  { id: 'de', label: 'DE — Deutsch' },
  { id: 'ja', label: 'JA — 日本語' },
];

/**
 * Locales are typed loosely on purpose: a translation file may lag behind
 * English while it is being filled in, and a missing key must fall back to
 * English at runtime instead of failing the build. `npm run i18n:check` is the
 * gate that keeps the files in step.
 */
const LOCALES: Record<LanguageId, unknown> = {
  en,
  zh,
  ru,
  es,
  de,
  ja,
};

/**
 * Values substituted into `{{name}}` placeholders.
 *
 * `undefined` is allowed so callers can pass optional values (`{{path}}` for a
 * path that may not be known yet) without a cast; the placeholder is left
 * untouched in that case.
 */
export type TranslationParams = Record<string, string | number | undefined>;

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

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}

/**
 * Looks up a plural form such as `queue.count_one` / `queue.count_other`.
 *
 * Locales differ in how many forms exist (Russian has one/few/many/other), so
 * the category comes from Intl.PluralRules and we fall back to `_other` when a
 * locale only ships two forms.
 */
function pluralForm(
  dict: unknown,
  language: LanguageId,
  key: string,
  count: number
): string | undefined {
  let category = 'other';
  try {
    category = new Intl.PluralRules(language).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  return (
    getNestedValue(dict, `${key}_${category}`) ??
    getNestedValue(dict, `${key}_other`) ??
    getNestedValue(dict, `${key}_one`)
  );
}

interface I18nContextValue {
  language: LanguageId;
  /**
   * Resolves a key from the active locale, then English, then the fallback.
   *
   * Pass a string as the second argument for the English fallback, or an
   * object to fill `{{placeholders}}`. An object with `count` also selects the
   * right plural form when the locale defines `key_one` / `key_other` / etc.
   */
  t: (key: string, fallbackOrParams?: string | TranslationParams) => string;
}

function makeTranslator(language: LanguageId) {
  const dict = LOCALES[language] ?? en;
  return (key: string, fallbackOrParams?: string | TranslationParams): string => {
    const params =
      fallbackOrParams && typeof fallbackOrParams === 'object'
        ? fallbackOrParams
        : undefined;
    const fallback =
      typeof fallbackOrParams === 'string' ? fallbackOrParams : undefined;

    const count = params?.count;
    let text =
      typeof count === 'number'
        ? (pluralForm(dict, language, key, count) ??
          pluralForm(en, language, key, count))
        : undefined;

    if (text === undefined) {
      text = getNestedValue(dict, key) ?? getNestedValue(en, key);
    }
    if (text === undefined) text = fallback ?? key;

    return interpolate(text, params);
  };
}

const I18nContext = createContext<I18nContextValue>({
  language: 'en',
  t: makeTranslator('en'),
});

export const I18nProvider: React.FC<{
  language?: LanguageId;
  children: React.ReactNode;
}> = ({ language = 'en', children }) => {
  const value = useMemo<I18nContextValue>(
    () => ({ language, t: makeTranslator(language) }),
    [language]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useTranslation() {
  return useContext(I18nContext);
}
