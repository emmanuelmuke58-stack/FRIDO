import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Edit,
  Eye,
  EyeOff,
  Layers,
  Layout,
  Plus,
  Save,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { useSettings, WebsiteSettings, DEFAULT_HOMEPAGE_SECTIONS } from '../../lib/SettingsContext';
import {
  CategoryItem,
  HeroSlide,
  HomepageSectionConfig,
  NewsItem,
  Opportunity,
} from '../../types';
import {
  invalidatePublicCache,
  isNewsPubliclyVisible,
  isOpportunityExpired,
  getOpportunityRoutePath,
} from '../../lib/publicData';
import { logActivity } from '../../lib/services';
import { STATIC_ASSETS } from '../../lib/assets';
import { cn, extractErrorMessage, safeFormatDate } from '../../lib/utils';
import { ImageUploadField } from '../../components/admin/ImageUploadField';
import { DeleteConfirmModal } from '../../components/admin/DeleteConfirmModal';
import { ActionFeedbackBanner, FeedbackState } from '../../components/admin/BulkActionBar';
import { useLanguage } from '../../lib/LanguageContext';
import { translateCategory, translateSubCategory, translateStatus, translateModuleLabel } from '../../lib/i18n';

type TabKey = 'slides'| 'sections'| 'featured'| 'banners';

