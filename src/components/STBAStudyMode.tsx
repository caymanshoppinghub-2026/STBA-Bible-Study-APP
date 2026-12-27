import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { 
  BookOpen, Layers, Volume2, HelpCircle, BookMarked, MessageSquare, 
  Settings, User, ChevronLeft, ChevronRight, PanelRightClose, PanelRight,
  Sun, Moon, Compass, Loader2, Sparkles, Sidebar, Search, FileText,
  ChevronDown, ChevronUp, Database
} from "lucide-react";
import { ParallelBibleReader } from "./stba/ParallelBibleReader";
import { parseScriptureLookup } from "./stba/bibleMetadata";
import { ViewModeToggle, ViewMode } from "./stba/ViewModeToggle";
import { 
  ElderStephenCommentary, STBANotebook, CSMSActiveRecall, 
  WordStudy, CrossReferenceEngine, VisualReaderTools, 
  SDABibleCommentary, LessonReview, SyllabusModeView 
} from "./stba/RightPaneTools";
import {
  loadCsmsCoachProfile,
  computeLocalStepAssessment,
  type CsmsCoachProfile,
  type CsmsEvaluationAssessment
} from "../lib/csmsCoachEngine";
import { useApp } from "../context/AppContext";
import { useElderStephen } from "../context/ElderStephenContext";
import { apiFetch, apiFetchJson, safeParseResponseJson } from "../lib/apiFetch";
import { ElderStephenMemoryEngine } from "../lib/elderStephenEngine";
import { StorageManagerModal } from "./stba/StorageManagerModal";
import { stbaStorage } from "../lib/storage/indexedDbClient";
import { PRESET_BIBLES, getFullChapterVerses, fetchChapterVersesAsync } from "./stba/bibleData";
import { BIBLE_PRESETS } from "../services/bibleService";
import { PRELOADED_SDABC_DATA } from "./stba/SDABibleCommentary";
import { panelSyncBus } from "../lib/storage/panelSyncChannel";
import { useSabbathSchoolStore } from "../store/useSabbathSchoolStore";
import { logRecentStudySession, addStudySessionElapsedSeconds } from "../utils/recentStudiesTracker";
import { unlockGeminiSpeechAudio } from "../utils/geminiSpeechPlayer";

