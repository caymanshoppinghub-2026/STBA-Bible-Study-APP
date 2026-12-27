import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";

interface CoachStep {
  title: string;
  desc: string;
  pointer: string;
  dir: "up" | "right" | "down" | "left";
  posClass: string;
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
        desc: "Tap Bible View, Tools View, or the workspace dropdown above to jump straight between Scripture and your study tools.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[104px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Slide From the Right Edge",
        desc: "Swipe left from the right side of the screen to glide through CSMS Guide, Elder Stephen, Word Study, Cross-References, and Commentary.",
        pointer: "👉",
        dir: "right",
        posClass: "top-1/2 -translate-y-1/2 right-3",
      },
      {
        title: "Theme Lighting",
        desc: "Tap the Day/Night lighting icon in the top bar anytime to switch reading contrast for comfortable study.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[72px] right-3",
      },
      {
        title: "Quick Notes",
        desc: "Tap the floating Quick Note button at the bottom-right to capture insights straight into your study Notebook.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 right-4",
      },
    ],
  },
  "/doctrine": {
    key: "doctrine",
    label: "Doctrine Navigator",
    steps: [
      {
        title: "Choose a Doctrinal Pillar",
        desc: "Browse the 28 Fundamental Beliefs, Sanctuary, Sabbath, and Three Angels' Messages using the selector above.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[96px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Explore Scripture Connections",
        desc: "Tap any doctrinal card or scripture node to inspect proof texts, prophetic links, and Adventist hermeneutics.",
        pointer: "👇",
        dir: "down",
        posClass: "top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2",
      },
      {
        title: "Quick Notes & Deeper Study",
        desc: "Save your doctrinal takeaways via Quick Notes or launch any passage directly into Bible Study Mode.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 right-4",
      },
    ],
  },
  "/recall": {
    key: "recall",
    label: "Active Recall Trainer",
    steps: [
      {
        title: "Select Your Memory Passage",
        desc: "Pick a verse or track passage at the top to begin active scripture retrieval.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[96px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Retrieve Before Peeking",
        desc: "Type or speak the verse from memory to break the fluency illusion and strengthen long-term retention.",
        pointer: "👇",
        dir: "down",
        posClass: "top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2",
      },
      {
        title: "Vault Your Mastered Verses",
        desc: "Once recalled accurately, tap Vault Scripture to lock it into your spaced-repetition Memory Vault.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 left-1/2 -translate-x-1/2",
      },
    ],
  },
  "/teach": {
    key: "teach",
    label: "Teach-It Studio",
    steps: [
      {
        title: "5-Stage Lesson Progression",
        desc: "Move step-by-step from Exegesis and Cosmic Lens through Doctrine, Practical Application, and Evangelistic Appeal.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[96px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Practice & Adapt Your Message",
        desc: "Use the stage controls below to rehearse teaching clearly for Children, New Believers, or Mature Students.",
        pointer: "👇",
        dir: "down",
        posClass: "top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2",
      },
      {
        title: "Save Outlines to Notebook",
        desc: "Capture your finished teaching outlines and illustrations directly into your Notebook anytime.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 right-4",
      },
    ],
  },
  "/sabbath-school": {
    key: "sabbath-school",
    label: "Sabbath School",
    steps: [
      {
        title: "Daily Lesson Tabs",
        desc: "Switch between Sabbath through Friday readings above—automatically synchronized with this week's quarterly lesson.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[96px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Watch & Listen Together",
        desc: "Play the synced weekly Sabbath School video or listen to the daily lesson narrator right inside the page.",
        pointer: "👇",
        dir: "down",
        posClass: "top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2",
      },
      {
        title: "Contextual Scripture Breakdown",
        desc: "Tap any quoted scripture to read the verse and see exactly why it connects to today's lesson.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 left-1/2 -translate-x-1/2",
      },
    ],
  },
  "/notebook": {
    key: "notebook",
    label: "Theological Notebook",
    steps: [
      {
        title: "Organize & Filter Notes",
        desc: "Create new notes or filter by Exegesis, Sermon, Doctrine, and Personal Reflections at the top.",
        pointer: "👆",
        dir: "up",
        posClass: "top-[96px] left-1/2 -translate-x-1/2",
      },
      {
        title: "Highlight & Link Scripture",
        desc: "Select any phrase to highlight with Logos-style colors or tap scripture references to inspect them instantly.",
        pointer: "👇",
        dir: "down",
        posClass: "top-1/2 -translate-y-1/2 left-1/2 -translate-x-1/2",
      },
      {
        title: "Private Cloud-Synced Vault",
        desc: "Every note saves automatically so your study insights stay ready across mobile and desktop.",
        pointer: "👇",
        dir: "down",
        posClass: "bottom-24 left-1/2 -translate-x-1/2",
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

export const FirstTimeModuleCoach: React.FC = () => {
  const { pathname } = useLocation();
  const guide = resolveGuide(pathname);
  const [visible, setVisible] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);

  useEffect(() => {
    if (!guide || typeof window === "undefined") {
      setVisible(false);
      return;
    }
    try {
      // Do not overlap with the full-screen Dashboard Welcome Tour if it is currently active
      const activeTourStage = localStorage.getItem("stba_onboarding_stage");
      if (activeTourStage && activeTourStage !== "idle") {
        setVisible(false);
        return;
      }
      const seen = localStorage.getItem(`stba_module_coach_seen_v1:${guide.key}`) === "true";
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

  if (!guide || !visible) return null;

  const cur = guide.steps[Math.min(stepIdx, guide.steps.length - 1)];
  const isLast = stepIdx >= guide.steps.length - 1;

  const markSeen = () => {
    setVisible(false);
    try {
      localStorage.setItem(`stba_module_coach_seen_v1:${guide.key}`, "true");
    } catch {}
  };

  const advanceStep = () => {
    if (isLast) {
      markSeen();
    } else {
      setStepIdx((n) => n + 1);
    }
  };

  const pointerAnim =
    cur.dir === "right"
      ? { x: [0, 6, 0] }
      : cur.dir === "left"
      ? { x: [0, -6, 0] }
      : cur.dir === "down"
      ? { y: [0, 5, 0] }
      : { y: [0, -5, 0] };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[900] pointer-events-none">
        <motion.div
          key={`coach-${guide.key}-${stepIdx}`}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={{ duration: 0.2 }}
          onClick={advanceStep}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") advanceStep();
          }}
          className={`pointer-events-auto fixed ${cur.posClass} w-[290px] max-w-[92vw] rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/75 text-[#F4EFE6] p-3.5 shadow-2xl cursor-pointer`}
        >
          <div className="flex items-start gap-2.5">
            <motion.span
              animate={pointerAnim}
              transition={{ repeat: Infinity, duration: 1.25, ease: "easeInOut" }}
              className="text-lg leading-none mt-0.5 shrink-0 select-none"
              aria-hidden="true"
            >
              {cur.pointer}
            </motion.span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#C9973A] font-semibold">
                  {guide.label}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {stepIdx + 1}/{guide.steps.length}
                </span>
              </div>
              <div className="text-xs font-bold text-[#F3CF65] mt-0.5">{cur.title}</div>
              <p className="text-[11px] text-slate-200 leading-relaxed mt-1">{cur.desc}</p>
            </div>
          </div>
          <div
            className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-white/10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={markSeen}
              className="text-[11px] text-slate-400 hover:text-white px-2 py-1 rounded-md cursor-pointer"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={advanceStep}
              className="px-3 py-1 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] text-[#0B1221] font-bold text-[11px] cursor-pointer"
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
