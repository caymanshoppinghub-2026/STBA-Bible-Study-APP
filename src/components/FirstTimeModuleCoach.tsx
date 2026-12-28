import React, { useEffect, useState, useCallback } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";

interface CoachStep {
  title: string;
  desc: string;
  /** CSS selector for the exact target button on screen; omit only for edge-gesture steps */
  selector?: string;
  /** Special right-edge swipe indicator (mobileOnly) */
  edgeSwipeRight?: boolean;
  mobileOnly?: boolean;
  desktopOnly?: boolean;
}

interface ModuleGuideConfig {
  key: string;
  label: string;
  steps: CoachStep[];
}

const MODULE_GUIDES: Record<string, ModuleGuideConfig> = {
  "/stba": {
    key: "stba",
    label: "STBA Bible Workspace",
    steps: [
      {
        title: "Switch Bible & Tools View",
        desc: "Tap Bible View or Tools View where the hand is pointing to switch cleanly between Scripture and your study tools.",
        selector: '[aria-label="Interface View Mode Toggle"]',
        mobileOnly: true,
      },
      {
        title: "Bible, Tools & Split View",
        desc: "Use these buttons where the hand is pointing to toggle between full Bible View, Tools View, or side-by-side Split View.",
        selector: '[aria-label="Interface View Mode Toggle"]',
        desktopOnly: true,
      },
      {
        title: "Slide From the Right Edge",
        desc: "Swipe left from the right edge of your phone screen to glide smoothly through CSMS Guide, Elder Stephen, Word Study, Cross-References, and Commentary.",
        edgeSwipeRight: true,
        mobileOnly: true,
      },
      {
        title: "Theme Lighting",
        desc: "Tap this lighting button to toggle between Day and Night study themes anytime.",
        selector: '[title="Toggle theme visual modes"]',
      },
      {
        title: "Quick Notes",
        desc: "Tap the Quick Note button where the hand is pointing to capture reflections and save verses straight to your Notebook.",
        selector: "#floating-quick-note-trigger",
      },
    ],
  },
  "/doctrine": {
    key: "doctrine",
    label: "Doctrine Navigator",
    steps: [
      {
        title: "Explore Doctrine",
        desc: "Tap Explore Doctrine here to open the full interactive constellation of biblical proof texts, SDA exegesis, and guided study steps.",
        selector: "#doctrine-explore-btn",
      },
      {
        title: "Discover Your Doctrine Path",
        desc: "This is your first doctrinal path. Once you complete it, you advance to the next path—and upgrading to Scholar unlocks every advanced track in the full sequence.",
        selector: "#doctrine-path-first-card",
      },
    ],
  },
  "/recall": {
    key: "recall",
    label: "Active Recall Studio",
    steps: [
      {
        title: "Workspace Tools",
        desc: "Tap any workspace tool like Verbatim Recall to test your memory step by step, or scroll across the bar for Scripture Game Pack, 30-Day Track, Visual Memory Grid, and Ask the Scholar.",
        selector: "#tab-recall-recall",
      },
      {
        title: "7-Day Retention Chart",
        desc: "This chart automatically logs your daily retention scores across the week so you can see your scripture mastery grow over time.",
        selector: "#recall-retention-chart-card",
      },
      {
        title: "Stacked Scriptures & Spaced Repetition",
        desc: "Even though this space starts blank for first-time users, every scripture you activate for memorization will appear stacked right here on its spaced-repetition schedule.",
        selector: "#due-items-queue-list",
      },
    ],
  },
  "/teach": {
    key: "teach",
    label: "Teach-It Studio",
    steps: [
      {
        title: "Launch Your 5-Stage Teaching Session",
        desc: "Tap here to begin your guided teaching studio—moving from Exegesis and Cosmic Lens through Doctrine, Practical Application, and Evangelistic Appeal.",
        selector: "#btn-teach-intro-begin, #btn-teach-intro-continue, #timer-breadcrumbs-bar",
      },
    ],
  },
  "/sabbath-school": {
    key: "sabbath-school",
    label: "Sabbath School",
    steps: [
      {
        title: "Weekly Sabbath School Study",
        desc: "Use the daily tabs, weekly video lessons, and clickable Scripture links right here to study each Sabbath-to-Friday reading with EGW notes.",
        selector: "button[aria-label*='Sabbath'], button[title*='Video'], main button",
      },
    ],
  },
  "/notebook": {
    key: "notebook",
    label: "Theological Notebook",
    steps: [
      {
        title: "Create & Organize Study Notes",
        desc: "Tap here to create new study notes, organize them into custom folders, highlight text, and click any scripture tag to inspect it.",
        selector: "main button",
      },
    ],
  },
};

