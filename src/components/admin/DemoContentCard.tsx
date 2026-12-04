import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  CheckCircle2,
  Trash2,
  Eye,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import {
  DEMO_CONTENT_CATALOG,
  DEMO_CONTENT_SUMMARY,
  getInstalledDemoCount,
  removeDemoContent,
  seedFullDemoContent,
} from '../../lib/demoContent';
import { useAdminAuth } from '../../pages/admin/AdminLayout';
import { ActionFeedbackBanner, FeedbackState } from './BulkActionBar';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { getOpportunityRoutePath } from '../../lib/publicData';
import { useLanguage } from '../../lib/LanguageContext';
import { translateCategory } from '../../lib/i18n';

interface DemoContentCardProps {
  onChanged?: () => void;
  defaultExpanded?: boolean;
}

export function DemoContentCard({ onChanged, defaultExpanded = false }: DemoContentCardProps) {
  const { userRole } = useAdminAuth();
  const { t, language, formatNumber, formatDate } = useLanguage();
  const [installedCount, setInstalledCount] = useState<number | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(defaultExpanded);
  const [feedback, setFeedback] = useState<FeedbackState | null>(null);

  const isSuperAdmin = userRole === 'super_admin';
  const canSeed = ['super_admin', 'admin', 'editor', 'content_manager'].includes(userRole || '');

  const refreshInstalled = React.useCallback(async () => {
    const count = await getInstalledDemoCount();
    setInstalledCount(count);
  }, []);

  useEffect(() => {
    refreshInstalled();
  }, [refreshInstalled]);

  if (!canSeed) return null;

  const handleLoadDemo = async () => {
    setSeeding(true);
    setFeedback(null);
    try {
      const res = await seedFullDemoContent(userRole);
      await refreshInstalled();
      onChanged?.();
      if (res.errors.length > 0) {
        setFeedback({
          type: res.createdOrUpdated > 0 ? 'warning' : 'error',
          message: t('admin.demo.loadWarning', {
            created: formatNumber(res.createdOrUpdated),
            errors: formatNumber(res.errors.length),
          }),
          details: res.errors,
        });
      } else {
        setFeedback({
          type: 'success',
          message: t('admin.demo.loadFullSuccess', {
            created: formatNumber(res.createdOrUpdated),
          }),
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || t('admin.demo.loadFail'),
      });
    } finally {
      setSeeding(false);
    }
  };

  const handleRemoveDemo = async () => {
    setRemoving(true);
    setFeedback(null);
    try {
      const res = await removeDemoContent();
      await refreshInstalled();
      onChanged?.();
      setConfirmRemoveOpen(false);
      setFeedback({
        type: res.errors.length > 0 ? 'warning' : 'success',
        message: t('admin.demo.removeCountSuccess', {
          deleted: formatNumber(res.deleted),
        }),
        details: res.errors,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || t('admin.demo.removeFail'),
      });
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-100 shadow-sm p-5 sm:p-6 lg:p-8 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-[#14B8A6] text-xs font-bold">
              <Sparkles size={14} /> {t('admin.demo.badge')}
            </span>
            {installedCount !== null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                <CheckCircle2 size={13} className={installedCount > 0 ? 'text-emerald-600' : 'text-slate-400'} />
                {installedCount > 0
                  ? t('admin.demo.activeCount', { count: formatNumber(installedCount) })
                  : t('admin.demo.notLoaded')}
              </span>
            )}
          </div>
          <h3 className="text-lg sm:text-xl font-bold text-[#102B4E]">
            {t('admin.demo.packHeading')}
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
            {t('admin.demo.packDesc', {
              news: formatNumber(DEMO_CONTENT_SUMMARY.news),
              jobs: formatNumber(DEMO_CONTENT_SUMMARY.jobs),
              scholarships: formatNumber(DEMO_CONTENT_SUMMARY.scholarships),
              tenders: formatNumber(DEMO_CONTENT_SUMMARY.tenders),
              others: formatNumber(DEMO_CONTENT_SUMMARY.others),
              categories: formatNumber(DEMO_CONTENT_SUMMARY.categories),
              pages: formatNumber(DEMO_CONTENT_SUMMARY.pages),
              comments: formatNumber(DEMO_CONTENT_SUMMARY.comments),
            })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Eye size={15} />
            <span>{showPreview ? t('admin.demo.hideContents') : t('admin.demo.previewContents')}</span>
            {showPreview ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {isSuperAdmin && installedCount !== null && installedCount > 0 && (
            <button
              type="button"
              onClick={() => setConfirmRemoveOpen(true)}
              disabled={removing || seeding}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <Trash2 size={15} />
              <span>{t('admin.demo.removeDataBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={seeding || removing}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-md shadow-teal-500/20 transition-all disabled:opacity-50"
          >
            {seeding ? (
              <RefreshCw size={16} className="animate-spin" />
            ) : (
              <Sparkles size={16} />
            )}
            <span>
              {seeding
                ? t('admin.demo.publishingBtn')
                : installedCount && installedCount > 0
                  ? t('admin.demo.reseedBtn')
                  : t('admin.demo.loadFullBtn')}
            </span>
          </button>
        </div>
      </div>

      <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Module Breakdown Pills */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
        {[
          { label: t('admin.demo.pillNews'), count: DEMO_CONTENT_SUMMARY.news, to: '/news' },
          { label: t('category.jobs'), count: DEMO_CONTENT_SUMMARY.jobs, to: '/jobs' },
          { label: t('category.scholarships'), count: DEMO_CONTENT_SUMMARY.scholarships, to: '/scholarships' },
          { label: t('category.tenders'), count: DEMO_CONTENT_SUMMARY.tenders, to: '/tenders' },
          { label: t('category.others'), count: DEMO_CONTENT_SUMMARY.others, to: '/opportunities' },
          { label: t('category.categories'), count: DEMO_CONTENT_SUMMARY.categories, to: '/admin/categories' },
          { label: t('category.pages'), count: DEMO_CONTENT_SUMMARY.pages, to: '/about' },
          { label: t('admin.demo.pillComments'), count: DEMO_CONTENT_SUMMARY.comments, to: '/news' },
        ].map((stat) => (
          <NavLink
            key={stat.label}
            to={stat.to}
            className="p-3 rounded-2xl bg-slate-50 border border-slate-100 hover:border-[#14B8A6]/60 transition-colors text-center group"
          >
            <p className="text-lg font-bold text-[#14B8A6] tabular-nums">{formatNumber(stat.count)}</p>
            <p className="text-[11px] font-semibold text-slate-600 group-hover:text-[#083D91] truncate">
              {stat.label}
            </p>
          </NavLink>
        ))}
      </div>

      {showPreview && (
        <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* News Preview */}
          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#14B8A6]">
              {t('admin.demo.previewNewsTitle', { count: formatNumber(DEMO_CONTENT_CATALOG.news.length) })}
            </h4>
            <ul className="space-y-2">
              {DEMO_CONTENT_CATALOG.news.map((item) => (
                <li key={item.id} className="text-xs flex items-start justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-100">
                  <div className="min-w-0">
                    <p className="font-bold text-[#102B4E] line-clamp-1">{item.headline}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.language} · {item.category} · {t('admin.demo.byAuthor', { author: item.author })}
                    </p>
                  </div>
                  <NavLink
                    to={`/news/${item.slug}`}
                    className="text-[#083D91] hover:text-[#14B8A6] p-1 shrink-0"
                    title={t('admin.demo.openArticleTitle')}
                  >
                    <ExternalLink size={14} />
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>

          {/* Opportunities Preview */}
          <div className="bg-slate-50/80 rounded-2xl p-4 border border-slate-100 space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#14B8A6]">
              {t('admin.demo.previewOppsTitle', { count: formatNumber(DEMO_CONTENT_CATALOG.opportunities.length) })}
            </h4>
            <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {DEMO_CONTENT_CATALOG.opportunities.map((opp) => (
                <li key={opp.id} className="text-xs flex items-start justify-between gap-2 bg-white p-2.5 rounded-xl border border-slate-100">
                  <div className="min-w-0">
                    <p className="font-bold text-[#102B4E] line-clamp-1">{opp.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {translateCategory(language, opp.category)} · {opp.organization} ·{' '}
                      {t('admin.demo.deadlineLabel', { date: formatDate(opp.deadline, 'short', opp.deadline) })}
                    </p>
                  </div>
                  <NavLink
                    to={getOpportunityRoutePath(opp)}
                    className="text-[#083D91] hover:text-[#14B8A6] p-1 shrink-0"
                    title={t('admin.demo.openListingTitle')}
                  >
                    <ExternalLink size={14} />
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <DeleteConfirmModal
        isOpen={confirmRemoveOpen}
        onClose={() => setConfirmRemoveOpen(false)}
        onConfirm={handleRemoveDemo}
        title={t('admin.demo.modalRemoveTitle')}
        itemName={t('admin.demo.modalItemCount', { count: formatNumber(DEMO_CONTENT_SUMMARY.total) })}
        description={t('admin.demo.modalRemoveDesc')}
        confirmLabel={t('admin.demo.modalRemoveConfirm')}
        isPermanent
      />
    </div>
  );
}
