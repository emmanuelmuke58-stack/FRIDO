import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { LANGUAGE_OPTIONS, useLanguage } from '../../lib/LanguageContext';
import { cn } from '../../lib/utils';

interface LanguageSwitcherProps {
  variant?: 'topbar' | 'mobile-header' | 'drawer' | 'admin';
  className?: string;
}

export function LanguageSwitcher({ variant = 'topbar', className }: LanguageSwitcherProps) {
  const { language, languageCode, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentOption =
    LANGUAGE_OPTIONS.find((opt) => opt.value === language) || LANGUAGE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;

    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (variant === 'drawer') {
    return (
      <div className={cn('space-y-1.5', className)}>
        <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{t('common.selectLanguage')}</span>
        </div>
        <div
          className="grid grid-cols-2 gap-1.5"
          role="group"
          aria-label={t('common.selectLanguage')}
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = opt.value === language;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setLanguage(opt.value)}
                aria-pressed={active}
                className={cn(
                  'flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-sm border transition-colors text-left',
                  active
                    ? 'bg-[#083D91] text-white border-[#083D91]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                )}
              >
                <span className="truncate">{opt.nativeLabel}</span>
                <span
                  className={cn(
                    'ml-1.5 text-[10px] font-bold uppercase tracking-wider shrink-0',
                    active ? 'text-[#FF9E1B]' : 'text-slate-400'
                  )}
                >
                  {opt.code}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const isTopbar = variant === 'topbar';
  const isMobileHeader = variant === 'mobile-header';
  const isAdmin = variant === 'admin';

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('common.selectLanguage')}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={cn(
          'inline-flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9E1B]',
          isTopbar &&
            'px-2 py-0.5 text-[11px] font-semibold text-white/95 hover:text-white bg-white/10 hover:bg-white/20 rounded-sm border border-white/15',
          isMobileHeader &&
            'h-8 px-2 text-xs font-bold text-[#083D91] bg-slate-100 hover:bg-slate-200 rounded-sm border border-slate-200',
          isAdmin &&
            'h-9 px-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 rounded-sm border border-slate-200 shadow-2xs'
        )}
      >
        <Globe
          className={cn(
            'shrink-0',
            isTopbar ? 'w-3 h-3 text-[#FF9E1B]' : 'w-3.5 h-3.5 text-[#083D91]'
          )}
          aria-hidden="true"
        />
        {isMobileHeader ? (
          <span>{languageCode}</span>
        ) : (
          <span>
            {currentOption.nativeLabel}{' '}
            <span className={cn('font-bold', isTopbar ? 'text-white/75' : 'text-slate-400')}>
              ({currentOption.code})
            </span>
          </span>
        )}
        <ChevronDown
          className={cn('w-3 h-3 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t('common.selectLanguage')}
          className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 shadow-xl rounded-sm py-1 z-[80] text-left"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {t('common.selectLanguage')}
          </div>
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = opt.value === language;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setLanguage(opt.value);
                  setOpen(false);
                }}
                className={cn(
                  'w-full flex items-center justify-between px-3 py-2 text-xs transition-colors',
                  active
                    ? 'bg-blue-50/80 text-[#083D91] font-bold'
                    : 'text-slate-700 hover:bg-slate-50 font-medium'
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="w-6 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    {opt.code}
                  </span>
                  <span>{opt.nativeLabel}</span>
                </span>
                {active && <Check className="w-3.5 h-3.5 text-[#083D91] shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
