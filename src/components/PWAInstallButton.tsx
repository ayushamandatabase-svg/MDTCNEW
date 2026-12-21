import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'card' | 'button' | 'subtle' | 'icon';
}

export function PWAInstallButton({ variant = 'button' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide completely when already running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  // For the header icon variant, only show when the browser exposes the native install prompt
  if (variant === 'icon' && !isInstallable) {
    return null;
  }

  const guideModal = showGuide && (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-guide-title"
      onClick={() => setShowGuide(false)}
    >
      <div
        className="w-full max-w-sm rounded-xl bg-white border border-slate-200 p-6 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/pwa-192x192.png"
              alt="MDT Quotes"
              className="w-10 h-10 rounded-lg border border-slate-200 shrink-0"
            />
            <div>
              <h3 id="install-guide-title" className="text-sm font-semibold text-[#0F1B2D]">
                Install MDT Quotes on Phone
              </h3>
              <p className="text-[11px] text-slate-500">Full-screen app icon, offline ready</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowGuide(false)}
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-[#0F1B2D] hover:bg-slate-100"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIOS ? (
          <ol className="text-xs text-slate-700 space-y-2 list-decimal list-inside leading-relaxed">
            <li>Open this app link in <strong>Safari</strong>.</li>
            <li>Tap the <strong>Share</strong> icon in the bottom bar.</li>
            <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
            <li>Tap <strong>Add</strong> to launch full-screen like an app.</li>
          </ol>
        ) : (
          <ol className="text-xs text-slate-700 space-y-2 list-decimal list-inside leading-relaxed">
            <li>Open the app link in <strong>Google Chrome</strong> on Android (not inside an embedded preview frame).</li>
            <li>Tap the <strong>three dots (⋮)</strong> menu in the top-right corner.</li>
            <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
            <li>Tap <strong>Install</strong> — the MDT Quotes icon appears on your home screen.</li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowGuide(false)}
          className="w-full min-h-[42px] rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942]"
        >
          Got it
        </button>
      </div>
    </div>
  );

  if (variant === 'card') {
    return (
      <>
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="MDT Quotes"
              className="w-12 h-12 rounded-xl border border-slate-200 shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F1B2D]">Install App on Android / iPhone</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {isInstallable
                  ? 'Install MDT Quotes on your device for full-screen launch, app icon, and faster offline access.'
                  : 'Add MDT Quotes to your phone home screen for one-tap full-screen access and offline caching.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {isInstallable ? (
              <Download className="w-4 h-4 text-[#CCA96B]" />
            ) : (
              <Smartphone className="w-4 h-4 text-[#CCA96B]" />
            )}
            {isInstallable ? 'Install App' : isIOS ? 'Install on iPhone' : 'Install on Android'}
          </button>
        </section>
        {guideModal}
      </>
    );
  }

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-[#0F1B2D] hover:bg-slate-100"
        title="Install App"
        aria-label="Install App"
      >
        <Download className="w-4 h-4 text-[#9C7838]" />
      </button>
    );
  }

  if (variant === 'subtle') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          className="mt-3 w-full min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-[#0F1B2D] hover:border-[#B89352] hover:bg-slate-50 transition-colors"
        >
          {isInstallable ? (
            <Download className="w-3.5 h-3.5 text-[#9C7838]" />
          ) : (
            <Smartphone className="w-3.5 h-3.5 text-[#9C7838]" />
          )}
          {isInstallable ? 'Install App on Phone' : isIOS ? 'Add to iPhone Home Screen' : 'Install on Android'}
        </button>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[40px] px-4 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-2 whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 text-[#CCA96B]" />
        {isInstallable ? 'Install App' : 'Install Guide'}
      </button>
      {guideModal}
    </>
  );
}
