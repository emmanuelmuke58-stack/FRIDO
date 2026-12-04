import { commonLocales } from './locales/common';
import { publicLocales } from './locales/public';
import { adminLocales } from './locales/admin';
import {
  BCP47_MAP,
  DEFAULT_LANGUAGE,
  LANGUAGE_OPTIONS,
  LANGUAGE_TO_CODE,
  LocaleBundle,
  LanguageAuditStats,
  SiteLanguage,
  STORAGE_KEY,
  TranslationCompletenessReport,
  TranslationParams,
  normalizeSiteLanguage,
} from './types';

export * from './types';

export const TRANSLATIONS: LocaleBundle = {
  Kinyarwanda: {
    ...commonLocales.Kinyarwanda,
    ...publicLocales.Kinyarwanda,
    ...adminLocales.Kinyarwanda,
  },
  English: {
    ...commonLocales.English,
    ...publicLocales.English,
    ...adminLocales.English,
  },
  French: {
    ...commonLocales.French,
    ...publicLocales.French,
    ...adminLocales.French,
  },
  Kiswahili: {
    ...commonLocales.Kiswahili,
    ...publicLocales.Kiswahili,
    ...adminLocales.Kiswahili,
  },
};

const RW_MONTHS_LONG = [
  'Mutarama',
  'Gashyantare',
  'Werurwe',
  'Mata',
  'Gicurasi',
  'Kamena',
  'Nyakanga',
  'Kanama',
  'Nzeli',
  'Ukwakira',
  'Ugushyingo',
  'Ukuboza',
];

const RW_MONTHS_SHORT = [
  'Mut',
  'Gas',
  'Wer',
  'Mat',
  'Gic',
  'Kam',
  'Nya',
  'Kan',
  'Nze',
  'Ukw',
  'Ugu',
  'Uku',
];

const RW_WEEKDAYS = [
  'Kuwa Cyumweru',
  'Kuwa Mbere',
  'Kuwa Kabiri',
  'Kuwa Gatatu',
  'Kuwa Kane',
  'Kuwa Gatanu',
  'Kuwa Gatandatu',
];

const warnedMissingKeys = new Set<string>();

function toDateSafe(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'object' && value !== null) {
    const maybeTs = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybeTs.toDate === 'function') {
      const d = maybeTs.toDate();
      return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof maybeTs.seconds === 'number') {
      const d = new Date(maybeTs.seconds * 1000);
      return Number.isNaN(d.getTime()) ? null : d;
    }
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export function getStoredLanguage(): SiteLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_LANGUAGE;
    return normalizeSiteLanguage(raw);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function saveStoredLanguage(lang: SiteLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // ignore storage quota errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = BCP47_MAP[lang] || 'rw';
  }
}

export function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{([a-zA-Z0-9_]+)\}/g) || [];
  return Array.from(new Set(matches.map((m) => m.slice(1, -1)))).sort();
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, token) => {
    const val = params[token];
    return val !== undefined && val !== null ? String(val) : `{${token}}`;
  });
}

