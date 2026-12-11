import React from "react";
import { Download, PlusSquare, Share, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";

/**
 * Dismissible PWA installation banner supporting Android's native install prompt
 * and a step-by-step Add to Home Screen guide for iOS Safari.
 */
export const PWAInstallBanner: React.FC = () => {
  const {
    showBanner,
    canInstallAndroid,
    isIOSSafari,
    isInstalling,
    promptInstall,
    dismiss,
  } = usePWAInstall();

  if (!showBanner) return null;

  return (
    <div
      role="dialog"
      aria-label="Install Study To Be Approved App"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/40 text-[#F4EFE6] shadow-[0_12px_40px_rgba(0,0,0,0.55)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#C9973A]/15 border border-[#C9973A]/40 flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5 text-[#E5B85C]" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-bold text-[#F4EFE6] leading-snug">
              Install Study To Be Approved
            </h3>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install prompt"
              className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {canInstallAndroid ? (
            <>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Install the app for a full-screen experience and quick home-screen access.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={promptInstall}
                  disabled={isInstalling}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] disabled:opacity-60 text-[#070B14] font-bold text-xs transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isInstalling ? "Installing..." : "Install"}
                </button>
                <button
                  type="button"
                  onClick={dismiss}
                  className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  Not now
                </button>
              </div>
            </>
          ) : isIOSSafari ? (
            <div className="mt-1.5 space-y-2">
              <p className="text-xs text-slate-300 leading-relaxed">
                Add this app to your Home Screen for full-screen study:
              </p>
              <ol className="text-xs text-slate-200 space-y-1.5">
                <li className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/10 text-[11px] font-bold text-[#E5B85C] shrink-0">
                    1
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    Tap <Share className="w-3.5 h-3.5 text-[#E5B85C] inline" /> <strong>Share</strong> in Safari&apos;s toolbar
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/10 text-[11px] font-bold text-[#E5B85C] shrink-0">
                    2
                  </span>
                  <span className="flex items-center gap-1 flex-wrap">
                    Select <PlusSquare className="w-3.5 h-3.5 text-[#E5B85C] inline" /> <strong>Add to Home Screen</strong>
                  </span>
                </li>
              </ol>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
