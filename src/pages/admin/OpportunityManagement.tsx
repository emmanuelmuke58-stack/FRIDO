import React from 'react';
import { db, auth } from '../../lib/firebase';
import { collection, addDoc, getDocs, query, doc, updateDoc, where } from 'firebase/firestore';
import { Opportunity } from '../../types';
import {
  Plus, Trash2, Edit, Search, Save, Globe, Clock, ChevronLeft,
  MapPin, Building2, Link as LinkIcon, DollarSign, AlertCircle, Eye, EyeOff, RotateCcw,
  Image as ImageIcon, Upload, Camera, ArrowLeft, ArrowRight, X, Mail, GraduationCap, Briefcase,
  Star, Copy, ExternalLink, LayoutGrid, List, RefreshCw, Loader2, Award, Archive, ArchiveRestore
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
import { FileUploadField } from '../../components/admin/FileUploadField';
import { DeleteConfirmModal } from '../../components/admin/DeleteConfirmModal';
import { BulkActionBar, ActionFeedbackBanner, FeedbackState } from '../../components/admin/BulkActionBar';
import { CompanyLogo } from '../../components/ui/CompanyLogo';
import { canSoftDeleteContent, canPermanentDelete, canRestoreContent } from '../../lib/permissions';
import { useAdminAuth } from './AdminLayout';
import { cn, generateSlug, safeDate, safeFormatDate, extractErrorMessage, stripUndefined } from '../../lib/utils';
import { getOpportunityRoutePath, invalidatePublicCache } from '../../lib/publicData';
import { IMAGE_ACCEPT, uploadMediaFile, validateUploadFile } from '../../lib/mediaUpload';
import { isBefore } from 'date-fns';
import { useLocation, NavLink } from 'react-router-dom';
import { useLanguage } from '../../lib/LanguageContext';
import { translateCategory, translateSubCategory, translateJobType, translateStatus } from '../../lib/i18n';

const SUBCATEGORY_OPTIONS: Record<string, string[]> = {
  Jobs: ['Government', 'Private Sector', 'NGO', 'International', 'Remote Jobs', 'General'],
  Scholarships: ['Local', 'International', 'Undergraduate', "Master's", 'PhD'],
  Tenders: ['Government', 'Private Sector', 'NGO'],
  Others: ['Internships', 'Fellowships', 'Grants', 'Training', 'Conferences', 'Workshops']
};

const EMPLOYMENT_TYPE_SUGGESTIONS = [
  'Full-Time',
  'Part-Time',
  'Contract',
  'Internship',
  'Remote',
  'Permanent',
  'Consultancy',
];

const EXPERIENCE_SUGGESTIONS = [
  'Entry Level (0–1 Year)',
  '1–2 Years',
  '2+ Years',
  '3–5 Years',
  '5+ Years',
];

const PAGE_SIZE = 12;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AdminStatusFilter = 'all' | 'active' | 'featured' | 'draft' | 'archived' | 'expired' | 'deleted';
type AdminSortOption = 'created' | 'published' | 'deadline' | 'views' | 'clicks' | 'title';
type ViewMode = 'grid' | 'table';

export function OpportunityManagement() {
  const { userProfile } = useAdminAuth();
  const { t, language, formatDate, formatNumber } = useLanguage();
  const location = useLocation();
  const pathCategory = React.useMemo(() => {
    const path = location.pathname.split('/').pop();
    if (path === 'jobs') return 'Jobs';
    if (path === 'scholarships') return 'Scholarships';
    if (path === 'tenders') return 'Tenders';
    return 'Others';
  }, [location.pathname]) as Opportunity['category'];

  const categoryLabel = translateCategory(language, pathCategory);
  const singularLabel = t(`admin.opps.singular.${pathCategory.toLowerCase()}`);

  const [allOpps, setAllOpps] = React.useState<Opportunity[]>([]);
  const [customSubCats, setCustomSubCats] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [editorMode, setEditorMode] = React.useState<'list' | 'edit'>('list');
  const [viewMode, setViewMode] = React.useState<ViewMode>('grid');
  const [searchTerm, setSearchTerm] = React.useState('');
  const [subCategoryFilter, setSubCategoryFilter] = React.useState<string>('all');
  const [sortBy, setSortBy] = React.useState<AdminSortOption>('created');
  const [relatedOppSearch, setRelatedOppSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<AdminStatusFilter>('all');
  const [currentOpp, setCurrentOpp] = React.useState<Partial<Opportunity>>({});
  const [slugTouched, setSlugTouched] = React.useState(false);

  const [currentPage, setCurrentPage] = React.useState(1);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = React.useState<Opportunity | null>(null);
  const [permDeleteTarget, setPermDeleteTarget] = React.useState<Opportunity | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<FeedbackState | null>(null);
  const [galleryUploading, setGalleryUploading] = React.useState(false);
  const galleryFileRef = React.useRef<HTMLInputElement | null>(null);
  const galleryCamRef = React.useRef<HTMLInputElement | null>(null);

  const allowPermanent = canPermanentDelete(userProfile);
  const allowRestore = canRestoreContent(userProfile);

  const fetchData = React.useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [oppSnap, catSnap] = await Promise.all([
        getDocs(query(collection(db, 'opportunities'), where('category', '==', pathCategory))),
        getDocs(query(collection(db, 'categories'), where('module', '==', pathCategory))),
      ]);
      setAllOpps(
        oppSnap.docs
          .map(d => ({ id: d.id, ...d.data() } as Opportunity))
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
      );
      setCustomSubCats(
        catSnap.docs
          .map(d => d.data())
          .filter(c => c.status !== 'deleted')
          .map(c => c.name as string)
      );
    } catch (e: any) {
      console.error(e);
      const msg = extractErrorMessage(e, t('admin.opps.loadErr', { category: categoryLabel.toLowerCase() }));
      setLoadError(msg);
      setFeedback({ type: 'error', message: msg });
    } finally {
      setLoading(false);
    }
  }, [pathCategory, categoryLabel, t]);

  React.useEffect(() => {
    setEditorMode('list');
    setSelectedIds(new Set());
    setCurrentPage(1);
    setStatusFilter('all');
    setSubCategoryFilter('all');
    setSearchTerm('');
    fetchData();
  }, [fetchData]);

  const activeOpps = React.useMemo(() => allOpps.filter(o => o.status !== 'deleted'), [allOpps]);
  const deletedOpps = React.useMemo(() => allOpps.filter(o => o.status === 'deleted'), [allOpps]);

  const summaryCounts = React.useMemo(() => {
    const now = new Date();
    let active = 0;
    let featured = 0;
    let draft = 0;
    let archived = 0;
    let expired = 0;
    activeOpps.forEach(o => {
      const d = safeDate(o.deadline);
      const isExp = d ? isBefore(d, now) : false;
      if (o.status === 'draft') draft += 1;
      else if (o.status === 'archived') archived += 1;
      else if (o.status === 'expired' || isExp) expired += 1;
      else if (o.status === 'active') {
        active += 1;
        if (o.featured) featured += 1;
      }
    });
    return {
      total: activeOpps.length,
      active,
      featured,
      draft,
      archived,
      expired,
      deleted: deletedOpps.length,
    };
  }, [activeOpps, deletedOpps]);

  const availableSubCategories = React.useMemo(() => {
    const fromRecords = activeOpps.map(o => (o.subCategory || '').trim()).filter(Boolean);
    return Array.from(
      new Set([
        ...(SUBCATEGORY_OPTIONS[pathCategory] || []),
        ...customSubCats,
        ...fromRecords,
      ])
    ).sort((a, b) => a.localeCompare(b));
  }, [activeOpps, customSubCats, pathCategory]);

  const openCreateEditor = () => {
    setFeedback(null);
    setRelatedOppSearch('');
    setSlugTouched(false);
    setCurrentOpp({
      status: 'active',
      category: pathCategory,
      type: 'Full-Time',
      location: 'Kigali, Rwanda',
      publishedAt: new Date().toISOString(),
      deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      summary: '',
      description: '',
      responsibilities: '',
      requirements: '',
      skills: '',
      benefits: '',
      requiredDocuments: '',
      applicationInstructions: '',
      tenderRef: '',
      applyUrl: '',
      applyEmail: '',
      experienceRequired: '',
      educationRequired: '',
      salary: '',
      relatedOpportunityIds: [],
      seoTitle: '',
      seoDescription: '',
      featured: false,
    });
    setEditorMode('edit');
  };

  const openEditEditor = (opp: Opportunity) => {
    setFeedback(null);
    setRelatedOppSearch('');
    setSlugTouched(Boolean(opp.slug));
    setCurrentOpp(opp);
    setEditorMode('edit');
  };

  const openDuplicateEditor = (opp: Opportunity) => {
    setFeedback(null);
    setRelatedOppSearch('');
    setSlugTouched(false);
    const {
      id: _id,
      deletedAt: _da,
      deletedBy: _db,
      deletedByName: _dbn,
      previousStatus: _ps,
      deleteReason: _dr,
      ...rest
    } = opp;
    const copyTitle = `${opp.title} ${t('admin.opps.copySuffix')}`.slice(0, 200);
    setCurrentOpp({
      ...rest,
      title: copyTitle,
      slug: generateSlug(copyTitle),
      status: 'draft',
      views: 0,
      clicks: 0,
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    setEditorMode('edit');
  };

  const resolveUniqueSlug = (baseSlug: string, currentId?: string): string => {
    const cleanBase = generateSlug(baseSlug).slice(0, 190);
    const takenSlugs = new Set(
      allOpps
        .filter(o => o.id !== currentId && o.slug)
        .map(o => o.slug.toLowerCase())
    );
    if (!takenSlugs.has(cleanBase)) return cleanBase;
    let suffix = 2;
    while (takenSlugs.has(`${cleanBase}-${suffix}`)) {
      suffix += 1;
    }
    return `${cleanBase}-${suffix}`.slice(0, 200);
  };

  const handleSave = async (statusOverride?: 'active' | 'draft' | 'archived' | 'expired') => {
    if (saving) return;

    const trimmedTitle = (currentOpp.title || '').trim();
    const trimmedOrg = (currentOpp.organization || '').trim();
    const trimmedEmail = (currentOpp.applyEmail || '').trim();

    if (!trimmedTitle || !trimmedOrg) {
      setFeedback({ type: 'error', message: t('admin.opps.requiredFieldsErr') });
      return;
    }

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setFeedback({ type: 'error', message: t('admin.opps.invalidEmailErr') });
      return;
    }

    setSaving(true);
    try {
      const { id, ...rest } = currentOpp;
      const isEdit = Boolean(id);
      const emptyOpt = isEdit ? null : undefined;
      const deadline = rest.deadline || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const parsedDeadline = safeDate(deadline);
      const isExpired = parsedDeadline ? isBefore(parsedDeadline, new Date()) : false;
      const requestedStatus: 'active' | 'draft' | 'archived' | 'expired' =
        statusOverride ||
        (rest.status === 'draft' || rest.status === 'archived' || rest.status === 'expired'
          ? rest.status
          : 'active');
      const finalStatus = requestedStatus === 'active' && isExpired ? 'expired' : requestedStatus;
      const resolvedAuthorId = rest.authorId || auth.currentUser?.uid || null;

      const galleryCleaned = Array.isArray(rest.galleryImages)
        ? rest.galleryImages
            .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            .slice(0, 8)
            .map(u => u.slice(0, 2000))
        : undefined;

      const relatedCleaned = Array.from(new Set(rest.relatedOpportunityIds || []))
        .filter((rid): rid is string => typeof rid === 'string' && rid.trim().length > 0 && rid !== id)
        .slice(0, 10);

      const cleanRichField = (val?: string, maxLen = 50000) =>
        val && val !== '<p></p>' && val !== '<p><br></p>' ? val.slice(0, maxLen) : emptyOpt;

      const resolvedSlug = resolveUniqueSlug(rest.slug || trimmedTitle, id);

      // Build explicit Firestore-schema-safe payload matching firestore.rules `isValidOpportunity`.
      // On edit (`isEdit`), cleared optional fields are explicitly set to `null` so deletions persist cleanly.
      const data = stripUndefined({
        title: trimmedTitle.slice(0, 200),
        slug: resolvedSlug,
        organization: trimmedOrg.slice(0, 200),
        organizationLogo: (rest.organizationLogo || '').trim().slice(0, 2000) || emptyOpt,
        coverImageUrl: (rest.coverImageUrl || '').trim().slice(0, 2000) || emptyOpt,
        galleryImages: galleryCleaned && galleryCleaned.length > 0 ? galleryCleaned : emptyOpt,
        location: (rest.location || '').trim().slice(0, 200) || emptyOpt,
        deadline: deadline.slice(0, 64),
        publishedAt: (rest.publishedAt || rest.createdAt || new Date().toISOString()).slice(0, 64),
        category: rest.category || pathCategory,
        subCategory: (rest.subCategory || '').trim().slice(0, 100) || emptyOpt,
        type: (rest.type || '').trim().slice(0, 100) || emptyOpt,
        experienceRequired: (rest.experienceRequired || '').trim().slice(0, 200) || emptyOpt,
        educationRequired: (rest.educationRequired || '').trim().slice(0, 300) || emptyOpt,
        salary: (rest.salary || '').trim().slice(0, 100) || emptyOpt,
        summary: (rest.summary || '').trim().slice(0, 1000) || emptyOpt,
        description: (rest.description || '<p></p>').slice(0, 100000),
        responsibilities: cleanRichField(rest.responsibilities),
        qualifications: cleanRichField(rest.qualifications),
        requirements: cleanRichField(rest.requirements),
        skills: cleanRichField(rest.skills),
        benefits: cleanRichField(rest.benefits),
        applicationInstructions: cleanRichField(rest.applicationInstructions),
        applyUrl: (rest.applyUrl || '').trim().slice(0, 2000),
        applyEmail: trimmedEmail.slice(0, 150) || emptyOpt,
        status: finalStatus,
        views: Math.max(0, Math.floor(Number(rest.views) || 0)),
        clicks: Math.max(0, Math.floor(Number(rest.clicks) || 0)),
        createdAt: (rest.createdAt || new Date().toISOString()).slice(0, 64),
        featured: Boolean(rest.featured),
        authorId: resolvedAuthorId || undefined,
        relatedOpportunityIds: relatedCleaned.length > 0 ? relatedCleaned : emptyOpt,
        seoTitle: (rest.seoTitle || '').trim().slice(0, 120) || emptyOpt,
        seoDescription: (rest.seoDescription || '').trim().slice(0, 250) || emptyOpt,
        institution: (rest.institution || '').trim().slice(0, 200) || emptyOpt,
        country: (rest.country || '').trim().slice(0, 100) || emptyOpt,
        scholarshipType: (rest.scholarshipType || '').trim().slice(0, 100) || emptyOpt,
        requiredDocuments: cleanRichField(rest.requiredDocuments, 20000),
        tenderRef: (rest.tenderRef || '').trim().slice(0, 100) || emptyOpt,
        issuingOrg: (rest.issuingOrg || '').trim().slice(0, 200) || emptyOpt,
        submissionInstructions: cleanRichField(rest.submissionInstructions, 20000),
        downloadUrl: (rest.downloadUrl || '').trim().slice(0, 2000) || emptyOpt,
        contactInfo: (rest.contactInfo || '').trim().slice(0, 500) || emptyOpt,
      });

      const logModule = (data.category === 'Others' ? 'opportunities' : data.category.toLowerCase()) as any;

      if (id) {
        await updateDoc(doc(db, 'opportunities', id), data);
        await logActivity(logModule, 'edit', `Edited ${data.category}: ${data.title}`, id);
      } else {
        const docRef = await addDoc(collection(db, 'opportunities'), data);
        await logActivity(logModule, 'create', `Created ${data.category}: ${data.title}`, docRef.id);
      }
      invalidatePublicCache();
      setEditorMode('list');
      setFeedback({
        type: 'success',
        message: t('admin.opps.savedMsg', {
          category: translateCategory(language, data.category),
          title: data.title,
          status: translateStatus(language, finalStatus),
        }),
      });
      fetchData();
    } catch (e: any) {
      console.error(e);
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.opps.saveFailErr')) });
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (opp: Opportunity) => {
    const parsedDeadline = safeDate(opp.deadline);
    const expired = parsedDeadline ? isBefore(parsedDeadline, new Date()) : false;
    const newStatus = opp.status === 'active' ? 'draft' : expired ? 'expired' : 'active';
    try {
      await updateDoc(doc(db, 'opportunities', opp.id), { status: newStatus });
      invalidatePublicCache();
      const logModule = (opp.category === 'Others' ? 'opportunities' : opp.category.toLowerCase()) as any;
      await logActivity(logModule, 'edit', `Changed ${opp.title} status to ${newStatus}`, opp.id);
      setFeedback({
        type: 'success',
        message:
          newStatus === 'draft'
            ? t('admin.opps.unpublishedMsg', { title: opp.title })
            : t('admin.opps.statusUpdatedMsg', { title: opp.title, status: translateStatus(language, newStatus) }),
      });
      fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.opps.statusUpdateFail')) });
    }
  };

  const toggleArchive = async (opp: Opportunity) => {
    const parsedDeadline = safeDate(opp.deadline);
    const expired = parsedDeadline ? isBefore(parsedDeadline, new Date()) : false;
    const newStatus = opp.status === 'archived' ? (expired ? 'expired' : 'active') : 'archived';
    try {
      await updateDoc(doc(db, 'opportunities', opp.id), { status: newStatus });
      invalidatePublicCache();
      const logModule = (opp.category === 'Others' ? 'opportunities' : opp.category.toLowerCase()) as any;
      await logActivity(
        logModule,
        'edit',
        `${newStatus === 'archived' ? 'Archived' : 'Unarchived'} ${opp.title}`,
        opp.id
      );
      setFeedback({
        type: 'success',
        message:
          newStatus === 'archived'
            ? t('admin.opps.archivedMsg', { title: opp.title })
            : t('admin.opps.unarchivedMsg', { title: opp.title, status: translateStatus(language, newStatus) }),
      });
      fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.opps.archiveFail')) });
    }
  };

  const toggleFeatured = async (opp: Opportunity) => {
    const nextFeatured = !opp.featured;
    try {
      await updateDoc(doc(db, 'opportunities', opp.id), { featured: nextFeatured });
      invalidatePublicCache();
      const logModule = (opp.category === 'Others' ? 'opportunities' : opp.category.toLowerCase()) as any;
      await logActivity(
        logModule,
        'edit',
        `${nextFeatured ? 'Featured' : 'Unfeatured'} ${opp.title}`,
        opp.id
      );
      setFeedback({
        type: 'success',
        message: nextFeatured
          ? t('admin.opps.featuredMsg', { title: opp.title })
          : t('admin.opps.unfeaturedMsg', { title: opp.title }),
      });
      fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.opps.featureFail')) });
    }
  };

  const handleConfirmSingleDelete = async (reason?: string, isPermanentDelete?: boolean) => {
    if (!deleteTarget) return;
    const logModule = (deleteTarget.category === 'Others' ? 'opportunities' : deleteTarget.category.toLowerCase()) as any;
    try {
      if (isPermanentDelete) {
        await permanentDeleteRecord('opportunities', deleteTarget.id, deleteTarget.title, logModule, reason);
        setFeedback({
          type: 'success',
          message: t('admin.opps.permDeletedMsg', { title: deleteTarget.title }),
        });
      } else {
        await softDeleteRecord('opportunities', deleteTarget.id, deleteTarget.status, deleteTarget.title, logModule, reason);
        setFeedback({
          type: 'success',
          message: t('admin.opps.movedToTrashMsg', { title: deleteTarget.title }),
          actionLabel: t('admin.opps.viewDeletedAction'),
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
      const msg = extractErrorMessage(e, t('admin.opps.deletePermDenied'));
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }
  };

  const handleRestore = async (opp: Opportunity) => {
    const logModule = (opp.category === 'Others' ? 'opportunities' : opp.category.toLowerCase()) as any;
    try {
      await restoreRecord('opportunities', opp.id, 'draft', opp.previousStatus, opp.title, logModule);
      setFeedback({
        type: 'success',
        message: t('admin.opps.restoredMsg', { title: opp.title, category: translateCategory(language, opp.category) }),
      });
      await fetchData();
    } catch (e: any) {
      setFeedback({ type: 'error', message: extractErrorMessage(e, t('admin.opps.restoreFail')) });
    }
  };

  const handleConfirmPermanentFromDeleted = async (reason?: string) => {
    if (!permDeleteTarget) return;
    const logModule = (permDeleteTarget.category === 'Others' ? 'opportunities' : permDeleteTarget.category.toLowerCase()) as any;
    try {
      await permanentDeleteRecord('opportunities', permDeleteTarget.id, permDeleteTarget.title, logModule, reason);
      setFeedback({ type: 'success', message: t('admin.opps.permDeletedMsg', { title: permDeleteTarget.title }) });
      setPermDeleteTarget(null);
      await fetchData();
    } catch (e: any) {
      const msg = extractErrorMessage(e, t('admin.opps.permDeleteFail'));
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }
  };

  const sourceList = statusFilter === 'deleted' ? deletedOpps : activeOpps;
  const filteredOpps = React.useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = sourceList.filter(o => {
      const matchesSearch =
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.organization.toLowerCase().includes(q) ||
        (o.location || '').toLowerCase().includes(q) ||
        (o.subCategory || '').toLowerCase().includes(q) ||
        (o.type || '').toLowerCase().includes(q) ||
        (o.tenderRef || '').toLowerCase().includes(q) ||
        (o.deletedByName || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (subCategoryFilter !== 'all' && (o.subCategory || '').trim() !== subCategoryFilter) {
        return false;
      }

      if (statusFilter === 'deleted') return true;
      const d = safeDate(o.deadline);
      const expired = d ? isBefore(d, new Date()) : false;
      if (statusFilter === 'featured') return Boolean(o.featured) && o.status === 'active' && !expired;
      if (statusFilter === 'archived') return o.status === 'archived';
      if (statusFilter === 'expired') return (expired && o.status !== 'archived') || o.status === 'expired';
      if (statusFilter === 'active') return o.status === 'active' && !expired;
      if (statusFilter === 'draft') return o.status === 'draft';
      return true;
    });

    const sorted = [...list];
    if (sortBy === 'published') {
      sorted.sort((a, b) => (b.publishedAt || b.createdAt || '').localeCompare(a.publishedAt || a.createdAt || ''));
    } else if (sortBy === 'deadline') {
      sorted.sort((a, b) => {
        const da = safeDate(a.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const dbTime = safeDate(b.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return da - dbTime;
      });
    } else if (sortBy === 'views') {
      sorted.sort((a, b) => (b.views || 0) - (a.views || 0));
    } else if (sortBy === 'clicks') {
      sorted.sort((a, b) => (b.clicks || 0) - (a.clicks || 0));
    } else if (sortBy === 'title') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else {
      sorted.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
    return sorted;
  }, [sourceList, searchTerm, subCategoryFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredOpps.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedOpps = filteredOpps.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleConfirmBulkDelete = async (reason?: string, isPermanentDelete?: boolean) => {
    const selectedItems = filteredOpps.filter(o => selectedIds.has(o.id));
    if (selectedItems.length === 0) return;
    const logModule = (pathCategory === 'Others' ? 'opportunities' : pathCategory.toLowerCase()) as any;

    if (statusFilter === 'deleted' || isPermanentDelete) {
      if (!allowPermanent) {
        const msg = t('admin.opps.onlySuperAdminPerm');
        setFeedback({ type: 'error', message: msg });
        throw new Error(msg);
      }
      const res = await bulkPermanentDeleteRecords(
        'opportunities',
        selectedItems.map(a => ({ id: a.id, title: a.title })),
        logModule,
        reason
      );
      setFeedback({
        type: res.failed > 0 ? (res.succeeded > 0 ? 'warning' : 'error') : 'success',
        message: t('admin.opps.bulkPermDeleted', { count: res.succeeded }),
        details: res.errors,
      });
      if (res.succeeded === 0 && res.failed > 0) {
        throw new Error(res.errors[0] || t('admin.opps.permDeleteFail'));
      }
      setSelectedIds(new Set());
      await fetchData();
      return;
    }

    const authorized = selectedItems.filter(o => canSoftDeleteContent(userProfile, o.category, o.authorId));
    const unauthorizedCount = selectedItems.length - authorized.length;

    if (authorized.length === 0) {
      const msg = t('admin.opps.bulkNoPerm');
      setFeedback({ type: 'error', message: msg });
      throw new Error(msg);
    }

    const res = await bulkSoftDeleteRecords(
      'opportunities',
      authorized.map(a => ({ id: a.id, status: a.status, title: a.title })),
      logModule,
      reason
    );

    const details = [...res.errors];
    if (unauthorizedCount > 0) {
      details.push(t('admin.opps.bulkSkippedNote', { count: unauthorizedCount }));
    }

    setFeedback({
      type: res.failed > 0 || unauthorizedCount > 0 ? (res.succeeded > 0 ? 'warning' : 'error') : 'success',
      message: t('admin.opps.bulkMovedToTrash', { count: res.succeeded }),
      details,
      actionLabel: res.succeeded > 0 ? t('admin.opps.viewDeletedAction') : undefined,
      onAction: res.succeeded > 0 ? () => {
        setStatusFilter('deleted');
        setSelectedIds(new Set());
      } : undefined,
    });
    if (res.succeeded === 0 && res.failed > 0) {
      throw new Error(res.errors[0] || t('admin.opps.bulkTrashFail'));
    }
    setSelectedIds(new Set());
    await fetchData();
  };

  const handleGalleryFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const existing = currentOpp.galleryImages || [];
    const remainingSlots = Math.max(0, 8 - existing.length);
    if (remainingSlots === 0) {
      setFeedback({ type: 'error', message: t('admin.opps.galleryMaxErr') });
      return;
    }

    const toUpload = Array.from(files).slice(0, remainingSlots);
    setGalleryUploading(true);
    const uploadedUrls: string[] = [];
    const errors: string[] = [];

    for (const file of toUpload) {
      const err = validateUploadFile(file, 'image');
      if (err) {
        errors.push(`${file.name}: ${err}`);
        continue;
      }
      try {
        const res = await uploadMediaFile({ file, kind: 'image', registerMedia: true });
        uploadedUrls.push(res.url);
      } catch (e: any) {
        errors.push(`${file.name}: ${e?.message || t('admin.upload.uploadFail')}`);
      }
    }

    if (uploadedUrls.length > 0) {
      setCurrentOpp(prev => ({
        ...prev,
        galleryImages: [...(prev.galleryImages || []), ...uploadedUrls].slice(0, 8),
      }));
    }
    if (errors.length > 0) {
      setFeedback({ type: 'warning', message: t('admin.opps.galleryPartialWarn'), details: errors });
    }
    setGalleryUploading(false);
  };

  if (editorMode === 'edit') {
    const activeCat = currentOpp.category || pathCategory;
    const activeCatLabel = translateCategory(language, activeCat);
    const subOptions = Array.from(
      new Set([...(SUBCATEGORY_OPTIONS[activeCat] || SUBCATEGORY_OPTIONS.Others), ...customSubCats])
    );
    const gallery = currentOpp.galleryImages || [];

    return (
      <div className="space-y-6 sm:space-y-8 animate-in slide-in-from-right duration-500">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4 sm:pb-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setEditorMode('list')}
              className="min-w-[40px] min-h-[40px] p-2 hover:bg-slate-100 rounded-full transition-all flex-shrink-0 cursor-pointer"
              aria-label={t('admin.opps.backToList')}
            >
              <ChevronLeft size={24} />
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-[#102B4E] truncate">
              {currentOpp.id ? t('admin.opps.editHeading', { category: activeCatLabel }) : t('admin.opps.createNew', { category: activeCatLabel })}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2.5 sm:gap-3 w-full sm:w-auto">
            {currentOpp.id && currentOpp.slug && currentOpp.status === 'active' && (
              <a
                href={getOpportunityRoutePath({ category: activeCat, slug: currentOpp.slug })}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 py-2.5 bg-slate-100 hover:bg-slate-200 rounded-xl text-sm font-bold text-[#102B4E] inline-flex items-center justify-center gap-1.5 transition-all"
              >
                <ExternalLink size={16} /> {t('admin.opps.viewLive')}
              </a>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('draft')}
              className="flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-all disabled:opacity-50 cursor-pointer"
            >
              {t('admin.opps.saveDraft')}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                handleSave(
                  currentOpp.status === 'archived'
                    ? 'archived'
                    : currentOpp.status === 'expired'
                      ? 'expired'
                      : 'active'
                )
              }
              className="flex-1 sm:flex-none min-h-[44px] px-4 sm:px-6 py-2.5 bg-[#083D91] hover:bg-[#07366D] text-white rounded-xl text-sm font-bold transition-all shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
              <span>
                {saving
                  ? t('common.saving')
                  : currentOpp.status === 'archived'
                    ? t('admin.opps.saveArchived')
                    : currentOpp.id
                      ? t('admin.opps.updateListing')
                      : t('admin.opps.publishListing')}
              </span>
            </button>
          </div>
        </div>

        <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">
          <div className="lg:col-span-8 min-w-0 space-y-6 sm:space-y-8">
            <div className="bg-white p-5 sm:p-8 rounded-3xl border border-slate-100 shadow-sm space-y-6">
              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  {t('admin.opps.titleLabel')} <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  maxLength={200}
                  className="w-full text-xl sm:text-2xl md:text-3xl font-bold text-[#222c9c] border-b border-slate-200 focus:border-[#083D91] focus:outline-none focus:ring-0 placeholder:text-slate-300 px-0 pb-2"
                  placeholder={t('admin.opps.titlePlaceholder')}
                  value={currentOpp.title || ''}
                  onChange={e => {
                    const title = e.target.value;
                    setCurrentOpp(prev => ({
                      ...prev,
                      title,
                      slug: slugTouched ? prev.slug : generateSlug(title),
                    }));
                  }}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.summaryLabel')}</label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm resize-y"
                  placeholder={t('admin.opps.summaryPlaceholder')}
                  value={currentOpp.summary || ''}
                  onChange={e => setCurrentOpp({ ...currentOpp, summary: e.target.value })}
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.descLabel')}</label>
                <RichTextEditor value={currentOpp.description || ''} onChange={val => setCurrentOpp({ ...currentOpp, description: val })} placeholder={t('admin.opps.descPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.respLabel')}</label>
                <RichTextEditor value={currentOpp.responsibilities || ''} onChange={val => setCurrentOpp({ ...currentOpp, responsibilities: val })} placeholder={t('admin.opps.respPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.reqLabel')}</label>
                <RichTextEditor value={currentOpp.requirements || ''} onChange={val => setCurrentOpp({ ...currentOpp, requirements: val })} placeholder={t('admin.opps.reqPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.skillsLabel')}</label>
                <RichTextEditor value={currentOpp.skills || ''} onChange={val => setCurrentOpp({ ...currentOpp, skills: val })} placeholder={t('admin.opps.skillsPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.benefitsLabel')}</label>
                <RichTextEditor value={currentOpp.benefits || ''} onChange={val => setCurrentOpp({ ...currentOpp, benefits: val })} placeholder={t('admin.opps.benefitsPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.docsLabel')}</label>
                <RichTextEditor value={currentOpp.requiredDocuments || ''} onChange={val => setCurrentOpp({ ...currentOpp, requiredDocuments: val })} placeholder={t('admin.opps.docsPlaceholder')} />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.howApplyLabel')}</label>
                <RichTextEditor value={currentOpp.applicationInstructions || ''} onChange={val => setCurrentOpp({ ...currentOpp, applicationInstructions: val })} placeholder={t('admin.opps.howApplyPlaceholder')} />
              </div>
            </div>
          </div>

          <div className="lg:col-span-4 min-w-0 space-y-6">
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold flex items-center gap-2 text-[#102B4E]">
                  <Building2 size={18} className="text-teal-500" /> {t('admin.opps.companyLogoHeading')}
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  PNG · JPG · WebP
                </span>
              </div>
              <ImageUploadField
                label={t('admin.opps.uploadLogoLabel')}
                kind="logo"
                aspectHint="logo"
                value={currentOpp.organizationLogo || ''}
                onChange={(url) => setCurrentOpp(prev => ({ ...prev, organizationLogo: url }))}
                helperText={t('admin.opps.logoHelper')}
              />
            </div>

            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
              <h3 className="font-bold flex items-center gap-2"><Globe size={18} className="text-teal-500" /> {t('admin.opps.basicInfoHeading')}</h3>
              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.categoryLabel')}</label>
                  <select
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={activeCat}
                    onChange={e => setCurrentOpp({ ...currentOpp, category: e.target.value as Opportunity['category'] })}
                  >
                    <option value="Jobs">{translateCategory(language, 'Jobs')}</option>
                    <option value="Scholarships">{translateCategory(language, 'Scholarships')}</option>
                    <option value="Tenders">{translateCategory(language, 'Tenders')}</option>
                    <option value="Others">{translateCategory(language, 'Others')}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.subCategoryLabel')}</label>
                  <select
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={currentOpp.subCategory || ''}
                    onChange={e => setCurrentOpp({ ...currentOpp, subCategory: e.target.value })}
                  >
                    <option value="">{t('admin.opps.selectSubCategory')}</option>
                    {subOptions.map(opt => (
                      <option key={opt} value={opt}>{translateSubCategory(language, opt)}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.statusLabel')}</label>
                  <select
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={
                      currentOpp.status === 'draft' ||
                      currentOpp.status === 'archived' ||
                      currentOpp.status === 'expired'
                        ? currentOpp.status
                        : 'active'
                    }
                    onChange={e => setCurrentOpp({ ...currentOpp, status: e.target.value as Opportunity['status'] })}
                  >
                    <option value="active">{t('admin.opps.statusActiveOpt')}</option>
                    <option value="draft">{t('admin.opps.statusDraftOpt')}</option>
                    <option value="archived">{t('admin.opps.statusArchivedOpt')}</option>
                    <option value="expired">{t('admin.opps.statusExpiredOpt')}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    {t('admin.opps.orgLabel')} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      maxLength={200}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                      placeholder={t('admin.opps.orgPlaceholder')}
                      value={currentOpp.organization || ''}
                      onChange={e => setCurrentOpp({ ...currentOpp, organization: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.locationLabel')}</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      maxLength={200}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                      placeholder={t('admin.opps.locationPlaceholder')}
                      value={currentOpp.location || ''}
                      onChange={e => setCurrentOpp({ ...currentOpp, location: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.typeLabel')}</label>
                  <input
                    list="employment-type-presets"
                    maxLength={100}
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    placeholder={t('admin.opps.typePlaceholder')}
                    value={currentOpp.type || ''}
                    onChange={e => setCurrentOpp({ ...currentOpp, type: e.target.value })}
                  />
                  <datalist id="employment-type-presets">
                    {EMPLOYMENT_TYPE_SUGGESTIONS.map(preset => (
                      <option key={preset} value={preset} />
                    ))}
                  </datalist>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.refLabel')}</label>
                  <input
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm font-mono"
                    placeholder={t('admin.opps.refPlaceholder')}
                    maxLength={100}
                    value={currentOpp.tenderRef || ''}
                    onChange={e => setCurrentOpp({ ...currentOpp, tenderRef: e.target.value })}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.expLabel')}</label>
                  <div className="relative">
                    <Award className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      list="experience-level-presets"
                      maxLength={200}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                      placeholder={t('admin.opps.expPlaceholder')}
                      value={currentOpp.experienceRequired || ''}
                      onChange={e => setCurrentOpp({ ...currentOpp, experienceRequired: e.target.value })}
                    />
                    <datalist id="experience-level-presets">
                      {EXPERIENCE_SUGGESTIONS.map(preset => (
                        <option key={preset} value={preset} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.eduLabel')}</label>
                  <div className="relative">
                    <GraduationCap className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      maxLength={300}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                      placeholder={t('admin.opps.eduPlaceholder')}
                      value={currentOpp.educationRequired || ''}
                      onChange={e => setCurrentOpp({ ...currentOpp, educationRequired: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.salaryLabel')}</label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                    <input
                      maxLength={100}
                      className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                      placeholder={t('admin.opps.salaryPlaceholder')}
                      value={currentOpp.salary || ''}
                      onChange={e => setCurrentOpp({ ...currentOpp, salary: e.target.value })}
                    />
                  </div>
                </div>

                {activeCat === 'Scholarships' && (
                  <div className="pt-2 border-t border-slate-100 space-y-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.countryLabel')}</label>
                      <input
                        maxLength={100}
                        className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                        placeholder={t('admin.opps.countryPlaceholder')}
                        value={currentOpp.country || ''}
                        onChange={e => setCurrentOpp({ ...currentOpp, country: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.institutionLabel')}</label>
                      <input
                        maxLength={200}
                        className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                        placeholder={t('admin.opps.institutionPlaceholder')}
                        value={currentOpp.institution || ''}
                        onChange={e => setCurrentOpp({ ...currentOpp, institution: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.pubDateLabel')}</label>
                  <input
                    type="datetime-local"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={safeFormatDate(currentOpp.publishedAt || currentOpp.createdAt, "yyyy-MM-dd'T'HH:mm", '')}
                    onChange={e => {
                      if (e.target.value) {
                        setCurrentOpp({ ...currentOpp, publishedAt: new Date(e.target.value).toISOString() });
                      }
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.deadlineLabel')}</label>
                  <input
                    type="date"
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={safeFormatDate(currentOpp.deadline, 'yyyy-MM-dd', '')}
                    onChange={e => {
                      if (e.target.value) {
                        setCurrentOpp({ ...currentOpp, deadline: new Date(e.target.value).toISOString() });
                      }
                    }}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.slugLabel')}</label>
                  <input
                    type="text"
                    maxLength={200}
                    className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm font-mono"
                    value={currentOpp.slug || ''}
                    onChange={e => {
                      setSlugTouched(true);
                      setCurrentOpp({ ...currentOpp, slug: generateSlug(e.target.value) });
                    }}
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <div>
                    <span className="text-sm font-medium text-slate-700 block">{t('admin.opps.featuredLabel')}</span>
                    <span className="text-[11px] text-slate-400">{t('admin.opps.featuredHint')}</span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(currentOpp.featured)}
                    onClick={() => setCurrentOpp({ ...currentOpp, featured: !currentOpp.featured })}
                    className={cn(
                      'w-12 h-6 rounded-full transition-all relative cursor-pointer shrink-0',
                      currentOpp.featured ? 'bg-teal-500' : 'bg-slate-200'
                    )}
                  >
                    <div className={cn('absolute top-1 w-4 h-4 bg-white rounded-full transition-all', currentOpp.featured ? 'left-7' : 'left-1')} />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
              <h3 className="font-bold flex items-center gap-2"><ImageIcon size={18} className="text-teal-500" /> {t('admin.opps.coverGalleryHeading')}</h3>

              <ImageUploadField
                label={t('admin.opps.coverLabel')}
                value={currentOpp.coverImageUrl || ''}
                aspectHint="16:9"
                onChange={(url) => setCurrentOpp({ ...currentOpp, coverImageUrl: url })}
                helperText={t('admin.opps.coverHelper')}
              />

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    {t('admin.opps.galleryCount', { count: formatNumber(gallery.length) })}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={galleryUploading || gallery.length >= 8}
                      onClick={() => galleryFileRef.current?.click()}
                      className="min-h-[34px] px-2.5 py-1 bg-[#083D91] text-white rounded-lg text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      <Upload size={12} /> {t('admin.opps.addPhotos')}
                    </button>
                    <button
                      type="button"
                      disabled={galleryUploading || gallery.length >= 8}
                      onClick={() => galleryCamRef.current?.click()}
                      aria-label={t('admin.opps.addPhotos')}
                      className="min-h-[34px] px-2.5 py-1 bg-slate-100 text-[#102B4E] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      <Camera size={12} />
                    </button>
                  </div>
                </div>
                <input
                  ref={galleryFileRef}
                  type="file"
                  multiple
                  accept={IMAGE_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    handleGalleryFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={galleryCamRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    handleGalleryFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                {galleryUploading && (
                  <p className="text-xs font-semibold text-teal-600 inline-flex items-center gap-1.5">
                    <Loader2 size={13} className="animate-spin" />
                    <span>{t('admin.opps.uploadingGallery')}</span>
                  </p>
                )}
                {gallery.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {gallery.map((imgUrl, idx) => (
                      <div key={idx} className="relative aspect-video rounded-xl overflow-hidden bg-slate-100 border border-slate-200 group">
                        <img src={imgUrl} alt={t('admin.opps.galleryAlt', { num: idx + 1 })} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                        <div className="absolute inset-x-1 bottom-1 flex items-center justify-between gap-1 bg-slate-900/75 rounded-lg px-1.5 py-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const copy = [...gallery];
                                [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                setCurrentOpp({ ...currentOpp, galleryImages: copy });
                              }}
                              className="p-1 text-white disabled:opacity-30 cursor-pointer"
                              title={t('admin.opps.moveLeft')}
                            >
                              <ArrowLeft size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === gallery.length - 1}
                              onClick={() => {
                                const copy = [...gallery];
                                [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                                setCurrentOpp({ ...currentOpp, galleryImages: copy });
                              }}
                              className="p-1 text-white disabled:opacity-30 cursor-pointer"
                              title={t('admin.opps.moveRight')}
                            >
                              <ArrowRight size={12} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setCurrentOpp({
                                ...currentOpp,
                                galleryImages: gallery.filter((_, i) => i !== idx),
                              })
                            }
                            className="p-1 text-red-300 hover:text-red-100 cursor-pointer"
                            title={t('admin.opps.removePhoto')}
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
              <h3 className="font-bold flex items-center gap-2"><LinkIcon size={18} className="text-teal-500" /> {t('admin.opps.linksHeading')}</h3>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.applyUrlLabel')}</label>
                <input
                  maxLength={2000}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm font-mono"
                  value={currentOpp.applyUrl || ''}
                  onChange={e => setCurrentOpp({ ...currentOpp, applyUrl: e.target.value })}
                  placeholder="https://..."
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.applyEmailLabel')}</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                  <input
                    type="email"
                    maxLength={150}
                    className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                    value={currentOpp.applyEmail || ''}
                    onChange={e => setCurrentOpp({ ...currentOpp, applyEmail: e.target.value })}
                    placeholder="careers@organization.rw"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.contactInfoLabel')}</label>
                <input
                  maxLength={500}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-sm"
                  value={currentOpp.contactInfo || ''}
                  onChange={e => setCurrentOpp({ ...currentOpp, contactInfo: e.target.value })}
                  placeholder={t('admin.opps.contactPlaceholder')}
                />
              </div>
              <FileUploadField
                label={t('admin.opps.attachmentLabel')}
                value={currentOpp.downloadUrl || ''}
                onChange={(url) => setCurrentOpp({ ...currentOpp, downloadUrl: url })}
                helperText={t('admin.opps.attachmentHelper')}
              />
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900 text-sm">{t('admin.opps.relatedHeading', { category: categoryLabel })}</h3>
                <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                  {t('admin.opps.selectedCount', { count: formatNumber((currentOpp.relatedOpportunityIds || []).length) })}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t('admin.opps.relatedHint')}
              </p>
              <input
                type="search"
                placeholder={t('admin.opps.searchRelated', { category: categoryLabel.toLowerCase() })}
                value={relatedOppSearch}
                onChange={e => setRelatedOppSearch(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-100 rounded-lg text-xs"
              />
              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {activeOpps
                  .filter(o => o.id !== currentOpp.id && (!relatedOppSearch.trim() || o.title.toLowerCase().includes(relatedOppSearch.trim().toLowerCase()) || o.organization.toLowerCase().includes(relatedOppSearch.trim().toLowerCase())))
                  .slice(0, 30)
                  .map(candidate => {
                    const selectedList = currentOpp.relatedOpportunityIds || [];
                    const isChecked = selectedList.includes(candidate.id);
                    return (
                      <label
                        key={candidate.id}
                        className={cn(
                          'flex items-start gap-2.5 p-2 rounded-lg border text-xs cursor-pointer transition-colors',
                          isChecked ? 'bg-teal-50/70 border-teal-200 text-[#102B4E]' : 'bg-slate-50/60 border-slate-100 text-slate-600 hover:bg-slate-100/70'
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
                            setCurrentOpp({ ...currentOpp, relatedOpportunityIds: next });
                          }}
                          className="mt-0.5 rounded border-slate-300 text-[#083D91]"
                        />
                        <div className="min-w-0">
                          <div className="line-clamp-1 font-medium leading-snug">{candidate.title}</div>
                          <div className="text-[10px] text-slate-400 truncate">{candidate.organization}</div>
                        </div>
                      </label>
                    );
                  })}
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
              <h3 className="font-bold text-slate-900 text-sm">{t('admin.opps.seoHeading')}</h3>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.seoTitleLabel')}</label>
                <input
                  type="text"
                  maxLength={120}
                  placeholder={t('admin.opps.seoTitlePlaceholder')}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-xs"
                  value={currentOpp.seoTitle || ''}
                  onChange={e => setCurrentOpp({ ...currentOpp, seoTitle: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('admin.opps.seoDescLabel')}</label>
                <textarea
                  rows={2}
                  maxLength={250}
                  placeholder={t('admin.opps.seoDescPlaceholder')}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-xl text-xs resize-none"
                  value={currentOpp.seoDescription || ''}
                  onChange={e => setCurrentOpp({ ...currentOpp, seoDescription: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102B4E]">{t('admin.opps.title', { category: categoryLabel })}</h1>
          <p className="text-sm sm:text-base text-slate-500 mt-1">
            {t('admin.opps.subtitle', { category: categoryLabel.toLowerCase() })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <NavLink
            to="/admin/trash"
            className="min-h-[44px] px-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-2"
          >
            <Trash2 size={16} /> {t('admin.opps.trashBtn')}
            {deletedOpps.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-100 text-red-700 tabular-nums">
                {formatNumber(deletedOpps.length)}
              </span>
            )}
          </NavLink>
          <button
            type="button"
            onClick={openCreateEditor}
            className="flex-1 sm:flex-none min-h-[44px] bg-[#083D91] hover:bg-[#07366D] text-white px-5 sm:px-6 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-blue-900/20 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus size={20} /> {t('admin.opps.addListing', { singular: singularLabel })}
          </button>
        </div>
      </div>

      {/* Compact Real-Count Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            { key: 'all', label: t('admin.opps.statAll'), count: summaryCounts.total, accent: 'text-[#102B4E]' },
            { key: 'active', label: t('admin.opps.statActive'), count: summaryCounts.active, accent: 'text-emerald-700' },
            { key: 'featured', label: t('admin.opps.statFeatured'), count: summaryCounts.featured, accent: 'text-[#083D91]' },
            { key: 'draft', label: t('admin.opps.statDrafts'), count: summaryCounts.draft, accent: 'text-slate-600' },
            { key: 'archived', label: t('admin.opps.statArchived'), count: summaryCounts.archived, accent: 'text-indigo-700' },
            { key: 'expired', label: t('admin.opps.statExpired'), count: summaryCounts.expired, accent: 'text-amber-700' },
          ] as const
        ).map(stat => (
          <button
            key={stat.key}
            type="button"
            onClick={() => {
              setStatusFilter(stat.key);
              setCurrentPage(1);
              setSelectedIds(new Set());
            }}
            className={cn(
              'bg-white rounded-2xl border p-3.5 text-left transition-all cursor-pointer',
              statusFilter === stat.key
                ? 'border-[#083D91] ring-1 ring-[#083D91]/20'
                : 'border-slate-200/80 hover:border-slate-300'
            )}
          >
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">{stat.label}</div>
            <div className={cn('text-2xl font-bold mt-1 tabular-nums', stat.accent)}>{formatNumber(stat.count)}</div>
          </button>
        ))}
      </div>

      <ActionFeedbackBanner feedback={feedback} onDismiss={() => setFeedback(null)} />

      {/* Search, Filter & View Controls */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="search"
              placeholder={t('admin.opps.searchPlaceholder', { category: categoryLabel.toLowerCase() })}
              className="w-full min-h-[42px] pl-10 pr-4 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-sm focus:outline-none focus:border-[#083D91]"
              value={searchTerm}
              onChange={e => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
                setSelectedIds(new Set());
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label={t('admin.opps.allSubcats')}
              value={subCategoryFilter}
              onChange={e => {
                setSubCategoryFilter(e.target.value);
                setCurrentPage(1);
                setSelectedIds(new Set());
              }}
              className="min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs font-bold text-[#102B4E] focus:outline-none focus:border-[#083D91] cursor-pointer"
            >
              <option value="all">{t('admin.opps.allSubcats')}</option>
              {availableSubCategories.map(sc => (
                <option key={sc} value={sc}>{translateSubCategory(language, sc)}</option>
              ))}
            </select>

            <select
              aria-label={t('common.sort')}
              value={sortBy}
              onChange={e => {
                setSortBy(e.target.value as AdminSortOption);
                setCurrentPage(1);
              }}
              className="min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-200/80 rounded-xl text-xs font-bold text-[#102B4E] focus:outline-none focus:border-[#083D91] cursor-pointer"
            >
              <option value="created">{t('admin.opps.sortCreated')}</option>
              <option value="published">{t('admin.opps.sortPublished')}</option>
              <option value="deadline">{t('admin.opps.sortDeadline')}</option>
              <option value="views">{t('admin.opps.sortViews')}</option>
              <option value="clicks">{t('admin.opps.sortClicks')}</option>
              <option value="title">{t('admin.opps.sortTitle')}</option>
            </select>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={t('admin.opps.gridView')}
                title={t('admin.opps.gridView')}
                className={cn(
                  'min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-bold cursor-pointer transition-colors',
                  viewMode === 'grid' ? 'bg-white text-[#083D91] shadow-xs' : 'text-slate-500 hover:text-slate-700'
                )}
              >
                <LayoutGrid size={15} />
                <span className="hidden sm:inline">{t('admin.opps.gridShort')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label={t('admin.opps.tableView')}
                title={t('admin.opps.tableView')}
                className={cn(
                  'min-h-[34px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-bold cursor-pointer transition-colors',
                  viewMode === 'table' ? 'bg-white text-[#083D91] shadow-xs' : 'text-slate-500 hover:text-slate-700'
                )}
              >
                <List size={15} />
                <span className="hidden sm:inline">{t('admin.opps.tableShort')}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
          {(['all', 'active', 'featured', 'draft', 'archived', 'expired', 'deleted'] as const).map(s => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setStatusFilter(s);
                setCurrentPage(1);
                setSelectedIds(new Set());
              }}
              className={cn(
                'px-3.5 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer tabular-nums',
                statusFilter === s
                  ? (s === 'deleted' ? 'bg-red-600 text-white' : 'bg-[#083D91] text-white')
                  : (s === 'deleted' ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-slate-50 text-slate-600 hover:bg-slate-100')
              )}
            >
              {s === 'all'
                ? t('common.all')
                : s === 'featured'
                  ? t('admin.opps.statFeatured')
                  : s === 'deleted'
                    ? t('admin.opps.statDeleted', { count: formatNumber(deletedOpps.length) })
                    : translateStatus(language, s)}
            </button>
          ))}
        </div>
      </div>

      <BulkActionBar
        selectedCount={selectedIds.size}
        pageCount={paginatedOpps.length}
        totalFilteredCount={filteredOpps.length}
        allFilteredSelected={selectedIds.size === filteredOpps.length && filteredOpps.length > 0}
        onSelectPage={(checked) => {
          const next = new Set(selectedIds);
          paginatedOpps.forEach(o => (checked ? next.add(o.id) : next.delete(o.id)));
          setSelectedIds(next);
        }}
        onSelectAllFiltered={() => setSelectedIds(new Set(filteredOpps.map(o => o.id)))}
        onClearSelection={() => setSelectedIds(new Set())}
        onBulkDelete={() => setBulkDeleteOpen(true)}
        bulkDeleteLabel={statusFilter === 'deleted' ? t('admin.opps.bulkPermLabel') : t('admin.opps.bulkDeleteLabel')}
        canDelete={statusFilter === 'deleted' ? allowPermanent : true}
      />

      {/* Load Error State */}
      {!loading && loadError && (
        <div role="alert" className="bg-white rounded-3xl border border-red-200 p-8 text-center space-y-3">
          <AlertCircle size={28} className="text-red-500 mx-auto" />
          <p className="text-sm font-semibold text-red-800">{loadError}</p>
          <button
            type="button"
            onClick={fetchData}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#083D91] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} /> {t('admin.opps.retryLoading')}
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map(n => (
            <div key={n} className="bg-white rounded-3xl border border-slate-200/80 p-6 space-y-4 animate-pulse">
              <div className="h-4 w-24 bg-slate-100 rounded" />
              <div className="h-6 w-4/5 bg-slate-200 rounded" />
              <div className="h-4 w-1/2 bg-slate-100 rounded" />
              <div className="h-8 w-full bg-slate-50 rounded-xl" />
            </div>
          ))}
        </div>
      )}

      {/* GRID VIEW */}
      {!loading && !loadError && viewMode === 'grid' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {paginatedOpps.map(opp => {
            const isDeleted = opp.status === 'deleted';
            const parsedDeadline = safeDate(opp.deadline);
            const expired = parsedDeadline ? isBefore(parsedDeadline, new Date()) : false;
            const allowDelete = canSoftDeleteContent(userProfile, opp.category, opp.authorId);
            const liveUrl = getOpportunityRoutePath(opp);

            return (
              <div
                key={opp.id}
                className={cn(
                  'bg-white rounded-3xl border shadow-sm overflow-hidden group flex flex-col justify-between min-w-0',
                  isDeleted ? 'border-red-200 bg-red-50/15' : opp.featured ? 'border-[#083D91]/30' : 'border-slate-200/80'
                )}
              >
                <div className="p-4 sm:p-6">
                  <div className="flex justify-between items-start mb-4 gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(opp.id)}
                        onChange={() => {
                          const next = new Set(selectedIds);
                          if (next.has(opp.id)) next.delete(opp.id);
                          else next.add(opp.id);
                          setSelectedIds(next);
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-[#083D91] flex-shrink-0"
                      />
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg uppercase tracking-wider truncate">
                        {opp.subCategory ? translateSubCategory(language, opp.subCategory) : translateCategory(language, opp.category)}
                      </span>
                      {opp.featured && !isDeleted && (
                        <span className="px-2 py-0.5 bg-[#F0F6FF] text-[#083D91] text-[10px] font-bold rounded-md inline-flex items-center gap-1">
                          <Star size={10} className="fill-[#083D91]" /> {t('admin.opps.statFeatured')}
                        </span>
                      )}
                    </div>

                    {!isDeleted && (
                      <div className="flex items-center gap-0.5 flex-shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleFeatured(opp)}
                          className={cn(
                            'min-w-[34px] min-h-[34px] p-1.5 flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer transition-colors',
                            opp.featured ? 'text-amber-500' : 'text-slate-300 hover:text-amber-500'
                          )}
                          title={opp.featured ? t('admin.opps.titleUnfeature') : t('admin.opps.titleMarkFeatured')}
                        >
                          <Star size={15} className={opp.featured ? 'fill-amber-400' : ''} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStatus(opp)}
                          className="min-w-[34px] min-h-[34px] p-1.5 text-slate-400 hover:text-[#083D91] flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer"
                          title={opp.status === 'active' ? t('admin.opps.titleUnpublish') : t('admin.opps.titlePublish')}
                        >
                          {opp.status === 'active' ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleArchive(opp)}
                          className={cn(
                            'min-w-[34px] min-h-[34px] p-1.5 flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer',
                            opp.status === 'archived' ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-600'
                          )}
                          title={opp.status === 'archived' ? t('admin.opps.titleUnarchive') : t('admin.opps.titleArchive')}
                        >
                          {opp.status === 'archived' ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDuplicateEditor(opp)}
                          className="min-w-[34px] min-h-[34px] p-1.5 text-slate-400 hover:text-[#083D91] flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer"
                          title={t('admin.opps.titleDuplicate')}
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEditor(opp)}
                          className="min-w-[34px] min-h-[34px] p-1.5 text-slate-400 hover:text-teal-600 flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer"
                          title={t('admin.opps.titleEdit')}
                        >
                          <Edit size={15} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-start gap-3 mb-3">
                    <CompanyLogo
                      src={opp.organizationLogo}
                      organization={opp.organization}
                      category={opp.category}
                      size="sm"
                    />
                    <h3 className="font-bold text-[#222c9c] text-base sm:text-lg line-clamp-2 min-h-[3rem] leading-snug">
                      {opp.title}
                    </h3>
                  </div>

                  <div className="space-y-1.5 mb-3 text-xs text-slate-500">
                    <div className="flex items-center gap-2 min-w-0">
                      <Building2 size={14} className="text-slate-400 flex-shrink-0" />
                      <span className="truncate font-semibold text-slate-600">{opp.organization}</span>
                    </div>
                    {opp.location && (
                      <div className="flex items-center gap-2 min-w-0">
                        <MapPin size={14} className="text-slate-400 flex-shrink-0" />
                        <span className="truncate">{opp.location}{opp.type ? ` · ${translateJobType(language, opp.type)}` : ''}</span>
                      </div>
                    )}
                    {isDeleted ? (
                      <div className="text-xs text-red-600 font-medium space-y-1 pt-1">
                        <p>{t('admin.opps.deletedBy', { date: formatDate(opp.deletedAt, 'datetime') })}{opp.deletedByName ? ` ${t('admin.news.deletedBy', { name: opp.deletedByName })}` : ''}</p>
                        {opp.deleteReason && <p className="italic text-slate-500">{t('admin.opps.reasonPrefix', { reason: opp.deleteReason })}</p>}
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 font-bold tabular-nums">
                        <Clock size={14} className="text-amber-500 flex-shrink-0" />
                        <span>{t('admin.opps.deadlineShort', { date: formatDate(opp.deadline, 'medium') })}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="px-4 sm:px-6 py-3.5 bg-slate-50/80 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-slate-500 uppercase">
                  {isDeleted ? (
                    <>
                      <span className="px-2 py-0.5 rounded bg-red-100 text-red-700">{translateStatus(language, 'deleted')}</span>
                      <div className="flex flex-wrap items-center gap-1.5 normal-case">
                        {allowRestore && (
                          <button
                            type="button"
                            onClick={() => handleRestore(opp)}
                            className="min-h-[36px] px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <RotateCcw size={13} /> {t('admin.opps.restore')}
                          </button>
                        )}
                        {allowPermanent && (
                          <button
                            type="button"
                            onClick={() => setPermDeleteTarget(opp)}
                            className="min-h-[36px] px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <Trash2 size={13} /> {t('admin.opps.deleteForever')}
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center gap-2 tabular-nums">
                        <span>{t('admin.opps.viewsShort', { count: formatNumber(opp.views || 0) })}</span>
                        <span>·</span>
                        <span>{t('admin.opps.clicksShort', { count: formatNumber(opp.clicks || 0) })}</span>
                        {expired && (
                          <span className="flex items-center gap-1 text-red-600 bg-red-50 px-2 py-0.5 rounded">
                            <AlertCircle size={10} /> {translateStatus(language, 'expired')}
                          </span>
                        )}
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded',
                            opp.status === 'active'
                              ? 'text-emerald-700 bg-emerald-50'
                              : opp.status === 'archived'
                                ? 'text-indigo-700 bg-indigo-50'
                                : 'bg-slate-200/70 text-slate-600'
                          )}
                        >
                          {translateStatus(language, opp.status)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 normal-case">
                        {opp.status === 'active' && (
                          <a
                            href={liveUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] px-2.5 py-1 bg-white border border-slate-200 hover:border-[#083D91] text-[#083D91] rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all"
                          >
                            <ExternalLink size={12} /> {t('common.view')}
                          </a>
                        )}
                        {allowDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(opp)}
                            className="min-h-[34px] px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <Trash2 size={12} /> {t('common.delete')}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TABLE VIEW */}
      {!loading && !loadError && viewMode === 'table' && filteredOpps.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 pl-5 pr-3 w-10">
                    <span className="sr-only">{t('admin.opps.selectRow')}</span>
                  </th>
                  <th className="py-3.5 px-3">{t('admin.opps.tableColListing')}</th>
                  <th className="py-3.5 px-3">{t('admin.opps.tableColCategory')}</th>
                  <th className="py-3.5 px-3">{t('admin.opps.tableColDeadline')}</th>
                  <th className="py-3.5 px-3">{t('admin.opps.tableColStatus')}</th>
                  <th className="py-3.5 px-3 text-right">{t('admin.opps.tableColMetrics')}</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {paginatedOpps.map(opp => {
                  const isDeleted = opp.status === 'deleted';
                  const parsedDeadline = safeDate(opp.deadline);
                  const expired = parsedDeadline ? isBefore(parsedDeadline, new Date()) : false;
                  const allowDelete = canSoftDeleteContent(userProfile, opp.category, opp.authorId);

                  return (
                    <tr key={opp.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 pl-5 pr-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(opp.id)}
                          onChange={() => {
                            const next = new Set(selectedIds);
                            if (next.has(opp.id)) next.delete(opp.id);
                            else next.add(opp.id);
                            setSelectedIds(next);
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#083D91]"
                        />
                      </td>
                      <td className="py-3.5 px-3 max-w-[320px]">
                        <div className="flex items-center gap-3">
                          <CompanyLogo
                            src={opp.organizationLogo}
                            organization={opp.organization}
                            category={opp.category}
                            size="xs"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {opp.featured && !isDeleted && (
                                <Star size={14} className="fill-amber-400 text-amber-500 shrink-0" />
                              )}
                              <span className="font-bold text-[#222c9c] truncate">{opp.title}</span>
                            </div>
                            <div className="text-xs text-slate-500 truncate mt-0.5">
                              {opp.organization}{opp.location ? ` · ${opp.location}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600">
                        <div className="font-semibold text-[#102B4E]">
                          {opp.subCategory ? translateSubCategory(language, opp.subCategory) : translateCategory(language, opp.category)}
                        </div>
                        {opp.type && <div className="text-slate-400">{translateJobType(language, opp.type)}</div>}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium tabular-nums whitespace-nowrap">
                        <span className={expired ? 'text-red-600 font-bold' : 'text-slate-700'}>
                          {formatDate(opp.deadline, 'medium')}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        <span
                          className={cn(
                            'inline-flex px-2 py-0.5 rounded font-bold uppercase text-[10px]',
                            isDeleted
                              ? 'bg-red-100 text-red-700'
                              : opp.status === 'active' && !expired
                                ? 'bg-emerald-50 text-emerald-700'
                                : opp.status === 'archived'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : expired
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {isDeleted
                            ? translateStatus(language, 'deleted')
                            : expired && opp.status === 'active'
                              ? translateStatus(language, 'expired')
                              : translateStatus(language, opp.status)}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right text-xs font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                        {formatNumber(opp.views || 0)} / {formatNumber(opp.clicks || 0)}
                      </td>
                      <td className="py-3.5 pl-3 pr-5">
                        <div className="flex items-center justify-end gap-1">
                          {isDeleted ? (
                            <>
                              {allowRestore && (
                                <button
                                  type="button"
                                  onClick={() => handleRestore(opp)}
                                  className="px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw size={13} /> {t('admin.opps.restore')}
                                </button>
                              )}
                              {allowPermanent && (
                                <button
                                  type="button"
                                  onClick={() => setPermDeleteTarget(opp)}
                                  className="px-2.5 py-1.5 bg-red-50 text-red-600 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 size={13} /> {t('admin.opps.deleteForever')}
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => toggleFeatured(opp)}
                                title={opp.featured ? t('admin.opps.unfeatureShort') : t('admin.opps.featureShort')}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-amber-500 cursor-pointer"
                              >
                                <Star size={15} className={opp.featured ? 'fill-amber-400 text-amber-500' : ''} />
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleStatus(opp)}
                                title={opp.status === 'active' ? t('admin.opps.unpublishShort') : t('admin.opps.publishShort')}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-[#083D91] cursor-pointer"
                              >
                                {opp.status === 'active' ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleArchive(opp)}
                                title={opp.status === 'archived' ? t('admin.opps.unarchiveShort') : t('admin.opps.archiveShort')}
                                className={cn(
                                  'p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer',
                                  opp.status === 'archived' ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-600'
                                )}
                              >
                                {opp.status === 'archived' ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => openDuplicateEditor(opp)}
                                title={t('admin.opps.duplicateShort')}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-[#083D91] cursor-pointer"
                              >
                                <Copy size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditEditor(opp)}
                                title={t('admin.opps.editShort')}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-teal-600 cursor-pointer"
                              >
                                <Edit size={15} />
                              </button>
                              {allowDelete && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(opp)}
                                  title={t('admin.opps.moveTrashShort')}
                                  className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 size={15} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* EMPTY STATE */}
      {!loading && !loadError && filteredOpps.length === 0 && (
        <div className="bg-white p-12 sm:p-16 rounded-3xl border border-slate-200/80 text-center space-y-3">
          <Briefcase size={32} className="text-slate-300 mx-auto" />
          <p className="text-slate-500 font-medium">
            {statusFilter === 'deleted'
              ? t('admin.opps.emptyDeleted', { category: categoryLabel.toLowerCase() })
              : t('admin.opps.emptyFiltered', { category: categoryLabel.toLowerCase() })}
          </p>
          {statusFilter !== 'deleted' && (
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              {(searchTerm || statusFilter !== 'all' || subCategoryFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('all');
                    setSubCategoryFilter('all');
                    setCurrentPage(1);
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  {t('admin.opps.resetFilters')}
                </button>
              )}
              <button
                type="button"
                onClick={openCreateEditor}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#083D91] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} /> {t('admin.opps.createBtn')}
              </button>
            </div>
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
            <button
              key={p}
              type="button"
              onClick={() => setCurrentPage(p)}
              className={cn(
                'min-w-[40px] min-h-[40px] px-2 rounded-xl text-xs font-bold transition-all tabular-nums cursor-pointer',
                p === safePage ? 'bg-[#083D91] text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              )}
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
        title={t('admin.opps.modalSingleTitle', {
          singular: t(`admin.opps.singular.${(deleteTarget?.category || pathCategory).toLowerCase()}`),
        })}
        itemName={deleteTarget?.title}
        description={t('admin.opps.modalSingleDesc')}
        confirmLabel={t('admin.opps.modalMoveTrash')}
        allowPermanentOption={allowPermanent}
      />

      <DeleteConfirmModal
        isOpen={Boolean(permDeleteTarget)}
        onClose={() => setPermDeleteTarget(null)}
        onConfirm={handleConfirmPermanentFromDeleted}
        title={t('admin.opps.modalPermTitle')}
        itemName={permDeleteTarget?.title}
        description={t('admin.opps.modalPermDesc')}
        confirmLabel={t('admin.opps.deleteForever')}
        isPermanent
        requireTypeDelete
      />

      <DeleteConfirmModal
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={handleConfirmBulkDelete}
        title={
          statusFilter === 'deleted'
            ? t('admin.opps.modalBulkPermTitle', { count: formatNumber(selectedIds.size) })
            : t('admin.opps.modalBulkTrashTitle', { count: formatNumber(selectedIds.size) })
        }
        description={
          statusFilter === 'deleted'
            ? t('admin.opps.modalBulkPermDesc', { count: formatNumber(selectedIds.size) })
            : t('admin.opps.modalBulkTrashDesc', { count: formatNumber(selectedIds.size) })
        }
        confirmLabel={
          statusFilter === 'deleted'
            ? t('admin.opps.deleteForever')
            : t('admin.opps.modalBulkMoveBtn', { count: formatNumber(selectedIds.size) })
        }
        isPermanent={statusFilter === 'deleted'}
        allowPermanentOption={statusFilter !== 'deleted' && allowPermanent}
        requireTypeDelete={statusFilter === 'deleted' || selectedIds.size > 5}
      />
    </div>
  );
}