function humanizeFallbackKey(key: string): string {
  const leaf = key.includes('.') ? key.split('.').pop() || key : key;
  return leaf
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function hasTranslationKey(key: string, language: SiteLanguage = DEFAULT_LANGUAGE): boolean {
  const dict = TRANSLATIONS[language];
  return Boolean(dict && typeof dict[key] === 'string' && dict[key].trim().length > 0);
}

/**
 * Resolves a translation key using the strict fallback chain:
 * Active language -> Kinyarwanda (default) -> explicit non-key fallback -> humanized label.
 * Never returns raw dot-notation keys to the UI.
 */
export function translate(
  language: SiteLanguage,
  key: string,
  params?: TranslationParams,
  fallback?: string
): string {
  const activeDict = TRANSLATIONS[language] || TRANSLATIONS[DEFAULT_LANGUAGE];
  const defaultDict = TRANSLATIONS[DEFAULT_LANGUAGE];

  let rawTemplate = activeDict?.[key];
  if (!rawTemplate || !rawTemplate.trim()) {
    const warnId = `${language}:${key}`;
    if (
      typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV &&
      !warnedMissingKeys.has(warnId)
    ) {
      warnedMissingKeys.add(warnId);
      console.warn(`[i18n] Missing translation for "${key}" in ${language}; falling back to ${DEFAULT_LANGUAGE}.`);
    }
    rawTemplate = defaultDict?.[key];
  }

  if (!rawTemplate || !rawTemplate.trim()) {
    if (fallback && !/^[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)+$/.test(fallback.trim())) {
      return interpolate(fallback, params);
    }
    return interpolate(humanizeFallbackKey(key), params);
  }

  return interpolate(rawTemplate, params);
}

export function formatLocalizedDate(
  value: unknown,
  language: SiteLanguage = DEFAULT_LANGUAGE,
  style: 'short' | 'medium' | 'long' | 'full' | 'datetime' = 'medium',
  fallback = '—'
): string {
  const d = toDateSafe(value);
  if (!d) return fallback;

  if (language === 'Kinyarwanda') {
    const day = d.getDate();
    const monthLong = RW_MONTHS_LONG[d.getMonth()];
    const monthShort = RW_MONTHS_SHORT[d.getMonth()];
    const year = d.getFullYear();
    const weekday = RW_WEEKDAYS[d.getDay()];

    if (style === 'datetime') {
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      return `${day} ${monthShort} ${year} ${hh}:${mm}`;
    }
    if (style === 'short') {
      return `${day} ${monthShort} ${year}`;
    }
    if (style === 'full') {
      return `${weekday}, ${day} ${monthLong} ${year}`;
    }
    if (style === 'long') {
      return `${day} ${monthLong} ${year}`;
    }
    return `${day} ${monthShort} ${year}`;
  }

  const locale = BCP47_MAP[language] || 'en';
  try {
    if (style === 'datetime') {
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    }
    if (style === 'short') {
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(d);
    }
    if (style === 'full') {
      return new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    }
    if (style === 'long') {
      return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(d);
    }
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return d.toLocaleDateString();
  }
}

export function formatLocalizedToday(language: SiteLanguage = DEFAULT_LANGUAGE): string {
  return formatLocalizedDate(new Date(), language, 'full');
}

export function formatLocalizedRelativeTime(
  value: unknown,
  language: SiteLanguage = DEFAULT_LANGUAGE,
  nowMs: number = Date.now()
): string {
  const d = toDateSafe(value);
  if (!d) return '—';

  const diffSeconds = Math.max(0, Math.floor((nowMs - d.getTime()) / 1000));
  if (diffSeconds < 60) {
    return translate(language, 'time.justNow');
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1
      ? translate(language, 'time.minAgo')
      : translate(language, 'time.minsAgo', { count: diffMinutes });
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours === 1
      ? translate(language, 'time.hourAgo')
      : translate(language, 'time.hoursAgo', { count: diffHours });
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return diffDays === 1
      ? translate(language, 'time.dayAgo')
      : translate(language, 'time.daysAgo', { count: diffDays });
  }

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) {
    return diffMonths === 1
      ? translate(language, 'time.monthAgo')
      : translate(language, 'time.monthsAgo', { count: diffMonths });
  }

  const diffYears = Math.floor(diffDays / 365);
  return diffYears === 1
    ? translate(language, 'time.yearAgo')
    : translate(language, 'time.yearsAgo', { count: diffYears });
}

