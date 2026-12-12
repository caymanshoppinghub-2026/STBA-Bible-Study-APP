import React from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { useServiceWorkerUpdate } from "../hooks/useServiceWorkerUpdate";

/**
 * Dismissible live-update banner that appears whenever a newer production build
 * is detected by the service worker, allowing users to refresh in-place without
 * closing or restarting the app/PWA.
 */
export const AppUpdateBanner: React.FC = () => {
  const { updateAvailable, isReloading, reloadApp, dismiss } = useServiceWorkerUpdate();

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="New app update available"
      className="fixed left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-[70] rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/50 text-[#F4EFE6] shadow-[0_12px_40px_rgba(0,0,0,0.6)] p-4"
      style={{ top: "calc(env(safe-area-inset-top, 0px) + 14px)" }}
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#C9973A]/15 border border-[#C9973A]/45 flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5 text-[#E5B85C]" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-bold text-[#F4EFE6] leading-snug">
              New Update Available
            </h3>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss update notification"
              className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-300 mt-1 leading-relaxed">
            A newer version of Study To Be Approved is live. Reload to apply the latest improvements.
          </p>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={reloadApp}
              disabled={isReloading}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] disabled:opacity-60 text-[#070B14] font-bold text-xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isReloading ? "animate-spin" : ""}`} />
              {isReloading ? "Reloading..." : "Reload"}
            </button>
            <button
              type="button"
              onClick={dismiss}
              className="px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
