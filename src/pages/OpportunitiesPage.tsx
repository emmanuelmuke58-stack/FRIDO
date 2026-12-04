import React from 'react';
import { collection, query, where, getDocs, doc, updateDoc, increment, addDoc } from 'firebase/firestore';
import { db } from '@/src/lib/firebase';
import { ArticleAdBanner, CategoryItem, Opportunity } from '@/src/types';
import {
  MapPin,
  Clock,
  ArrowRight,
  Briefcase,
  GraduationCap,
  ClipboardList,
  Star,
  Search,
  Building2,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Award,
  DollarSign,
  X,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  CheckCircle2,
  Send,
  Sparkles,
} from 'lucide-react';
import { NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { cn, generateSlug, safeDate } from '@/src/lib/utils';
import { getOpportunityRoutePath, isOpportunityExpired, PUBLIC_DATA_UPDATED_EVENT } from '@/src/lib/publicData';
import { useSettings } from '@/src/lib/SettingsContext';
import { STATIC_ASSETS } from '@/src/lib/assets';
import { CompanyLogo } from '@/src/components/ui/CompanyLogo';
import { useLanguage } from '@/src/lib/LanguageContext';
import {
  localizeDefaultSettingText,
  translateCategory,
  translateExperience,
  translateJobType,
  translateSubCategory,
} from '@/src/lib/i18n';

const PAGE_SIZE = 10;

const SUBCATEGORY_FILTERS: Record<string, { labelKey: string; slug: string }[]> = {
  Jobs: [
    { labelKey: 'sublink.allJobs', slug: '' },
    { labelKey: 'subcategory.government', slug: 'government' },
    { labelKey: 'subcategory.privateSector', slug: 'private-sector' },
    { labelKey: 'subcategory.ngo', slug: 'ngo' },
    { labelKey: 'subcategory.international', slug: 'international' },
    { labelKey: 'subcategory.remoteJobs', slug: 'remote-jobs' },
  ],
  Scholarships: [
    { labelKey: 'sublink.allScholarships', slug: '' },
    { labelKey: 'subcategory.local', slug: 'local' },
    { labelKey: 'subcategory.international', slug: 'international' },
    { labelKey: 'subcategory.undergraduate', slug: 'undergraduate' },
    { labelKey: 'subcategory.masters', slug: 'masters' },
    { labelKey: 'subcategory.phd', slug: 'phd' },
  ],
  Tenders: [
    { labelKey: 'sublink.allTenders', slug: '' },
    { labelKey: 'subcategory.government', slug: 'government' },
    { labelKey: 'subcategory.privateSector', slug: 'private-sector' },
    { labelKey: 'subcategory.ngo', slug: 'ngo' },
  ],
  Opportunities: [
    { labelKey: 'sublink.allOpportunities', slug: '' },
    { labelKey: 'subcategory.internships', slug: 'internships' },
    { labelKey: 'subcategory.fellowships', slug: 'fellowships' },
    { labelKey: 'subcategory.grants', slug: 'grants' },
    { labelKey: 'subcategory.training', slug: 'training' },
    { labelKey: 'subcategory.conferences', slug: 'conferences' },
    { labelKey: 'subcategory.workshops', slug: 'workshops' },
  ],
};

type SortOption = 'recent' | 'deadline' | 'views' | 'title';
type FeedTab = 'all' | 'featured' | 'recent';
type DeadlineWindow = 'all' | '7days' | '30days';

function normalizeExternalUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|mailto:|tel:|\/)/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function getExperienceBucket(opp: Opportunity): string | null {
  const exp = (opp.experienceRequired || '').trim();
  if (!exp) return null;
  const lower = exp.toLowerCase();
  if (lower.includes('entry') || lower.includes('junior') || lower.includes('graduate') || /^0/.test(lower)) {
    return 'Entry Level (0–1 yr)';
  }
  const numMatch = lower.match(/(\d+)/);
  if (numMatch) {
    const years = parseInt(numMatch[1], 10);
    if (years <= 1) return 'Entry Level (0–1 yr)';
    if (years <= 4) return 'Mid Level (2–4 yrs)';
    return 'Senior Level (5+ yrs)';
  }
  if (lower.includes('mid')) return 'Mid Level (2–4 yrs)';
  if (lower.includes('senior') || lower.includes('lead') || lower.includes('director')) {
    return 'Senior Level (5+ yrs)';
  }
  return exp;
}

