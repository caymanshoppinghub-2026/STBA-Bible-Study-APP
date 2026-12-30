/**
 * @license
 * SPDX-License-Identifier: Apache-2.5
 */

import React, { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import {
  Brain,
  Calendar,
  Layers,
  Mic,
  Bookmark,
  Sparkles,
  Info,
  MessageSquare,
  Gamepad2,
  CalendarCheck,
  LayoutGrid,
  Compass,
  ChevronLeft,
  ChevronRight,
  Lock
} from "lucide-react";
import { useSabbathMode } from "../context/SabbathMode";
import { useApp } from "../context/AppContext";
import { Scripture } from "../types";
import { logRecentStudySession, addStudySessionElapsedSeconds } from "../utils/recentStudiesTracker";
import { hydrateRecallStateFromCloud } from "../lib/recallCloudSync";
import { FREE_TRIAL_SESSION_LIMIT, getFreeTrialSessionsUsed, TrialSessionModule } from "../lib/freeTierLimits";

// Import modules
import { RecallSession } from "./RecallSession";
import { SpacedRepetition, recordSpacedRepetitionReview } from "./SpacedRepetition";
import { Interleaving } from "./Interleaving";
import { WalkAndTalk } from "./WalkAndTalk";
import { VoiceCubeRecall } from "./VoiceCubeRecall";
import { AskTheScholar } from "./AskTheScholar";

// Import new memory enhancement modules
import { ScriptureGamePack } from "./recall/ScriptureGamePack";
import { MemorizationBlueprint } from "./recall/MemorizationBlueprint";
import { ThirtyDayRecallPlan, autoCompleteThirtyDayByScripture, ACTIVE_VERSE_REF_KEY } from "./recall/ThirtyDayRecallPlan";
import { VisualMemoryGrid } from "./recall/VisualMemoryGrid";
import { GeminiRecallModule } from "./recall/GeminiRecallModule";

type ActiveTab =
  | "recall"
  | "gamepack"
  | "plan30"
  | "grid"
  | "blueprint"
  | "gemini"
  | "spaced"
  | "interleave"
  | "walk"
  | "reflection"
  | "scholar";

export const ActiveRecallStudio: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { sabbathMode } = useSabbathMode();
  const { user, userTier, hasTierAccess } = useApp();

  // Active review scripture & queue passed from Spaced Repetition or other tabs
  const [activeScripture, setActiveScripture] = useState<Scripture | undefined>(undefined);
  const [activeQueue, setActiveQueue] = useState<Scripture[] | undefined>(undefined);
  const [activeQueueIndex, setActiveQueueIndex] = useState<number>(0);

  // Determine starting tab based on whether a scripture was passed (from Vault/Pre-test)
  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    const params = new URLSearchParams(location.search);
    const stateDoctrine = location.state?.doctrineId;
    if (params.get("doctrine") === "holy-scriptures" || stateDoctrine === "holy-scriptures") {
      return "recall";
    }
    if (location.state?.scripture) {
      return "recall";
    }
    return "spaced"; // Default to Spaced Repetition due reviews
  });

  const params = new URLSearchParams(location.search);
  const stateDoctrine = location.state?.doctrineId;
  const isFromBelief1 = params.get("doctrine") === "holy-scriptures" || stateDoctrine === "holy-scriptures";

  const belief1Scripture = isFromBelief1 ? {
    id: "holy-scriptures",
    reference: "2 Timothy 3:16",
    text: "All scripture is given by inspiration of God, and is profitable for doctrine, for reproof, for correction, for instruction in righteousness.",
    keywords: ["inspiration", "profitable", "doctrine", "righteousness"]
  } : undefined;

  // Handler to activate Verbatim Recall tab with selected verse positioned at the front of any sequence
  const handleNavigateToRecall = (scripture: Scripture, queue?: Scripture[]) => {
    setActiveScripture(scripture);
    try {
      localStorage.setItem(ACTIVE_VERSE_REF_KEY, scripture.reference);
    } catch {}
    if (queue && queue.length > 0) {
      const normRef = (r: string) => r.toLowerCase().replace(/\s+/g, "").trim();
      const targetKey = normRef(scripture.reference);
      const reorderedQueue = [
        scripture,
        ...queue.filter((q) => q.id !== scripture.id && normRef(q.reference) !== targetKey)
      ];
      setActiveQueue(reorderedQueue);
      setActiveQueueIndex(0);
    } else {
      setActiveQueue(undefined);
      setActiveQueueIndex(0);
    }
    setActiveTab("recall");
  };

  // Sync incoming navigation state from any app/section (Vault, Recall Popup, Belief 1, etc.)
  useEffect(() => {
    const incomingFromState = location.state?.scripture as Scripture | undefined;
    if (incomingFromState) {
      handleNavigateToRecall(incomingFromState);
    } else if (isFromBelief1 && belief1Scripture) {
      handleNavigateToRecall(belief1Scripture);
    }
  }, [location.state?.scripture?.id, location.state?.scripture?.reference, isFromBelief1]);

  // Handler when a queued review finishes in RecallSession
  const handleRecallComplete = (score: number, scriptureId: string) => {
    autoCompleteThirtyDayByScripture(scriptureId, activeScripture?.reference);
    recordSpacedRepetitionReview(scriptureId, activeScripture?.reference, score);
    logRecentStudySession({
      modeKey: "active-recall",
      reference: activeScripture?.reference || "2 Timothy 2:15",
      topic: `Verbatim Recall Completed (${score}% Accuracy) — Active Recall`,
      tag: "Active Recall",
      durationMinutes: 5,
      targetRoute: "/recall"
    });
    if (activeQueue && activeQueueIndex < activeQueue.length - 1) {
      const nextIdx = activeQueueIndex + 1;
      setActiveQueueIndex(nextIdx);
      setActiveScripture(activeQueue[nextIdx]);
    } else {
      // Finished all due items or single item -> return to Spaced Repetition overview
      setActiveQueue(undefined);
      setActiveQueueIndex(0);
      setActiveScripture(undefined);
      setActiveTab("spaced");
    }
  };

  // Automatically log Active Recall session and capture elapsed duration
  useEffect(() => {
    const refForLog = activeScripture?.reference || belief1Scripture?.reference || "2 Timothy 2:15";
    const tabTitle =
      activeTab === "recall"
        ? "Verbatim Recall"
        : activeTab === "spaced"
          ? "Spaced Repetition Review"
          : activeTab === "gamepack"
            ? "Scripture Game Pack"
            : activeTab === "plan30"
              ? "30-Day Discipleship Track"
              : "Active Recall Studio";
    const startMs = Date.now();
    const entry = logRecentStudySession({
      modeKey: "active-recall",
      reference: refForLog,
      topic: `${tabTitle} — Active Recall Mode`,
      tag: "Active Recall",
      durationMinutes: 1,
      targetRoute: "/recall"
    });

    const interval = setInterval(() => {
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);
      addStudySessionElapsedSeconds(entry.id, elapsedSec, "active-recall");
    }, 30000);

    return () => {
      clearInterval(interval);
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);
      addStudySessionElapsedSeconds(entry.id, elapsedSec, "active-recall");
    };
  }, [activeTab, activeScripture?.reference]);

  const hasScholarAccess = hasTierAccess("Scholar");
  const trialUserKey = user?.id || user?.email || "guest";

  // Track tabs labels and icons (Spaced Repetition placed first in front of Verbatim Recall; Voice Cube Recall placed directly in front of Walk & Talk)
  const tabsList: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    desc: string;
    trialModule?: TrialSessionModule;
  }> = [
    { id: "spaced", label: "Spaced Repetition", icon: Calendar, desc: "Due reviews log" },
    { id: "recall", label: "Verbatim Recall", icon: Brain, desc: "Test active retention in 4-step gym" },
    { id: "gamepack", label: "Scripture Game Pack", icon: Gamepad2, desc: "Interactive gamified scripture challenge", trialModule: "scripture_game_pack" },
    { id: "plan30", label: "30-Day Discipleship Track", icon: CalendarCheck, desc: "The 30-Day Discipleship Scripture Track - Day-by-day memorization journey" },
    { id: "grid", label: "Visual Memory Grid", icon: LayoutGrid, desc: "Visual progress & 28 Beliefs matrix" },
    { id: "blueprint", label: "App Blueprint", icon: Compass, desc: "Habit architecture & retention guide", trialModule: "app_blueprint" },
    { id: "gemini", label: "Gemini Recall AI", icon: Sparkles, desc: "Real-time AI prompts & feedback", trialModule: "gemini_recall" },
    { id: "interleave", label: "Interleaved Study", icon: Layers, desc: "Mix active curricula" },
    { id: "reflection", label: "Voice Cube Recall", icon: Sparkles, desc: "3D Scripture prism & hands-free voice recall", trialModule: "voice_cube_recall" },
    { id: "walk", label: "Walk & Talk", icon: Mic, desc: "On-the-go verbal check" },
    { id: "scholar", label: "Ask the Scholar", icon: MessageSquare, desc: "SDA context Q&A with audible exegesis" }
  ];

  const tabsContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    hydrateRecallStateFromCloud().catch(() => {});
  }, []);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const checkScroll = () => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 6);
    setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 6);
  };

  useEffect(() => {
    checkScroll();
    const el = tabsContainerRef.current;
    if (!el) return;

    let startX = 0;
    let startY = 0;
    let startScrollLeft = 0;
    let isHorizontalSwipe = false;

    // Intercept horizontal trackpad/wheel gestures to prevent browser Back/Forward page navigation
    // and ensure identical smooth scrolling in both right-to-left and left-to-right directions.
    const handleWheel = (e: WheelEvent) => {
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX > 0 || e.shiftKey) {
        if (e.cancelable) {
          e.preventDefault();
        }
        e.stopPropagation();
        const delta = absX >= absY ? e.deltaX : e.deltaY;
        el.scrollLeft += delta;
        checkScroll();
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startScrollLeft = el.scrollLeft;
      isHorizontalSwipe = false;
      e.stopPropagation();
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const currentX = e.touches[0].clientX;
      const currentY = e.touches[0].clientY;
      const dx = currentX - startX;
      const dy = currentY - startY;

      if (!isHorizontalSwipe && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 3) {
        isHorizontalSwipe = true;
      }

      if (isHorizontalSwipe) {
        if (e.cancelable) {
          e.preventDefault();
        }
        e.stopPropagation();
        el.scrollLeft = startScrollLeft - dx;
        checkScroll();
      }
    };

    el.addEventListener("scroll", checkScroll, { passive: true });
    el.addEventListener("wheel", handleWheel, { passive: false });
    el.addEventListener("touchstart", handleTouchStart, { passive: true });
    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("resize", checkScroll);

    return () => {
      el.removeEventListener("scroll", checkScroll);
      el.removeEventListener("wheel", handleWheel);
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("resize", checkScroll);
    };
  }, []);

  // When activeTab changes, automatically scroll it fully into view cleanly
  useEffect(() => {
    const activeEl = document.getElementById(`tab-recall-${activeTab}`);
    const container = tabsContainerRef.current;
    if (activeEl && container) {
      const containerRect = container.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      const offsetLeft = activeRect.left - containerRect.left;
      const offsetRight = activeRect.right - containerRect.right;

      if (offsetLeft < 12) {
        container.scrollBy({ left: offsetLeft - 24, behavior: "smooth" });
      } else if (offsetRight > -12) {
        container.scrollBy({ left: offsetRight + 24, behavior: "smooth" });
      }
    }
    const timer = setTimeout(checkScroll, 350);
    return () => clearTimeout(timer);
  }, [activeTab]);

  const scrollTabs = (direction: "left" | "right") => {
    const el = tabsContainerRef.current;
    if (!el) return;
    const distance = 260;
    el.scrollBy({
      left: direction === "left" ? -distance : distance,
      behavior: "smooth"
    });
    setTimeout(checkScroll, 350);
  };

  const isSubpage = activeTab !== "spaced";
  const isVoiceCubeAlcove = activeTab === "reflection";
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Scroll main content area to top whenever switching into a subpage or returning to the hub
  // and signal hub visibility so FloatingQuickNote stays hidden on the initial Active Learning Studio screen
  useEffect(() => {
    if (typeof document !== "undefined") {
      const hideQuickNote = !isSubpage || activeTab === "reflection";
      document.body.dataset.recallStudioHub = hideQuickNote ? "true" : "false";
      window.dispatchEvent(
        new CustomEvent("stba-recall-hub-visibility", { detail: { isHub: hideQuickNote } })
      );
    }
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
    if (!isSubpage) {
      setTimeout(checkScroll, 50);
    }
    return () => {
      if (typeof document !== "undefined") {
        delete document.body.dataset.recallStudioHub;
        window.dispatchEvent(
          new CustomEvent("stba-recall-hub-visibility", { detail: { isHub: false } })
        );
      }
    };
  }, [activeTab, isSubpage]);

  const handleReturnToHub = () => {
    setActiveQueue(undefined);
    setActiveQueueIndex(0);
    setActiveTab("spaced");
    if (location.state?.scripture) {
      navigate(location.pathname, { replace: true, state: null });
    }
  };

  return (
    <div
      className="w-full h-full flex flex-col min-h-0 text-[#1A1A1A]"
      id="recall-studio-root"
      style={{ flex: "1 1 0%", overscrollBehaviorX: "none" }}
    >
      <div
        ref={scrollContainerRef}
        className={
          isVoiceCubeAlcove
            ? "w-full h-full overflow-hidden p-0 m-0 relative"
            : "w-full overflow-y-auto scroll-smooth pt-4 pb-32 sm:pb-8 px-4 md:px-8 space-y-5"
        }
        id="recall-studio-scroll-container"
        style={
          isVoiceCubeAlcove
            ? {
                overflow: "hidden",
                overscrollBehavior: "none",
                touchAction: "none",
                height: "100%",
                flex: "1 1 auto"
              }
            : {
                overflowY: "auto",
                WebkitOverflowScrolling: "touch",
                overscrollBehaviorX: "none",
                height: "100%",
                flex: "1 1 auto"
              }
        }
      >
        {/* MAIN HUB HEADER & SCROLLABLE WORKSPACE TOOLS BAR (hidden on all subpages) */}
        {!isSubpage && (
          <>
        {/* HEADER SECTION PANEL */}
        <header className="max-w-5xl mx-auto flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 border border-[#E8E4DA] rounded-2xl shadow-xs" id="recall-studio-header">
          <div className="space-y-1 text-left">
            <div className="flex items-center space-x-2 text-[#C9973A]">
              <Sparkles className="w-5 h-5 animate-pulse" />
              <span className="text-[10px] font-mono uppercase bg-[#C9973A]/10 px-2.5 py-0.5 rounded font-extrabold tracking-widest">
                STBA ACTIVE RECALL HUB
              </span>
            </div>
            <h1 className="font-serif text-3xl font-bold tracking-tight text-navy">
               Active Learning Studio
            </h1>
            <p
              className="text-[#4B4B4B] leading-relaxed max-w-xl not-italic"
              style={{ fontFamily: "var(--font-lato)", fontSize: "14pt", lineHeight: 1.45 }}
            >
               Eliminating the fluency illusion. Strengthen your neuro-pathway retention using cognitive-psychology research metrics.
            </p>
          </div>

          {/* User Badge context */}
          <div className="flex items-center space-x-2 bg-[#FAF7F0] border border-[#E8E4DA] p-3 rounded-xl hover:shadow-inner shrink-0 text-left">
            <div className="w-9 h-9 rounded-full bg-[#1C2333] text-gold border border-[#C9973A]/20 flex items-center justify-center font-serif text-sm font-extrabold shrink-0">
              {user?.name ? user.name.split(" ").map(n => n[0]).join("").toUpperCase().substring(0,2) : "NB"}
            </div>
            <div>
              <h4 className="text-xs font-bold text-navy">{user?.name || "Noble Berean"}</h4>
              <span className="text-[9px] font-mono font-extrabold text-[#C9973A] uppercase tracking-wider block">
                 Mastery Level: {userTier || user?.tier || "Beginner"}
              </span>
            </div>
          </div>
        </header>

        {/* CORE WORKSPACE TAB NAVIGATION STRIP (GOLD-TRIMMED SINGLE HORIZONTAL LINE WITH SCROLL CONTROLS) */}
        <div
          className="max-w-6xl mx-auto space-y-2 select-none"
          id="recall-tabs-bar"
          style={{ overscrollBehaviorX: "none", touchAction: "pan-x" }}
        >
          {/* Centered Golden Header */}
          <div className="flex items-center justify-center w-full text-center text-[11px]">
            <span className="font-mono text-[#DFC57B] font-bold uppercase tracking-widest">
              WORKSPACE TOOLS
            </span>
          </div>

          {/* Single Horizontal Row of Modern Gold-Trimmed Buttons with Left/Right Navigation Controls */}
          <div className="relative flex items-center w-full">
            {/* Left Scroll Button & Edge Gradient */}
            {canScrollLeft && (
              <div className="absolute left-0 top-0 bottom-0 z-20 flex items-center pr-3 pl-0.5 bg-gradient-to-r from-[#06162c] via-[#06162c]/95 to-transparent">
                <button
                  type="button"
                  onClick={() => scrollTabs("left")}
                  aria-label="Scroll tools left"
                  title="Scroll tools left"
                  className="p-1.5 rounded-full bg-[#06162c] text-[#DFC57B] border border-[#DFC57B]/70 hover:border-[#F3CF65] hover:bg-[#0d3060] shadow-[0_0_12px_rgba(223,197,123,0.3)] transition-all cursor-pointer active:scale-95"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Scrollable button container - touch-action: pan-x & overscroll-behavior-x: none isolates horizontal scrolling */}
            <div
              ref={tabsContainerRef}
              onScroll={checkScroll}
              className="workspace-tools-carousel flex flex-row flex-nowrap items-center justify-start gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar py-2 px-3 w-full touch-pan-x"
              style={{
                WebkitOverflowScrolling: "touch",
                touchAction: "pan-x",
                overscrollBehaviorX: "none",
                scrollBehavior: "auto"
              }}
            >
              {tabsList.map((tab) => {
                const Icon = tab.icon;
                const isSelected = activeTab === tab.id;
                const isTrialExhausted =
                  !hasScholarAccess &&
                  Boolean(tab.trialModule) &&
                  getFreeTrialSessionsUsed(tab.trialModule!, trialUserKey) >= FREE_TRIAL_SESSION_LIMIT;

                return (
                  <button
                    key={tab.id}
                    id={`tab-recall-${tab.id}`}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      // Erase router state scripture if switching tabs to avoid sticky loading
                      if (location.state?.scripture) {
                        navigate(location.pathname, { replace: true, state: null });
                      }
                    }}
                    className={`workspace-tool-btn shrink-0 inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2.5 rounded-xl sm:rounded-2xl text-xs font-sans font-semibold transition-all duration-200 ease-out cursor-pointer border select-none hover:-translate-y-[2px] hover:shadow-[0_4px_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.98] ${
                      isSelected
                        ? "workspace-tool-btn-active bg-[#0d3060] text-white border-[#DFC57B] shadow-[0_0_12px_rgba(223,197,123,0.35)] ring-1 ring-[#DFC57B]"
                        : "bg-[#06162c] text-stone-200 border-[#DFC57B]/70 hover:border-[#F3CF65] hover:bg-[#0d3060]/70 hover:text-white"
                    }`}
                    title={tab.desc}
                  >
                    <Icon className="w-4 h-4 text-[#DFC57B] shrink-0 drop-shadow-[0_0_4px_rgba(223,197,123,0.4)]" />
                    <span className="whitespace-nowrap tracking-wide leading-none">{tab.label}</span>
                    {isTrialExhausted && (
                      <Lock className="w-3 h-3 text-[#F3CF65] shrink-0" aria-label="Upgrade required" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Scroll Button & Edge Gradient */}
            {canScrollRight && (
              <div className="absolute right-0 top-0 bottom-0 z-20 flex items-center pl-3 pr-0.5 bg-gradient-to-l from-[#06162c] via-[#06162c]/95 to-transparent">
                <button
                  type="button"
                  onClick={() => scrollTabs("right")}
                  aria-label="Scroll tools right"
                  title="Scroll tools right"
                  className="p-1.5 rounded-full bg-[#06162c] text-[#DFC57B] border border-[#DFC57B]/70 hover:border-[#F3CF65] hover:bg-[#0d3060] shadow-[0_0_12px_rgba(223,197,123,0.3)] transition-all cursor-pointer active:scale-95"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
          </>
        )}

        {/* WORKSPACE AREA VIEWS */}
        <div
          className={isVoiceCubeAlcove ? "w-full h-full max-w-none overflow-hidden relative" : "max-w-5xl mx-auto space-y-4"}
          id="recall-tab-display"
        >
          {/* Subpage Top-Left Back Button (floats cleanly over alcove without pushing layout height) */}
          {isSubpage && (
            <div
              className={
                isVoiceCubeAlcove
                  ? "absolute top-2.5 left-3 z-40 flex items-center justify-start"
                  : "flex items-center justify-start"
              }
              id="subpage-back-bar"
            >
              <button
                type="button"
                id="btn-subpage-back-to-studio"
                onClick={handleReturnToHub}
                className={
                  isVoiceCubeAlcove
                    ? "inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-sans font-semibold transition-all duration-200 cursor-pointer border select-none bg-[#071428]/70 backdrop-blur-md text-[#EBD9B2]/85 border-[#DFC57B]/40 hover:border-[#F3CF65] hover:bg-[#0d2244]/85 hover:text-white active:scale-95"
                    : "workspace-tool-btn inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-xl sm:rounded-2xl text-xs font-sans font-semibold transition-all duration-200 ease-out cursor-pointer border select-none bg-[#06162c] text-stone-200 border-[#DFC57B]/70 hover:border-[#F3CF65] hover:bg-[#0d3060]/70 hover:text-white hover:-translate-y-[1px] hover:shadow-[0_4px_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.98]"
                }
                title="Back to Active Learning Studio"
                aria-label="Back to Active Learning Studio"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-[#DFC57B] shrink-0" />
                <span className="whitespace-nowrap tracking-wide leading-none">Back</span>
              </button>
            </div>
          )}

          {activeTab === "recall" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full mx-auto">
              <RecallSession
                scripture={activeScripture || belief1Scripture || location.state?.scripture} // Feed passed scripture directly
                queue={activeQueue}
                currentQueueIndex={activeQueueIndex}
                sabbathMode={sabbathMode}
                isEmbedded={true}
                onBack={handleReturnToHub}
                onComplete={handleRecallComplete}
                onInspectGrid={() => setActiveTab("grid")}
              />
            </motion.div>
          )}

          {activeTab === "gamepack" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <ScriptureGamePack
                initialScripture={activeScripture || belief1Scripture}
                onLaunchRecallPractice={(s) => handleNavigateToRecall(s)}
              />
            </motion.div>
          )}

          {activeTab === "plan30" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <ThirtyDayRecallPlan
                onSelectVerseForPractice={(s) => handleNavigateToRecall(s)}
                onPlayInGamePack={(s) => {
                  setActiveScripture(s);
                  setActiveTab("gamepack");
                }}
              />
            </motion.div>
          )}

          {activeTab === "grid" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <VisualMemoryGrid
                onSelectScripture={(s) => handleNavigateToRecall(s)}
                onPlayInGamePack={(s) => {
                  setActiveScripture(s);
                  try {
                    localStorage.setItem(ACTIVE_VERSE_REF_KEY, s.reference);
                  } catch {}
                  setActiveTab("gamepack");
                }}
              />
            </motion.div>
          )}

          {activeTab === "blueprint" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <MemorizationBlueprint
                initialScripture={activeScripture || belief1Scripture}
                onLaunchRecall={(s) => {
                  if (s) {
                    handleNavigateToRecall(s);
                  } else {
                    setActiveTab("recall");
                  }
                }}
              />
            </motion.div>
          )}

          {activeTab === "gemini" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <GeminiRecallModule
                initialScripture={activeScripture || belief1Scripture}
                onPracticeInGym={(s) => handleNavigateToRecall(s)}
              />
            </motion.div>
          )}

          {activeTab === "spaced" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <SpacedRepetition onSelectReview={handleNavigateToRecall} />
            </motion.div>
          )}

          {activeTab === "interleave" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <Interleaving />
            </motion.div>
          )}

          {activeTab === "walk" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <WalkAndTalk />
            </motion.div>
          )}

          {activeTab === "reflection" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="w-full h-full overflow-hidden">
              <VoiceCubeRecall />
            </motion.div>
          )}

          {activeTab === "scholar" && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <AskTheScholar />
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ActiveRecallStudio;