export function HomepageManagement() {
  const { settings, updateSettings } = useSettings();
  const { t, language, formatDate, formatNumber } = useLanguage();
  const [formData, setFormData] = useState<WebsiteSettings>(settings);
  const [activeTab, setActiveTab] = useState<TabKey>('slides');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  // Live content from Firestore for slide linking & featured curation
  const [publishedNews, setPublishedNews] = useState<NewsItem[]>([]);
  const [activeOpps, setActiveOpps] = useState<Opportunity[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loadingContent, setLoadingContent] = useState(true);

  // Slide editor state
  const [editingSlideIdx, setEditingSlideIdx] = useState<number | null>(null);
  const [slideDraft, setSlideDraft] = useState<HeroSlide | null>(null);
  const [deleteSlideIdx, setDeleteSlideIdx] = useState<number | null>(null);

  useEffect(() => {
    setFormData(settings);
  }, [settings]);

  const loadContent = async () => {
    setLoadingContent(true);
    try {
      const now = new Date();
      const [newsSnap, oppSnap, catSnap] = await Promise.all([
        getDocs(query(collection(db, 'news'), where('status', '==', 'published'))),
        getDocs(query(collection(db, 'opportunities'), where('status', '==', 'active'))),
        getDocs(query(collection(db, 'categories'), where('status', '==', 'active'))),
      ]);

      setPublishedNews(
        newsSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as NewsItem))
          .filter((n) => isNewsPubliclyVisible(n, now))
          .sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''))
      );
      setActiveOpps(
        oppSnap.docs
          .map((d) => ({ id: d.id, ...d.data() } as Opportunity))
          .filter((o) => !isOpportunityExpired(o, now))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      );
      setCategories(
        catSnap.docs.map((d) => ({ id: d.id, ...d.data() } as CategoryItem))
      );
    } catch (e) {
      console.error('Failed to load homepage content sources:', e);
    } finally {
      setLoadingContent(false);
    }
  };

  useEffect(() => {
    loadContent();
  }, []);

  const persistSettings = async (next: WebsiteSettings, logMsg: string, successMsg: string) => {
    setSaving(true);
    try {
      await updateSettings(next);
      invalidatePublicCache();
      await logActivity('settings', 'edit', logMsg);
      setFeedback({ type: 'success', message: successMsg });
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.homepage.saveErr')) });
    } finally {
      setSaving(false);
    }
  };

  // --- Slide Helpers ---
  const slides = formData.heroSlides || [];

  const openNewSlide = () => {
    setEditingSlideIdx(null);
    setSlideDraft({
      id: `slide-${Date.now()}`,
      category: t('admin.homepage.defaultKicker'),
      title: '',
      description: '',
      buttonText: t('admin.homepage.exploreOppDefault'),
      link: '/opportunities',
      secondaryButtonText: '',
      secondaryLink: '',
      image: STATIC_ASSETS.kigaliPanoramaHero,
      status: 'published',
      order: slides.length + 1,
      featuredType: 'custom',
    });
  };

  const openEditSlide = (idx: number) => {
    setEditingSlideIdx(idx);
    setSlideDraft({ ...slides[idx] });
  };

  const handleLinkRecordToSlide = (value: string) => {
    if (!slideDraft || !value) return;
    const [type, id] = value.split('::');
    if (type === 'news') {
      const item = publishedNews.find((n) => n.id === id);
      if (item) {
        setSlideDraft({
          ...slideDraft,
          featuredType: 'news',
          featuredId: item.id,
          category: item.category || 'News',
          title: item.headline,
          description: item.summary || item.subtitle || '',
          buttonText: t('admin.homepage.readArticleDefault'),
          link: `/news/${item.slug}`,
          image: item.imageUrl || slideDraft.image,
          publishedAt: item.publishedAt,
        });
      }
    } else if (type === 'opportunity') {
      const opp = activeOpps.find((o) => o.id === id);
      if (opp) {
        setSlideDraft({
          ...slideDraft,
          featuredType: 'opportunity',
          featuredId: opp.id,
          category: `${opp.category}${opp.subCategory ? ` · ${opp.subCategory}` : ''}`,
          title: opp.title,
          description: t('admin.homepage.oppDeadlineDesc', {
            org: opp.organization,
            location: opp.location || t('common.rwanda'),
            date: formatDate(opp.deadline, 'medium'),
          }),
          buttonText: t('admin.homepage.viewOppDefault'),
          link: getOpportunityRoutePath(opp),
          publishedAt: opp.createdAt,
        });
      }
    }
  };

  const saveSlideDraft = async () => {
    if (!slideDraft || !slideDraft.title.trim()) {
      setFeedback({ type: 'error', message: t('admin.homepage.slideTitleReq') });
      return;
    }
    const updatedSlides = [...slides];
    if (editingSlideIdx !== null) {
      updatedSlides[editingSlideIdx] = slideDraft;
    } else {
      updatedSlides.push(slideDraft);
    }
    const normalizedSlides = updatedSlides.map((s, i) => ({ ...s, order: i + 1 }));
    const next = { ...formData, heroSlides: normalizedSlides };
    setFormData(next);
    setSlideDraft(null);
    setEditingSlideIdx(null);
    await persistSettings(
      next,
      `Saved hero slide: ${slideDraft.title}`,
      t('admin.homepage.slideSavedMsg')
    );
  };

  const moveSlide = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= slides.length) return;
    const copy = [...slides];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const reordered = copy.map((s, i) => ({ ...s, order: i + 1 }));
    const next = { ...formData, heroSlides: reordered };
    setFormData(next);
    await persistSettings(next, 'Reordered homepage hero slides', t('admin.homepage.slideOrderMsg'));
  };

  const toggleSlideStatus = async (idx: number) => {
    const copy = [...slides];
    const cur = copy[idx];
    const nextStatus: 'published'| 'draft'= cur.status === 'draft'? 'published': 'draft';
    copy[idx] = { ...cur, status: nextStatus };
    const next = { ...formData, heroSlides: copy };
    setFormData(next);
    await persistSettings(
      next,
      `Set hero slide "${cur.title}" to ${nextStatus}`,
      t('admin.homepage.slideStatusMsg', {
        title: cur.title,
        status: translateStatus(language, nextStatus),
      })
    );
  };

  const confirmDeleteSlide = async () => {
    if (deleteSlideIdx === null) return;
    const removed = slides[deleteSlideIdx];
    const updated = slides
      .filter((_, i) => i !== deleteSlideIdx)
      .map((s, i) => ({ ...s, order: i + 1 }));
    const next = { ...formData, heroSlides: updated };
    setFormData(next);
    setDeleteSlideIdx(null);
    await persistSettings(
      next,
      `Deleted hero slide: ${removed?.title || `#${deleteSlideIdx + 1}`}`,
      t('admin.homepage.slideDeletedMsg')
    );
  };

  // --- Section Helpers ---
  const sections: HomepageSectionConfig[] =
    formData.homepage?.sections && formData.homepage.sections.length > 0
      ? formData.homepage.sections
      : DEFAULT_HOMEPAGE_SECTIONS;

  const updateSection = (id: HomepageSectionConfig['id'], patch: Partial<HomepageSectionConfig>) => {
    const updated = sections.map((s) => (s.id === id ? { ...s, ...patch } : s));
    setFormData({
      ...formData,
      homepage: { ...formData.homepage, sections: updated },
    });
  };

  const moveSection = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    const reordered = copy.map((s, i) => ({ ...s, order: i + 1 }));
    setFormData({
      ...formData,
      homepage: { ...formData.homepage, sections: reordered },
    });
  };

  // --- Featured Content Toggle ---
  const toggleFeaturedOpportunity = async (opp: Opportunity) => {
    const nextVal = !opp.featured;
    try {
      await updateDoc(doc(db, 'opportunities', opp.id), { featured: nextVal });
      setActiveOpps((prev) =>
        prev.map((o) => (o.id === opp.id ? { ...o, featured: nextVal } : o))
      );
      invalidatePublicCache();
      await logActivity(
        'settings',
        'edit',
        `${nextVal ? 'Featured': 'Unfeatured'} opportunity on homepage: ${opp.title}`,
        opp.id
      );
      setFeedback({
        type: 'success',
        message: nextVal
          ? t('admin.homepage.oppFeaturedMsg', { title: opp.title })
          : t('admin.homepage.oppUnfeaturedMsg', { title: opp.title }),
      });
    } catch (e: any) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(e, t('admin.homepage.featureFailErr')),
      });
    }
  };

  const toggleFeaturedNews = async (article: NewsItem) => {
    const nextVal = !article.featured;
    try {
      await updateDoc(doc(db, 'news', article.id), { featured: nextVal });
      setPublishedNews((prev) =>
        prev.map((n) => (n.id === article.id ? { ...n, featured: nextVal } : n))
      );
      invalidatePublicCache();
      await logActivity(
        'settings',
        'edit',
        `${nextVal ? 'Featured': 'Unfeatured'} article: ${article.headline}`,
        article.id
      );
      setFeedback({
        type: 'success',
        message: nextVal
          ? t('admin.homepage.newsFeaturedMsg', { title: article.headline })
          : t('admin.homepage.newsUnfeaturedMsg', { title: article.headline }),
      });
    } catch (e: any) {
      setFeedback({
        type: 'error',
        message: extractErrorMessage(e, t('admin.homepage.newsFeatureFailErr')),
      });
    }
  };

  const featuredOppCount = activeOpps.filter((o) => o.featured).length;

  return (
    <div className="space-y-6 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102B4E]">
            {t('admin.homepage.title')}
          </h1>
          <p className="text-slate-500 mt-1 text-sm">
            {t('admin.homepage.subtitle')}
          </p>
        </div>
        <button
          type="button" onClick={() =>
            persistSettings(formData, 'Updated Homepage configuration', t('admin.homepage.savedConfigMsg'))
          }
          disabled={saving}
          className="min-h-[44px] w-full sm:w-auto bg-teal-600 hover:bg-teal-700 text-white px-6 sm:px-7 py-3 rounded-xl font-bold flex items-center justify-center gap-2 shadow-lg transition-all disabled:opacity-50 cursor-pointer">
          {saving ? (
            <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full"/>
          ) : (
            <Save size={18} />
          )}
          <span>{t('admin.homepage.saveAll')}</span>
        </button>
      </div>

      <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide bg-white p-2 rounded-2xl border border-slate-100 shadow-sm">
        {[
          { id: 'slides', label: t('admin.homepage.tabSlides', { count: formatNumber(slides.length) }), icon: Layout },
          { id: 'sections', label: t('admin.homepage.tabSections'), icon: Layers },
          { id: 'featured', label: t('admin.homepage.tabFeatured', { count: formatNumber(featuredOppCount) }), icon: Star },
          { id: 'banners', label: t('admin.homepage.tabBanners'), icon: Sparkles },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button" onClick={() => setActiveTab(tab.id as TabKey)}
            className={cn(
              'min-h-[40px] whitespace-nowrap shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer',
              activeTab === tab.id
                ? 'bg-[#083D91] text-white shadow-sm': 'text-slate-600 hover:bg-slate-50')}
          >
            <tab.icon size={16} />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: HERO SLIDES */}
      {activeTab === 'slides'&& (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#102B4E]">{t('admin.homepage.slidesTitle')}</h2>
              <p className="text-xs text-slate-500">
                {t('admin.homepage.slidesSub')}
              </p>
            </div>
            <button
              type="button" onClick={openNewSlide}
              className="bg-[#083D91] hover:bg-[#07366D] text-white px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
              <Plus size={16} /> {t('admin.homepage.addSlide')}
            </button>
          </div>

          {slideDraft && (
            <div className="bg-white p-6 rounded-3xl border-2 border-teal-200 shadow-md space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <h3 className="text-base font-bold text-[#102B4E]">
                  {editingSlideIdx !== null ? t('admin.homepage.editSlide') : t('admin.homepage.createSlide')}
                </h3>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <select
                    defaultValue="" onChange={(e) => handleLinkRecordToSlide(e.target.value)}
                    className="w-full sm:max-w-xs min-h-[40px] px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-[#102B4E]">
                    <option value="">{t('admin.homepage.autoFill')}</option>
                    {publishedNews.length > 0 && (
                      <optgroup label={t('admin.homepage.optNewsGroup')}>
                        {publishedNews.slice(0, 15).map((n) => (
                          <option key={n.id} value={`news::${n.id}`}>
                            {t('admin.homepage.optNewsPrefix')}: {n.headline.slice(0, 60)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {activeOpps.length > 0 && (
                      <optgroup label={t('admin.homepage.optOppsGroup')}>
                        {activeOpps.slice(0, 15).map((o) => (
                          <option key={o.id} value={`opportunity::${o.id}`}>
                            {translateCategory(language, o.category)}: {o.title.slice(0, 60)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.kickerLabel')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-teal-700" value={slideDraft.category}
                      onChange={(e) => setSlideDraft({ ...slideDraft, category: e.target.value })}
                      placeholder={t('admin.homepage.kickerPlaceholder')}/>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.headlineLabel')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold" value={slideDraft.title}
                      onChange={(e) => setSlideDraft({ ...slideDraft, title: e.target.value })}
                      placeholder={t('admin.homepage.headlinePlaceholder')}/>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.descLabel')}
                    </label>
                    <textarea
                      rows={3}
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm resize-none" value={slideDraft.description}
                      onChange={(e) => setSlideDraft({ ...slideDraft, description: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <ImageUploadField
                    label={t('admin.homepage.slideImage')}
                    value={slideDraft.image}
                    onChange={(url) => setSlideDraft({ ...slideDraft, image: url })}
                    aspectHint="16:9"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.primaryCta')}
                      </label>
                      <input
                        className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" value={slideDraft.buttonText}
                        onChange={(e) => setSlideDraft({ ...slideDraft, buttonText: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.primaryLink')}
                      </label>
                      <input
                        className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono" value={slideDraft.link}
                        onChange={(e) => setSlideDraft({ ...slideDraft, link: e.target.value })}
                        placeholder="/opportunities"/>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.secondaryCta')}
                      </label>
                      <input
                        className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" value={slideDraft.secondaryButtonText || ''}
                        onChange={(e) =>
                          setSlideDraft({ ...slideDraft, secondaryButtonText: e.target.value })
                        }
                        placeholder={t('admin.homepage.secCtaPlaceholder')}/>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.secondaryLink')}
                      </label>
                      <input
                        className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono" value={slideDraft.secondaryLink || ''}
                        onChange={(e) =>
                          setSlideDraft({ ...slideDraft, secondaryLink: e.target.value })
                        }
                        placeholder="/news"/>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('common.status')}
                      </label>
                      <select
                        className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold" value={slideDraft.status || 'published'}
                        onChange={(e) =>
                          setSlideDraft({
                            ...slideDraft,
                            status: e.target.value as 'published'| 'draft',
                          })
                        }
                      >
                        <option value="published">{translateStatus(language, 'published')}</option>
                        <option value="draft">{t('admin.homepage.statusDraftHidden')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.displayDate')}
                      </label>
                      <input
                        type="date" className="w-full min-h-[42px] p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" value={slideDraft.publishedAt ? slideDraft.publishedAt.slice(0, 10) : ''}
                        onChange={(e) =>
                          setSlideDraft({ ...slideDraft, publishedAt: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button" onClick={() => {
                    setSlideDraft(null);
                    setEditingSlideIdx(null);
                  }}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200">
                  {t('common.cancel')}
                </button>
                <button
                  type="button" onClick={saveSlideDraft}
                  className="px-6 py-2.5 rounded-xl text-xs font-bold text-white bg-teal-600 hover:bg-teal-700">
                  {t('admin.homepage.saveSlide')}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-4">
            {slides.map((slide, idx) => (
              <div
                key={slide.id || idx}
                className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 sm:gap-4 min-w-0 flex-1 w-full">
                  <div className="w-full sm:w-28 h-36 sm:h-20 rounded-xl overflow-hidden bg-slate-100 flex-shrink-0">
                    <img src={slide.image} alt={slide.title} className="w-full h-full object-cover"/>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                        #{formatNumber(idx + 1)} · {slide.category}
                      </span>
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                          slide.status === 'draft'? 'bg-amber-50 text-amber-700': 'bg-emerald-50 text-emerald-700')}
                      >
                        {translateStatus(language, slide.status || 'published')}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-[#102B4E] line-clamp-2 sm:truncate">{slide.title}</h4>
                    <p className="text-xs text-slate-500 line-clamp-1">{slide.description}</p>
                    <p className="text-[11px] font-mono text-slate-400 mt-1 truncate">
                      {slide.buttonText} → {slide.link}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 flex-shrink-0 w-full md:w-auto justify-end pt-3 md:pt-0 border-t md:border-t-0 border-slate-100">
                  <button
                    type="button" disabled={idx === 0}
                    onClick={() => moveSlide(idx, -1)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30" title={t('admin.homepage.moveUp')}>
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button" disabled={idx === slides.length - 1}
                    onClick={() => moveSlide(idx, 1)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30" title={t('admin.homepage.moveDown')}>
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button" onClick={() => toggleSlideStatus(idx)}
                    className="min-h-[38px] px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1">
                    {slide.status === 'draft'? <Eye size={14} /> : <EyeOff size={14} />}
                    {slide.status === 'draft'? t('admin.homepage.publish') : t('admin.homepage.unpublish')}
                  </button>
                  <button
                    type="button" onClick={() => openEditSlide(idx)}
                    className="min-h-[38px] px-3 py-2 rounded-lg bg-blue-50 text-[#083D91] text-xs font-bold hover:bg-blue-100 inline-flex items-center gap-1">
                    <Edit size={14} /> {t('common.edit')}
                  </button>
                  <button
                    type="button" onClick={() => setDeleteSlideIdx(idx)}
                    className="min-h-[38px] px-3 py-2 rounded-lg bg-red-50 text-red-600 text-xs font-bold hover:bg-red-100 inline-flex items-center gap-1">
                    <Trash2 size={14} /> {t('common.delete')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: SECTIONS & ORDER */}
      {activeTab === 'sections'&& (
        <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#102B4E]">{t('admin.homepage.sectionsTitle')}</h2>
            <p className="text-xs text-slate-500">
              {t('admin.homepage.sectionsSub')}
            </p>
          </div>

          <div className="space-y-4">
            {sections.map((sec, idx) => {
              const moduleCats = categories.filter((c) => {
                if (sec.id === 'news') return c.module === 'News';
                if (sec.id === 'jobs') return c.module === 'Jobs';
                if (sec.id === 'scholarships') return c.module === 'Scholarships';
                if (sec.id === 'tenders') return c.module === 'Tenders';
                if (sec.id === 'others') return c.module === 'Others';
                return false;
              });

              return (
                <div
                  key={sec.id}
                  className={cn(
                    'p-5 rounded-2xl border transition-all space-y-4',
                    sec.enabled ? 'border-slate-200 bg-white': 'border-slate-100 bg-slate-50/70 opacity-75')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        #{formatNumber(idx + 1)} · {translateModuleLabel(language, sec.id)}
                      </span>
                      <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-[#102B4E]">
                        <input
                          type="checkbox" checked={sec.enabled}
                          onChange={(e) => updateSection(sec.id, { enabled: e.target.checked })}
                          className="w-4 h-4 rounded text-teal-600"/>
                        <span>{sec.enabled ? t('admin.homepage.visibleHome') : t('admin.homepage.hiddenHome')}</span>
                      </label>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button" disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        title={t('admin.homepage.moveUp')}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30">
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button" disabled={idx === sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        title={t('admin.homepage.moveDown')}
                        className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-30">
                        <ArrowDown size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.sectionTitleLabel')}
                      </label>
                      <input
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-[#102B4E]" value={sec.title}
                        onChange={(e) => updateSection(sec.id, { title: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.sectionSubLabel')}
                      </label>
                      <input
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700" value={sec.description}
                        onChange={(e) => updateSection(sec.id, { description: e.target.value })}
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                        {t('admin.homepage.maxItems')}
                      </label>
                      <input
                        type="number" min={1}
                        max={12}
                        className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-center" value={sec.limit}
                        onChange={(e) =>
                          updateSection(sec.id, {
                            limit: Math.min(12, Math.max(1, Number(e.target.value) || 4)),
                          })
                        }
                      />
                    </div>
                  </div>

                  {moduleCats.length > 0 && (
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">
                        {t('admin.homepage.featuredCatsFilter')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {moduleCats.map((cat) => {
                          const selected = (sec.featuredCategories || []).includes(cat.name);
                          return (
                            <button
                              key={cat.id}
                              type="button" onClick={() => {
                                const cur = sec.featuredCategories || [];
                                const next = selected
                                  ? cur.filter((x) => x !== cat.name)
                                  : [...cur, cat.name];
                                updateSection(sec.id, { featuredCategories: next });
                              }}
                              className={cn(
                                'px-3 py-1 rounded-full text-xs font-bold border transition-colors',
                                selected
                                  ? 'bg-[#083D91] text-white border-[#083D91]': 'bg-slate-50 text-slate-600 border-slate-200 hover:border-teal-500')}
                            >
                              {translateSubCategory(language, cat.name)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: FEATURED CONTENT */}
      {activeTab === 'featured'&& (
        <div className="space-y-6">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-[#102B4E]">
                  {t('admin.homepage.featuredOppsTitle', { count: formatNumber(featuredOppCount) })}
                </h2>
                <p className="text-xs text-slate-500">
                  {t('admin.homepage.featuredOppsSub')}
                </p>
              </div>
              <button
                type="button" onClick={loadContent}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#102B4E]">
                {t('admin.homepage.refreshDb')}
              </button>
            </div>

            {loadingContent ? (
              <p className="text-sm text-slate-400 py-8 text-center">{t('admin.homepage.loadingActive')}</p>
            ) : activeOpps.length === 0 ? (
              <p className="text-sm text-slate-400 py-8 text-center italic">
                {t('admin.homepage.noActiveOpps')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {activeOpps.map((opp) => (
                  <div
                    key={opp.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-teal-600">
                        <span>{translateCategory(language, opp.category)}</span>
                        {opp.subCategory && <span>· {translateSubCategory(language, opp.subCategory)}</span>}
                        <span className="text-slate-400">
                          · {t('admin.homepage.deadlineInline', { date: formatDate(opp.deadline, 'medium') })}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-[#102B4E] truncate">{opp.title}</h4>
                      <p className="text-xs text-slate-500 truncate">{opp.organization}</p>
                    </div>
                    <button
                      type="button" onClick={() => toggleFeaturedOpportunity(opp)}
                      className={cn(
                        'px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer',
                        opp.featured
                          ? 'bg-teal-600 text-white shadow-sm': 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                    >
                      {opp.featured ? <CheckCircle2 size={14} /> : <Star size={14} />}
                      <span>{opp.featured ? t('admin.homepage.isFeatured') : t('admin.homepage.setFeatured')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
            <h2 className="text-lg font-bold text-[#102B4E] mb-1">
              {t('admin.homepage.featuredNewsTitle', { count: formatNumber(publishedNews.filter((n) => n.featured).length) })}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              {t('admin.homepage.featuredNewsSub')}
            </p>
            {publishedNews.length === 0 ? (
              <p className="text-sm text-slate-400 py-6 text-center italic">
                {t('admin.homepage.noPubNews')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {publishedNews.slice(0, 20).map((article) => (
                  <div
                    key={article.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#083D91]">
                        {translateSubCategory(language, article.category)} · {article.language === 'Kinyarwanda' ? t('language.rw') : t('language.en')} ·{' '}
                        {formatDate(article.publishedAt, 'medium')}
                      </div>
                      <h4 className="text-sm font-bold text-[#102B4E] truncate">
                        {article.headline}
                      </h4>
                    </div>
                    <button
                      type="button" onClick={() => toggleFeaturedNews(article)}
                      className={cn(
                        'px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all flex-shrink-0 cursor-pointer',
                        article.featured
                          ? 'bg-[#083D91] text-white': 'bg-slate-100 text-slate-600 hover:bg-slate-200')}
                    >
                      <Star size={14} />
                      <span>{article.featured ? t('admin.homepage.isFeaturedStory') : t('admin.homepage.featureStory')}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: PROMO & CTA BANNERS */}
      {activeTab === 'banners'&& formData.homepage?.promoBanners && (
        <div className="space-y-6">
          {(['education', 'tenders', 'cta'] as const).map((key) => {
            const banner = formData.homepage.promoBanners![key];
            const labelMap = {
              education: t('admin.homepage.bannerCard1'),
              tenders: t('admin.homepage.bannerCard2'),
              cta: t('admin.homepage.bannerCardCta'),
            };
            return (
              <div
                key={key}
                className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
                <h3 className="text-base font-bold text-[#102B4E]">{labelMap[key]}</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.bannerTitle')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold" value={banner.title}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homepage: {
                            ...formData.homepage,
                            promoBanners: {
                              ...formData.homepage.promoBanners!,
                              [key]: { ...banner, title: e.target.value },
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <ImageUploadField
                      label={t('admin.homepage.bannerImage')}
                      value={banner.image}
                      aspectHint="16:9"
                      onChange={(url) =>
                        setFormData({
                          ...formData,
                          homepage: {
                            ...formData.homepage,
                            promoBanners: {
                              ...formData.homepage.promoBanners!,
                              [key]: { ...banner, image: url },
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.bannerDesc')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" value={banner.description}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homepage: {
                            ...formData.homepage,
                            promoBanners: {
                              ...formData.homepage.promoBanners!,
                              [key]: { ...banner, description: e.target.value },
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.bannerBtnText')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm" value={banner.buttonText}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homepage: {
                            ...formData.homepage,
                            promoBanners: {
                              ...formData.homepage.promoBanners!,
                              [key]: { ...banner, buttonText: e.target.value },
                            },
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">
                      {t('admin.homepage.bannerPath')}
                    </label>
                    <input
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono" value={banner.link}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          homepage: {
                            ...formData.homepage,
                            promoBanners: {
                              ...formData.homepage.promoBanners!,
                              [key]: { ...banner, link: e.target.value },
                            },
                          },
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <DeleteConfirmModal
        isOpen={deleteSlideIdx !== null}
        onClose={() => setDeleteSlideIdx(null)}
        onConfirm={confirmDeleteSlide}
        title={t('admin.homepage.modalDeleteSlideTitle')}
        itemName={
          deleteSlideIdx !== null
            ? slides[deleteSlideIdx]?.title || t('admin.homepage.slideFallbackName', { num: formatNumber(deleteSlideIdx + 1) })
            : undefined
        }
        description={t('admin.homepage.modalDeleteSlideDesc')}
        confirmLabel={t('admin.homepage.modalDeleteSlideBtn')}
        isPermanent
      />
    </div>
  );
}
