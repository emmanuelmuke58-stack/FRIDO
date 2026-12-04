import React from 'react';
import { Building2, Briefcase, GraduationCap, ClipboardList, Star } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { useLanguage } from '@/src/lib/LanguageContext';

export type CompanyLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface CompanyLogoProps {
  src?: string | null;
  organization?: string;
  category?: string;
  size?: CompanyLogoSize;
  preferBuildingPlaceholder?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<CompanyLogoSize, { box: string; icon: number }> = {
  xs: { box: 'w-9 h-9 rounded-lg p-1', icon: 16 },
  sm: { box: 'w-11 h-11 rounded-xl p-1.5', icon: 20 },
  md: { box: 'w-12 h-12 rounded-xl p-1.5', icon: 22 },
  lg: { box: 'w-14 h-14 sm:w-[72px] sm:h-[72px] rounded-xl p-2', icon: 26 },
  xl: { box: 'w-16 h-16 sm:w-20 sm:h-20 rounded-xl p-2', icon: 28 },
};

const CATEGORY_ICON: Record<
  string,
  React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>
> = {
  Jobs: Briefcase,
  Scholarships: GraduationCap,
  Tenders: ClipboardList,
  Others: Star,
};

export function CompanyLogo({
  src,
  organization,
  category,
  size = 'md',
  preferBuildingPlaceholder = true,
  className,
}: CompanyLogoProps) {
  const { t } = useLanguage();
  const cleanSrc = (src || '').trim();
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [cleanSrc]);

  const metrics = SIZE_CLASSES[size];

  if (cleanSrc && !imgError) {
    return (
      <div
        className={cn(
          'border border-slate-200 bg-white flex items-center justify-center shrink-0 overflow-hidden',
          metrics.box,
          className
        )}
      >
        <img
          key={cleanSrc}
          src={cleanSrc}
          alt={
            organization
              ? t('common.companyLogo', { name: organization })
              : t('common.defaultCompanyLogo')
          }
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain block"
        />
      </div>
    );
  }

  const PlaceholderIcon = preferBuildingPlaceholder
    ? Building2
    : (category && CATEGORY_ICON[category]) || Building2;

  const placeholderPalette =
    category === 'Scholarships'
      ? 'bg-teal-50 border-teal-100 text-teal-700'
      : category === 'Tenders'
        ? 'bg-indigo-50 border-indigo-100 text-indigo-700'
        : category === 'Others'
          ? 'bg-slate-50 border-slate-200 text-slate-600'
          : 'bg-[#F0F6FF] border-[#DCE8FA] text-[#083D91]';

  return (
    <div
      role="img"
      aria-label={
        organization
          ? t('common.companyLogo', { name: organization })
          : t('common.defaultCompanyLogo')
      }
      className={cn(
        'border flex items-center justify-center shrink-0 overflow-hidden',
        metrics.box,
        placeholderPalette,
        className
      )}
    >
      <PlaceholderIcon size={metrics.icon} aria-hidden={true} />
    </div>
  );
}