function getDaysUntilDeadline(deadline?: string): number | null {
  const parsed = safeDate(deadline);
  if (!parsed) return null;
  const diffMs = parsed.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

function matchesSubCategorySlug(opp: Opportunity, slug: string): boolean {
  const normalized = slug.toLowerCase().replace(/-/g, '');
  const subNorm = (opp.subCategory || '').toLowerCase().replace(/['-\s&]/g, '');
  const typeLower = (opp.type || '').toLowerCase();
  const locLower = (opp.location || '').toLowerCase();

  if (normalized === 'remotejobs' || normalized === 'remote') {
    return subNorm === 'remotejobs' || subNorm === 'remote' || typeLower.includes('remote') || locLower.includes('remote');
  }
  if (normalized === 'ngo') {
    return subNorm.includes('ngo') || (opp.subCategory || '').toLowerCase().includes('ngo');
  }
  if (normalized === 'masters') {
    return subNorm.includes('master') || (opp.subCategory || '').toLowerCase().includes('master');
  }
  if (normalized === 'phd') {
    return subNorm.includes('phd') || (opp.subCategory || '').toLowerCase().includes('phd');
  }

  return (
    generateSlug(opp.subCategory || '').replace(/-/g, '') === normalized ||
    (opp.subCategory || '').toLowerCase().replace(/['-]/g, '') === normalized ||
    subNorm === slug.toLowerCase().replace(/['-\s]/g, '') ||
    typeLower.includes(normalized)
  );
}

function SidebarAdCard({ ad }: { ad: ArticleAdBanner }) {
  const { language, t } = useLanguage();
  const trimmedLink = (ad.linkUrl || '').trim();
  const isInternal = trimmedLink.startsWith('/');
  const label = ad.label?.trim() ? localizeDefaultSettingText(language, ad.label) : '';
  const localizedTitle = ad.title ? localizeDefaultSettingText(language, ad.title) : '';

  const imgEl = (
    <img
      src={ad.imageUrl}
      alt={localizedTitle || label || t('promo.adLabel')}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="w-full h-44 object-cover rounded-xl block"
    />
  );

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5">
      {label && (
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-center">
          {label}
        </div>
      )}
      {trimmedLink ? (
        isInternal ? (
          <NavLink to={trimmedLink} className="block group focus:outline-none">
            {imgEl}
            {localizedTitle && (
              <div className="mt-2.5 px-1 text-sm font-bold text-[#222c9c] group-hover:underline leading-snug">
                {localizedTitle}
              </div>
            )}
          </NavLink>
        ) : (
          <a
            href={normalizeExternalUrl(trimmedLink)}
            target="_blank"
            rel="noopener noreferrer"
            className="block group focus:outline-none"
          >
            {imgEl}
            {localizedTitle && (
              <div className="mt-2.5 px-1 text-sm font-bold text-[#222c9c] group-hover:underline leading-snug">
                {localizedTitle}
              </div>
            )}
          </a>
        )
      ) : (
        <div>
          {imgEl}
          {localizedTitle && (
            <div className="mt-2.5 px-1 text-sm font-bold text-[#222c9c] leading-snug">
              {localizedTitle}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface FilterAccordionProps {
  title: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  defaultOpen?: boolean;
  activeCount?: number;
  children: React.ReactNode;
}

function FilterAccordion({
  title,
  icon: Icon,
  defaultOpen = true,
  activeCount = 0,
  children,
}: FilterAccordionProps) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <div className="border-b border-slate-100 last:border-b-0 py-3.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left py-1 group cursor-pointer"
      >
        <span className="flex items-center gap-2 text-sm font-bold text-[#102B4E] group-hover:text-[#083D91] transition-colors">
          <Icon size={15} className="text-[#083D91] shrink-0" />
          <span>{title}</span>
          {activeCount > 0 && (
            <span className="text-xs font-bold text-[#0B57D0] tabular-nums">({activeCount})</span>
          )}
        </span>
        {open ? (
          <ChevronUp size={16} className="text-slate-400 shrink-0" />
        ) : (
          <ChevronDown size={16} className="text-slate-400 shrink-0" />
        )}
      </button>
      {open && <div className="mt-2.5 space-y-1.5">{children}</div>}
    </div>
  );
}

function buildPaginationItems(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const items: (number | 'ellipsis')[] = [1];
  if (current > 3) items.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) items.push(i);
  if (current < total - 2) items.push('ellipsis');
  items.push(total);
  return items;
}

export function OpportunitiesListingPage() {
  const { settings } = useSettings();
  const { language, t, formatDate, formatNumber } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const { subCategory } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const [allActiveOpps, setAllActiveOpps] = React.useState<Opportunity[]>([]);
  const [dbCategories, setDbCategories] = React.useState<CategoryItem[]>([]);
  const [persistedIds, setPersistedIds] = React.useState<Set<string>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Filter & search states synchronized with URL search params where applicable
  const [keywordInput, setKeywordInput] = React.useState(() => searchParams.get('q') || '');
  const [searchQuery, setSearchQuery] = React.useState(() => searchParams.get('q') || '');
  const [selectedLocations, setSelectedLocations] = React.useState<string[]>(() => {
    const loc = searchParams.get('location');
    return loc ? loc.split('|').filter(Boolean) : [];
  });
  const [selectedTypes, setSelectedTypes] = React.useState<string[]>(() => {
    const t = searchParams.get('type');
    return t ? t.split('|').filter(Boolean) : [];
  });
  const [selectedExps, setSelectedExps] = React.useState<string[]>(() => {
    const exp = searchParams.get('exp');
    return exp ? exp.split('|').filter(Boolean) : [];
  });
  const [selectedSubCats, setSelectedSubCats] = React.useState<string[]>([]);
  const [deadlineWindow, setDeadlineWindow] = React.useState<DeadlineWindow>(() => {
    const d = searchParams.get('deadline');
    return d === '7days' || d === '30days' ? d : 'all';
  });
  const [activeTab, setActiveTab] = React.useState<FeedTab>(() => {
    const tab = searchParams.get('tab');
    return tab === 'featured' || tab === 'recent' ? tab : 'all';
  });
  const [sortBy, setSortBy] = React.useState<SortOption>(() => {
    const s = searchParams.get('sort');
    return s === 'deadline' || s === 'views' || s === 'title' ? s : 'recent';
  });
  const [currentPage, setCurrentPage] = React.useState<number>(() => {
    const p = parseInt(searchParams.get('page') || '1', 10);
    return Number.isFinite(p) && p > 0 ? p : 1;
  });

  // UI toggles for collapsible filters & show-more groups
  const [mobileFiltersOpen, setMobileFiltersOpen] = React.useState(false);
  const [showAllLocations, setShowAllLocations] = React.useState(false);
  const [showAllCategories, setShowAllCategories] = React.useState(false);

  const orgParam = (searchParams.get('org') || '').trim();
  const listSectionRef = React.useRef<HTMLDivElement | null>(null);

  const baseSegment = React.useMemo(() => {
    const first = location.pathname.split('/').filter(Boolean)[0] || 'opportunities';
    return first.charAt(0).toUpperCase() + first.slice(1);
  }, [location.pathname]);

  const filterCategory = React.useMemo(() => {
    const validCategories = ['Jobs', 'Scholarships', 'Tenders', 'Opportunities'];
    if (!validCategories.includes(baseSegment)) return null;
    return baseSegment === 'Opportunities' ? null : (baseSegment as Opportunity['category']);
  }, [baseSegment]);

  const basePath = `/${baseSegment.toLowerCase()}`;
  const isJobsPortal = baseSegment === 'Jobs';
  const sectionTitle = isJobsPortal
    ? t('category.jobs')
    : baseSegment === 'Scholarships'
      ? t('category.scholarships')
      : baseSegment === 'Tenders'
        ? t('category.tenders')
        : t('nav.opportunities');
  const singularNoun = isJobsPortal
    ? t('jobs.nounJobSingular')
    : baseSegment === 'Scholarships'
      ? t('jobs.nounScholarshipSingular')
      : baseSegment === 'Tenders'
        ? t('jobs.nounTenderSingular')
        : t('jobs.nounOppSingular');
  const pluralNoun = isJobsPortal
    ? t('jobs.nounJobPlural')
    : baseSegment === 'Scholarships'
      ? t('jobs.nounScholarshipPlural')
      : baseSegment === 'Tenders'
        ? t('jobs.nounTenderPlural')
        : t('jobs.nounOppPlural');

  const fetchOpps = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [snapshot, catSnap] = await Promise.all([
        getDocs(query(collection(db, 'opportunities'), where('status', '==', 'active'))),
        getDocs(query(collection(db, 'categories'), where('status', '==', 'active'))),
      ]);
      const now = new Date();
      setPersistedIds(new Set(snapshot.docs.map((d) => d.id)));
      const rawItems = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Opportunity));
      const rawCats = catSnap.docs.map((d) => ({ id: d.id, ...d.data() } as CategoryItem));

      setDbCategories(rawCats);
      const activeNonExpired = rawItems.filter((o) => !isOpportunityExpired(o, now));

      const scoped = filterCategory ? activeNonExpired.filter((o) => o.category === filterCategory) : activeNonExpired;
      setAllActiveOpps(scoped);
    } catch (e: any) {
      console.error('Failed to fetch opportunities:', e);
      setError(e?.message || t('errors.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [filterCategory, t]);

  React.useEffect(() => {
    fetchOpps();
  }, [fetchOpps]);

  React.useEffect(() => {
    const onUpdate = () => fetchOpps();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') fetchOpps();
    };
    window.addEventListener(PUBLIC_DATA_UPDATED_EVENT, onUpdate);
    window.addEventListener('focus', onUpdate);
    document.addEventListener('visibilitychange', onVisibility);

    let bc: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        bc = new BroadcastChannel('rw_public_data');
        bc.onmessage = () => fetchOpps();
      } catch {
        // ignore if BroadcastChannel unavailable
      }
    }

    return () => {
      window.removeEventListener(PUBLIC_DATA_UPDATED_EVENT, onUpdate);
      window.removeEventListener('focus', onUpdate);
      document.removeEventListener('visibilitychange', onVisibility);
      if (bc) bc.close();
    };
  }, [fetchOpps]);

  // Reset route-scoped sub-selections on category route change
  React.useEffect(() => {
    setSelectedSubCats([]);
    setCurrentPage(1);
    setMobileFiltersOpen(false);
  }, [baseSegment, subCategory]);

  // Sync URL query params cleanly without cluttering base URL
  const syncParams = React.useCallback(
    (overrides?: {
      q?: string;
      locations?: string[];
      types?: string[];
      exps?: string[];
      deadline?: DeadlineWindow;
      tab?: FeedTab;
      sort?: SortOption;
      page?: number;
      clearOrg?: boolean;
    }) => {
      const next = new URLSearchParams(searchParams);
      const qVal = overrides?.q !== undefined ? overrides.q : searchQuery;
      const locVal = overrides?.locations !== undefined ? overrides.locations : selectedLocations;
      const typeVal = overrides?.types !== undefined ? overrides.types : selectedTypes;
      const expVal = overrides?.exps !== undefined ? overrides.exps : selectedExps;
      const dlVal = overrides?.deadline !== undefined ? overrides.deadline : deadlineWindow;
      const tabVal = overrides?.tab !== undefined ? overrides.tab : activeTab;
      const sortVal = overrides?.sort !== undefined ? overrides.sort : sortBy;
      const pageVal = overrides?.page !== undefined ? overrides.page : currentPage;

      if (qVal.trim()) next.set('q', qVal.trim());
      else next.delete('q');

      if (locVal.length > 0) next.set('location', locVal.join('|'));
      else next.delete('location');

      if (typeVal.length > 0) next.set('type', typeVal.join('|'));
      else next.delete('type');

      if (expVal.length > 0) next.set('exp', expVal.join('|'));
      else next.delete('exp');

      if (dlVal !== 'all') next.set('deadline', dlVal);
      else next.delete('deadline');

      if (tabVal !== 'all') next.set('tab', tabVal);
      else next.delete('tab');

      if (sortVal !== 'recent') next.set('sort', sortVal);
      else next.delete('sort');

      if (pageVal > 1) next.set('page', String(pageVal));
      else next.delete('page');

      if (overrides?.clearOrg) next.delete('org');

      setSearchParams(next, { replace: true });
    },
    [
      searchParams,
      searchQuery,
      selectedLocations,
      selectedTypes,
      selectedExps,
      deadlineWindow,
      activeTab,
      sortBy,
      currentPage,
      setSearchParams,
    ]
  );

  // Base pool narrowed by route subCategory & ?org=
  const routeScopedOpps = React.useMemo(() => {
    let items = allActiveOpps;
    if (subCategory) {
      items = items.filter((o) => matchesSubCategorySlug(o, subCategory));
    }
    if (orgParam) {
      const targetOrg = orgParam.toLowerCase();
      items = items.filter((o) => (o.organization || '').trim().toLowerCase() === targetOrg);
    }
    return items;
  }, [allActiveOpps, subCategory, orgParam]);

  // Facet counts derived directly from active Firestore records (never invented)
  const facets = React.useMemo(() => {
    const locMap = new Map<string, number>();
    const typeMap = new Map<string, number>();
    const expMap = new Map<string, number>();
    const catMap = new Map<string, number>();

    routeScopedOpps.forEach((o) => {
      const loc = (o.location || '').trim();
      if (loc) locMap.set(loc, (locMap.get(loc) || 0) + 1);

      const typ = (o.type || '').trim();
      if (typ) typeMap.set(typ, (typeMap.get(typ) || 0) + 1);

      const expBucket = getExperienceBucket(o);
      if (expBucket) expMap.set(expBucket, (expMap.get(expBucket) || 0) + 1);

      const catLabel = (o.subCategory || o.category || '').trim();
      if (catLabel) catMap.set(catLabel, (catMap.get(catLabel) || 0) + 1);
    });

    const sortEntries = (m: Map<string, number>) =>
      Array.from(m.entries())
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    return {
      locations: sortEntries(locMap),
      types: sortEntries(typeMap),
      experiences: sortEntries(expMap),
      subCategories: sortEntries(catMap),
    };
  }, [routeScopedOpps]);

  const subFilters = React.useMemo(() => {
    const base = (SUBCATEGORY_FILTERS[baseSegment] || SUBCATEGORY_FILTERS.Opportunities).map((f) => ({
      label: t(f.labelKey),
      slug: f.slug,
    }));
    const seenSlugs = new Set(base.map((f) => f.slug.toLowerCase()));
    const targetModule = filterCategory || 'Others';
    const extras = dbCategories
      .filter((c) => c.module === targetModule && !seenSlugs.has((c.slug || '').toLowerCase()))
      .map((c) => ({
        label: translateSubCategory(language, c.name) || c.name,
        slug: c.slug,
      }));
    return [...base, ...extras];
  }, [baseSegment, filterCategory, dbCategories, language, t]);

  const featuredIdSet = React.useMemo(
    () => new Set(settings.homepage?.featuredOpportunityIds || []),
    [settings.homepage?.featuredOpportunityIds]
  );

  // Apply keyword, checkbox filters, deadline window, tab, and sort
  const filteredOpps = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const nowMs = Date.now();

    const filtered = routeScopedOpps.filter((o) => {
      if (q) {
        const haystack = [
          o.title,
          o.organization,
          o.location,
          o.subCategory,
          o.type,
          o.summary,
          o.experienceRequired,
          o.educationRequired,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (selectedLocations.length > 0) {
        const loc = (o.location || '').trim();
        if (!selectedLocations.includes(loc)) return false;
      }

      if (selectedTypes.length > 0) {
        const typ = (o.type || '').trim();
        if (!selectedTypes.includes(typ)) return false;
      }

      if (selectedExps.length > 0) {
        const bucket = getExperienceBucket(o) || '';
        if (!selectedExps.includes(bucket)) return false;
      }

      if (selectedSubCats.length > 0) {
        const catLabel = (o.subCategory || o.category || '').trim();
        if (!selectedSubCats.includes(catLabel)) return false;
      }

      if (deadlineWindow !== 'all') {
        const parsed = safeDate(o.deadline);
        if (!parsed) return false;
        const days = Math.ceil((parsed.getTime() - nowMs) / (1000 * 60 * 60 * 24));
        if (deadlineWindow === '7days' && (days < 0 || days > 7)) return false;
        if (deadlineWindow === '30days' && (days < 0 || days > 30)) return false;
      }

      if (activeTab === 'featured' && !(Boolean(o.featured) || featuredIdSet.has(o.id))) return false;

      return true;
    });

    const sorted = [...filtered];
    if (sortBy === 'deadline') {
      sorted.sort((a, b) => {
        const da = safeDate(a.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const dbTime = safeDate(b.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return da - dbTime;
      });
    } else if (sortBy === 'views') {
      sorted.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else {
      sorted.sort((a, b) =>
        (b.publishedAt || b.createdAt || '').localeCompare(a.publishedAt || a.createdAt || '')
      );
    }

    return sorted;
  }, [
    routeScopedOpps,
    searchQuery,
    selectedLocations,
    selectedTypes,
    selectedExps,
    selectedSubCats,
    deadlineWindow,
    activeTab,
    sortBy,
    featuredIdSet,
  ]);

  const featuredSpotlight = React.useMemo(() => {
    return routeScopedOpps
      .filter((o) => Boolean(o.featured) || featuredIdSet.has(o.id))
      .sort((a, b) =>
        (b.publishedAt || b.createdAt || '').localeCompare(a.publishedAt || a.createdAt || '')
      );
  }, [routeScopedOpps, featuredIdSet]);

  const totalPages = Math.max(1, Math.ceil(filteredOpps.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedOpps = React.useMemo(() => {
    return filteredOpps.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  }, [filteredOpps, safePage]);

  const activeFilterCount =
    selectedLocations.length +
    selectedTypes.length +
    selectedExps.length +
    selectedSubCats.length +
    (deadlineWindow !== 'all' ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0) +
    (orgParam ? 1 : 0);

  const showFeaturedSectionOnAllTab =
    activeTab === 'all' &&
    activeFilterCount === 0 &&
    safePage === 1 &&
    sortBy === 'recent' &&
    featuredSpotlight.length > 0;

  const toggleSelection = (
    value: string,
    current: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    paramKey: 'locations' | 'types' | 'exps' | 'subCats'
  ) => {
    const next = current.includes(value)
      ? current.filter((v) => v !== value)
      : [...current, value];
    setter(next);
    setCurrentPage(1);
    if (paramKey !== 'subCats') {
      syncParams({ [paramKey]: next, page: 1 });
    }
  };

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(keywordInput);
    setCurrentPage(1);
    syncParams({ q: keywordInput, page: 1 });
  };

  const handleClearAllFilters = () => {
    setKeywordInput('');
    setSearchQuery('');
    setSelectedLocations([]);
    setSelectedTypes([]);
    setSelectedExps([]);
    setSelectedSubCats([]);
    setDeadlineWindow('all');
    setActiveTab('all');
    setSortBy('recent');
    setCurrentPage(1);
    setSearchParams(new URLSearchParams(), { replace: true });
    if (subCategory) {
      navigate(basePath);
    }
  };

  const handlePageChange = (page: number) => {
    const clamped = Math.max(1, Math.min(page, totalPages));
    setCurrentPage(clamped);
    syncParams({ page: clamped });
    if (listSectionRef.current) {
      listSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const trackApplyClick = (opp: Opportunity) => {
    if (persistedIds.has(opp.id)) {
      updateDoc(doc(db, 'opportunities', opp.id), {
        clicks: increment(1),
      }).catch(() => {});
    }
    addDoc(collection(db, 'analytics'), {
      type: 'click',
      path: getOpportunityRoutePath(opp),
      targetId: opp.id,
      category: opp.category,
      timestamp: new Date().toISOString(),
    }).catch(() => {});
  };

  const pageHeading = React.useMemo(() => {
    if (!subCategory) {
      if (isJobsPortal) return t('jobs.heroTitleJobs');
      if (baseSegment === 'Scholarships') return t('jobs.heroTitleScholarships');
      if (baseSegment === 'Tenders') return t('jobs.heroTitleTenders');
      return t('jobs.heroTitleOthers');
    }
    const rawSub = subCategory.replace(/-/g, ' ');
    const translatedSub =
      translateSubCategory(language, rawSub) ||
      rawSub.replace(/\b\w/g, (l) => l.toUpperCase());
    return t('jobs.headingWithSub', { sub: translatedSub, cat: sectionTitle });
  }, [subCategory, isJobsPortal, baseSegment, language, sectionTitle, t]);

  const heroSubtitle = React.useMemo(() => {
    if (isJobsPortal) return t('jobs.heroSubJobs');
    if (baseSegment === 'Scholarships') return t('jobs.heroSubScholarships');
    if (baseSegment === 'Tenders') return t('jobs.heroSubTenders');
    return t('jobs.heroSubOthers');
  }, [isJobsPortal, baseSegment, t]);

  const heroImage =
    baseSegment === 'Scholarships'
      ? STATIC_ASSETS.rwandaGraduation
      : baseSegment === 'Tenders'
        ? STATIC_ASSETS.rwandaInfrastructure
        : STATIC_ASSETS.kigaliPanoramaHero;

  const activeSidebarAds = React.useMemo(() => {
    return (settings.articleSidebarAds || [])
      .filter((ad) => ad.enabled !== false && Boolean((ad.imageUrl || '').trim()))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [settings.articleSidebarAds]);

  const renderFilterSidebarContent = () => (
    <div className="divide-y divide-slate-100">
      {/* Location Filter */}
      {facets.locations.length > 0 && (
        <FilterAccordion
          title={t('jobs.filterLocation')}
          icon={MapPin}
          defaultOpen
          activeCount={selectedLocations.length}
        >
          {(showAllLocations ? facets.locations : facets.locations.slice(0, 5)).map(({ label, count }) => {
            const checked = selectedLocations.includes(label);
            return (
              <label
                key={label}
                className="flex items-center justify-between gap-2 py-1.5 text-sm text-slate-700 hover:text-[#083D91] cursor-pointer select-none"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelection(label, selectedLocations, setSelectedLocations, 'locations')}
                    className="w-4 h-4 rounded border-slate-300 text-[#083D91] focus:ring-[#083D91] shrink-0"
                  />
                  <span className={cn('truncate', checked && 'font-semibold text-[#083D91]')}>{label}</span>
                </span>
                <span className="text-xs text-slate-400 tabular-nums shrink-0">({formatNumber(count)})</span>
              </label>
            );
          })}
          {facets.locations.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllLocations((p) => !p)}
              className="text-xs font-bold text-[#083D91] hover:underline pt-1 inline-flex items-center gap-1 cursor-pointer"
            >
              {showAllLocations
                ? t('jobs.showFewerLoc')
                : t('jobs.showMore', { count: formatNumber(facets.locations.length - 5) })}
              {showAllLocations ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          )}
        </FilterAccordion>
      )}

      {/* Employment / Contract Type Filter */}
      {facets.types.length > 0 && (
        <FilterAccordion
          title={isJobsPortal ? t('jobs.filterJobType') : t('jobs.filterOppType')}
          icon={Briefcase}
          defaultOpen
          activeCount={selectedTypes.length}
        >
          {facets.types.map(({ label, count }) => {
            const checked = selectedTypes.includes(label);
            return (
              <label
                key={label}
                className="flex items-center justify-between gap-2 py-1.5 text-sm text-slate-700 hover:text-[#083D91] cursor-pointer select-none"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelection(label, selectedTypes, setSelectedTypes, 'types')}
                    className="w-4 h-4 rounded border-slate-300 text-[#083D91] focus:ring-[#083D91] shrink-0"
                  />
                  <span className={cn('truncate', checked && 'font-semibold text-[#083D91]')}>
                    {translateJobType(language, label) || label}
                  </span>
                </span>
                <span className="text-xs text-slate-400 tabular-nums shrink-0">({formatNumber(count)})</span>
              </label>
            );
          })}
        </FilterAccordion>
      )}

      {/* Experience Level Filter */}
      {facets.experiences.length > 0 && (
        <FilterAccordion
          title={t('jobs.filterExp')}
          icon={Award}
          defaultOpen
          activeCount={selectedExps.length}
        >
          {facets.experiences.map(({ label, count }) => {
            const checked = selectedExps.includes(label);
            return (
              <label
                key={label}
                className="flex items-center justify-between gap-2 py-1.5 text-sm text-slate-700 hover:text-[#083D91] cursor-pointer select-none"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSelection(label, selectedExps, setSelectedExps, 'exps')}
                    className="w-4 h-4 rounded border-slate-300 text-[#083D91] focus:ring-[#083D91] shrink-0"
                  />
                  <span className={cn('truncate', checked && 'font-semibold text-[#083D91]')}>
                    {translateExperience(language, label) || label}
                  </span>
                </span>
                <span className="text-xs text-slate-400 tabular-nums shrink-0">({formatNumber(count)})</span>
              </label>
            );
          })}
        </FilterAccordion>
      )}

      {/* Sub-Category Filter */}
      {facets.subCategories.length > 0 && (
        <FilterAccordion
          title={t('jobs.filterCat')}
          icon={SlidersHorizontal}
          defaultOpen
          activeCount={selectedSubCats.length}
        >
          {(showAllCategories ? facets.subCategories : facets.subCategories.slice(0, 5)).map(
            ({ label, count }) => {
              const checked = selectedSubCats.includes(label);
              return (
                <label
                  key={label}
                  className="flex items-center justify-between gap-2 py-1.5 text-sm text-slate-700 hover:text-[#083D91] cursor-pointer select-none"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelection(label, selectedSubCats, setSelectedSubCats, 'subCats')}
                      className="w-4 h-4 rounded border-slate-300 text-[#083D91] focus:ring-[#083D91] shrink-0"
                    />
                    <span className={cn('truncate', checked && 'font-semibold text-[#083D91]')}>
                      {translateSubCategory(language, label) || translateCategory(language, label) || label}
                    </span>
                  </span>
                  <span className="text-xs text-slate-400 tabular-nums shrink-0">({formatNumber(count)})</span>
                </label>
              );
            }
          )}
          {facets.subCategories.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAllCategories((p) => !p)}
              className="text-xs font-bold text-[#083D91] hover:underline pt-1 inline-flex items-center gap-1 cursor-pointer"
            >
              {showAllCategories
                ? t('jobs.showFewerCat')
                : t('jobs.showMore', { count: formatNumber(facets.subCategories.length - 5) })}
              {showAllCategories ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          )}
        </FilterAccordion>
      )}

      {/* Closing Deadline Window */}
      <FilterAccordion
        title={t('jobs.filterDeadline')}
        icon={Calendar}
        defaultOpen={false}
        activeCount={deadlineWindow !== 'all' ? 1 : 0}
      >
        {(
          [
            { value: 'all', label: t('jobs.deadlineAny') },
            { value: '7days', label: t('jobs.deadline7') },
            { value: '30days', label: t('jobs.deadline30') },
          ] as const
        ).map((opt) => (
          <label
            key={opt.value}
            className="flex items-center gap-2.5 py-1.5 text-sm text-slate-700 hover:text-[#083D91] cursor-pointer select-none"
          >
            <input
              type="radio"
              name="deadline-window"
              checked={deadlineWindow === opt.value}
              onChange={() => {
                setDeadlineWindow(opt.value);
                setCurrentPage(1);
                syncParams({ deadline: opt.value, page: 1 });
              }}
              className="w-4 h-4 border-slate-300 text-[#083D91] focus:ring-[#083D91] shrink-0"
            />
            <span className={cn(deadlineWindow === opt.value && 'font-semibold text-[#083D91]')}>
              {opt.label}
            </span>
          </label>
        ))}
      </FilterAccordion>
    </div>
  );

  const renderJobCard = (opp: Opportunity, highlightFeatured = false) => {
    const detailPath = getOpportunityRoutePath(opp);
    const applyHref = normalizeExternalUrl(opp.applyUrl);
    const mailHref = opp.applyEmail?.trim()
      ? `mailto:${opp.applyEmail.trim()}?subject=${encodeURIComponent(t('oppDetail.appSubject', { title: opp.title }))}`
      : '';
    const directActionHref = applyHref || mailHref;
    const daysLeft = getDaysUntilDeadline(opp.deadline);
    const isClosingSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
    const deadlineText = safeDate(opp.deadline) ? formatDate(opp.deadline, 'medium', '') : '';
    const postedDateRaw = opp.publishedAt || opp.createdAt;
    const postedText = safeDate(postedDateRaw) ? formatDate(postedDateRaw, 'medium', '') : '';

    const isFeaturedCard = highlightFeatured || Boolean(opp.featured) || featuredIdSet.has(opp.id);

    return (
      <article
        key={opp.id}
        className={cn(
          'relative bg-white rounded-2xl border transition-all group overflow-hidden',
          isFeaturedCard
            ? 'border-[#DCE8FA] hover:border-[#0B57D0]/50 shadow-[0_2px_10px_rgba(8,61,145,0.05)] hover:shadow-md'
            : 'border-slate-200/90 hover:border-[#14B8A6]/60 hover:shadow-md'
        )}
      >
        {isFeaturedCard && (
          <div className="bg-[#F0F6FF] border-b border-[#DCE8FA] px-4 sm:px-5 py-1.5 flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-[#083D91]">
            <span className="inline-flex items-center gap-1.5">
              <Star size={12} className="fill-[#083D91] text-[#083D91]" aria-hidden="true" />
              <span>{isJobsPortal ? t('card.featuredJob') : t('card.featuredOpp')}</span>
            </span>
            {opp.subCategory && (
              <span className="text-slate-500 font-semibold normal-case tracking-normal">
                {translateSubCategory(language, opp.subCategory) || opp.subCategory}
              </span>
            )}
          </div>
        )}

        <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-6">
          {/* Left: Logo + Job Details */}
          <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
            <CompanyLogo
              src={opp.organizationLogo}
              organization={opp.organization}
              category={opp.category}
              size="lg"
            />

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <NavLink
                  to={detailPath}
                  className="text-base sm:text-[18px] font-bold text-[#222c9c] group-hover:text-[#182075] group-hover:underline leading-snug break-words focus:outline-none focus-visible:ring-2 focus-visible:ring-[#083D91] rounded"
                >
                  {opp.title}
                </NavLink>
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-700">
                <Building2 size={14} className="text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{opp.organization}</span>
                {!isFeaturedCard && opp.subCategory && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">•</span>
                    <span className="text-xs font-semibold text-[#083D91]">
                      {translateSubCategory(language, opp.subCategory) || opp.subCategory}
                    </span>
                  </>
                )}
              </div>

              {opp.summary?.trim() && !isFeaturedCard && (
                <p className="text-xs sm:text-[13px] text-slate-500 line-clamp-2 leading-relaxed">
                  {opp.summary.trim()}
                </p>
              )}

              {/* Unboxed Clean Metadata Row */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-600 tabular-nums">
                {opp.location?.trim() && (
                  <span className="inline-flex items-center gap-1.5 min-w-0">
                    <MapPin size={13} className="text-[#083D91] shrink-0" aria-hidden="true" />
                    <span className="truncate">{opp.location.trim()}</span>
                  </span>
                )}
                {opp.type?.trim() && (
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <Briefcase size={13} className="text-[#14B8A6] shrink-0" aria-hidden="true" />
                    <span>{translateJobType(language, opp.type.trim()) || opp.type.trim()}</span>
                  </span>
                )}
                {opp.experienceRequired?.trim() && (
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <Award size={13} className="text-amber-600 shrink-0" aria-hidden="true" />
                    <span>{translateExperience(language, opp.experienceRequired.trim()) || opp.experienceRequired.trim()}</span>
                  </span>
                )}
                {opp.salary?.trim() && (
                  <span className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-emerald-700">
                    <DollarSign size={13} className="shrink-0" aria-hidden="true" />
                    <span>{opp.salary.trim()}</span>
                  </span>
                )}
                {postedText && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-slate-400 shrink-0">
                    <Clock size={12} aria-hidden="true" />
                    <span>{t('card.posted', { date: postedText })}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Deadline + Apply Now CTA */}
          <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-3 pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0 md:min-w-[168px]">
            <div className="text-left md:text-right tabular-nums">
              <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                {t('card.applyBy')}
              </div>
              <div
                className={cn(
                  'text-xs sm:text-[13px] font-bold mt-0.5 inline-flex items-center gap-1.5',
                  isClosingSoon ? 'text-amber-700' : 'text-[#102B4E]'
                )}
              >
                <Calendar size={13} className={isClosingSoon ? 'text-amber-600' : 'text-[#083D91]'} aria-hidden="true" />
                <span>{deadlineText || t('card.openUntilFilled')}</span>
              </div>
              {isClosingSoon && (
                <div className="text-[11px] font-semibold text-amber-700 mt-0.5">
                  {daysLeft === 0 ? t('time.closesToday') : t('time.daysLeftShort', { count: daysLeft })}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {directActionHref ? (
                <a
                  href={directActionHref}
                  target={applyHref ? '_blank' : undefined}
                  rel={applyHref ? 'noopener noreferrer' : undefined}
                  onClick={() => trackApplyClick(opp)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-xs sm:text-[13px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm transition-colors"
                >
                  <span>{t('card.applyNow')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </a>
              ) : (
                <NavLink
                  to={detailPath}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-xs sm:text-[13px] font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm transition-colors"
                >
                  <span>{t('card.viewAndApply')}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </NavLink>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="bg-slate-50 min-h-screen flex flex-col">
      {/* HERO SEARCH BANNER */}
      <section className="relative bg-[#081A38] overflow-hidden border-b border-slate-200/60">
        <img
          src={heroImage}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#081A38]/95 via-[#083D91]/85 to-[#0B2B5C]/90"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-9 pb-10 md:pt-12 md:pb-12">
          <div className="max-w-3xl mb-6 md:mb-8">
            <h1 className="text-2xl sm:text-4xl md:text-[42px] font-bold text-white leading-[1.15] tracking-tight">
              {pageHeading}
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-200 leading-relaxed max-w-2xl">
              {heroSubtitle}
            </p>
          </div>

          {/* Floating Multi-Part Search Bar */}
          <form
            onSubmit={handleHeroSearchSubmit}
            role="search"
            aria-label={t('jobs.searchAria', { items: pluralNoun })}
            className="bg-white rounded-2xl p-2 sm:p-2.5 shadow-xl border border-white/20 grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.85fr)_minmax(0,0.9fr)_auto] gap-2 items-center"
          >
            {/* Keyword Input */}
            <div className="relative flex items-center min-w-0 md:border-r md:border-slate-200 md:pr-2">
              <Search size={18} className="text-slate-400 ml-3 shrink-0" aria-hidden="true" />
              <input
                type="search"
                value={keywordInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setKeywordInput(val);
                  setSearchQuery(val);
                  setCurrentPage(1);
                }}
                placeholder={t('jobs.searchPlaceholder', { items: pluralNoun })}
                aria-label={t('jobs.keywordAria', { items: pluralNoun })}
                className="w-full min-h-[44px] pl-2.5 pr-8 py-2 text-sm text-[#102B4E] placeholder:text-slate-400 bg-transparent focus:outline-none"
              />
              {keywordInput && (
                <button
                  type="button"
                  onClick={() => {
                    setKeywordInput('');
                    setSearchQuery('');
                    setCurrentPage(1);
                    syncParams({ q: '', page: 1 });
                  }}
                  aria-label={t('search.clearKeyword')}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-full cursor-pointer shrink-0"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Location Dropdown */}
            <div className="relative flex items-center min-w-0 md:border-r md:border-slate-200 md:pr-2">
              <MapPin size={16} className="text-[#083D91] ml-3 shrink-0" aria-hidden="true" />
              <select
                aria-label={t('jobs.locationAria')}
                value={selectedLocations.length === 1 ? selectedLocations[0] : ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = val ? [val] : [];
                  setSelectedLocations(next);
                  setCurrentPage(1);
                  syncParams({ locations: next, page: 1 });
                }}
                className="w-full min-h-[44px] pl-2 pr-3 py-2 text-sm font-medium text-[#102B4E] bg-transparent focus:outline-none cursor-pointer truncate"
              >
                <option value="">{t('search.allLocations')}</option>
                {facets.locations.map(({ label, count }) => (
                  <option key={label} value={label}>
                    {label} ({formatNumber(count)})
                  </option>
                ))}
              </select>
            </div>

            {/* Category / Sub-Category Navigation Selector */}
            <div className="relative flex items-center min-w-0">
              <Briefcase size={16} className="text-[#14B8A6] ml-3 shrink-0" aria-hidden="true" />
              <select
                aria-label={t('jobs.categoryAria')}
                value={subCategory || ''}
                onChange={(e) => {
                  const slug = e.target.value;
                  navigate(slug ? `${basePath}/category/${slug}` : basePath);
                }}
                className="w-full min-h-[44px] pl-2 pr-3 py-2 text-sm font-medium text-[#102B4E] bg-transparent focus:outline-none cursor-pointer truncate"
              >
                {subFilters.map((f) => (
                  <option key={f.slug || f.label} value={f.slug}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Submit */}
            <button
              type="submit"
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#0B57D0] hover:bg-[#083D91] text-white text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer shrink-0"
            >
              <Search size={16} aria-hidden="true" />
              <span>{t('search.button')}</span>
            </button>
          </form>
        </div>
      </section>

      {/* MAIN RECRUITMENT CONTENT */}
      <div
        ref={listSectionRef}
        className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 md:py-9 flex-1"
      >
        {/* Mobile/Tablet Collapsible Advanced Filters Trigger */}
        <div className="lg:hidden mb-5 space-y-3">
          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((prev) => !prev)}
              aria-expanded={mobileFiltersOpen}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-bold text-[#102B4E] inline-flex items-center justify-between gap-2 shadow-sm cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-[#083D91]" />
                <span>{t('jobs.advancedFilters')}</span>
                {activeFilterCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-[#083D91] text-white text-xs tabular-nums">
                    {formatNumber(activeFilterCount)}
                  </span>
                )}
              </span>
              {mobileFiltersOpen ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:text-[#083D91] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>{t('common.reset')}</span>
              </button>
            )}
          </div>

          {mobileFiltersOpen && (
            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-2 shadow-sm">
              {renderFilterSidebarContent()}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] xl:grid-cols-[270px_minmax(0,1fr)_280px] gap-6 lg:gap-7 items-start">
          {/* LEFT SIDEBAR: DESKTOP COLLAPSIBLE ADVANCED FILTERS */}
          <aside aria-label={t('jobs.filtersAria')} className="hidden lg:block sticky top-24">
            <div className="bg-white rounded-2xl border border-slate-200/90 overflow-hidden shadow-xs">
              <div className="bg-[#083D91] px-4 py-3.5 flex items-center justify-between gap-2 text-white">
                <span className="inline-flex items-center gap-2 font-bold text-sm">
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span>
                    {isJobsPortal
                      ? t('jobs.filterHeaderJobs')
                      : t('jobs.filterHeaderOpp', { section: sectionTitle })}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="text-xs font-semibold text-white/85 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>{t('common.reset')}</span>
                </button>
              </div>

              <div className="px-4 py-1">{renderFilterSidebarContent()}</div>

              {activeFilterCount > 0 && (
                <div className="p-4 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="w-full min-h-[40px] rounded-xl border border-[#083D91]/25 bg-[#F0F6FF] hover:bg-[#E2EEFF] text-[#083D91] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={14} aria-hidden="true" />
                    <span>{t('search.clear')}</span>
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* CENTER MAIN COLUMN */}
          <main className="min-w-0 space-y-5">
            {/* Section Tabs + Sort Header */}
            <div className="bg-white rounded-2xl border border-slate-200/90 px-4 sm:px-5 pt-3 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label={t('jobs.feedTabsAria')}
                className="flex items-center gap-1 sm:gap-2 overflow-x-auto scrollbar-hide"
              >
                {(
                  [
                    {
                      id: 'all',
                      label: isJobsPortal ? t('jobs.tabAllJobs') : t('jobs.tabAllListings'),
                      icon: Briefcase,
                      count: routeScopedOpps.length,
                    },
                    {
                      id: 'featured',
                      label: isJobsPortal ? t('jobs.tabFeaturedJobs') : t('jobs.tabFeaturedListings'),
                      icon: Star,
                      count: featuredSpotlight.length,
                    },
                    {
                      id: 'recent',
                      label: t('jobs.tabRecent'),
                      icon: Clock,
                      count: routeScopedOpps.length,
                    },
                  ] as const
                ).map((tab) => {
                  const TabIcon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => {
                        setActiveTab(tab.id);
                        if (tab.id === 'recent') setSortBy('recent');
                        setCurrentPage(1);
                        syncParams({
                          tab: tab.id,
                          sort: tab.id === 'recent' ? 'recent' : sortBy,
                          page: 1,
                        });
                      }}
                      className={cn(
                        'min-h-[40px] px-3 py-2 rounded-xl text-xs sm:text-[13px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0',
                        isActive
                          ? 'bg-[#F0F6FF] text-[#083D91] border border-[#DCE8FA]'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-[#102B4E] border border-transparent'
                      )}
                    >
                      <TabIcon
                        size={14}
                        className={isActive ? 'text-[#083D91]' : 'text-slate-400'}
                        aria-hidden="true"
                      />
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          'text-[11px] tabular-nums',
                          isActive ? 'text-[#0B57D0]' : 'text-slate-400'
                        )}
                      >
                        ({formatNumber(tab.count)})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 border-slate-100 pt-2.5 sm:pt-0 shrink-0">
                <span className="text-xs text-slate-500 font-medium tabular-nums whitespace-nowrap">
                  {formatNumber(filteredOpps.length)}{' '}
                  {filteredOpps.length === 1 ? singularNoun : pluralNoun}
                </span>

                <div className="flex items-center gap-1.5">
                  <label htmlFor="jobs-sort-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
                    {t('jobs.sortBy')}
                  </label>
                  <select
                    id="jobs-sort-select"
                    value={sortBy}
                    onChange={(e) => {
                      const nextSort = e.target.value as SortOption;
                      setSortBy(nextSort);
                      setCurrentPage(1);
                      syncParams({ sort: nextSort, page: 1 });
                    }}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-[#102B4E] focus:outline-none focus:border-[#083D91] cursor-pointer"
                  >
                    <option value="recent">{t('jobs.sortRecent')}</option>
                    <option value="deadline">{t('jobs.sortDeadline')}</option>
                    <option value="views">{t('jobs.sortViews')}</option>
                    <option value="title">{t('jobs.sortTitle')}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Active Filter Summary Strip */}
            {activeFilterCount > 0 && (
              <div className="bg-white rounded-xl border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-500 mr-1">{t('jobs.activeFilters')}</span>

                {orgParam && (
                  <button
                    type="button"
                    onClick={() => syncParams({ clearOrg: true, page: 1 })}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0F6FF] border border-[#DCE8FA] text-[#083D91] font-semibold cursor-pointer"
                  >
                    <span>{t('jobs.employerTag', { org: orgParam })}</span>
                    <X size={12} />
                  </button>
                )}

                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setKeywordInput('');
                      setSearchQuery('');
                      setCurrentPage(1);
                      syncParams({ q: '', page: 1 });
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0F6FF] border border-[#DCE8FA] text-[#083D91] font-semibold cursor-pointer"
                  >
                    <span>{t('jobs.keywordTag', { q: searchQuery.trim() })}</span>
                    <X size={12} />
                  </button>
                )}

                {selectedLocations.map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => toggleSelection(loc, selectedLocations, setSelectedLocations, 'locations')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                  >
                    <span>{loc}</span>
                    <X size={12} />
                  </button>
                ))}

                {selectedTypes.map((typ) => (
                  <button
                    key={typ}
                    type="button"
                    onClick={() => toggleSelection(typ, selectedTypes, setSelectedTypes, 'types')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                  >
                    <span>{translateJobType(language, typ) || typ}</span>
                    <X size={12} />
                  </button>
                ))}

                {selectedExps.map((exp) => (
                  <button
                    key={exp}
                    type="button"
                    onClick={() => toggleSelection(exp, selectedExps, setSelectedExps, 'exps')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                  >
                    <span>{translateExperience(language, exp) || exp}</span>
                    <X size={12} />
                  </button>
                ))}

                {selectedSubCats.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleSelection(cat, selectedSubCats, setSelectedSubCats, 'subCats')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                  >
                    <span>{translateSubCategory(language, cat) || translateCategory(language, cat) || cat}</span>
                    <X size={12} />
                  </button>
                ))}

                {deadlineWindow !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDeadlineWindow('all');
                      setCurrentPage(1);
                      syncParams({ deadline: 'all', page: 1 });
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-semibold cursor-pointer"
                  >
                    <span>
                      {deadlineWindow === '7days' ? t('jobs.closing7Badge') : t('jobs.closing30Badge')}
                    </span>
                    <X size={12} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="ml-auto font-bold text-[#083D91] hover:underline cursor-pointer"
                >
                  {t('common.clearAll')}
                </button>
              </div>
            )}

            {/* LOADING STATE */}
            {loading && (
              <div className="space-y-4" aria-busy="true" aria-label={t('jobs.loadingAria')}>
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 animate-pulse"
                  >
                    <div className="flex items-start gap-4 flex-1">
                      <div className="w-16 h-16 rounded-xl bg-slate-100 shrink-0" />
                      <div className="space-y-2.5 flex-1">
                        <div className="h-5 w-3/5 bg-slate-200 rounded" />
                        <div className="h-4 w-2/5 bg-slate-100 rounded" />
                        <div className="flex gap-3 pt-1">
                          <div className="h-3.5 w-24 bg-slate-100 rounded" />
                          <div className="h-3.5 w-20 bg-slate-100 rounded" />
                          <div className="h-3.5 w-24 bg-slate-100 rounded" />
                        </div>
                      </div>
                    </div>
                    <div className="flex md:flex-col items-center md:items-end justify-between gap-2.5">
                      <div className="h-4 w-24 bg-slate-100 rounded" />
                      <div className="h-10 w-28 bg-blue-100 rounded-xl" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ERROR STATE */}
            {!loading && error && (
              <div
                role="alert"
                className="bg-white rounded-2xl border border-red-200 p-8 sm:p-10 text-center space-y-4"
              >
                <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto">
                  <AlertCircle size={24} />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h2 className="text-lg font-bold text-[#102B4E]">
                    {t('jobs.unableToLoad', { section: sectionTitle })}
                  </h2>
                  <p className="text-sm text-slate-600">{error}</p>
                </div>
                <button
                  type="button"
                  onClick={fetchOpps}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <RefreshCw size={15} />
                  <span>{t('common.tryAgain')}</span>
                </button>
              </div>
            )}

            {/* POPULATED RESULTS */}
            {!loading && !error && filteredOpps.length > 0 && (
              <div className="space-y-6">
                {/* Highlighted Featured Jobs Section (on All view page 1) */}
                {showFeaturedSectionOnAllTab && (
                  <section
                    aria-label={
                      isJobsPortal
                        ? t('jobs.featuredJobsHeading')
                        : t('jobs.featuredSectionHeading', { section: sectionTitle })
                    }
                    className="space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base sm:text-lg font-bold text-[#222c9c] flex items-center gap-2">
                        <Sparkles size={17} className="text-[#14B8A6]" aria-hidden="true" />
                        <span>
                          {isJobsPortal
                            ? t('jobs.featuredJobsHeading')
                            : t('jobs.featuredSectionHeading', { section: sectionTitle })}
                        </span>
                      </h2>
                      {featuredSpotlight.length > 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('featured');
                            setCurrentPage(1);
                            syncParams({ tab: 'featured', page: 1 });
                          }}
                          className="text-xs font-bold text-[#083D91] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{t('jobs.viewAllFeatured', { count: formatNumber(featuredSpotlight.length) })}</span>
                          <ArrowRight size={13} />
                        </button>
                      )}
                    </div>
                    <div className="space-y-3.5">
                      {featuredSpotlight.slice(0, 3).map((opp) => renderJobCard(opp, true))}
                    </div>
                  </section>
                )}

                {/* Main / Recently Posted Jobs Section */}
                <section aria-label={sectionTitle} className="space-y-3.5">
                  {showFeaturedSectionOnAllTab && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <h2 className="text-base sm:text-lg font-bold text-[#222c9c] flex items-center gap-2">
                        <Clock size={17} className="text-[#083D91]" aria-hidden="true" />
                        <span>
                          {isJobsPortal
                            ? t('jobs.recentJobsHeading')
                            : t('jobs.recentSectionHeading', { section: sectionTitle })}
                        </span>
                      </h2>
                    </div>
                  )}

                  <div className="space-y-3.5">
                    {paginatedOpps.map((opp) => renderJobCard(opp, activeTab === 'featured'))}
                  </div>
                </section>

                {/* Numbered Pagination */}
                {totalPages > 1 && (
                  <nav
                    aria-label={t('jobs.paginationAria')}
                    className="pt-2 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2"
                  >
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => handlePageChange(safePage - 1)}
                      className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:border-[#083D91] hover:text-[#083D91] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                      <span>{t('common.previous')}</span>
                    </button>

                    {buildPaginationItems(safePage, totalPages).map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span key={`e-${idx}`} className="px-2 text-slate-400 text-sm select-none">
                          …
                        </span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          aria-current={item === safePage ? 'page' : undefined}
                          onClick={() => handlePageChange(item)}
                          className={cn(
                            'min-w-[40px] min-h-[40px] px-2.5 rounded-xl text-xs sm:text-sm font-bold tabular-nums transition-colors cursor-pointer',
                            item === safePage
                              ? 'bg-[#083D91] text-white shadow-sm'
                              : 'bg-white border border-slate-200 text-slate-700 hover:border-[#083D91] hover:text-[#083D91]'
                          )}
                        >
                          {formatNumber(item)}
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => handlePageChange(safePage + 1)}
                      className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:border-[#083D91] hover:text-[#083D91] disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <span>{t('common.next')}</span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </nav>
                )}
              </div>
            )}

            {/* EMPTY STATE */}
            {!loading && !error && filteredOpps.length === 0 && (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 sm:p-14 text-center space-y-4">
                <div className="w-14 h-14 bg-slate-50 border border-slate-200 rounded-full flex items-center justify-center mx-auto text-slate-400">
                  <Search size={24} />
                </div>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h2 className="text-lg sm:text-xl font-bold text-[#222c9c]">
                    {t('jobs.emptyHeading', { items: pluralNoun })}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {activeFilterCount > 0 || subCategory
                      ? t('jobs.emptyFilteredHint')
                      : t('jobs.emptyAllHint', { items: pluralNoun })}
                  </p>
                </div>
                {(activeFilterCount > 0 || subCategory || activeTab !== 'all') && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <RotateCcw size={15} />
                    <span>{t('common.clearAll')}</span>
                  </button>
                )}
              </div>
            )}
          </main>

          {/* RIGHT SIDEBAR: CAREER SPOTLIGHT & SPONSORED ADS */}
          <aside
            aria-label={t('jobs.spotlightAria')}
            className="lg:col-span-2 xl:col-span-1 space-y-5"
          >
            {/* Employer / Career Spotlight Card */}
            <div className="bg-gradient-to-b from-[#F0F6FF] to-white border border-[#DCE8FA] rounded-2xl p-5 text-center space-y-3.5">
              <div className="w-12 h-12 rounded-xl bg-[#083D91] text-white flex items-center justify-center mx-auto shadow-sm">
                <Briefcase size={22} aria-hidden="true" />
              </div>
              <h2 className="text-lg font-bold text-[#222c9c] leading-snug">
                {t('jobs.spotlightTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {t('jobs.spotlightDesc')}
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <NavLink
                  to="/scholarships"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>{t('jobs.exploreScholarships')}</span>
                  <ArrowRight size={14} />
                </NavLink>
                <NavLink
                  to="/contact"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#083D91] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>{t('jobs.postOpportunity')}</span>
                </NavLink>
              </div>
            </div>

            {/* Configured Sidebar Ads from Admin Settings */}
            {activeSidebarAds.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                {activeSidebarAds.map((ad) => (
                  <SidebarAdCard key={ad.id} ad={ad} />
                ))}
              </div>
            )}
          </aside>
        </div>

        {/* BOTTOM PLATFORM TRUST STRIP */}
        <section
          aria-label={t('jobs.trustAria')}
          className="mt-10 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F0F6FF] text-[#083D91] flex items-center justify-center shrink-0">
              <Building2 size={19} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#102B4E]">{t('jobs.trust1Title')}</h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t('jobs.trust1Desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <CheckCircle2 size={19} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#102B4E]">{t('jobs.trust2Title')}</h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t('jobs.trust2Desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F0F6FF] text-[#083D91] flex items-center justify-center shrink-0">
              <Send size={19} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#102B4E]">{t('jobs.trust3Title')}</h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t('jobs.trust3Desc')}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <ShieldCheck size={19} aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#102B4E]">{t('jobs.trust4Title')}</h3>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {t('jobs.trust4Desc')}
              </p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
