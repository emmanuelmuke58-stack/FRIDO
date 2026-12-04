import React from 'react';
import { db, auth } from '../../lib/firebase';
import { collection, addDoc, getDocs, query, orderBy, doc, updateDoc, where } from 'firebase/firestore';
import { NewsItem } from '../../types';
import {
  Plus, Trash2, Edit, Search, Save, Eye, EyeOff, Layout, Globe, User,
  Clock, ChevronLeft, Image as ImageIcon, Tag, RotateCcw
} from 'lucide-react';
import {
  logActivity,
  softDeleteRecord,
  bulkSoftDeleteRecords,
  permanentDeleteRecord,
  bulkPermanentDeleteRecords,
  restoreRecord,
} from '../../lib/services';
import { RichTextEditor } from '../../components/admin/RichTextEditor';
import { ImageUploadField } from '../../components/admin/ImageUploadField';
import { DeleteConfirmModal } from '../../components/admin/DeleteConfirmModal';
import { BulkActionBar, ActionFeedbackBanner, FeedbackState } from '../../components/admin/BulkActionBar';
import { canSoftDeleteContent, canPermanentDelete, canRestoreContent } from '../../lib/permissions';
import { useAdminAuth } from './AdminLayout';
import { cn, generateSlug, safeDate, safeFormatDate, extractErrorMessage, stripUndefined } from '../../lib/utils';
import { invalidatePublicCache } from '../../lib/publicData';
import { isAfter } from 'date-fns';
import { NavLink } from 'react-router-dom';
import { useLanguage } from '../../lib/LanguageContext';
import { translateCategory, translateStatus } from '../../lib/i18n';

const DEFAULT_NEWS_CATEGORIES = ['News', 'Economy', 'Infrastructure', 'Updates', 'Business', 'Technology', 'International'];
const PAGE_SIZE = 15;

