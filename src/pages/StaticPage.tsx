import React from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { WebPage } from '../types';
import { useParams, useLocation, NavLink } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { useSettings } from '../lib/SettingsContext';
import { useLanguage } from '../lib/LanguageContext';

const FALLBACK_PAGE_SLUGS = new Set(['about', 'privacy', 'terms']);

export function StaticPage() {
  const { slug } = useParams();
  const location = useLocation();
  const { settings } = useSettings();
  const { t } = useLanguage();
  const [dbPage, setDbPage] = React.useState<WebPage | null>(null);
  const [loading, setLoading] = React.useState(true);

  const resolvedSlug = React.useMemo(() => {
    if (slug) return slug.toLowerCase();
    const cleanPath = location.pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    return cleanPath || 'about';
  }, [slug, location.pathname]);

  React.useEffect(() => {
    const fetchPage = async () => {
      setLoading(true);
      setDbPage(null);
      try {
        const q = query(
          collection(db, 'pages'),
          where('status', '==', 'published')
        );
        const snap = await getDocs(q);
        const matched = snap.docs
          .map(d => ({ id: d.id, ...d.data() } as WebPage))
          .find(p => (p.slug || '').toLowerCase() === resolvedSlug);

        if (matched) {
          setDbPage(matched);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    fetchPage();
    window.scrollTo(0, 0);
  }, [resolvedSlug]);

  const page = React.useMemo<WebPage | null>(() => {
    if (dbPage) return dbPage;
    if (!FALLBACK_PAGE_SLUGS.has(resolvedSlug)) return null;

    if (resolvedSlug === 'privacy') {
      return {
        id: 'privacy',
        slug: 'privacy',
        title: t('static.privacyTitle'),
        content: t('static.privacyContent'),
        status: 'published',
        lastUpdated: new Date().toISOString(),
      };
    }
    if (resolvedSlug === 'terms') {
      return {
        id: 'terms',
        slug: 'terms',
        title: t('static.termsTitle'),
        content: t('static.termsContent'),
        status: 'published',
        lastUpdated: new Date().toISOString(),
      };
    }
    return {
      id: 'about',
      slug: 'about',
      title: t('static.aboutTitle'),
      content: t('static.aboutContent'),
      status: 'published',
      lastUpdated: new Date().toISOString(),
    };
  }, [dbPage, resolvedSlug, t]);

  if (loading) return <div className="p-20 text-center animate-pulse">{t('common.loading')}</div>;

  if (!page) return (
    <div className="max-w-4xl mx-auto px-4 py-20 text-center">
      <h1 className="text-4xl font-bold text-[#222c9c] mb-6">{t('static.notFoundTitle')}</h1>
      <p className="text-slate-500 mb-8">{t('static.notFoundDesc')}</p>
      <NavLink to="/" className="bg-[#083D91] text-white px-8 py-3 rounded-xl font-bold inline-block">
        {t('errors.returnHome')}
      </NavLink>
    </div>
  );

  return (
    <div className="bg-white min-h-screen py-8 sm:py-12 md:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6">
        <p className="text-xs font-bold text-teal-600 uppercase tracking-widest mb-2.5">{settings.websiteName}</p>
        <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-[#222c9c] mb-6 md:mb-8 border-b border-slate-100 pb-5 md:pb-6 break-words">{page.title}</h1>
        {page.imageUrl && (
          <div className="mb-8 rounded-2xl overflow-hidden border border-slate-200/80 aspect-[21/9] bg-slate-100">
            <img
              src={page.imageUrl}
              alt={page.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        )}
        <div
          className="article-prose max-w-none overflow-x-clip" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(page.content) }}
        />
      </div>
    </div>
  );
}
