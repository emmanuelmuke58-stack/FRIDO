import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import {
  BCP47_MAP,
  DEFAULT_LANGUAGE,
  LANGUAGE_OPTIONS,
  LANGUAGE_TO_CODE,
  LanguageCode,
  SiteLanguage,
  TranslationCompletenessReport,
  TranslationParams,
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedRelativeTime,
  formatLocalizedToday,
  getStoredLanguage,
  getTranslationCompletenessReport,
  normalizeSiteLanguage,
  saveStoredLanguage,
  translate,
} from './i18n';

export type { SiteLanguage, LanguageCode, TranslationParams, TranslationCompletenessReport };
export { DEFAULT_LANGUAGE, LANGUAGE_OPTIONS };

interface LanguageContextValue {
  language: SiteLanguage;
  languageCode: LanguageCode;
  setLanguage: (lang: SiteLanguage) => void;
  t: (key: string, paramsOrFallback?: TranslationParams | string, fallback?: string) => string;
  formatDate: (
    value: unknown,
    style?: 'short' | 'medium' | 'long' | 'full' | 'datetime',
    fallback?: string
  ) => string;
  formatToday: () => string;
  formatRelativeTime: (value: unknown, nowMs?: number) => string;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatCurrency: (amount: number, currency?: string) => string;
  completenessReport: TranslationCompletenessReport;
}

const defaultReport = getTranslationCompletenessReport();

const LanguageContext = createContext<LanguageContextValue>({
  language: DEFAULT_LANGUAGE,
  languageCode: LANGUAGE_TO_CODE[DEFAULT_LANGUAGE],
  setLanguage: () => {},
  t: (key, paramsOrFallback, fallback) => {
    const params = typeof paramsOrFallback === 'object' ? paramsOrFallback : undefined;
    const fb = typeof paramsOrFallback === 'string' ? paramsOrFallback : fallback;
    return translate(DEFAULT_LANGUAGE, key, params, fb);
  },
  formatDate: (value, style, fallback) =>
    formatLocalizedDate(value, DEFAULT_LANGUAGE, style, fallback),
  formatToday: () => formatLocalizedToday(DEFAULT_LANGUAGE),
  formatRelativeTime: (value, nowMs) =>
    formatLocalizedRelativeTime(value, DEFAULT_LANGUAGE, nowMs),
  formatNumber: (value, options) => formatLocalizedNumber(value, DEFAULT_LANGUAGE, options),
  formatCurrency: (amount, currency) =>
    formatLocalizedCurrency(amount, currency, DEFAULT_LANGUAGE),
  completenessReport: defaultReport,
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<SiteLanguage>(() => getStoredLanguage());

  const setLanguage = useCallback((lang: SiteLanguage) => {
    const normalized = normalizeSiteLanguage(lang);
    setLanguageState(normalized);
    saveStoredLanguage(normalized);
  }, []);

  useEffect(() => {
    document.documentElement.lang = BCP47_MAP[language] || 'rw';
    saveStoredLanguage(language);
  }, [language]);

  const t = useCallback(
    (key: string, paramsOrFallback?: TranslationParams | string, fallback?: string): string => {
      const params = typeof paramsOrFallback === 'object' ? paramsOrFallback : undefined;
      const fb = typeof paramsOrFallback === 'string' ? paramsOrFallback : fallback;
      return translate(language, key, params, fb);
    },
    [language]
  );

  const formatDate = useCallback(
    (value: unknown, style: 'short' | 'medium' | 'long' | 'full' | 'datetime' = 'medium', fallback = '—') =>
      formatLocalizedDate(value, language, style, fallback),
    [language]
  );

  const formatToday = useCallback(() => formatLocalizedToday(language), [language]);

  const formatRelativeTime = useCallback(
    (value: unknown, nowMs?: number) => formatLocalizedRelativeTime(value, language, nowMs),
    [language]
  );

  const formatNumber = useCallback(
    (value: number, options?: Intl.NumberFormatOptions) =>
      formatLocalizedNumber(value, language, options),
    [language]
  );

  const formatCurrency = useCallback(
    (amount: number, currency: string = 'RWF') =>
      formatLocalizedCurrency(amount, currency, language),
    [language]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      language,
      languageCode: LANGUAGE_TO_CODE[language],
      setLanguage,
      t,
      formatDate,
      formatToday,
      formatRelativeTime,
      formatNumber,
      formatCurrency,
      completenessReport: defaultReport,
    }),
    [language, setLanguage, t, formatDate, formatToday, formatRelativeTime, formatNumber, formatCurrency]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
