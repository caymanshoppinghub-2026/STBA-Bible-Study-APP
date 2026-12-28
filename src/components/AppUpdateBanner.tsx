import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { useServiceWorkerUpdate } from "../hooks/useServiceWorkerUpdate";

/**
 * Dismissible live-update modal centered on screen whenever a newer production
 * build is detected by the service worker, allowing users to refresh in-place
 * without being obscured by the top navigation bar.
 * Includes a soft gold shimmer sweep every 25 seconds to gently draw attention.
 */
export const AppUpdateBanner: React.FC = () => {
  const { updateAvailable, isReloading, reloadApp, dismiss } = useServiceWorkerUpdate();
  const [shimmerTick, setShimmerTick] = useState(0);

  useEffect(() => {
    if (!updateAvailable) return;
    // Trigger an initial gentle shimmer right after mount, then every 25 seconds
    const interval = window.setInterval(() => {
      setShimmerTick((t) => t + 1);
    }, 25000);
    return () => window.clearInterval(interval);
  }, [updateAvailable]);

  if (!updateAvailable) return null;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-label="New app update available"
      onClick={dismiss}
      style={{ transform: "translateZ(2000px)", WebkitTransform: "translateZ(2000px)" }}
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-[#020816]/55 backdrop-blur-[2px] pointer-events-auto touch-manipulation"
    >
      <style>{`
        @keyframes stbaUpdateShimmer {
          0% {
            transform: translateX(-140%) skewX(-20deg);
            opacity: 0;
          }
          18% {
            opacity: 1;
          }
          82% {
            opacity: 1;
          }
          100% {
            transform: translateX(240%) skewX(-20deg);
            opacity: 0;
          }
        }
        @keyframes stbaUpdateGlow {
          0%, 100% {
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.7), 0 0 0 0 rgba(201, 151, 58, 0);
          }
          50% {
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.72), 0 0 38px 4px rgba(243, 207, 101, 0.42);
          }
        }
        .stba-update-shimmer-sweep {
          animation: stbaUpdateShimmer 1.6s cubic-bezier(0.22, 1, 0.36, 1) 1 forwards;
        }
        .stba-update-glow-pulse {
          animation: stbaUpdateGlow 1.6s ease-in-out 1;
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className="stba-update-glow-pulse relative w-full max-w-sm rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/60 text-[#F4EFE6] p-5 overflow-hidden shadow-2xl"
      >
        {/* Periodic 25s gold shimmer sweep */}
        <div
          key={`sweep-${shimmerTick}`}
          aria-hidden="true"
          className="stba-update-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[#F3CF65]/30 to-transparent"
        />

        <div className="relative z-10 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#C9973A]/15 border border-[#C9973A]/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#E5B85C]" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-[#F4EFE6] leading-snug">
                New Update Available
              </h3>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Dismiss update notification"
                className="p-2 -mr-2 -mt-2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer touch-manipulation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
              A newer version of Study To Be Approved is live. Reload to apply the latest improvements.
            </p>

            <div className="mt-4 flex items-center gap-2.5">
              <button
                type="button"
                onClick={reloadApp}
                disabled={isReloading}
                className="relative overflow-hidden inline-flex items-center justify-center gap-1.5 px-5 py-2.5 min-h-[40px] rounded-lg bg-[#C9973A] hover:bg-[#d8a542] active:scale-95 disabled:opacity-60 text-[#070B14] font-bold text-xs transition-all cursor-pointer shadow-md touch-manipulation"
              >
                <span
                  key={`btn-sweep-${shimmerTick}`}
                  aria-hidden="true"
                  className="stba-update-shimmer-sweep pointer-events-none absolute inset-y-0 left-0 w-2/3 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                />
                <RefreshCw className={`relative z-10 w-3.5 h-3.5 ${isReloading ? "animate-spin" : ""}`} />
                <span className="relative z-10">{isReloading ? "Reloading..." : "Reload"}</span>
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="px-4 py-2.5 min-h-[40px] rounded-lg text-xs text-slate-300 hover:text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer touch-manipulation"
              >
                Later
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalNode;
  return createPortal(modalNode, document.body);
};
