import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { AppLanguage } from '../types/models';
import { getSavedLanguage, saveLanguage } from '../utils/settingsStorage';
import {
  formatDaysLeft,
  formatDaysOverdue,
  translate,
  type TranslationKey,
} from './translations';

interface I18nContextValue {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  t: (key: TranslationKey, ...args: Array<string | number>) => string;
  formatDaysRemainingText: (diffDays: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<AppLanguage>(() => getSavedLanguage());

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setLanguageState(lang);
    saveLanguage(lang);
  }, []);

  const t = useCallback(
    (key: TranslationKey, ...args: Array<string | number>) => translate(language, key, ...args),
    [language]
  );

  const formatDaysRemainingText = useCallback(
    (diffDays: number) => {
      if (diffDays === 999) return '';
      if (diffDays < 0) return formatDaysOverdue(language, -diffDays);
      if (diffDays === 0) return translate(language, 'deadline_today');
      if (diffDays === 1) return translate(language, 'deadline_tomorrow');
      return formatDaysLeft(language, diffDays);
    },
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, t, formatDaysRemainingText }),
    [language, setLanguage, t, formatDaysRemainingText]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