export function formatLocalizedNumber(
  value: number,
  language: SiteLanguage = DEFAULT_LANGUAGE,
  options?: Intl.NumberFormatOptions
): string {
  const locale = language === 'Kinyarwanda' ? 'en-RW' : BCP47_MAP[language] || 'en';
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocalizedCurrency(
  amount: number,
  currency: string = 'RWF',
  language: SiteLanguage = DEFAULT_LANGUAGE
): string {
  const locale = language === 'Kinyarwanda' ? 'en-RW' : BCP47_MAP[language] || 'en';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'RWF' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${formatLocalizedNumber(amount, language)} ${currency}`;
  }
}

export function translateCategory(language: SiteLanguage, category?: string): string {
  const norm = (category || '').trim().toLowerCase();
  if (norm === 'jobs' || norm === 'job') return translate(language, 'category.jobs');
  if (norm === 'scholarships' || norm === 'scholarship') return translate(language, 'category.scholarships');
  if (norm === 'tenders' || norm === 'tender') return translate(language, 'category.tenders');
  if (norm === 'others' || norm === 'other opportunities' || norm === 'other') {
    return translate(language, 'category.others');
  }
  if (norm === 'news') return translate(language, 'category.news');
  if (norm === 'all') return translate(language, 'category.all');
  if (norm === 'deleted') return translate(language, 'category.deleted');
  return category || translate(language, 'category.others');
}

export function translateSubCategory(language: SiteLanguage, subCategory?: string): string {
  const norm = (subCategory || '').trim().toLowerCase();
  const map: Record<string, string> = {
    'government': 'subcategory.government',
    'private sector': 'subcategory.privateSector',
    'ngo': 'subcategory.ngo',
    'international': 'subcategory.international',
    'remote jobs': 'subcategory.remoteJobs',
    'local': 'subcategory.local',
    'undergraduate': 'subcategory.undergraduate',
    "master's": 'subcategory.masters',
    'masters': 'subcategory.masters',
    'phd': 'subcategory.phd',
    'internships': 'subcategory.internships',
    'internship': 'subcategory.internships',
    'fellowships': 'subcategory.fellowships',
    'fellowship': 'subcategory.fellowships',
    'grants': 'subcategory.grants',
    'grant': 'subcategory.grants',
    'training': 'subcategory.training',
    'conferences': 'subcategory.conferences',
    'workshops': 'subcategory.workshops',
    'business': 'subcategory.business',
    'economy': 'subcategory.economy',
    'technology': 'subcategory.technology',
    'education': 'subcategory.education',
    'updates': 'subcategory.updates',
    'general': 'subcategory.general',
  };
  const key = map[norm];
  return key ? translate(language, key) : subCategory || '';
}

export function translateJobType(language: SiteLanguage, jobType?: string): string {
  const norm = (jobType || '').trim().toLowerCase();
  const map: Record<string, string> = {
    'full-time': 'jobType.fullTime',
    'full time': 'jobType.fullTime',
    'part-time': 'jobType.partTime',
    'part time': 'jobType.partTime',
    'contract': 'jobType.contract',
    'internship': 'jobType.internship',
    'remote': 'jobType.remote',
    'hybrid': 'jobType.hybrid',
    'permanent': 'jobType.permanent',
    'consultancy': 'jobType.consultancy',
    'fellowship': 'jobType.fellowship',
    'grant': 'jobType.grant',
    'tender': 'jobType.tender',
    'scholarship': 'jobType.scholarship',
  };
  const key = map[norm];
  return key ? translate(language, key) : jobType || '';
}

export function translateExperience(language: SiteLanguage, level?: string): string {
  const norm = (level || '').trim().toLowerCase();
  if (norm.includes('entry')) return translate(language, 'experience.entry');
  if (norm.includes('mid')) return translate(language, 'experience.mid');
  if (norm.includes('senior')) return translate(language, 'experience.senior');
  if (norm.includes('executive')) return translate(language, 'experience.executive');
  if (norm.includes('any')) return translate(language, 'experience.any');
  return level || '';
}

export function translateStatus(language: SiteLanguage, status?: string): string {
  const norm = (status || '').trim().toLowerCase();
  const map: Record<string, string> = {
    'active': 'status.active',
    'published': 'status.published',
    'draft': 'status.draft',
    'archived': 'status.archived',
    'expired': 'status.expired',
    'scheduled': 'status.scheduled',
    'deleted': 'status.deleted',
    'suspended': 'status.suspended',
    'unsubscribed': 'status.unsubscribed',
    'inactive': 'status.inactive',
    'open': 'status.open',
    'closing soon': 'status.closingSoon',
    'breaking': 'status.breaking',
  };
  const key = map[norm];
  return key ? translate(language, key) : status || '';
}

export function translateRole(language: SiteLanguage, role?: string): string {
  const norm = (role || '').trim().toLowerCase();
  if (norm === 'super_admin') return translate(language, 'role.super_admin');
  if (norm === 'admin') return translate(language, 'role.admin');
  if (norm === 'editor') return translate(language, 'role.editor');
  if (norm === 'content_manager') return translate(language, 'role.content_manager');
  if (norm === 'user') return translate(language, 'role.user');
  return role || translate(language, 'role.user');
}

export function translateModuleLabel(language: SiteLanguage, mod?: string): string {
  const norm = (mod || '').trim().toLowerCase();
  const map: Record<string, string> = {
    'all': 'category.all',
    'news': 'category.news',
    'jobs': 'category.jobs',
    'scholarships': 'category.scholarships',
    'tenders': 'category.tenders',
    'others': 'category.others',
    'opportunities': 'category.others',
    'pages': 'category.pages',
    'categories': 'category.categories',
    'deleted': 'category.deleted',
    'media': 'admin.layout.navMedia',
    'users': 'admin.layout.navUsers',
    'newsletter': 'admin.layout.navNewsletter',
    'subscribers': 'admin.layout.navNewsletter',
    'reports': 'admin.layout.navReports',
    'savedreports': 'admin.layout.navReports',
    'analytics': 'admin.layout.navReports',
    'trash': 'admin.layout.navTrash',
    'settings': 'admin.layout.navSettings',
    'activitylogs': 'admin.layout.navLogs',
  };
  const key = map[norm];
  return key ? translate(language, key) : mod || '';
}

const DEFAULT_SETTINGS_TEXT_KEYS: Record<string, string> = {
  // Hero Slide 1
  'RWANDA OPPORTUNITIES': 'hero.slide1Category',
  'Discover Opportunities. Build Your Future.': 'hero.slide1Title',
  'Explore the latest verified news, jobs, scholarships, tenders and opportunities in Rwanda and around the world.': 'hero.slide1Desc',
  'Explore Opportunities': 'hero.slide1Btn',
  'Latest News': 'hero.slide1SecBtn',
  // Hero Slide 2
  'RWANDA CAREERS & TENDERS': 'hero.slide2Category',
  'Accelerate Your Career & Business Growth': 'hero.slide2Title',
  'Connect directly with verified employers, international academic funding, and public procurement tenders.': 'hero.slide2Desc',
  'Browse Active Jobs': 'hero.slide2Btn',
  'View Tenders': 'hero.slide2SecBtn',
  // Homepage Sections
  'Featured Opportunities': 'section.featured',
  'Hand-picked verified openings across jobs, scholarships, and tenders.': 'section.featured.desc',
  'Search Verified News & Active Opportunities': 'section.search',
  'Filter live opportunities and news across categories, locations, and languages.': 'section.search.desc',
  'Latest News from Rwanda': 'section.news',
  'Verified Kinyarwanda and English reporting across economy, education, and technology.': 'section.news.desc',
  'Find Your Next Career Opportunity': 'section.jobs',
  'Active vacancies from public institutions, NGOs, and private sector employers.': 'section.jobs.desc',
  'Spotlight Categories': 'section.promos',
  'Quick portals into education funding and business tenders.': 'section.promos.desc',
  'Latest Scholarships & Study Programs': 'section.scholarships',
  'Local and international undergraduate, Master’s, and PhD funding opportunities.': 'section.scholarships.desc',
  'Latest Tenders & Business Notices': 'section.tenders',
  'Government procurement and private-sector business opportunities.': 'section.tenders.desc',
  'Internships, Fellowships & Grants': 'section.others',
  'Capacity building, fellowships, workshops, and funding grants.': 'section.others.desc',
  'Your Future Starts With the Right Opportunity.': 'section.cta',
  'Explore verified jobs, scholarships, tenders, and development programs tailored for Rwanda.': 'section.cta.desc',
  // Promo banners
  'Invest in Your Education': 'promo.eduTitle',
  'Explore verified local and international scholarships for your academic journey.': 'promo.eduDesc',
  'View Scholarships': 'promo.eduBtn',
  'Latest Tenders & Business Opportunities': 'promo.tendersTitle',
  'Discover active government procurement notices and private-sector business tenders.': 'promo.tendersDesc',
  'Discover new tenders and business opportunities across Rwanda.': 'promo.tendersDesc',
  'Browse verified jobs, scholarships, tenders, fellowships, and national news updated daily.': 'promo.ctaDesc',
  'Find verified jobs, scholarships, tenders, and opportunities in Rwanda and beyond.': 'promo.ctaDesc',
  // Sidebar Ads & SEO
  'Advertise With Rwanda Opportunities': 'news.sidebarAd1',
  'Explore Active Tenders & Opportunities': 'news.sidebarAd2',
  'Kwamamaza': 'news.sponsoredLabel',
  'Sponsored': 'news.sponsoredLabel',
  'Advertisement': 'news.sponsoredLabel',
  'Your trusted source for verified news, job vacancies, scholarships, tenders, and opportunities in Rwanda and beyond.': 'footer.descriptionDefault',
};

/**
 * Translates known default settings text into the active UI language,
 * while preserving custom admin-authored strings verbatim.
 */
export function localizeDefaultSettingText(
  language: SiteLanguage,
  text?: string,
  fallbackKey?: string
): string {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    return fallbackKey ? translate(language, fallbackKey) : '';
  }
  const matchedKey = DEFAULT_SETTINGS_TEXT_KEYS[trimmed];
  if (matchedKey) {
    return translate(language, matchedKey);
  }
  if (fallbackKey && !trimmed) {
    return translate(language, fallbackKey);
  }
  return text || '';
}

export function getTranslationCompletenessReport(): TranslationCompletenessReport {
  const allKeySet = new Set<string>();
  for (const opt of LANGUAGE_OPTIONS) {
    for (const k of Object.keys(TRANSLATIONS[opt.value])) {
      allKeySet.add(k);
    }
  }
  const allKeys = Array.from(allKeySet).sort();
  const baseDict = TRANSLATIONS[DEFAULT_LANGUAGE];
  const languages = {} as Record<SiteLanguage, LanguageAuditStats>;
  let allComplete = true;

  for (const opt of LANGUAGE_OPTIONS) {
    const lang = opt.value;
    const dict = TRANSLATIONS[lang];
    const missingKeys: string[] = [];
    const emptyKeys: string[] = [];
    const placeholderMismatchKeys: string[] = [];
    let translatedCount = 0;

    for (const key of allKeys) {
      const val = dict[key];
      if (val === undefined) {
        missingKeys.push(key);
        continue;
      }
      if (!val.trim()) {
        emptyKeys.push(key);
        continue;
      }

      const baseVal = baseDict[key];
      if (baseVal) {
        const expectedVars = extractPlaceholders(baseVal);
        const actualVars = extractPlaceholders(val);
        if (
          expectedVars.length !== actualVars.length ||
          expectedVars.some((v, idx) => v !== actualVars[idx])
        ) {
          placeholderMismatchKeys.push(key);
        }
      }
      translatedCount += 1;
    }

    if (
      missingKeys.length > 0 ||
      emptyKeys.length > 0 ||
      placeholderMismatchKeys.length > 0
    ) {
      allComplete = false;
    }

    const coveragePercent =
      allKeys.length === 0 ? 100 : Math.round((translatedCount / allKeys.length) * 1000) / 10;

    languages[lang] = {
      code: LANGUAGE_TO_CODE[lang],
      totalKeys: allKeys.length,
      translatedCount,
      missingKeys,
      emptyKeys,
      placeholderMismatchKeys,
      coveragePercent,
    };
  }

  return {
    defaultLanguage: DEFAULT_LANGUAGE,
    totalKeys: allKeys.length,
    complete: allComplete,
    languages,
    generatedAt: new Date().toISOString(),
  };
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__TRANSLATION_AUDIT__ =
    getTranslationCompletenessReport;
}