function resolveGuide(pathname: string): ModuleGuideConfig | null {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (MODULE_GUIDES[clean]) return MODULE_GUIDES[clean];
  for (const prefix of Object.keys(MODULE_GUIDES)) {
    if (clean.startsWith(`${prefix}/`)) return MODULE_GUIDES[prefix];
  }
  return null;
}

function getVisibleTargetRect(selector?: string): { el: HTMLElement; rect: DOMRect } | null {
  if (!selector || typeof document === "undefined") return null;
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const el of nodes) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 4 && rect.height > 4 && rect.bottom > 0 && rect.right > 0) {
      return { el, rect };
    }
  }
  return null;
}

export const FirstTimeModuleCoach: React.FC = () => {
  const { pathname } = useLocation();
  const guide = resolveGuide(pathname);
  const [visible, setVisible] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [isMobileScreen, setIsMobileScreen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false
  );
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobileScreen(window.innerWidth < 1024);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const deviceSteps: CoachStep[] = React.useMemo(() => {
    if (!guide) return [];
    return guide.steps.filter((s) => {
      if (s.mobileOnly && !isMobileScreen) return false;
      if (s.desktopOnly && isMobileScreen) return false;
      return true;
    });
  }, [guide, isMobileScreen]);

  useEffect(() => {
    if (!guide || typeof window === "undefined") {
      setVisible(false);
      return;
    }
    try {
      const activeTourStage = localStorage.getItem("stba_onboarding_stage");
      if (activeTourStage && activeTourStage !== "idle") {
        setVisible(false);
        return;
      }
      const seen = localStorage.getItem(`stba_module_coach_seen_v2:${guide.key}`) === "true";
      if (!seen) {
        setStepIdx(0);
        setVisible(true);
      } else {
        setVisible(false);
      }
    } catch {
      setVisible(false);
    }
  }, [guide?.key]);

  const markSeen = useCallback(() => {
    setVisible(false);
    if (!guide) return;
    try {
      localStorage.setItem(`stba_module_coach_seen_v2:${guide.key}`, "true");
    } catch {}
  }, [guide]);

  const advanceStep = useCallback(() => {
    if (stepIdx >= deviceSteps.length - 1) {
      markSeen();
    } else {
      setStepIdx((n) => n + 1);
    }
  }, [stepIdx, deviceSteps.length, markSeen]);

  const cur = deviceSteps[Math.min(stepIdx, Math.max(0, deviceSteps.length - 1))];

  // Measure exact target button coordinates & bind click-on-target advancement
  useEffect(() => {
    if (!visible || !cur) {
      setTargetRect(null);
      return;
    }
    if (cur.edgeSwipeRight) {
      setTargetRect(null);
      return;
    }

    let boundEl: HTMLElement | null = null;
    const onTargetClick = () => {
      window.setTimeout(() => advanceStep(), 120);
    };

    const syncRect = () => {
      const found = getVisibleTargetRect(cur.selector);
      if (found) {
        setTargetRect(found.rect);
        if (boundEl !== found.el) {
          if (boundEl) boundEl.removeEventListener("click", onTargetClick, true);
          boundEl = found.el;
          boundEl.addEventListener("click", onTargetClick, true);
        }
      } else {
        setTargetRect(null);
      }
    };

    // Wait one frame for route DOM to settle, then track on resize/scroll
    const raf = window.requestAnimationFrame(syncRect);
    const timer = window.setTimeout(syncRect, 250);
    window.addEventListener("resize", syncRect);
    window.addEventListener("scroll", syncRect, true);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener("resize", syncRect);
      window.removeEventListener("scroll", syncRect, true);
      if (boundEl) boundEl.removeEventListener("click", onTargetClick, true);
    };
  }, [visible, cur, advanceStep]);

  if (!guide || !visible || !cur) return null;

  const isLast = stepIdx >= deviceSteps.length - 1;

  // Decide whether the detached hand points UP from below the button or DOWN from above it
  const pointerBelowTarget = targetRect ? targetRect.top < window.innerHeight * 0.65 : true;
  const handLeft = targetRect
    ? Math.max(24, Math.min(window.innerWidth - 48, targetRect.left + targetRect.width / 2 - 20))
    : window.innerWidth / 2 - 20;
  const handTop = targetRect
    ? pointerBelowTarget
      ? Math.min(window.innerHeight - 54, targetRect.bottom + 8)
      : Math.max(12, targetRect.top - 52)
    : 120;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[920] pointer-events-none">
        {/* 1. PIXEL-CALIBRATED SPOTLIGHT RING + DETACHED LARGE POINTING HAND AT TARGET BUTTON */}
        {targetRect && !cur.edgeSwipeRight && (
          <>
            <motion.div
              key={`ring-${guide.key}-${stepIdx}`}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: [0.65, 1, 0.65], scale: [1, 1.05, 1] }}
              transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
              style={{
                left: targetRect.left - 5,
                top: targetRect.top - 5,
                width: targetRect.width + 10,
                height: targetRect.height + 10,
              }}
              className="fixed rounded-xl border-2 border-[#F3CF65] shadow-[0_0_24px_rgba(243,207,101,0.75)] pointer-events-none"
            />
            <motion.div
              key={`hand-${guide.key}-${stepIdx}`}
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{
                opacity: 1,
                scale: 1,
                y: pointerBelowTarget ? [0, -8, 0] : [0, 8, 0],
              }}
              transition={{
                opacity: { duration: 0.2 },
                y: { repeat: Infinity, duration: 1.1, ease: "easeInOut" },
              }}
              style={{ left: handLeft, top: handTop }}
              className="fixed text-4xl leading-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] pointer-events-none"
              aria-hidden="true"
            >
              {pointerBelowTarget ? "👆" : "👇"}
            </motion.div>
          </>
        )}

        {/* 2. MOBILE-ONLY RIGHT-EDGE SWIPE DETACHED LARGE HAND */}
        {cur.edgeSwipeRight && isMobileScreen && (
          <motion.div
            key={`edge-hand-${stepIdx}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, x: [0, -28, 0] }}
            transition={{
              opacity: { duration: 0.2 },
              x: { repeat: Infinity, duration: 1.4, ease: "easeInOut" },
            }}
            className="fixed top-1/2 -translate-y-1/2 right-3 text-4xl leading-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] pointer-events-none"
            aria-hidden="true"
          >
            👈
          </motion.div>
        )}

        {/* 3. CLEAN CENTERED EXPLANATION MODAL */}
        <motion.div
          key={`modal-${guide.key}-${stepIdx}`}
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.94 }}
          transition={{ duration: 0.2 }}
          className="pointer-events-auto fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[310px] max-w-[90vw] rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/80 text-[#F4EFE6] p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#C9973A] font-bold">
              {guide.label}
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              {stepIdx + 1} / {deviceSteps.length}
            </span>
          </div>
          <h4 className="text-sm font-bold text-[#F3CF65]">{cur.title}</h4>
          <p className="text-xs text-slate-200 leading-relaxed mt-1.5">{cur.desc}</p>
          <p className="text-[10px] text-slate-400 mt-2">
            {targetRect && !cur.edgeSwipeRight
              ? "Tap the highlighted button or click Got It to continue."
              : "Click Got It to continue."}
          </p>
          <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-white/10">
            <button
              type="button"
              onClick={markSeen}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 rounded-md cursor-pointer"
            >
              Skip Tour
            </button>
            <button
              type="button"
              onClick={advanceStep}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#C9973A] to-[#F3CF65] text-[#0B1221] font-bold text-xs cursor-pointer hover:brightness-110 transition-all"
            >
              {isLast ? "Got It ✓" : "Got It → Next"}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default FirstTimeModuleCoach;
