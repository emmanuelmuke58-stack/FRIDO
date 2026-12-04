export type SiteLanguage = 'Kinyarwanda' | 'English' | 'French' | 'Kiswahili';

export type LanguageCode = 'RW' | 'EN' | 'FR' | 'SW';

export const DEFAULT_LANGUAGE: SiteLanguage = 'Kinyarwanda';

export const STORAGE_KEY = 'rw_site_language';

export interface LanguageOption {
  value: SiteLanguage;
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  bcp47: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    value: 'Kinyarwanda',
    code: 'RW',
    label: 'Kinyarwanda',
    nativeLabel: 'Kinyarwanda',
    bcp47: 'rw',
  },
  {
    value: 'English',
    code: 'EN',
    label: 'English',
    nativeLabel: 'English',
    bcp47: 'en',
  },
  {
    value: 'French',
    code: 'FR',
    label: 'Français',
    nativeLabel: 'Français',
    bcp47: 'fr',
  },
  {
    value: 'Kiswahili',
    code: 'SW',
    label: 'Kiswahili',
    nativeLabel: 'Kiswahili',
    bcp47: 'sw',
  },
];

export const LANGUAGE_TO_CODE: Record<SiteLanguage, LanguageCode> = {
  Kinyarwanda: 'RW',
  English: 'EN',
  French: 'FR',
  Kiswahili: 'SW',
};

export const CODE_TO_LANGUAGE: Record<LanguageCode, SiteLanguage> = {
  RW: 'Kinyarwanda',
  EN: 'English',
  FR: 'French',
  SW: 'Kiswahili',
};

export const BCP47_MAP: Record<SiteLanguage, string> = {
  Kinyarwanda: 'rw',
  English: 'en',
  French: 'fr',
  Kiswahili: 'sw',
};

export function normalizeSiteLanguage(raw: string | null | undefined): SiteLanguage {
  if (!raw) return DEFAULT_LANGUAGE;
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (upper === 'RW' || trimmed === 'Kinyarwanda') return 'Kinyarwanda';
  if (upper === 'EN' || trimmed === 'English') return 'English';
  if (upper === 'FR' || trimmed === 'French' || trimmed === 'Français') return 'French';
  if (upper === 'SW' || trimmed === 'Kiswahili' || trimmed === 'Swahili') return 'Kiswahili';
  return DEFAULT_LANGUAGE;
}

export type TranslationDictionary = Record<string, string>;

export type LocaleBundle = Record<SiteLanguage, TranslationDictionary>;

export type TranslationParams = Record<string, string | number>;

export interface LanguageAuditStats {
  code: LanguageCode;
  totalKeys: number;
  translatedCount: number;
  missingKeys: string[];
  emptyKeys: string[];
  placeholderMismatchKeys: string[];
  coveragePercent: number;
}

export interface TranslationCompletenessReport {
  defaultLanguage: SiteLanguage;
  totalKeys: number;
  complete: boolean;
  languages: Record<SiteLanguage, LanguageAuditStats>;
  generatedAt: string;
}
