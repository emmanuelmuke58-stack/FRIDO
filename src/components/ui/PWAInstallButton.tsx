import React, { useState } from 'react';
import {
  Download,
  ExternalLink,
  MonitorDown,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { useLanguage } from '@/src/lib/LanguageContext';
import { cn } from '@/src/lib/utils';

interface PWAInstallButtonProps {
  variant?: 'topbar' | 'mobile-header' | 'drawer' | 'footer';
  className?: string;
}

export function PWAInstallButton({ variant = 'topbar', className }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && !isInstallable) {
        return;
      }
      return;
    }
    setShowGuideModal(true);
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <>
      {variant === 'topbar' && (
        <button
          type="button"
          onClick={handleClick}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg bg-[#14B8A6] hover:bg-[#0D9488] text-white px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap',
            className
          )}
        >
          <Download size={13} aria-hidden="true" />
          <span>{t('pwa.installApp')}</span>
        </button>
      )}

      {variant === 'mobile-header' && (
        <button
          type="button"
          onClick={handleClick}
          aria-label={t('pwa.installWebApp')}
          title={t('pwa.installWebApp')}
          className={cn(
            'min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white px-2.5 py-1.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap',
            className
          )}
        >
          <Download size={14} aria-hidden="true" />
          <span className="hidden min-[360px]:inline">{t('pwa.appShort')}</span>
        </button>
      )}

      {variant === 'drawer' && (
        <button
          type="button"
          onClick={handleClick}
          className={cn(
            'w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white px-4 py-2.5 text-sm font-bold transition-colors cursor-pointer',
            className
          )}
        >
          <Smartphone size={16} aria-hidden="true" />
          <span>{t('pwa.installWebApp')}</span>
        </button>
      )}

      {variant === 'footer' && (
        <button
          type="button"
          onClick={handleClick}
          className={cn(
            'min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-white/10 hover:bg-[#14B8A6] border border-white/20 text-white px-4 py-2 text-xs font-bold transition-colors cursor-pointer',
            className
          )}
        >
          <Download size={14} aria-hidden="true" />
          <span>{t('pwa.installWebApp')}</span>
        </button>
      )}

      {showGuideModal && (
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuideModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 text-[#102B4E] shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <img
                  src={`${import.meta.env.BASE_URL}pwa-192x192.png`}
                  alt={t('common.appName')}
                  className="w-11 h-11 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h2 id="pwa-install-guide-title" className="text-base font-bold text-[#083D91]">
                    {t('pwa.guideTitle')}
                  </h2>
                  <p className="text-xs text-slate-500">{t('pwa.guideSubtitle')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label={t('pwa.closeGuide')}
              >
                <X size={18} />
              </button>
            </div>

            {isInIframe ? (
              <div className="space-y-4 mb-5">
                <p className="text-sm text-slate-600 leading-relaxed">{t('pwa.iframeDesc')}</p>
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setShowGuideModal(false)}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#14B8A6] hover:bg-[#0D9488] text-white text-sm font-bold transition-colors px-4 py-2.5"
                >
                  <ExternalLink size={16} aria-hidden="true" />
                  <span>{t('pwa.openStandalone')}</span>
                </a>
              </div>
            ) : isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700 mb-5">
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <Share size={15} className="text-[#083D91] inline shrink-0" aria-hidden="true" />
                    <span>{t('pwa.iosStep1')}</span>
                  </span>
                </li>
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <PlusSquare size={15} className="text-[#14B8A6] inline shrink-0" aria-hidden="true" />
                    <span>{t('pwa.iosStep2')}</span>
                  </span>
                </li>
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>{t('pwa.iosStep3')}</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-700 mb-5">
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span className="flex items-center gap-1.5 flex-wrap">
                    <MonitorDown size={15} className="text-[#083D91] inline shrink-0" aria-hidden="true" />
                    <span>{t('pwa.browserStep1')}</span>
                  </span>
                </li>
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>{t('pwa.browserStep2')}</span>
                </li>
                <li className="flex items-center gap-3 rounded-xl bg-slate-50 p-3 border border-slate-100">
                  <span className="w-6 h-6 rounded-full bg-[#083D91] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>{t('pwa.browserStep3')}</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuideModal(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#083D91] hover:bg-[#07366D] text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {t('pwa.gotIt')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