export function NewsManagement() {
  const { userProfile } = useAdminAuth();
  const { t, language, formatDate, formatNumber } = useLanguage();
  const [allNews, setAllNews] = React.useState<NewsItem[]>([]);
  const [categories, setCategories] = React.useState<string[]>(DEFAULT_NEWS_CATEGORIES);
  const [loading, setLoading] = React.useState(true);
  const [editorMode, setEditorMode] = React.useState<'list'| 'edit'>('list');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all'| 'published'| 'draft'| 'scheduled'| 'deleted'>('all');
  const [currentArticle, setCurrentArticle] = React.useState<Partial<NewsItem>>({});

  const [currentPage, setCurrentPage] = React.useState(1);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = React.useState<NewsItem | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = React.useState<NewsItem | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<FeedbackState | null>(null);
  const [relatedSearch, setRelatedSearch] = React.useState('');

  const allowPermanent = canPermanentDelete(userProfile);
  const allowRestore = canRestoreContent(userProfile);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [newsSnap, catSnap] = await Promise.all([
        getDocs(query(collection(db, 'news'), orderBy('publishedAt', 'desc'))),
        getDocs(query(collection(db, 'categories'), where('module', '==', 'News'))),
      ]);
      setAllNews(newsSnap.docs.map(d => ({ id: d.id, ...d.data() } as NewsItem)));
      const customCats = catSnap.docs
        .map(d => d.data())
        .filter(c => c.status !== 'deleted')
        .map(c => c.name as string);
      setCategories(Array.from(new Set([...DEFAULT_NEWS_CATEGORIES, ...customCats])));
    } catch (e) {
      console.error(e);
      setFeedback({ type: 'error', message: t('admin.news.loadErr') });
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    fetchData();
  }, []);

  const activeNews = React.useMemo(() => allNews.filter(n => n.status !== 'deleted'), [allNews]);
  const deletedNews = React.useMemo(() => allNews.filter(n => n.status === 'deleted'), [allNews]);

  const handleSave = async (requestedStatus: 'published'| 'draft'= 'published') => {
    if (!currentArticle.headline?.trim()) {
      setFeedback({ type: 'error', message: t('admin.news.headlineRequired') });
      return;
    }

    try {
      const { id, ...rest } = currentArticle;
      const isEdit = Boolean(id);
      const emptyOpt = isEdit ? null : undefined;
      const publishedAt = (rest.publishedAt || new Date().toISOString()).slice(0, 64);
      const parsedPub = safeDate(publishedAt);
      const isFuture = parsedPub ? isAfter(parsedPub, new Date()) : false;
      const finalStatus = requestedStatus === 'published'&& isFuture ? 'scheduled': requestedStatus;
      const resolvedAuthorId = (rest.authorId || auth.currentUser?.uid || '').slice(0, 128) || emptyOpt;

      const resolvedAuthorAvatar =
        rest.authorAvatar !== undefined
          ? rest.authorAvatar
          : resolvedAuthorId === auth.currentUser?.uid
            ? userProfile?.avatarUrl || auth.currentUser?.photoURL || ''
            : '';

      const relatedArticleIds = Array.from(new Set(rest.relatedArticleIds || []))
        .filter((rid): rid is string => typeof rid === 'string' && rid.trim().length > 0 && rid !== id)
        .slice(0, 10);

      const cleanTags = Array.isArray(rest.tags)
        ? rest.tags
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim().slice(0, 60))
            .slice(0, 15)
        : undefined;

      const cleanSummary = (rest.summary || '').trim().slice(0, 1000);
      const cleanSubtitle = (rest.subtitle || '').trim().slice(0, 500);
      const cleanImageUrl = (rest.imageUrl || '').trim().slice(0, 2000);
      const cleanImageCaption = (rest.imageCaption || '').trim().slice(0, 500);
      const cleanSeoTitle = (rest.seoTitle || '').trim().slice(0, 120);
      const cleanSeoDesc = (rest.seoDescription || '').trim().slice(0, 250);
      const cleanAvatar = (resolvedAuthorAvatar || '').trim().slice(0, 2000);

      const data = stripUndefined({
        headline: currentArticle.headline.trim().slice(0, 200),
        subtitle: cleanSubtitle || emptyOpt,
        slug: generateSlug(rest.slug || currentArticle.headline).slice(0, 200),
        summary: cleanSummary || (isEdit ? '' : undefined),
        content: (rest.content || '<p></p>').slice(0, 200000),
        imageUrl: cleanImageUrl || emptyOpt,
        imageCaption: cleanImageCaption || emptyOpt,
        publishedAt,
        category: (rest.category || 'News').trim().slice(0, 100) || 'News',
        language: rest.language === 'Kinyarwanda' ? 'Kinyarwanda' : 'English',
        status: finalStatus,
        author: (rest.author || userProfile?.displayName || auth.currentUser?.displayName || auth.currentUser?.email || 'Admin').trim().slice(0, 120) || 'Admin',
        authorId: resolvedAuthorId,
        authorAvatar: cleanAvatar || emptyOpt,
        featured: Boolean(rest.featured),
        views: Math.max(0, Math.floor(Number(rest.views) || 0)),
        tags: cleanTags && cleanTags.length > 0 ? cleanTags : emptyOpt,
        seoTitle: cleanSeoTitle || emptyOpt,
        seoDescription: cleanSeoDesc || emptyOpt,
        relatedArticleIds: relatedArticleIds.length > 0 ? relatedArticleIds : emptyOpt,
      });

      if (id) {
        await updateDoc(doc(db, 'news', id), data);
        await logActivity('news', finalStatus === 'published'? 'publish': 'edit', `Updated news article: ${data.headline}`, id);
      } else {
        const docRef = await addDoc(collection(db, 'news'), data);
        await logActivity('news', 'create', `Created news article: ${data.headline}`, docRef.id);
      }
      invalidatePublicCache();
      setEditorMode('list');
      setFeedback({ type: 'success', message: t('admin.news.savedMsg', { title: data.headline }) });
      fetchData();
    } catch (e: any) {
      console.error(e);
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.news.saveErr')) });
    }
  };

  const togglePublish = async (item: NewsItem) => {
    const newStatus = item.status === 'published'? 'draft': 'published';
    try {
      await updateDoc(doc(db, 'news', item.id), { status: newStatus });
      invalidatePublicCache();
      await logActivity('news', newStatus === 'published'? 'publish': 'edit', `Set article "${item.headline}" to ${newStatus}`, item.id);
      setFeedback({
        type: 'success',
        message: t('admin.news.statusMsg', {
          title: item.headline,
          status: translateStatus(language, newStatus),
        }),
      });
      fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.news.statusErr')) });
    }
  };

  const handleConfirmSingleDelete = async (reason?: string, isPermanentDelete?: boolean) => {
    if (!deleteTarget) return;
    try {
      if (isPermanentDelete) {
        await permanentDeleteRecord('news', deleteTarget.id, deleteTarget.headline, 'news', reason);
        setFeedback({
          type: 'success',
          message: t('admin.news.permDeletedMsg', { title: deleteTarget.headline }),
        });
      } else {
        await softDeleteRecord('news', deleteTarget.id, deleteTarget.status, deleteTarget.headline, 'news', reason);
        setFeedback({
          type: 'success',
          message: t('admin.news.movedToTrashMsg', { title: deleteTarget.headline }),
          actionLabel: t('admin.news.viewDeleted'),
          onAction: () => {
            setStatusFilter('deleted');
            setSelectedIds(new Set());
          },
        });
      }
      const deletedId = deleteTarget.id;
      setDeleteTarget(null);
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(deletedId);
        return next;
      });
      await fetchData();
    } catch (e: any) {
      const msg = extractErrorMessage(e, t('admin.news.deletePermDenied'));
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }
  };

  const handleRestore = async (item: NewsItem) => {
    try {
      await restoreRecord('news', item.id, 'draft', item.previousStatus, item.headline, 'news');
      setFeedback({
        type: 'success',
        message: t('admin.news.restoredMsg', { title: item.headline }),
      });
      await fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.news.restoreFail')) });
    }
  };

  const handleConfirmPermanentFromDeleted = async (reason?: string) => {
    if (!permDeleteTarget) return;
    try {
      await permanentDeleteRecord('news', permDeleteTarget.id, permDeleteTarget.headline, 'news', reason);
      setFeedback({ type: 'success', message: t('admin.news.permDeletedSimple', { title: permDeleteTarget.headline }) });
      setPermDeleteTarget(null);
      await fetchData();
    } catch (e: any) {
      const msg = extractErrorMessage(e, t('admin.news.permDeleteFail'));
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }
  };

  const sourceList = statusFilter === 'deleted'? deletedNews : activeNews;
  const filteredNews = sourceList.filter(n => {
    const matchesSearch =
      (n.headline || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (n.deletedByName || '').toLowerCase().includes(searchTerm.toLowerCase());
    if (statusFilter === 'deleted') return matchesSearch;
    const matchesStatus = statusFilter === 'all'|| n.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredNews.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedNews = filteredNews.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleConfirmBulkDelete = async (reason?: string, isPermanentDelete?: boolean) => {
    const selectedItems = filteredNews.filter(n => selectedIds.has(n.id));
    if (selectedItems.length === 0) return;

    if (statusFilter === 'deleted'|| isPermanentDelete) {
      if (!allowPermanent) {
        const msg = t('admin.news.onlySuperAdminPerm');
        setFeedback({ type: 'error', message: msg });
        throw new Error(msg);
      }
      const res = await bulkPermanentDeleteRecords(
        'news',
        selectedItems.map(a => ({ id: a.id, title: a.headline })),
        'news',
        reason
      );
      setFeedback({
        type: res.failed > 0 ? (res.succeeded > 0 ? 'warning': 'error') : 'success',
        message: `${t('admin.news.bulkPermDeleted', { count: res.succeeded })}${res.failed > 0 ? ` ${t('admin.news.bulkFailedCount', { count: res.failed })}` : ''}`,
        details: res.errors,
      });
      if (res.succeeded === 0 && res.failed > 0) {
        throw new Error(res.errors[0] || t('admin.news.bulkDeleteFail'));
      }
      setSelectedIds(new Set());
      await fetchData();
      return;
    }

    const authorized = selectedItems.filter(n => canSoftDeleteContent(userProfile, 'News', n.authorId));
    const unauthorizedCount = selectedItems.length - authorized.length;

    if (authorized.length === 0) {
      const msg = t('admin.news.bulkNoPerm');
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }

    const res = await bulkSoftDeleteRecords(
      'news',
      authorized.map(a => ({ id: a.id, status: a.status, title: a.headline })),
      'news',
      reason
    );

    const details = [...res.errors];
    if (unauthorizedCount > 0) {
      details.push(t('admin.news.bulkSkippedEditor', { count: unauthorizedCount }));
    }

    setFeedback({
      type: res.failed > 0 || unauthorizedCount > 0 ? (res.succeeded > 0 ? 'warning': 'error') : 'success',
      message: `${t('admin.news.bulkMovedToTrash', { count: res.succeeded })}${res.failed + unauthorizedCount > 0 ? ` ${t('admin.news.bulkSkippedCount', { count: res.failed + unauthorizedCount })}` : ''}`,
      details,
      actionLabel: res.succeeded > 0 ? t('admin.news.viewDeleted') : undefined,
      onAction: res.succeeded > 0 ? () => {
        setStatusFilter('deleted');
        setSelectedIds(new Set());
      } : undefined,
    });
    if (res.succeeded === 0 && res.failed > 0) {
      throw new Error(res.errors[0] || t('admin.news.bulkTrashFail'));
    }
    setSelectedIds(new Set());
    await fetchData();
  };

  if (editorMode === 'edit') {
    return (
      <div className="space-y-6 sm:space-y-8 animate-in slide-in-from-right duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4 sm:pb-6">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setEditorMode('list')} aria-label={t('admin.opps.backToList')} className="min-w-[40px] min-h-[40px] p-2 hover:bg-slate-100 rounded-full transition-all flex-shrink-0">
              <ChevronLeft size={24} />
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-[#102B4E] truncate">
              {currentArticle.id ? t('admin.news.editHeading') : t('admin.news.createHeading')}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2.5 sm:gap-3 w-full sm:w-auto">
            <button
              onClick={() => handleSave('draft')}
              className="flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all">
              {t('admin.news.saveDraft')}
            </button>
            <button
              onClick={() => handleSave('published')}
              className="flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 py-2.5 bg-teal-500 hover:bg-teal-600 text-white rounded-xl text-sm font-bold transition-all shadow-lg shadow-teal-500/20 flex items-center justify-center gap-2">
              <Save size={18} />
              {currentArticle.publishedAt && safeDate(currentArticle.publishedAt) && isAfter(safeDate(currentArticle.publishedAt)!, new Date())
                ? t('admin.news.schedulePub')
                : currentArticle.id
                  ? t('admin.news.updatePublish')
                  : t('admin.news.publishArticle')}
            </button>
          </div>
        </div>

        <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
          <div className="lg:col-span-2 min-w-0 space-y-6">
            <div className="space-y-2 bg-white p-4 sm:p-6 rounded-2xl border border-slate-100 shadow-sm">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.headlineLabel')}</label>
              <input
                type="text" className="w-full text-xl sm:text-2xl md:text-3xl font-bold border-none focus:outline-none focus:ring-0 placeholder:text-slate-300 px-0 py-1" placeholder={t('admin.news.headlinePlaceholder')} value={currentArticle.headline || ''}
                onChange={e => {
                  const headline = e.target.value;
                  setCurrentArticle({ ...currentArticle, headline, slug: generateSlug(headline) });
                }}
              />
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block pt-3">{t('admin.news.subtitleLabel')}</label>
              <input
                type="text" className="w-full text-sm sm:text-base text-slate-600 border-none focus:outline-none focus:ring-0 placeholder:text-slate-300 px-0 py-1" placeholder={t('admin.news.subtitlePlaceholder')} value={currentArticle.subtitle || ''}
                onChange={e => setCurrentArticle({ ...currentArticle, subtitle: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.bodyLabel')}</label>
                {currentArticle.content && (
                  <button
                    type="button" onClick={() => setCurrentArticle({ ...currentArticle, content: ''})}
                    className="text-xs font-bold text-red-500 hover:underline flex items-center gap-1">
                    <Trash2 size={12} /> {t('admin.news.clearBody')}
                  </button>
                )}
              </div>
              <RichTextEditor
                value={currentArticle.content || ''}
                onChange={content => setCurrentArticle({ ...currentArticle, content })}
                placeholder={t('admin.news.bodyPlaceholder')}/>
            </div>
          </div>

          <div className="min-w-0 space-y-6">
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Layout size={18} className="text-teal-500"/> {t('admin.news.pubSettings')}
              </h3>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.categoryLabel')}</label>
                  <select
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm" value={currentArticle.category || 'News'}
                    onChange={e => setCurrentArticle({ ...currentArticle, category: e.target.value })}
                  >
                    {categories.map(c => (
                      <option key={c} value={c}>{translateCategory(language, c)}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.languageLabel')}</label>
                  <div className="flex gap-2">
                    {(['Kinyarwanda', 'English'] as const).map(l => (
                      <button
                        type="button" key={l}
                        onClick={() => setCurrentArticle({ ...currentArticle, language: l })}
                        className={cn(
                          "flex-1 py-2 rounded-lg border text-xs font-bold transition-all",
                          currentArticle.language === l ? "bg-[#083D91] text-white border-[#083D91]": "bg-slate-50 text-slate-500 border-transparent hover:border-slate-200")}
                      >
                        {l === 'Kinyarwanda' ? t('language.rw') : t('language.en')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.slugLabel')}</label>
                  <input
                    type="text" className="w-full p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm font-mono" value={currentArticle.slug || ''}
                    onChange={e => setCurrentArticle({ ...currentArticle, slug: generateSlug(e.target.value) })}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.pubDateLabel')}</label>
                  <div className="relative">
                    <Clock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      type="datetime-local" className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-lg text-sm" value={safeFormatDate(currentArticle.publishedAt, "yyyy-MM-dd'T'HH:mm", '')}
                      onChange={e => {
                        if (e.target.value) {
                          setCurrentArticle({ ...currentArticle, publishedAt: new Date(e.target.value).toISOString() });
                        }
                      }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400 mt-1 italic">{t('admin.news.scheduleHint')}</p>
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <ImageIcon size={18} className="text-teal-500"/> {t('admin.news.featuredImg')}
              </h3>
              <ImageUploadField
                value={currentArticle.imageUrl || ''}
                aspectHint="16:9"
                onChange={(url) =>
                  setCurrentArticle({
                    ...currentArticle,
                    imageUrl: url,
                    imageCaption: url ? currentArticle.imageCaption : '',
                  })
                }
              />
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.imgCaption')}</label>
                <input
                  type="text" placeholder={t('admin.news.imgCaptionPlaceholder')} className="w-full p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm" value={currentArticle.imageCaption || ''}
                  onChange={e => setCurrentArticle({ ...currentArticle, imageCaption: e.target.value })}
                />
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Globe size={18} className="text-teal-500"/> {t('admin.news.introMeta')}
              </h3>
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    {t('admin.news.excerptLabel')}
                  </label>
                  <textarea
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm h-28 resize-none" placeholder={t('admin.news.excerptPlaceholder')} value={currentArticle.summary || ''}
                    onChange={e => setCurrentArticle({ ...currentArticle, summary: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.tagsLabel')}</label>
                  <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
                    <input
                      type="text" placeholder={t('admin.news.tagsPlaceholder')} className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-100 rounded-lg text-sm" value={(currentArticle.tags || []).join(', ')}
                      onChange={e => setCurrentArticle({
                        ...currentArticle,
                        tags: e.target.value.split(',').map(tagItem => tagItem.trim()).filter(Boolean).slice(0, 10)
                      })}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700">{t('admin.news.featuredArticle')}</span>
                  <button
                    type="button" onClick={() => setCurrentArticle({ ...currentArticle, featured: !currentArticle.featured })}
                    className={cn(
                      "w-12 h-6 rounded-full transition-all relative",
                      currentArticle.featured ? "bg-teal-500": "bg-slate-200")}
                  >
                    <div className={cn("absolute top-1 w-4 h-4 bg-white rounded-full transition-all", currentArticle.featured ? "left-7": "left-1")} />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <User size={18} className="text-teal-500"/> {t('admin.news.authorInfo')}
              </h3>
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.authorName')}</label>
                  <input
                    type="text"
                    placeholder={userProfile?.displayName || auth.currentUser?.displayName || t('admin.news.editorialTeam')}
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-lg text-sm"
                    value={currentArticle.author || ''}
                    onChange={e => setCurrentArticle({ ...currentArticle, author: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.news.authorPhoto')}</label>
                  <ImageUploadField
                    value={currentArticle.authorAvatar || ''}
                    kind="avatar"
                    aspectHint="1:1"
                    onChange={(url) => setCurrentArticle({ ...currentArticle, authorAvatar: url })}
                  />
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 text-sm">{t('admin.news.relatedTitle')}</h3>
                <span className="text-[11px] font-bold text-slate-400">
                  {t('admin.news.selectedFraction', { count: formatNumber((currentArticle.relatedArticleIds || []).length) })}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t('admin.news.relatedHint')}
              </p>
              <input
                type="search"
                placeholder={t('admin.news.searchRelated')}
                value={relatedSearch}
                onChange={e => setRelatedSearch(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-100 rounded-lg text-xs"
              />
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {activeNews
                  .filter(a => a.id !== currentArticle.id && (!relatedSearch.trim() || a.headline.toLowerCase().includes(relatedSearch.trim().toLowerCase())))
                  .slice(0, 30)
                  .map(candidate => {
                    const selectedList = currentArticle.relatedArticleIds || [];
                    const isChecked = selectedList.includes(candidate.id);
                    return (
                      <label
                        key={candidate.id}
                        className={cn(
                          "flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors",
                          isChecked ? "bg-teal-50/70 border-teal-200 text-[#102B4E]" : "bg-slate-50/60 border-slate-100 text-slate-600 hover:bg-slate-100/70"
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!isChecked && selectedList.length >= 6}
                          onChange={() => {
                            const next = isChecked
                              ? selectedList.filter(rid => rid !== candidate.id)
                              : [...selectedList, candidate.id].slice(0, 6);
                            setCurrentArticle({ ...currentArticle, relatedArticleIds: next });
                          }}
                          className="mt-0.5 rounded border-slate-300 text-[#083D91]"
                        />
                        <span className="line-clamp-2 font-medium leading-snug">{candidate.headline}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102B4E]">{t('admin.news.title')}</h1>
          <p className="text-sm sm:text-base text-slate-500 mt-1">{t('admin.news.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <NavLink
            to="/admin/trash" className="min-h-[44px] px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-2">
            <Trash2 size={16} /> {t('admin.opps.trashBtn')}
            {deletedNews.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-100 text-red-700">
                {formatNumber(deletedNews.length)}
              </span>
            )}
          </NavLink>
          <button
            onClick={() => {
              setCurrentArticle({ status: 'draft', category: 'News', language: 'English', content: '', publishedAt: new Date().toISOString() });
              setEditorMode('edit');
            }}
            className="flex-1 sm:flex-none min-h-[44px] bg-teal-500 hover:bg-teal-600 text-white px-5 sm:px-6 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg transition-all">
            <Plus size={20} /> {t('admin.news.createBtn')}
          </button>
        </div>
      </div>

      <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      <div className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex flex-col md:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input
            type="text" placeholder={t('admin.news.searchPlaceholder')} className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-100 rounded-xl text-sm focus:outline-none" value={searchTerm}
            onChange={e => { setSearchTerm(e.target.value); setCurrentPage(1); setSelectedIds(new Set()); }}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {(['all', 'published', 'draft', 'scheduled', 'deleted'] as const).map(s => (
            <button
              key={s}
              onClick={() => { setStatusFilter(s); setCurrentPage(1); setSelectedIds(new Set()); }}
              className={cn(
                "px-4 py-2 rounded-xl text-xs font-bold capitalize transition-all inline-flex items-center gap-1.5",
                statusFilter === s
                  ? (s === 'deleted'? "bg-red-600 text-white": "bg-[#083D91] text-white")
                  : (s === 'deleted'? "bg-red-50 text-red-600 hover:bg-red-100": "bg-slate-50 text-slate-500 hover:bg-slate-100")
              )}
            >
              {s === 'deleted'
                ? t('admin.news.deletedTab', { count: formatNumber(deletedNews.length) })
                : s === 'all'
                  ? t('common.all')
                  : translateStatus(language, s)}
            </button>
          ))}
        </div>
      </div>

      <BulkActionBar
        selectedCount={selectedIds.size}
        pageCount={paginatedNews.length}
        totalFilteredCount={filteredNews.length}
        allFilteredSelected={selectedIds.size === filteredNews.length && filteredNews.length > 0}
        onSelectPage={(checked) => {
          const next = new Set(selectedIds);
          paginatedNews.forEach(item => checked ? next.add(item.id) : next.delete(item.id));
          setSelectedIds(next);
        }}
        onSelectAllFiltered={() => setSelectedIds(new Set(filteredNews.map(n => n.id)))}
        onClearSelection={() => setSelectedIds(new Set())}
        onBulkDelete={() => setBulkDeleteOpen(true)}
        bulkDeleteLabel={statusFilter === 'deleted'? t('admin.opps.bulkPermLabel') : t('admin.opps.bulkDeleteLabel')}
        canDelete={statusFilter === 'deleted'? allowPermanent : true}
      />

      <div className="grid grid-cols-1 gap-4">
        {loading ? (
          <div className="bg-white p-12 rounded-2xl text-center text-slate-400">{t('admin.news.loading')}</div>
        ) : paginatedNews.map(item => {
          const isDeleted = item.status === 'deleted';
          const allowDelete = canSoftDeleteContent(userProfile, 'News', item.authorId);
          return (
            <div key={item.id} className={cn(
              "bg-white p-4 rounded-2xl border shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:shadow-md transition-all group",
              isDeleted ? "border-red-100 bg-red-50/20": "border-slate-100")}>
              <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
                <input
                  type="checkbox" checked={selectedIds.has(item.id)}
                  onChange={() => {
                    const next = new Set(selectedIds);
                    if (next.has(item.id)) next.delete(item.id);
                    else next.add(item.id);
                    setSelectedIds(next);
                  }}
                  className="w-4 h-4 mt-1 sm:mt-0 rounded border-slate-300 text-[#083D91] flex-shrink-0"/>
                <div className="w-16 h-12 rounded-lg bg-slate-100 overflow-hidden flex-shrink-0">
                  {item.imageUrl && <img src={item.imageUrl} className="w-full h-full object-cover" alt=""/>}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-[#102B4E] line-clamp-2 sm:line-clamp-1">{item.headline}</h3>
                  {isDeleted ? (
                    <p className="text-xs text-red-600 mt-1 font-medium">
                      {t('admin.news.deletedMeta', { date: formatDate(item.deletedAt, 'datetime') })}
                      {item.deletedByName ? ` ${t('admin.news.deletedBy', { name: item.deletedByName })}` : ''}
                      {item.deleteReason ? ` • ${t('admin.opps.reasonPrefix', { reason: item.deleteReason })}` : ''}
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                      <span className="flex items-center gap-1"><User size={10} /> {item.author}</span>
                      <span className="flex items-center gap-1"><Clock size={10} /> {formatDate(item.publishedAt, 'medium')}</span>
                      <span>{t('admin.opps.viewsShort', { count: formatNumber(item.views || 0) })}</span>
                      <span className={cn(
                        "px-2 py-0.5 rounded",
                        item.status === 'published'? "bg-emerald-50 text-emerald-600":
                        item.status === 'scheduled'? "bg-blue-50 text-blue-600":
                        "bg-amber-50 text-amber-600")}>
                        {translateStatus(language, item.status)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 flex-shrink-0 justify-end w-full sm:w-auto pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                {isDeleted ? (
                  <>
                    {allowRestore && (
                      <button
                        onClick={() => handleRestore(item)}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1 transition-all">
                        <RotateCcw size={14} /> {t('admin.opps.restore')}
                      </button>
                    )}
                    {allowPermanent && (
                      <button
                        onClick={() => setPermDeleteTarget(item)}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 transition-all">
                        <Trash2 size={14} /> {t('admin.opps.deleteForever')}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      onClick={() => togglePublish(item)}
                      className="min-w-[38px] min-h-[38px] p-2 text-slate-400 hover:text-[#083D91] transition-colors rounded-lg hover:bg-slate-50" title={item.status === 'published'? t('admin.opps.unpublishShort') : t('admin.opps.publishShort')}
                    >
                      {item.status === 'published'? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                    <button
                      onClick={() => { setCurrentArticle(item); setEditorMode('edit'); }}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-teal-600 hover:bg-teal-50 rounded-lg inline-flex items-center gap-1 transition-all" title={t('common.edit')}>
                      <Edit size={15} /> {t('common.edit')}
                    </button>
                    {allowDelete && (
                      <button
                        onClick={() => setDeleteTarget(item)}
                        className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1 transition-all" title={t('common.delete')}>
                        <Trash2 size={15} /> {t('common.delete')}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
        {!loading && filteredNews.length === 0 && (
          <div className="bg-white p-16 rounded-2xl border border-slate-100 text-center text-slate-400 italic">
            {statusFilter === 'deleted'? t('admin.news.emptyDeleted') : t('admin.news.emptyFiltered')}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              onClick={() => setCurrentPage(p)}
              className={cn(
                "min-w-[40px] min-h-[40px] px-2 rounded-xl text-xs font-bold transition-all",
                p === safePage ? "bg-[#083D91] text-white": "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50")}
            >
              {formatNumber(p)}
            </button>
          ))}
        </div>
      )}

      <DeleteConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmSingleDelete}
        title={t('admin.news.modalSingleTitle')} itemName={deleteTarget?.headline}
        description={t('admin.news.modalSingleDesc')} confirmLabel={t('admin.opps.modalMoveTrash')} allowPermanentOption={allowPermanent}
      />

      <DeleteConfirmModal
        isOpen={Boolean(permDeleteTarget)}
        onClose={() => setPermDeleteTarget(null)}
        onConfirm={handleConfirmPermanentFromDeleted}
        title={t('admin.news.modalPermTitle')} itemName={permDeleteTarget?.headline}
        description={t('admin.news.modalPermDesc')} confirmLabel={t('admin.opps.deleteForever')} isPermanent
        requireTypeDelete
      />

      <DeleteConfirmModal
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        title={statusFilter === 'deleted'? t('admin.news.modalBulkPermTitle', { count: formatNumber(selectedIds.size) })
          : t('admin.news.modalBulkTrashTitle', { count: formatNumber(selectedIds.size) })}
        description={statusFilter === 'deleted'? t('admin.news.modalBulkPermDesc', { count: formatNumber(selectedIds.size) })
          : t('admin.news.modalBulkTrashDesc', { count: formatNumber(selectedIds.size) })}
        confirmLabel={statusFilter === 'deleted'? t('admin.opps.deleteForever') : t('admin.news.modalBulkMoveBtn', { count: formatNumber(selectedIds.size) })}
        isPermanent={statusFilter === 'deleted'}
        allowPermanentOption={statusFilter !== 'deleted'&& allowPermanent}
        requireTypeDelete={statusFilter === 'deleted'|| selectedIds.size > 5}
      />
    </div>
  );
}