export function STBAStudyMode() {
  const { user, showConfetti } = useApp();
  const { setStudyMode, setCurrentPassage, setCurrentTopic, recordStudyStep } = useElderStephen();
  const { setSelectedDayIndex } = useSabbathSchoolStore();

  // Theme state: default to Light Mode
  const [theme, setTheme] = useState<"light" | "dark">((() => {
    const saved = localStorage.getItem(`stba_theme_${user?.email || "guest"}`);
    return (saved as "light" | "dark") || "light";
  }));
  const [selectedWord, setSelectedWord] = useState<string>("");
  const [bibleFontSize, setBibleFontSize] = useState<number>(() => {
    const saved = localStorage.getItem(`stba_bibleFontSize_v3_${user?.email || "guest"}`);
    return saved !== null ? Number(saved) : 18;
  });
  const [notebookFontSize, setNotebookFontSize] = useState<number>(() => {
    const saved = localStorage.getItem(`stba_notebookFontSize_v2_${user?.email || "guest"}`);
    return saved !== null ? Number(saved) : 18;
  });
  
  // Layout splits & responsive collapses
  const [leftPaneWidth, setLeftPaneWidth] = useState<number>(() => {
    const saved = localStorage.getItem(`stba_leftPaneWidth_${user?.email || "guest"}`);
    return saved !== null ? Number(saved) : 55;
  });
  const [isResizing, setIsResizing] = useState(false);
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState<boolean>(() => {
    const saved = localStorage.getItem(`stba_rightPanelCollapsed_${user?.email || "guest"}`);
    return saved === "true";
  });
  const isCompactViewport = () => typeof window !== "undefined" && window.innerWidth < 1024;
  const [showMobileWorkspaceHint, setShowMobileWorkspaceHint] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.innerWidth < 1024 && localStorage.getItem("stba_mobile_workspace_hint_seen_v1") !== "true";
    } catch {
      return false;
    }
  });
  const [mobileHintStep, setMobileHintStep] = useState<number>(0);

  const dismissMobileWorkspaceHint = () => {
    setShowMobileWorkspaceHint(false);
    try {
      localStorage.setItem("stba_mobile_workspace_hint_seen_v1", "true");
    } catch {}
  };

  const [viewMode, setViewModeState] = useState<ViewMode>(() => {
    const mobileScreen = isCompactViewport();
    const saved = localStorage.getItem(`stba_viewMode_${user?.email || "guest"}`);
    if (saved === "bible" || saved === "tools") return saved as ViewMode;
    if (saved === "split") return mobileScreen ? "bible" : "split";
    const savedCollapsed = localStorage.getItem(`stba_rightPanelCollapsed_${user?.email || "guest"}`);
    if (savedCollapsed === "true") return "bible";
    return mobileScreen ? "bible" : "split";
  });

  const setViewMode = (mode: ViewMode) => {
    const effectiveMode: ViewMode = isCompactViewport() && mode === "split" ? "tools" : mode;
    setViewModeState(effectiveMode);
    if (effectiveMode === "bible") {
      setRightPanelCollapsed(true);
    } else {
      setRightPanelCollapsed(false);
    }
    const userKey = user?.email || "guest";
    localStorage.setItem(`stba_viewMode_${userKey}`, effectiveMode);
    localStorage.setItem(`stba_rightPanelCollapsed_${userKey}`, effectiveMode === "bible" ? "true" : "false");
  };

  // Never allow split-screen on mobile/tablet screens (< 1024px)
  useEffect(() => {
    const syncMobileViewMode = () => {
      if (isCompactViewport() && viewMode === "split") {
        setViewModeState("bible");
        setRightPanelCollapsed(true);
      }
    };
    syncMobileViewMode();
    window.addEventListener("resize", syncMobileViewMode);
    return () => window.removeEventListener("resize", syncMobileViewMode);
  }, [viewMode]);

  const handleTabClick = (tabKey: any) => {
    if (showMobileWorkspaceHint) dismissMobileWorkspaceHint();
    setActiveRightTab(tabKey);
    if (viewMode === "bible") {
      setViewMode(isCompactViewport() ? "tools" : "split");
    } else {
      setRightPanelCollapsed(false);
    }
  };
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 768px)");
    setIsMobile(media.matches);
    const listener = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
    };
    media.addEventListener("change", listener);
    return () => media.removeEventListener("change", listener);
  }, []);

  // Active studied exegesis report state
  const [report, setReport] = useState<any>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return null;
    const saved = localStorage.getItem(`stba_last_study_report_${user?.email || "guest"}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  
  // Sidebar tabs mapping
  const [activeRightTab, setActiveRightTab] = useState<"stephen" | "notebook" | "csms" | "word" | "xref" | "visual" | "review" | "syllabus">(() => {
    const saved = localStorage.getItem(`stba_activeRightTab_${user?.email || "guest"}`);
    return (saved as any) || "csms";
  });

  const mobileSwipeTouchRef = useRef<{ x: number; y: number; time: number; ignored: boolean; lockedHorizontal: boolean } | null>(null);
  const [mobileSwipeOffsetX, setMobileSwipeOffsetX] = useState<number>(0);
  const [mobileSwipeTransitioning, setMobileSwipeTransitioning] = useState<boolean>(false);
  const [mobileSwipePreviewLabel, setMobileSwipePreviewLabel] = useState<{ label: string; side: "left" | "right" } | null>(null);

  const MOBILE_SWIPE_ORDER: Array<"bible" | "csms" | "stephen" | "notebook" | "word" | "xref" | "visual" | "review" | "syllabus"> = [
    "bible",
    "csms",
    "stephen",
    "notebook",
    "word",
    "xref",
    "visual",
    "review",
    "syllabus",
  ];

  const MOBILE_SWIPE_LABELS: Record<string, string> = {
    bible: "Bible View",
    csms: "CSMS Guide",
    stephen: "Elder Stephen",
    notebook: "My Notebook",
    word: "Word Study",
    xref: "Cross-References",
    visual: "Bible Reader",
    review: "SDA Commentary",
    syllabus: "Daily Syllabus",
  };

  const handleMobileSwipeStart = (e: React.TouchEvent<HTMLElement>) => {
    if (!isMobile || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    const isInteractiveInput = Boolean(
      target?.closest("input, textarea, select, [contenteditable='true'], .no-swipe, .overflow-x-auto")
    );
    const touch = e.touches[0];
    setMobileSwipeTransitioning(false);
    setMobileSwipeOffsetX(0);
    setMobileSwipePreviewLabel(null);
    mobileSwipeTouchRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      ignored: isInteractiveInput,
      lockedHorizontal: false,
    };
  };

  const handleMobileSwipeMove = (e: React.TouchEvent<HTMLElement>) => {
    if (!isMobile || !mobileSwipeTouchRef.current || e.touches.length !== 1) return;
    const state = mobileSwipeTouchRef.current;
    if (state.ignored) return;

    const touch = e.touches[0];
    const dx = touch.clientX - state.x;
    const dy = touch.clientY - state.y;

    if (!state.lockedHorizontal) {
      if (Math.abs(dy) > 6 && Math.abs(dy) >= Math.abs(dx)) {
        state.ignored = true;
        return;
      }
      if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy) * 2.0) {
        state.lockedHorizontal = true;
      } else {
        return;
      }
    }

    const currentKey = viewMode === "bible" ? "bible" : activeRightTab;
    const currentIdx = MOBILE_SWIPE_ORDER.indexOf(currentKey as any);
    if (currentIdx === -1) return;

    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    const hasNext = nextIdx >= 0 && nextIdx < MOBILE_SWIPE_ORDER.length;

    // Gentle rubber-band resistance at edges; smooth live tracking when a neighbor exists
    const clampedDx = hasNext
      ? Math.max(-window.innerWidth * 0.65, Math.min(window.innerWidth * 0.65, dx))
      : dx * 0.18;

    setMobileSwipeOffsetX(clampedDx);
    if (hasNext) {
      const targetKey = MOBILE_SWIPE_ORDER[nextIdx];
      setMobileSwipePreviewLabel({
        label: MOBILE_SWIPE_LABELS[targetKey] || targetKey,
        side: dx < 0 ? "right" : "left",
      });
    } else {
      setMobileSwipePreviewLabel(null);
    }
  };

  const handleMobileSwipeEnd = (e: React.TouchEvent<HTMLElement>) => {
    if (!isMobile || !mobileSwipeTouchRef.current) return;
    const start = mobileSwipeTouchRef.current;
    mobileSwipeTouchRef.current = null;
    if (start.ignored || e.changedTouches.length !== 1) {
      setMobileSwipeTransitioning(true);
      setMobileSwipeOffsetX(0);
      setMobileSwipePreviewLabel(null);
      return;
    }

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const elapsed = Date.now() - start.time;
    const threshold = Math.min(85, window.innerWidth * 0.18);

    const currentKey = viewMode === "bible" ? "bible" : activeRightTab;
    const currentIdx = MOBILE_SWIPE_ORDER.indexOf(currentKey as any);
    const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
    const canCommit =
      currentIdx !== -1 &&
      nextIdx >= 0 &&
      nextIdx < MOBILE_SWIPE_ORDER.length &&
      elapsed < 850 &&
      Math.abs(dx) >= threshold &&
      Math.abs(dx) > Math.abs(dy) * 1.4;

    if (!canCommit) {
      setMobileSwipeTransitioning(true);
      setMobileSwipeOffsetX(0);
      setMobileSwipePreviewLabel(null);
      return;
    }

    const nextTarget = MOBILE_SWIPE_ORDER[nextIdx];
    // Complete the slide smoothly across the viewport, then swap cleanly into the incoming panel
    setMobileSwipeTransitioning(true);
    setMobileSwipeOffsetX(dx < 0 ? -window.innerWidth * 0.35 : window.innerWidth * 0.35);

    setTimeout(() => {
      if (nextTarget === "bible") {
        setViewMode("bible");
      } else {
        setActiveRightTab(nextTarget);
        setViewMode("tools");
        setRightPanelCollapsed(false);
      }
      setMobileSwipeTransitioning(false);
      setMobileSwipeOffsetX(0);
      setMobileSwipePreviewLabel(null);
    }, 150);
  };

  const handleTabChange = (
    tab: "stephen" | "notebook" | "csms" | "word" | "xref" | "visual" | "review" | "syllabus"
  ) => {
    setActiveRightTab(tab);
    setRightPanelCollapsed(false);
    if (viewMode === "bible") {
      setViewMode(isMobile ? "tools" : "split");
    }
  };

  // Sync mobile bottom-bar Workspace Tools drawer with STBAStudyMode view/tool state
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("stba:mobile-view-state", {
        detail: { viewMode, activeRightTab },
      })
    );
  }, [viewMode, activeRightTab]);

  useEffect(() => {
    const handleMobileSelectView = (e: Event) => {
      const target = (e as CustomEvent<{ target?: string }>).detail?.target;
      if (!target) return;
      if (target === "bible") {
        setViewMode("bible");
      } else {
        setActiveRightTab(target as any);
        setViewMode("tools");
        setRightPanelCollapsed(false);
      }
    };
    window.addEventListener("stba:mobile-select-view", handleMobileSelectView);
    return () => window.removeEventListener("stba:mobile-select-view", handleMobileSelectView);
  }, []);

  // Input states - start empty on fresh load/refresh unless a pending cross-page search was queued
  const [queryRef, setQueryRef] = useState<string>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return pendingRef;
    return "";
  });
  const [queryTopic, setQueryTopic] = useState<string>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) {
      return localStorage.getItem("stba_pending_search_topic") || "";
    }
    return "";
  });

  // Custom Bible panel passage override states
  const [customVerses, setCustomVerses] = useState<any[] | null>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return null;
    const saved = localStorage.getItem(`stba_customVerses_${user?.email || "guest"}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return null;
  });
  const [customReference, setCustomReference] = useState<string | null>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return null;
    const saved = localStorage.getItem(`stba_customReference_${user?.email || "guest"}`);
    return saved || null;
  });
  const [debugStatus, setDebugStatus] = useState<any>(null);

  // Background in-depth theological synthesis engine states
  const [isExegesisSynthesizing, setIsExegesisSynthesizing] = useState(false);
  const [synthesizingVerseRef, setSynthesizingVerseRef] = useState<string>("");
  const [activeTopicSearch, setActiveTopicSearch] = useState<string | null>(null);

  // Search Field Priority: tracks which search field was most recently used/edited ('ref' | 'topic')
  const [lastActiveSearchField, setLastActiveSearchField] = useState<'ref' | 'topic'>('ref');

  // Topical Word Search pagination states
  const [topicPage, setTopicPage] = useState<number>(1);
  const [hasMoreTopicVerses, setHasMoreTopicVerses] = useState<boolean>(false);
  const [loadingMoreTopicVerses, setLoadingMoreTopicVerses] = useState<boolean>(false);
  const [topicTotalVerses, setTopicTotalVerses] = useState<number | null>(null);
  const [topicTotalOccurrences, setTopicTotalOccurrences] = useState<number | null>(null);
  const [topicHighlightTerms, setTopicHighlightTerms] = useState<string[]>([]);

  // Global Header Collapse State
  const [globalHeaderCollapsed, setGlobalHeaderCollapsedState] = useState(false);

  const setGlobalHeaderCollapsed = (val: boolean) => {
    setGlobalHeaderCollapsedState(val);
    const userKey = user?.email || "anonymous";
    localStorage.setItem(`stba_globalHeaderCollapsed_${userKey}`, val ? "true" : "false");
  };

  const [storageModalOpen, setStorageModalOpen] = useState(false);

  // Automatically log Bible Study Mode session and track elapsed study duration
  const activeSessionIdRef = useRef<string>("");
  const sessionStartMsRef = useRef<number>(Date.now());
  const activeRefForLog = customReference || report?.reference || queryRef || "2 Timothy 2:15";
  const activeTopicForLog = queryTopic || activeTopicSearch || report?.topic || "Parallel Bible Exegesis";

  useEffect(() => {
    sessionStartMsRef.current = Date.now();
    const entry = logRecentStudySession({
      modeKey: "bible-study",
      reference: activeRefForLog,
      topic: `${activeTopicForLog} — Bible Study Mode`,
      tag: "Bible Study",
      durationMinutes: 1,
      targetRoute: `/stba?ref=${encodeURIComponent(activeRefForLog)}&topic=${encodeURIComponent(activeTopicForLog)}`
    });
    activeSessionIdRef.current = entry.id;

    const interval = setInterval(() => {
      const elapsedSec = Math.round((Date.now() - sessionStartMsRef.current) / 1000);
      addStudySessionElapsedSeconds(activeSessionIdRef.current, elapsedSec, "bible-study");
    }, 30000);

    return () => {
      clearInterval(interval);
      const elapsedSec = Math.round((Date.now() - sessionStartMsRef.current) / 1000);
      addStudySessionElapsedSeconds(activeSessionIdRef.current, elapsedSec, "bible-study");
    };
  }, [activeRefForLog, activeTopicForLog]);

  // Background IndexedDB theological repository pre-seeding
  useEffect(() => {
    stbaStorage.seedInitialTheologicalData(PRESET_BIBLES, BIBLE_PRESETS, PRELOADED_SDABC_DATA).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetchJson("/api/study/debug-status")
      .then((res) => {
        if (!cancelled && res.ok && res.data && typeof res.data === "object") {
          setDebugStatus(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const timeoutTopicRef = useRef<NodeJS.Timeout | null>(null);
  const lastFetchedRef = useRef("");
  const lastFetchedTopic = useRef("");

  // Interaction handlers for floating selection toolbar
  const [addedNoteText, setAddedNoteText] = useState("");
  const [addedNoteRef, setAddedNoteRef] = useState("");
  const [stephenPendingPrompt, setStephenPendingPrompt] = useState("");
  const [stephenAutoStartLive, setStephenAutoStartLive] = useState(false);

  const handleAddNoteFromText = (text: string, refNotes: string) => {
    setAddedNoteText(text);
    setAddedNoteRef(refNotes);
    setActiveRightTab("notebook");
  };

  const handleSendToStephen = (promptText: string) => {
    setStephenPendingPrompt(promptText);
    setActiveRightTab("stephen");
    setRightPanelCollapsed(false);
  };

  const handleLaunchElderStephenInteractive = () => {
    unlockGeminiSpeechAudio();
    setActiveRightTab("stephen");
    if (viewMode === "bible") {
      setViewMode("split");
    } else {
      setRightPanelCollapsed(false);
    }
    setStephenAutoStartLive(true);
  };

  const [selectedBiblicalName, setSelectedBiblicalName] = useState<string>("");

  const handleWordStudyTrigger = (word: string) => {
    const clean = word.trim();
    if (!clean) return;
    setSelectedWord(clean);
    setActiveRightTab("word");
    if (viewMode === "bible") {
      setViewMode("split");
    }
    setRightPanelCollapsed(false);
    panelSyncBus.publish("WORD_SELECTED", {
      word: clean,
      reference: customReference || report?.reference || queryRef || "",
      verseNumber: activeVerseIndex
    });
  };

  const handleBiblicalNameTrigger = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setSelectedBiblicalName(clean);
    setActiveRightTab("visual");
    if (viewMode === "bible") {
      setViewMode("split");
    }
    setRightPanelCollapsed(false);
    panelSyncBus.publish("BIBLICAL_NAME_SELECTED", {
      name: clean,
      reference: customReference || report?.reference || queryRef || "",
      verseNumber: activeVerseIndex
    });
  };

  // Preset Tracks configuration
  const PRESET_TRACKS = [
    { label: "Revelation 14:6-12", ref: "Revelation 14:6-12", topic: "The Three Angels' Messages" },
    { label: "Hebrews 8:1-5", ref: "Hebrews 8:1-5", topic: "The Great High Priest & Sanctuary Code" },
    { label: "Romans 12:1-2", ref: "Romans 12:1-2", topic: "The Living Sanctuary Sacrifice" },
    { label: "Daniel 8:14", ref: "Daniel 8:14", topic: "The Cleansing of the Sanctuary Timeline" }
  ];

  // Active study parameters
  const [activeVerseIndex, setActiveVerseIndex] = useState<number | null>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return null;
    const saved = localStorage.getItem(`stba_activeVerseIndex_${user?.email || "guest"}`);
    return (saved !== null && saved !== "null") ? Number(saved) : null;
  });

  // Background in-depth theological synthesis engine — only invoked when a verse is clicked
  const triggerBackgroundTheologicalSynthesis = async (targetRef: string, topicName: string) => {
    if (!targetRef.trim()) return;
    const cleanRef = targetRef.trim();
    const cleanTopic = topicName.trim() || "Scripture Study";

    // If report is already loaded for this exact reference, do nothing
    if (report && report.reference.toLowerCase() === cleanRef.toLowerCase()) {
      return;
    }

    // Check cache first for instant reload
    const matchKey = `${cleanRef.toLowerCase()}|||${cleanTopic.toLowerCase()}`;

    // 1. Check IndexedDB persistent study resource cache (< 2ms, zero server traffic)
    try {
      const idbCached = await stbaStorage.getStudyResource("exegesis_report", matchKey);
      if (idbCached) {
        setReport(idbCached);
        setActiveStepIndex(0);
        showConfetti('search');

        const greeting = `We are studying ${idbCached.reference} (${idbCached.topic || cleanTopic}). We are in Step 1: Read & Literal Baselines. What are your initial exegesis observations on this verse?`;
        setStepChats((prev) => {
          const copy = [...prev];
          copy[0] = [{ sender: "ai", text: greeting }];
          return copy;
        });
        return;
      }
    } catch (e) {
      // Non-fatal
    }

    const userKey = user?.email || "guest";
    const cacheKey = `stba_study_exegesis_cache_${userKey}`;
    let cachedList: any[] = [];
    try {
      const stored = localStorage.getItem(cacheKey);
      cachedList = stored ? JSON.parse(stored) : [];
    } catch (e) {
      console.warn("Error reading exegesis cache", e);
    }

    const cachedEntry = cachedList.find(c => `${c.reference.toLowerCase()}|||${(c.topic || "").toLowerCase()}` === matchKey);

    if (cachedEntry) {
      setReport(cachedEntry);
      setActiveStepIndex(0);
      showConfetti('search');

      const greeting = `We are studying ${cachedEntry.reference} (${cachedEntry.topic || cleanTopic}). We are in Step 1: Read & Literal Baselines. What are your initial exegesis observations on this verse?`;
      setStepChats((prev) => {
        const copy = [...prev];
        copy[0] = [{ sender: "ai", text: greeting }];
        return copy;
      });
      return;
    }

    setIsExegesisSynthesizing(true);
    setSynthesizingVerseRef(cleanRef);

    try {
      const response = await apiFetch("/api/study/exegesis-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: cleanRef, topic: cleanTopic })
      });

      if (response.ok) {
        const data = await safeParseResponseJson<any>(response);
        if (!data || data.ok === false) {
          throw new Error(data?.error || "Non-JSON exegesis response");
        }
        setReport(data);
        setActiveStepIndex(0);
        showConfetti('search');

        // Persist to IndexedDB
        stbaStorage.saveStudyResource("exegesis_report", matchKey, data, cleanRef).catch(() => {});

        // Save to cache (limit 6)
        const filteredCache = cachedList.filter(c => `${c.reference.toLowerCase()}|||${(c.topic || "").toLowerCase()}` !== matchKey);
        const updatedCache = [data, ...filteredCache].slice(0, 6);
        localStorage.setItem(cacheKey, JSON.stringify(updatedCache));

        const greeting = `We are studying ${data.reference} (${data.topic}). We are currently in Step 1: Read & Literal Baselines. What are your initial exegesis observations?`;
        setStepChats((prev) => {
          const copy = [...prev];
          copy[0] = [{ sender: "ai", text: greeting }];
          return copy;
        });
      }
    } catch (err) {
      console.warn("Background theological synthesis failed:", err);
    } finally {
      setIsExegesisSynthesizing(false);
      setSynthesizingVerseRef("");
    }
  };

  const handleVerseSelect = (idx: number | null, verseRef?: string, verseObj?: any) => {
    setActiveVerseIndex(idx);
    if (idx !== null) {
      setRightPanelCollapsed(false);

      // Determine the canonical reference of the selected verse
      let targetRef = verseRef || (verseObj?.reference);
      if (!targetRef) {
        const found = customVerses?.find((v: any) => v.verseNumber === idx);
        if (found?.reference) {
          targetRef = found.reference;
        } else if (customReference && !customReference.startsWith("Search:") && !customReference.startsWith("Topic:")) {
          const colonIdx = customReference.indexOf(":");
          const baseBookChapter = colonIdx !== -1 ? customReference.substring(0, colonIdx) : customReference;
          targetRef = `${baseBookChapter}:${idx}`;
        } else if (report?.reference) {
          const colonIdx = report.reference.indexOf(":");
          const baseBookChapter = colonIdx !== -1 ? report.reference.substring(0, colonIdx) : report.reference;
          targetRef = `${baseBookChapter}:${idx}`;
        }
      }

      if (targetRef) {
        // Activate the in-depth theological synthesis engine in the background
        triggerBackgroundTheologicalSynthesis(targetRef, queryTopic || activeTopicSearch || (report?.topic) || "Scripture Study");
      }
    }
  };
  const [activeStepIndex, setActiveStepIndex] = useState<number>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return 0;
    const saved = localStorage.getItem(`stba_activeStepIndex_${user?.email || "guest"}`);
    return saved !== null ? Number(saved) : 0;
  });
  const [chatInputs, setChatInputs] = useState<string[]>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return Array(7).fill("");
    const saved = localStorage.getItem(`stba_chatInputs_${user?.email || "guest"}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return Array(7).fill("");
  });
  const [stepChats, setStepChats] = useState<{ sender: "user" | "ai"; text: string }[][]>(() => {
    const pendingRef = localStorage.getItem("stba_pending_search_ref");
    if (pendingRef) return Array(7).fill([]);
    const saved = localStorage.getItem(`stba_stepChats_${user?.email || "guest"}`);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) {}
    }
    return Array(7).fill([]);
  });
  const [chatLoading, setChatLoading] = useState(false);

  // Standard Draggable resizer mechanism
  const startResizing = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const xPercent = (e.clientX / window.innerWidth) * 100;
      if (xPercent > 25 && xPercent < 75) {
        setLeftPaneWidth(Math.round(xPercent));
      }
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    if (isResizing) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing]);

  // Client-side resilient fallback for scripture passages if backend is unreachable or slow
  const resolvePassageClientFallback = async (targetRef: string) => {
    const clean = targetRef.trim();
    const lookup = parseScriptureLookup(clean);
    const canonical = lookup ? lookup.canonicalRef : clean;

    // 1. Check exact PRESET_BIBLES match
    if (PRESET_BIBLES[canonical]) {
      return {
        valid: true,
        canonicalReference: canonical,
        verses: PRESET_BIBLES[canonical].map((v) => ({ ...v, reference: canonical }))
      };
    }

    // 2. Check bible-api.com directly from browser
    try {
      const apiRes = await fetch(`https://bible-api.com/${encodeURIComponent(canonical)}?translation=kjv`, {
        signal: AbortSignal.timeout(6000)
      });
      if (apiRes.ok) {
        const apiData = await safeParseResponseJson<any>(apiRes);
        if (apiData && Array.isArray(apiData.verses) && apiData.verses.length > 0) {
          const refLabel = apiData.reference || canonical;
          return {
            valid: true,
            canonicalReference: refLabel,
            verses: apiData.verses.map((v: any) => {
              const txt = (v.text || "").replace(/\n/g, " ").replace(/\s+/g, " ").trim();
              return {
                verseNumber: v.verse,
                reference: refLabel,
                text: { KJV: txt, NKJV: txt, ESV: txt, NASB: txt }
              };
            })
          };
        }
      }
    } catch (_) {}

    // 3. Check local chapter presets / IndexedDB cache
    if (lookup) {
      const chapterKey = `${lookup.book} ${lookup.chapter}`;
      const chapterVerses = (await fetchChapterVersesAsync(chapterKey)) || getFullChapterVerses(chapterKey);
      if (chapterVerses && chapterVerses.length > 0) {
        const filtered = chapterVerses.filter(
          (v) => v.verseNumber >= lookup.startVerse && v.verseNumber <= lookup.endVerse
        );
        const finalVerses = (filtered.length > 0 ? filtered : chapterVerses).map((v) => ({
          ...v,
          reference: canonical
        }));
        return {
          valid: true,
          canonicalReference: canonical,
          verses: finalVerses
        };
      }
    }

    return null;
  };

  // Fetch passage from reference dynamically with KJV, NKJV, ESV, and NASB
  const triggerFetchPassage = async (ref: string) => {
    if (!ref.trim()) return;
    const lookup = parseScriptureLookup(ref.trim());
    const targetRef = lookup ? lookup.canonicalRef : ref.trim();
    try {
      lastFetchedRef.current = targetRef.toLowerCase().trim();
      const response = await apiFetch("/api/study/fetch-passage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: targetRef })
      });
      if (!response.ok) {
        throw new Error("Failed to fetch custom passage.");
      }
      const data = await safeParseResponseJson<any>(response);
      if (data && data.valid && Array.isArray(data.verses) && data.verses.length > 0) {
        setCustomVerses(data.verses);
        setCustomReference(data.canonicalReference);
        setErrorMsg("");
        return;
      }
      const fallback = await resolvePassageClientFallback(targetRef);
      if (fallback) {
        setCustomVerses(fallback.verses);
        setCustomReference(fallback.canonicalReference);
        setErrorMsg("");
      } else {
        setErrorMsg(data?.error || "Invalid scripture reference.");
      }
    } catch {
      const fallback = await resolvePassageClientFallback(targetRef);
      if (fallback) {
        setCustomVerses(fallback.verses);
        setCustomReference(fallback.canonicalReference);
        setErrorMsg("");
      } else {
        setErrorMsg("Error parsing Bible reference.");
      }
    }
  };

  // Cross-panel reactive synchronization listener (< 1ms inter-panel sync)
  useEffect(() => {
    const unsubPassage = panelSyncBus.subscribe("PASSAGE_LOADED", (payload: any) => {
      if (!payload || payload.source === "STBAStudyMode") return;
      if (payload.reference && payload.reference.toLowerCase().trim() !== lastFetchedRef.current) {
        triggerFetchPassage(payload.reference);
      }
    });

    const unsubVerse = panelSyncBus.subscribe("VERSE_SELECTED", (payload: any) => {
      if (!payload || payload.source === "STBAStudyMode") return;
      if (typeof payload.verseNumber === "number") {
        setActiveVerseIndex(payload.verseNumber);
      }
    });

    return () => {
      unsubPassage();
      unsubVerse();
    };
  }, []);

  const handleNavigateVerse = async (newRef: string, newVerseNum: number) => {
    if (!newRef.trim()) return;
    try {
      lastFetchedRef.current = newRef.toLowerCase().trim();
      const response = await apiFetch("/api/study/fetch-passage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: newRef })
      });
      let data: any = null;
      if (response.ok) {
        data = await safeParseResponseJson<any>(response);
      }
      if (!data || !data.valid) {
        data = await resolvePassageClientFallback(newRef);
      }
      if (data && data.valid) {
        setCustomVerses(data.verses);
        setCustomReference(data.canonicalReference);
        
        setReport(prev => {
          if (!prev) {
            return {
              reference: data.canonicalReference,
              topic: "Custom Scripture Study",
              step1: { summary: "", translations: data.verses },
              step2: { genre: "Covenant Sanctuary Truth" }
            };
          }
          return {
            ...prev,
            reference: data.canonicalReference,
            step1: {
              ...prev.step1,
              translations: data.verses
            }
          };
        });

        setActiveVerseIndex(newVerseNum);
        setRightPanelCollapsed(false);
        setErrorMsg("");
      } else {
        setErrorMsg(data?.error || "Could not load scripture passage.");
      }
    } catch (err) {
      const fallback = await resolvePassageClientFallback(newRef);
      if (fallback) {
        setCustomVerses(fallback.verses);
        setCustomReference(fallback.canonicalReference);
        setActiveVerseIndex(newVerseNum);
        setRightPanelCollapsed(false);
        setErrorMsg("");
      } else {
        console.warn("Navigation fetch failed:", err);
        setErrorMsg("Error navigating scripture reference.");
      }
    }
  };

  // Fetch topic/keywords, performing full Bible word search from Genesis to Revelation
  // Returns ~10-15 verses at a time, loading more as user scrolls.
  // Note: Only loads verses into the Bible panel, DOES NOT launch heavy exegesis until verse click!
  const triggerFetchTopicTheme = async (topicVal: string, page = 1, append = false) => {
    if (!topicVal.trim()) return;
    const cleanTopic = topicVal.trim();
    if (append) {
      setLoadingMoreTopicVerses(true);
    } else {
      setLoading(true);
      setErrorMsg("");
      setActiveTopicSearch(cleanTopic);
      setActiveVerseIndex(null); // No verse selected initially!
    }

    try {
      const response = await apiFetch("/api/study/topic-theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: cleanTopic, page, limit: 12 })
      });
      if (!response.ok) {
        throw new Error("Failed to search Bible registry.");
      }
      const data = await safeParseResponseJson<any>(response);
      if (data && data.valid && Array.isArray(data.verses) && data.verses.length > 0) {
        if (append) {
          setCustomVerses(prev => {
            const prevList = prev || [];
            const existingRefs = new Set(prevList.map((v: any) => v.reference));
            const newVerses = data.verses.filter((v: any) => !existingRefs.has(v.reference));
            return [...prevList, ...newVerses];
          });
        } else {
          setCustomVerses(data.verses);
          setCustomReference(`Topic: ${cleanTopic}`);
          const topTopicVerseRef = data.verses[0]?.reference;
          if (topTopicVerseRef) {
            panelSyncBus.publish("PASSAGE_LOADED", { reference: topTopicVerseRef, source: "STBAStudyMode" });
            panelSyncBus.publish("VERSE_SELECTED", {
              reference: topTopicVerseRef,
              verseNumber: data.verses[0]?.verseNumber,
              source: "STBAStudyMode"
            });
            panelSyncBus.publish("COMMENTARY_SYNC", {
              reference: topTopicVerseRef,
              verse: data.verses[0]?.verseNumber,
              source: "STBAStudyMode"
            });
          }
          showConfetti('search');
        }
        setTopicPage(page);
        setHasMoreTopicVerses(Boolean(data.hasMore));
        setTopicTotalVerses(typeof data.total === "number" ? data.total : data.verses.length);
        setTopicTotalOccurrences(typeof data.totalOccurrences === "number" ? data.totalOccurrences : null);
        setTopicHighlightTerms(Array.isArray(data.highlightTerms) ? data.highlightTerms : [cleanTopic]);
        setErrorMsg("");
      } else {
        if (!append) {
          setErrorMsg(data?.error || `No verses found for topic "${cleanTopic}". Try a different keyword.`);
        }
        setHasMoreTopicVerses(false);
      }
    } catch {
      if (!append) {
        setErrorMsg("Error executing Bible keyword search.");
      }
    } finally {
      if (append) {
        setLoadingMoreTopicVerses(false);
      } else {
        setLoading(false);
      }
    }
  };

  const handleLoadMoreTopicVerses = () => {
    if (hasMoreTopicVerses && !loadingMoreTopicVerses && activeTopicSearch) {
      triggerFetchTopicTheme(activeTopicSearch, topicPage + 1, true);
    }
  };

  // Scripture & Topic Search Handler with Search Field Priority & Intuitive Scripture Lookup
  const handleLoadExegesis = async (finalRef: string, finalTopic: string) => {
    const trimmedRef = (finalRef || "").trim();
    const trimmedTopic = (finalTopic || "").trim();

    // 1. Search Field Priority:
    // When both a Bible text and a topic are entered, prioritize the most recently used search field!
    let searchMode: 'ref' | 'topic' = 'ref';
    const lookup = trimmedRef ? parseScriptureLookup(trimmedRef) : null;

    if (trimmedRef && trimmedTopic) {
      if (lastActiveSearchField === 'ref') {
        searchMode = 'ref';
      } else {
        searchMode = 'topic';
      }
    } else if (trimmedTopic && !trimmedRef) {
      searchMode = 'topic';
    } else if (trimmedRef && !trimmedTopic) {
      searchMode = 'ref';
    } else {
      setErrorMsg("Please provide a scripture reference or search topic.");
      return;
    }

    if (searchMode === 'topic') {
      const topicVal = trimmedTopic;
      if (!topicVal) {
        setErrorMsg("Please enter a keyword or phrase in the Topic field.");
        return;
      }
      setTopicPage(1);
      setHasMoreTopicVerses(false);
      triggerFetchTopicTheme(topicVal, 1, false);
      return;
    }

    if (!lookup) {
      setErrorMsg(`Could not find Bible book or verse for "${trimmedRef}". Try a book name like "James 1" or "John 1:4".`);
      return;
    }

    // 2. Scripture-Specific Search:
    // - Vague reference ('J' / 'Genesis') -> defaults to Chapter 1:1-20
    // - Specific reference ('John 1:4' / 'James 1 2') -> loads the full chapter in Bible Reader & highlights that exact verse while syncing all tools to the verse
    // - Range ('James 1:2-27') -> displays all verses in the range
    const targetRef = lookup.isSingleVerse
      ? `${lookup.book} ${lookup.chapter}:1-${Math.max(20, lookup.startVerse)}`
      : lookup.canonicalRef;

    setLoading(true);
    setErrorMsg("");
    setActiveTopicSearch(null);
    setTopicTotalVerses(null);
    setTopicTotalOccurrences(null);
    setTopicHighlightTerms([]);

    const applyPassageResult = (passageData: { canonicalReference: string; verses: any[] }) => {
      setCustomVerses(passageData.verses);
      setCustomReference(passageData.canonicalReference);

      const pendingVerseStr = localStorage.getItem("stba_pending_verse_number");
      if (pendingVerseStr) {
        localStorage.removeItem("stba_pending_verse_number");
      }
      const pendingVerseNum = pendingVerseStr ? Number(pendingVerseStr) : NaN;
      const targetVerseNum = !Number.isNaN(pendingVerseNum) && pendingVerseNum > 0
        ? pendingVerseNum
        : (lookup?.startVerse || passageData.verses[0]?.verseNumber || null);

      if (targetVerseNum !== null) {
        setActiveVerseIndex(targetVerseNum);
        const syncRef = lookup?.isSingleVerse
          ? lookup.canonicalRef
          : passageData.canonicalReference;
        panelSyncBus.publish("PASSAGE_LOADED", { reference: syncRef, source: "STBAStudyMode" });
        panelSyncBus.publish("VERSE_SELECTED", { reference: syncRef, verseNumber: targetVerseNum, source: "STBAStudyMode" });
        panelSyncBus.publish("COMMENTARY_SYNC", { reference: syncRef, verse: targetVerseNum, source: "STBAStudyMode" });
        triggerBackgroundTheologicalSynthesis(syncRef, trimmedTopic || "Scripture Study");
      } else {
        setActiveVerseIndex(null);
      }

      showConfetti('search');
    };

    try {
      const passageRes = await apiFetch("/api/study/fetch-passage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: targetRef })
      });

      if (passageRes.ok) {
        const passageData = await safeParseResponseJson<any>(passageRes);
        if (passageData && passageData.valid && Array.isArray(passageData.verses) && passageData.verses.length > 0) {
          applyPassageResult(passageData);
          return;
        }
        const fallback = await resolvePassageClientFallback(targetRef);
        if (fallback) {
          applyPassageResult(fallback);
        } else {
          setErrorMsg(passageData?.error || "Could not parse scripture reference.");
        }
      } else {
        const fallback = await resolvePassageClientFallback(targetRef);
        if (fallback) {
          applyPassageResult(fallback);
        } else {
          setErrorMsg("Failed to fetch scripture passage.");
        }
      }
    } catch (err) {
      const fallback = await resolvePassageClientFallback(targetRef);
      if (fallback) {
        applyPassageResult(fallback);
      } else {
        setErrorMsg("Error loading scripture passage.");
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle guided exegesis step chat & structured CSMS coach evaluation
  const handleSendGuidedChat = async (options?: {
    stepIndex?: number;
    stepName?: string;
    customMessage?: string;
    reflectionSubmission?: {
      observation: string;
      keyTerm: string;
      keyTermDefinition: string;
      isInitialStepEvaluation?: boolean;
    };
    coachProfile?: CsmsCoachProfile;
  }): Promise<{ reply: string; assessment?: CsmsEvaluationAssessment } | null> => {
    if (!report) return null;
    const targetStep = typeof options?.stepIndex === "number" ? options.stepIndex : activeStepIndex;
    const currentInput = (options?.customMessage ?? chatInputs[targetStep] ?? "").trim();
    if (!currentInput) return null;

    const currentChats = stepChats[targetStep] || [];
    const updatedChats = [...currentChats, { sender: "user" as const, text: currentInput }];

    // Clear active text input when sending from the regular chat composer
    if (!options?.customMessage) {
      setChatInputs(prev => {
        const copy = [...prev];
        copy[targetStep] = "";
        return copy;
      });
    }

    setStepChats(prev => {
      const copy = [...prev];
      copy[targetStep] = updatedChats;
      return copy;
    });

    setChatLoading(true);
    const activeProfile = options?.coachProfile || loadCsmsCoachProfile(user?.email || "guest");

    try {
      const response = await apiFetch("/api/study/exegesis-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reference: report.reference,
          topic: report.topic,
          activeStep: targetStep,
          stepName: options?.stepName || `Step ${targetStep + 1}`,
          messages: updatedChats,
          reportContext: report,
          userName: user?.name || "Scholar",
          coachProfile: activeProfile,
          reflectionSubmission: options?.reflectionSubmission
        })
      });

      if (!response.ok) throw new Error("Dialogue failed");

      const resJson = await safeParseResponseJson<any>(response);
      if (!resJson || typeof resJson.reply !== "string") {
        throw new Error(resJson?.error || "Invalid dialogue payload");
      }
      setStepChats(prev => {
        const copy = [...prev];
        copy[targetStep] = [...updatedChats, { sender: "ai", text: resJson.reply }];
        return copy;
      });
      return {
        reply: resJson.reply,
        assessment: resJson.assessment
      };
    } catch (e) {
      const fallbackAssessment = options?.reflectionSubmission
        ? computeLocalStepAssessment(
            targetStep,
            options.reflectionSubmission.observation,
            options.reflectionSubmission.keyTerm,
            options.reflectionSubmission.keyTermDefinition
          )
        : undefined;
      const delayReply = `### Exegetical Coach Reflection — Step ${targetStep + 1} (${report.reference})
- **Observation Logged:** Your reflection has been recorded and aligns with active, Scripture-first study (*Isaiah 28:10*).
- **Hermeneutical Reminder:** Continue testing every key term against its historical-grammatical context and Seventh-day Adventist sanctuary harmony.
- **Next Step:** Compare your observations with the Scholar's Reference below, then advance to the next stage.`;
      setStepChats(prev => {
        const copy = [...prev];
        copy[targetStep] = [...updatedChats, { sender: "ai", text: delayReply }];
        return copy;
      });
      return {
        reply: delayReply,
        assessment: fallbackAssessment
      };
    } finally {
      setChatLoading(false);
    }
  };

  // Save active study session properties to localStorage
  useEffect(() => {
    const userKey = user?.email || "guest";
    localStorage.setItem(`stba_queryRef_${userKey}`, queryRef);
    localStorage.setItem(`stba_queryTopic_${userKey}`, queryTopic);
    localStorage.setItem(`stba_activeRightTab_${userKey}`, activeRightTab);
    localStorage.setItem(`stba_rightPanelCollapsed_${userKey}`, rightPanelCollapsed ? "true" : "false");
    
    if (report) {
      localStorage.setItem(`stba_last_study_report_${userKey}`, JSON.stringify(report));
    } else {
      localStorage.removeItem(`stba_last_study_report_${userKey}`);
    }
    
    if (customReference) {
      localStorage.setItem(`stba_customReference_${userKey}`, customReference);
    } else {
      localStorage.removeItem(`stba_customReference_${userKey}`);
    }

    if (customVerses) {
      localStorage.setItem(`stba_customVerses_${userKey}`, JSON.stringify(customVerses));
    } else {
      localStorage.removeItem(`stba_customVerses_${userKey}`);
    }

    // Save newly tracked study workspace states
    localStorage.setItem(`stba_activeVerseIndex_${userKey}`, activeVerseIndex !== null ? String(activeVerseIndex) : "null");
    localStorage.setItem(`stba_activeStepIndex_${userKey}`, String(activeStepIndex));
    localStorage.setItem(`stba_chatInputs_${userKey}`, JSON.stringify(chatInputs));
    localStorage.setItem(`stba_stepChats_${userKey}`, JSON.stringify(stepChats));
    localStorage.setItem(`stba_theme_${userKey}`, theme);
    localStorage.setItem(`stba_bibleFontSize_v3_${userKey}`, String(bibleFontSize));
    localStorage.setItem(`stba_notebookFontSize_v2_${userKey}`, String(notebookFontSize));
    localStorage.setItem(`stba_leftPaneWidth_${userKey}`, String(leftPaneWidth));

  }, [
    queryRef, 
    queryTopic, 
    report, 
    customReference, 
    customVerses, 
    activeRightTab, 
    rightPanelCollapsed, 
    activeVerseIndex,
    activeStepIndex,
    chatInputs,
    stepChats,
    theme,
    bibleFontSize,
    leftPaneWidth,
    user
  ]);

  // Continuously sync Elder Stephen persistent session intelligence and state manager
  useEffect(() => {
    setStudyMode("Study");
    const activePassage = report?.reference || queryRef || "General Passage";
    const activeTopic = report?.topic || queryTopic || (activePassage !== "General Passage" ? `Exegesis on ${activePassage}` : "Scripture Study");
    setCurrentPassage(activePassage);
    setCurrentTopic(activeTopic, activePassage);
    ElderStephenMemoryEngine.syncSessionContext(activePassage, activeStepIndex, activeRightTab);
  }, [report, queryRef, queryTopic, activeStepIndex, activeRightTab, setStudyMode, setCurrentPassage, setCurrentTopic]);

  const location = useLocation();

  // Restore persisted state on mount or route changes with query parameters
  useEffect(() => {
    const userKey = user?.email || "guest";

    // Read URL search query parameters if available
    const searchParams = new URLSearchParams(location.search || window.location.hash.split("?")[1] || "");
    const urlRef = searchParams.get("ref");
    const urlTool = searchParams.get("tool");
    const urlDay = searchParams.get("day");

    const pendingRef = urlRef || localStorage.getItem("stba_pending_search_ref");
    const pendingTopic = localStorage.getItem("stba_pending_search_topic") || "";
    const pendingTool = urlTool || localStorage.getItem("stba_pending_search_tool");
    const pendingDay = urlDay ?? localStorage.getItem("stba_pending_day_index");

    if (pendingDay !== null && pendingDay !== undefined && pendingDay !== "") {
      localStorage.removeItem("stba_pending_day_index");
      const parsedDay = Number(pendingDay);
      if (!Number.isNaN(parsedDay) && parsedDay >= 0 && parsedDay < 7) {
        setSelectedDayIndex(parsedDay);
      }
    }

    if (pendingRef) {
      localStorage.removeItem("stba_pending_search_ref");
      localStorage.removeItem("stba_pending_search_topic");
      localStorage.removeItem("stba_pending_search_tool");
      
      setQueryRef(pendingRef);
      setQueryTopic(pendingTopic);
      setCustomReference(null);
      setCustomVerses(null);
      setReport(null);
      setActiveStepIndex(0);
      setChatInputs(Array(7).fill(""));
      setStepChats(Array(7).fill([]));
      setActiveVerseIndex(null);
      
      // If tool is specified (e.g. "syllabus" or "visual" from Study Deeper in Sabbath School), activate that tab
      const targetToolTab = (pendingTool === "visual" || urlTool === "visual")
        ? "visual"
        : (pendingTool === "syllabus" || urlTool === "syllabus")
        ? "syllabus"
        : (pendingTool || "syllabus");
      setActiveRightTab(targetToolTab as any);
      setViewMode("split");
      setRightPanelCollapsed(false);
      
      localStorage.setItem(`stba_queryRef_${userKey}`, pendingRef);
      localStorage.setItem(`stba_queryTopic_${userKey}`, pendingTopic);
      localStorage.setItem(`stba_activeRightTab_${userKey}`, targetToolTab);
      localStorage.setItem(`stba_activeStepIndex_${userKey}`, "0");
      localStorage.setItem(`stba_chatInputs_${userKey}`, JSON.stringify(Array(7).fill("")));
      localStorage.setItem(`stba_stepChats_${userKey}`, JSON.stringify(Array(7).fill([])));
      localStorage.setItem(`stba_activeVerseIndex_${userKey}`, "null");

      // Auto load the exegesis study workspace & trigger automatic search
      setTimeout(() => {
        setLastActiveSearchField("ref");
        handleLoadExegesis(pendingRef, pendingTopic);
      }, 80);
    } else if (pendingTool === "syllabus" || urlTool === "syllabus") {
      localStorage.removeItem("stba_pending_search_tool");
      setActiveRightTab("syllabus");
      setViewMode("split");
      setRightPanelCollapsed(false);
    } else {
      const savedHeaderCollapsed = localStorage.getItem(`stba_globalHeaderCollapsed_${userKey}`);
      if (savedHeaderCollapsed !== null) {
        setGlobalHeaderCollapsedState(savedHeaderCollapsed === "true");
      }
    }
  }, [user, location.search, location.key]);

  // Listen for direct Study Deeper custom events while already in STBAStudyMode
  useEffect(() => {
    const handleStudyDeeperEvent = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail) return;
      if (typeof detail.dayIndex === "number" && detail.dayIndex >= 0 && detail.dayIndex < 7) {
        setSelectedDayIndex(detail.dayIndex);
      }
      if (typeof detail.verseNumber === "number" && detail.verseNumber > 0) {
        localStorage.setItem("stba_pending_verse_number", String(detail.verseNumber));
      }
      setActiveRightTab("syllabus");
      setViewMode("split");
      setRightPanelCollapsed(false);
      if (detail.reference) {
        setQueryRef(detail.reference);
        setLastActiveSearchField("ref");
        handleLoadExegesis(detail.reference, detail.topic || "");
      }
    };
    window.addEventListener("stba-open-study-deeper", handleStudyDeeperEvent);
    return () => window.removeEventListener("stba-open-study-deeper", handleStudyDeeperEvent);
  }, []);

  const TOOL_TABS = [
    { id: "csms", label: "CSMS Guide", icon: Compass },
    { id: "stephen", label: "Elder Stephen", icon: MessageSquare },
    { id: "notebook", label: "My Notebook", icon: FileText },
    { id: "word", label: "Word Study", icon: Search },
    { id: "xref", label: "Cross-References", icon: Layers },
    { id: "visual", label: "Bible Reader", icon: Volume2 },
    { id: "review", label: " SDA Commentary", icon: BookOpen },
    { id: "syllabus", label: "Daily Syllabus", icon: BookMarked },
  ];

  return (
    <div className={`w-full h-full max-h-full flex flex-col font-sans transition-colors duration-150 relative overflow-hidden ${
      theme === "dark" ? "bg-[#0D1117] text-[#E6EDF2]" : "bg-[#F4EFE6] text-[#222]"
    }`}>
      {/* 1. TOP CONTROL BAR - ALWAYS VISIBLE */}
      <header className={`p-3 border-b flex flex-row items-center justify-between gap-2 select-none shrink-0 ${
        theme === "dark" ? "bg-[#161B22] border-[#30363D]" : "bg-[#FFF] border-[#E5DFD5] shadow-xs"
      }`}>
        {/* Title Row */}
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-5 h-5 text-[#C9973A] shrink-0" />
          <h1 className="font-serif text-xs sm:text-base font-extrabold tracking-tight uppercase truncate">
            <span className="md:hidden">STBA Workspace</span>
            <span className="hidden md:inline">STBA Study Workspace</span>
          </h1>
        </div>

        {/* Right workspace accessories toggles (Theme, Storage & Sync, ViewModeToggle, Expand/Collapse Toggle) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Client Storage & Offline Sync Engine */}
          <button
            onClick={() => setStorageModalOpen(true)}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
              theme === "dark" 
                ? "bg-[#1E2530] border-[#2C3545] text-amber-400 hover:border-amber-500/50" 
                : "bg-gray-100 border-gray-300 text-amber-800 hover:border-amber-400"
            }`}
            title="STBA Client Storage & Panel Synchronization Engine"
          >
            <Database className="w-4 h-4 text-amber-500" />
            <span className="hidden xl:inline text-xs font-medium">Sync & Cache</span>
          </button>

          {/* Theme Switcher Button */}
          <button
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
              theme === "dark" ? "bg-[#1E2530] border-[#2C3545] text-amber-500" : "bg-gray-100 border-gray-300 text-gray-800"
            }`}
            title="Toggle theme visual modes"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Top-level View Mode Toggle */}
          <ViewModeToggle
            viewMode={viewMode}
            setViewMode={setViewMode}
            theme={theme}
            compact={true}
          />

          {/* Expand / Collapse Workspace Tools section button */}
          <button
            onClick={() => setGlobalHeaderCollapsed(!globalHeaderCollapsed)}
            className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center shrink-0 ${
              theme === "dark" 
                ? "bg-[#1C212B] border-gray-800 text-gray-300 hover:text-[#C9A86A] hover:border-[#C9A86A]/40" 
                : "bg-white border-stone-200 text-gray-600 hover:text-[#C9A86A] hover:border-[#C9A86A]/40"
            }`}
            title={globalHeaderCollapsed ? "Expand Workspace Tools" : "Collapse Workspace Tools"}
          >
            {globalHeaderCollapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* 3. TOOLBAR NAV SHORTCUTS (PREMIUM GOLD-TRIMMED SINGLE HORIZONTAL LINE) */}
      {!globalHeaderCollapsed && (
        <section className={`px-3 sm:px-4 py-2 sm:py-2.5 border-b flex flex-col gap-2 items-center justify-center w-full select-none ${
          theme === "dark" ? "bg-[#090C10] border-[#21262D]" : "bg-[#081528] border-[#DFC57B]/30"
        }`}>
          {/* Centered Golden Header */}
          <div className="flex items-center justify-center w-full text-center text-[11px] select-none">
            <span className="font-mono text-[#DFC57B] font-bold uppercase tracking-widest drop-shadow-xs">
              WORKSPACE TOOLS
            </span>
          </div>

          {/* Tool Buttons: Single Horizontal Row with Gold Trim and Smooth 2-3px Lift Hover Effect */}
          <div className="flex flex-row flex-nowrap items-center justify-start gap-2 sm:gap-2.5 overflow-x-auto no-scrollbar w-full max-w-7xl py-1 px-3 scroll-smooth">
            {TOOL_TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeRightTab === tab.id && viewMode !== "bible";
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabClick(tab.id as any)}
                  className={`shrink-0 flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl sm:rounded-2xl text-xs font-sans font-semibold transition-all duration-200 ease-out cursor-pointer border select-none hover:-translate-y-[2.5px] hover:shadow-[0_4px_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.98] ${
                    isActive
                      ? "bg-[#0d3060] text-white border-[#DFC57B] shadow-[0_0_12px_rgba(223,197,123,0.35)] ring-1 ring-[#DFC57B]"
                      : "bg-[#06162c] text-stone-200 border-[#DFC57B]/70 hover:border-[#F3CF65] hover:bg-[#0d3060]/70 hover:text-white"
                  }`}
                  title={tab.label}
                >
                  <Icon className="w-4 h-4 text-[#DFC57B] shrink-0 drop-shadow-[0_0_4px_rgba(223,197,123,0.4)]" />
                  <span className="whitespace-nowrap tracking-wide">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. MAIN STAGE LAYOUT */}
      <main
        className="flex-1 w-full flex flex-col md:flex-row overflow-hidden relative overscroll-x-none touch-pan-y"
        onTouchStart={handleMobileSwipeStart}
        onTouchMove={handleMobileSwipeMove}
        onTouchEnd={handleMobileSwipeEnd}
      >
        {/* Mobile live edge-peek preview card as you pull the next/previous screen out */}
        {isMobile && mobileSwipePreviewLabel && Math.abs(mobileSwipeOffsetX) > 16 && (
          <div
            className={`pointer-events-none fixed top-1/2 -translate-y-1/2 z-40 px-3.5 py-2.5 rounded-2xl bg-[#06162c]/95 backdrop-blur-xl border border-[#DFC57B]/50 shadow-[0_10px_30px_rgba(0,0,0,0.5)] flex items-center gap-2 text-xs font-sans font-bold text-[#F3CF65] ${
              mobileSwipePreviewLabel.side === "right" ? "right-3" : "left-3"
            }`}
            style={{
              opacity: Math.min(1, Math.abs(mobileSwipeOffsetX) / 70),
            }}
          >
            {mobileSwipePreviewLabel.side === "left" && <ChevronLeft className="w-4 h-4 shrink-0" />}
            <span>{mobileSwipePreviewLabel.label}</span>
            {mobileSwipePreviewLabel.side === "right" && <ChevronRight className="w-4 h-4 shrink-0" />}
          </div>
        )}

        <div
          className="flex-1 w-full h-full flex flex-col md:flex-row overflow-hidden relative"
          style={
            isMobile && (mobileSwipeOffsetX !== 0 || mobileSwipeTransitioning)
              ? {
                  transform: `translate3d(${mobileSwipeOffsetX}px, 0, 0)`,
                  transition: mobileSwipeTransitioning
                    ? "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)"
                    : "none",
                  willChange: "transform",
                }
              : undefined
          }
        >
        
        {/* Left parallel Bible reader wrapper */}
        {viewMode !== "tools" && (
          <div 
            style={
              viewMode === "bible"
                ? { width: "100%", height: "100%" }
                : isMobile 
                  ? { height: "45%" } 
                  : { width: `${leftPaneWidth}%` }
            } 
            className={`w-full flex flex-col overflow-hidden border-none ${
              viewMode === "bible" ? "h-full" : "md:h-full"
            }`}
          >
            <ParallelBibleReader
              reference={customReference || (report ? report.reference : "")}
              topic={customReference ? (customReference.startsWith("Topic:") ? customReference : "Custom Scripture Study") : (report ? report.topic : "")}
              report={report}
              translationsFromReport={customReference ? undefined : (report ? report.step1.translations : undefined)}
              customVerses={customVerses || undefined}
              activeVerseIndex={activeVerseIndex}
              setActiveVerseIndex={setActiveVerseIndex}
              onVerseSelect={handleVerseSelect}
              isExegesisSynthesizing={isExegesisSynthesizing}
              synthesizingVerseRef={synthesizingVerseRef}
              onAddNoteFromText={handleAddNoteFromText}
              onSendToElderStephen={handleSendToStephen}
              onWordStudyTrigger={handleWordStudyTrigger}
              onBiblicalNameTrigger={handleBiblicalNameTrigger}
              theme={theme}
              bibleFontSize={bibleFontSize}
              setBibleFontSize={setBibleFontSize}
              viewMode={viewMode}
              setViewMode={setViewMode}
              onSelectTrack={(ref, tp) => {
                setQueryRef(ref);
                setQueryTopic(tp || "");
                handleLoadExegesis(ref, tp || "");
              }}
              onNavigateVerse={handleNavigateVerse}
              queryRef={queryRef}
              setQueryRef={(val) => {
                setQueryRef(val);
                setLastActiveSearchField('ref');
              }}
              queryTopic={queryTopic}
              setQueryTopic={(val) => {
                setQueryTopic(val);
                setLastActiveSearchField('topic');
              }}
              lastActiveSearchField={lastActiveSearchField}
              setLastActiveSearchField={setLastActiveSearchField}
              onLoadMoreTopicVerses={handleLoadMoreTopicVerses}
              hasMoreTopicVerses={hasMoreTopicVerses}
              loadingMoreTopicVerses={loadingMoreTopicVerses}
              isTopicSearchActive={Boolean(activeTopicSearch)}
              topicTotalVerses={topicTotalVerses}
              topicTotalOccurrences={topicTotalOccurrences}
              topicHighlightTerms={topicHighlightTerms}
              handleLoadExegesis={handleLoadExegesis}
              loading={loading}
              errorMsg={errorMsg}
              globalHeaderCollapsed={globalHeaderCollapsed}
              setGlobalHeaderCollapsed={setGlobalHeaderCollapsed}
            />
          </div>
        )}

        {/* DRAGGABLE RESIZE DIVIDER HANDLE - Seamless matching edges, no white lines */}
        {viewMode === "split" && !isMobile && (
          <div
            onMouseDown={startResizing}
            className={`w-1.5 sm:w-2 group select-none cursor-col-resize h-full transition-colors duration-150 flex-shrink-0 z-30 relative flex items-center justify-center border-none ${
              isResizing 
                ? "bg-[#C9973A]/25" 
                : theme === "dark" 
                  ? "bg-[#0D1117] hover:bg-[#C9973A]/20" 
                  : "bg-[#ECE6DC] hover:bg-[#C9973A]/20"
            }`}
            title="Drag to resize panels"
          >
            {/* Seamless, consistent grip handle matching app design */}
            <div 
              className={`h-8 w-0.5 sm:w-1 rounded-full transition-all duration-150 ${
                isResizing 
                  ? "bg-[#C9973A] scale-y-125" 
                  : "bg-[#C9973A]/40 group-hover:bg-[#C9973A] group-hover:scale-y-110"
              }`}
            />
          </div>
        )}

        {/* Mobile horizontal divider between panels - seamless, no white lines */}
        {viewMode === "split" && isMobile && (
          <div className={`w-full h-1.5 flex items-center justify-center shrink-0 border-none select-none ${
            theme === "dark" ? "bg-[#0D1117]" : "bg-[#ECE6DC]"
          }`}>
            <div className="w-8 h-0.5 rounded-full bg-[#C9973A]/40" />
          </div>
        )}

        {/* Right tools dynamic selection panel */}
        {viewMode !== "bible" && (
          <div 
            style={
              viewMode === "tools"
                ? { width: "100%", height: "100%" }
                : isMobile 
                  ? { height: "55%" } 
                  : { width: `${100 - leftPaneWidth}%` }
            } 
            className={`w-full flex flex-col overflow-hidden select-none transition-all duration-150 border-none ${
              viewMode === "tools" ? "h-full" : "md:h-full"
            } ${
              theme === "dark" ? "bg-[#161B22]" : "bg-[#FCFAF7]"
            }`}
          >
            {/* Background Theological Synthesis Live Status Indicator */}
            {isExegesisSynthesizing && (
              <div className="px-4 py-2.5 bg-gradient-to-r from-amber-500/15 via-[#C9973A]/25 to-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2 shrink-0 select-none shadow-xs">
                <div className="flex items-center gap-2 text-xs font-mono text-amber-500 dark:text-amber-400 font-bold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C9973A] shrink-0" />
                  <span>Synthesizing 7-step theological exegesis for <strong className="text-white dark:text-amber-300 font-extrabold">{synthesizingVerseRef}</strong> in background...</span>
                </div>
                <span className="text-[10px] font-mono text-amber-400/80 uppercase tracking-wider hidden sm:inline">
                  Elder Stephen Active
                </span>
              </div>
            )}

            {/* Topic Search Active information block removed from UI per user specification while preserving all underlying activeTopicSearch logic and background synthesis */}

            <div className="flex-1 overflow-hidden relative">
              {/* Persistent Elder Stephen Commentary — Stays mounted across tab switches so live audio, WebSocket, and dynamic guidance never stop */}
              <div className={`w-full h-full overflow-hidden stba-font-scaled ${activeRightTab === "stephen" ? "block" : "hidden"}`} style={{ ["--stba-body-font-size" as any]: `${bibleFontSize}px` }}>
                <ElderStephenCommentary
                  report={report}
                  activeVerseIndex={activeVerseIndex}
                  activeStepIndex={activeStepIndex}
                  setActiveStepIndex={setActiveStepIndex}
                  chatInputs={chatInputs}
                  setChatInputs={setChatInputs}
                  stepChats={stepChats}
                  setStepChats={setStepChats}
                  handleSendChat={handleSendGuidedChat}
                  onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                  theme={theme}
                  userProfile={user}
                  stephenPendingPrompt={stephenPendingPrompt}
                  clearStephenPendingPrompt={() => setStephenPendingPrompt("")}
                  currentPassageRef={report?.reference || queryRef || customReference || ""}
                  onNavigateTab={(tab) => handleTabChange(tab as any)}
                  autoStartLive={stephenAutoStartLive}
                  onLiveStarted={() => setStephenAutoStartLive(false)}
                  activeWorkspaceTool={activeRightTab}
                />
              </div>

              {/* Persistent Background-Synced Workspace Tools — stay mounted so SDA Commentary, CSMS Guide, Word Study, and Cross-Reference pre-sync in the background and open instantaneously without blank screens */}
              <div className={`w-full h-full overflow-hidden stba-font-scaled ${activeRightTab === "csms" ? "block" : "hidden"}`} style={{ ["--stba-body-font-size" as any]: `${bibleFontSize}px` }}>
                <CSMSActiveRecall
                  report={report}
                  activeVerseIndex={activeVerseIndex}
                  activeStepIndex={activeStepIndex}
                  setActiveStepIndex={setActiveStepIndex}
                  chatInputs={chatInputs}
                  setChatInputs={setChatInputs}
                  stepChats={stepChats}
                  setStepChats={setStepChats}
                  handleSendChat={handleSendGuidedChat}
                  onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                  theme={theme}
                  userProfile={user}
                  chatLoading={chatLoading}
                  onNavigateTab={(tab) => handleTabChange(tab as any)}
                />
              </div>

              <div className={`w-full h-full overflow-hidden stba-font-scaled ${activeRightTab === "word" ? "block" : "hidden"}`} style={{ ["--stba-body-font-size" as any]: `${bibleFontSize}px` }}>
                <WordStudy
                  report={report}
                  customVerses={customVerses}
                  activeVerseIndex={activeVerseIndex}
                  activeStepIndex={activeStepIndex}
                  setActiveStepIndex={setActiveStepIndex}
                  chatInputs={chatInputs}
                  setChatInputs={setChatInputs}
                  stepChats={stepChats}
                  setStepChats={setStepChats}
                  handleSendChat={handleSendGuidedChat}
                  onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                  theme={theme}
                  selectedWord={selectedWord}
                  setSelectedWord={setSelectedWord}
                  setActiveVerseIndex={setActiveVerseIndex}
                />
              </div>

              <div className={`w-full h-full overflow-hidden stba-font-scaled ${activeRightTab === "xref" ? "block" : "hidden"}`} style={{ ["--stba-body-font-size" as any]: `${bibleFontSize}px` }}>
                <CrossReferenceEngine
                  report={report}
                  customVerses={customVerses}
                  currentPassageRef={customReference || report?.reference || queryRef || ""}
                  activeVerseIndex={activeVerseIndex}
                  activeStepIndex={activeStepIndex}
                  setActiveStepIndex={setActiveStepIndex}
                  chatInputs={chatInputs}
                  setChatInputs={setChatInputs}
                  stepChats={stepChats}
                  setStepChats={setStepChats}
                  handleSendChat={handleSendGuidedChat}
                  onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                  theme={theme}
                />
              </div>

              <div className={`w-full h-full overflow-hidden ${activeRightTab === "review" ? "block" : "hidden"}`}>
                <SDABibleCommentary
                  report={report}
                  activeVerseIndex={activeVerseIndex}
                  activeStepIndex={activeStepIndex}
                  setActiveStepIndex={setActiveStepIndex}
                  chatInputs={chatInputs}
                  setChatInputs={setChatInputs}
                  stepChats={stepChats}
                  setStepChats={setStepChats}
                  handleSendChat={handleSendGuidedChat}
                  onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                  theme={theme}
                  bibleFontSize={bibleFontSize}
                  setBibleFontSize={setBibleFontSize}
                  currentPassageRef={customReference || report?.reference || queryRef || ""}
                  onNavigateTab={(tab) => handleTabChange(tab as any)}
                />
              </div>

              {activeRightTab !== "stephen" &&
                activeRightTab !== "csms" &&
                activeRightTab !== "word" &&
                activeRightTab !== "xref" &&
                activeRightTab !== "review" && (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeRightTab}
                    initial={{ opacity: 0, x: 10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -10 }}
                    transition={{ duration: 0.12 }}
                    className="w-full h-full overflow-hidden"
                  >
                  {activeRightTab === "notebook" && (
                    <STBANotebook
                      report={report}
                      activeVerseIndex={activeVerseIndex}
                      setActiveVerseIndex={setActiveVerseIndex}
                      activeStepIndex={activeStepIndex}
                      setActiveStepIndex={setActiveStepIndex}
                      chatInputs={chatInputs}
                      setChatInputs={setChatInputs}
                      stepChats={stepChats}
                      handleSendChat={handleSendGuidedChat}
                      onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                      theme={theme}
                      addedNoteText={addedNoteText}
                      addedNoteRef={addedNoteRef}
                      clearAddedNoteInline={() => { setAddedNoteText(""); setAddedNoteRef(""); }}
                      notebookFontSize={notebookFontSize}
                      setNotebookFontSize={setNotebookFontSize}
                    />
                  )}

                  {activeRightTab === "visual" && (
                    <VisualReaderTools
                      report={report}
                      activeVerseIndex={activeVerseIndex}
                      activeStepIndex={activeStepIndex}
                      setActiveStepIndex={setActiveStepIndex}
                      chatInputs={chatInputs}
                      setChatInputs={setChatInputs}
                      stepChats={stepChats}
                      handleSendChat={handleSendGuidedChat}
                      onReferenceChange={(ref) => handleLoadExegesis(ref, "")}
                      theme={theme}
                      bibleFontSize={bibleFontSize}
                      setBibleFontSize={setBibleFontSize}
                      selectedBiblicalName={selectedBiblicalName}
                    />
                  )}

                  {activeRightTab === "syllabus" && (
                    <div className="w-full h-full overflow-hidden stba-font-scaled" style={{ ["--stba-body-font-size" as any]: `${bibleFontSize}px` }}>
                    <SyllabusModeView
                      report={report}
                      activeVerseIndex={activeVerseIndex}
                      activeStepIndex={activeStepIndex}
                      setActiveStepIndex={setActiveStepIndex}
                      chatInputs={chatInputs}
                      setChatInputs={setChatInputs}
                      stepChats={stepChats}
                      handleSendChat={handleSendGuidedChat}
                      onReferenceChange={(ref) => {
                        setQueryRef(ref);
                        setLastActiveSearchField("ref");
                        if (viewMode === "tools") {
                          setViewMode(isCompactViewport() ? "bible" : "split");
                        }
                        handleLoadExegesis(ref, "");
                      }}
                      theme={theme}
                      currentPassageRef={customReference || report?.reference || queryRef}
                    />
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
          </div>
        )}
        </div>
      </main>

      {/* Non-Intrusive First-Time Mobile STBA Workspace Walkthrough (4 Quick Steps) */}
      <AnimatePresence>
        {showMobileWorkspaceHint && isMobile && (() => {
          const steps = [
            {
              title: "Switch Bible & Tools View",
              desc: "Tap Bible View, Tools View, or the workspace dropdown above to jump straight between Scripture and your study tools.",
              pointer: "👆",
              dir: "up" as const,
              posClass: "top-[104px] left-1/2 -translate-x-1/2",
            },
            {
              title: "Slide From the Right Edge",
              desc: "Swipe left from the right side of the screen to glide smoothly through CSMS Guide, Elder Stephen, Word Study, and Commentary.",
              pointer: "👉",
              dir: "right" as const,
              posClass: "top-1/2 -translate-y-1/2 right-3",
            },
            {
              title: "Theme Lighting",
              desc: "Tap the sun/moon lighting button in the top bar anytime to switch between Day and Night study lighting.",
              pointer: "👆",
              dir: "up" as const,
              posClass: "top-[72px] right-3",
            },
            {
              title: "Quick Notes",
              desc: "Tap Quick Notes in your workspace bar to jot down reflections and save verses straight to your Notebook.",
              pointer: "👆",
              dir: "up" as const,
              posClass: "top-[104px] right-3",
            },
          ];
          const cur = steps[Math.min(mobileHintStep, steps.length - 1)];
          const isLast = mobileHintStep >= steps.length - 1;
          return (
            <div className="fixed inset-0 z-[900] pointer-events-none lg:hidden">
              <motion.div
                key={`mobile-hint-${mobileHintStep}`}
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                className={`pointer-events-auto fixed ${cur.posClass} w-[280px] max-w-[90vw] rounded-2xl bg-[#0B1221]/95 backdrop-blur-md border border-[#C9973A]/75 text-[#F4EFE6] p-3.5 shadow-2xl`}
              >
                <div className="flex items-start gap-2.5">
                  <motion.span
                    animate={cur.dir === "right" ? { x: [0, 6, 0] } : { y: [0, -5, 0] }}
                    transition={{ repeat: Infinity, duration: 1.25, ease: "easeInOut" }}
                    className="text-lg leading-none mt-0.5 shrink-0 select-none"
                    aria-hidden="true"
                  >
                    {cur.pointer}
                  </motion.span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#F3CF65]">{cur.title}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {mobileHintStep + 1}/{steps.length}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200 leading-relaxed mt-1">
                      {cur.desc}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={dismissMobileWorkspaceHint}
                    className="text-[11px] text-slate-400 hover:text-white px-2 py-1 rounded-md cursor-pointer"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isLast) {
                        dismissMobileWorkspaceHint();
                      } else {
                        setMobileHintStep((n) => n + 1);
                      }
                    }}
                    className="px-3 py-1 rounded-lg bg-[#C9973A] hover:bg-[#d8a542] text-[#0B1221] font-bold text-[11px] cursor-pointer"
                  >
                    {isLast ? "Got It" : "Next →"}
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

      {/* Storage and Cross-Panel Synchronization Modal */}
      <StorageManagerModal 
        isOpen={storageModalOpen} 
        onClose={() => setStorageModalOpen(false)} 
        theme={theme} 
      />
    </div>
  );
}
