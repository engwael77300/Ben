import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer' | 'card' | 'banner';
  onAfterInstall?: () => void;
}

export function PWAInstallButton({
  variant = 'drawer',
  onAfterInstall,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  if (isInstalled) {
    return null;
  }

  // Header and banner variants only render automatically when browser triggers beforeinstallprompt
  if ((variant === 'header' || variant === 'banner') && !isInstallable) {
    return null;
  }

  if (variant === 'banner' && bannerDismissed) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted && onAfterInstall) {
        onAfterInstall();
      }
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="mb-4 rounded-2xl bg-gradient-to-l from-teal-700 to-teal-800 text-white p-3 sm:px-4 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-extrabold truncate">
                تثبيت تطبيق بلاستيك بن سعيد على الهاتف
              </div>
              <div className="text-[11px] text-teal-100 truncate">
                يعمل بملء الشاشة ويدعم التشغيل السريع حتى عند انقطاع الإنترنت
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleClick}
              className="min-h-[38px] px-3.5 rounded-xl bg-white text-teal-800 hover:bg-teal-50 text-xs font-extrabold whitespace-nowrap shadow-xs transition-colors"
            >
              تثبيت التطبيق على الهاتف
            </button>
            <button
              type="button"
              onClick={() => setBannerDismissed(true)}
              aria-label="إخفاء"
              className="min-h-[38px] min-w-[34px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="تثبيت التطبيق على الهاتف"
          title="تثبيت التطبيق على الهاتف"
          className="min-h-[40px] px-2.5 md:px-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition-colors shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className="hidden md:inline whitespace-nowrap">تثبيت التطبيق على الهاتف</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={
            variant === 'card'
              ? 'min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-colors'
              : 'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-gradient-to-l from-teal-700 to-teal-600 hover:from-teal-800 hover:to-teal-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 shadow-sm transition-all'
          }
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>تثبيت التطبيق على الهاتف</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-display font-extrabold text-base text-teal-700 dark:text-teal-400">
                <Smartphone className="w-5 h-5" />
                <span>تثبيت التطبيق على الآيفون والآيباد</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  1
                </span>
                <span>
                  افتح القائمة من زر <strong className="inline-flex items-center gap-1 text-slate-900 dark:text-white">المشاركة <Share className="w-3.5 h-3.5" /></strong> في شريط متصفح Safari بالأسفل.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="w-6 h-6 rounded-full bg-teal-100 dark:bg-teal-950 text-teal-700 dark:text-teal-300 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                  2
                </span>
                <span>
                  مرّر للأسفل واختر <strong className="text-slate-900 dark:text-white">«إضافة إلى الصفحة الرئيسية» (Add to Home Screen)</strong> ثم اضغط إضافة.
                </span>
              </li>
            </ol>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-bold"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
