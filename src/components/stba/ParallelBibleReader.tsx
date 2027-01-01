import React, { useRef, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ParallelVerse, getParallelVerses } from "./bibleData";
import { Copy, FileText, BookOpen, MessageSquare, BookMarked, Sparkles, Volume2, Pause, Eraser, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Brain, Search, Loader2, ChevronUp, ChevronDown, Play, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { HighlightItem } from "../../types/notebook";
import { fetchHighlightsFromSupabase, saveHighlightToSupabase, deleteHighlightFromSupabase } from "../../lib/notebookSync";
import { getElderStephenVoice } from "./RightPaneTools";
import { getPreviousChapter, getNextChapter, getChapterMetadata, getScriptureAutocomplete } from "./bibleMetadata";
import { BIBLICAL_NAMES_DICTIONARY, BiblicalName, lookupBiblicalName } from "./biblicalNames";
import { ViewModeToggle, ViewMode } from "./ViewModeToggle";
import { panelSyncBus } from "../../lib/storage/panelSyncChannel";
import { stbaStorage } from "../../lib/storage/indexedDbClient";
import { TieredHighlightDropdown, getHighlightInlineStyle } from "./HighlightDropdownMenu";
import { apiFetch, safeParseResponseJson } from "../../lib/apiFetch";
import { decodeAndCleanGeminiPcm, sanitizeVerbatimSpeechText } from "../../utils/cleanGeminiAudio";
import {
  playGeminiSpeech,
  stopActiveGeminiSpeech,
  unlockGeminiSpeechAudio,
  prefetchGeminiSpeech,
  playInstantNamePronunciation,
  prefetchNamePronunciation
} from "../../utils/geminiSpeechPlayer";
import { addScriptureToRecallQueue } from "../../utils/recallScheduler";

interface ParallelBibleReaderProps {
  reference: string;
  topic?: string;
  report?: any;
  translationsFromReport?: { version: string; text: string }[];
  customVerses?: ParallelVerse[];
  activeVerseIndex: number | null;
  setActiveVerseIndex: (idx: number | null) => void;
  onVerseSelect?: (verseNumber: number, verseReference: string, verse: any) => void;
  isExegesisSynthesizing?: boolean;
  synthesizingVerseRef?: string;
  onAddNoteFromText?: (text: string, refNotes: string) => void;
  onSendToElderStephen?: (text: string) => void;
  onWordStudyTrigger?: (word: string) => void;
  onBiblicalNameTrigger?: (name: string) => void;
  theme: "light" | "dark";
  bibleFontSize?: number;
  setBibleFontSize?: (size: number) => void;
  viewMode?: ViewMode;
  setViewMode?: (mode: ViewMode) => void;
  onSelectTrack?: (ref: string, topic: string) => void;
  onNavigateVerse?: (newRef: string, newVerseNum: number) => void;
  queryRef?: string;
  setQueryRef?: (val: string) => void;
  queryTopic?: string;
  setQueryTopic?: (val: string) => void;
  lastActiveSearchField?: 'ref' | 'topic';
  setLastActiveSearchField?: (field: 'ref' | 'topic') => void;
  onLoadMoreTopicVerses?: () => void;
  hasMoreTopicVerses?: boolean;
  loadingMoreTopicVerses?: boolean;
  isTopicSearchActive?: boolean;
  topicTotalVerses?: number | null;
  topicTotalOccurrences?: number | null;
  topicHighlightTerms?: string[];
  handleLoadExegesis?: (ref: string, topic: string) => void;
  loading?: boolean;
  errorMsg?: string;
  globalHeaderCollapsed?: boolean;
  setGlobalHeaderCollapsed?: (val: boolean) => void;
}

export const ParallelBibleReader: React.FC<ParallelBibleReaderProps> = ({
  reference,
  topic,
  report,
  translationsFromReport,
  customVerses,
  activeVerseIndex,
  setActiveVerseIndex,
  onVerseSelect,
  isExegesisSynthesizing = false,
  synthesizingVerseRef = "",
  onAddNoteFromText,
  onSendToElderStephen,
  onWordStudyTrigger,
  onBiblicalNameTrigger,
  theme,
  bibleFontSize,
  setBibleFontSize,
  viewMode,
  setViewMode,
  onSelectTrack,
  onNavigateVerse,
  queryRef = "",
  setQueryRef,
  queryTopic = "",
  setQueryTopic,
  lastActiveSearchField = 'ref',
  setLastActiveSearchField,
  onLoadMoreTopicVerses,
  hasMoreTopicVerses = false,
  loadingMoreTopicVerses = false,
  isTopicSearchActive = false,
  topicTotalVerses = null,
  topicTotalOccurrences = null,
  topicHighlightTerms = [],
  handleLoadExegesis,
  loading = false,
  errorMsg = "",
  globalHeaderCollapsed = false,
  setGlobalHeaderCollapsed
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { user } = useApp();
  const [verses, setVerses] = useState<ParallelVerse[]>([]);
  const [allHighlights, setAllHighlights] = useState<HighlightItem[]>([]);
  const [selectedVersions, setSelectedVersions] = useState<string[]>(["KJV"]);
  const [refDropdownOpen, setRefDropdownOpen] = useState<boolean>(false);
  const refDropdownContainerRef = useRef<HTMLDivElement | null>(null);

  // Browser-like Scripture Text Navigation History Stack (Back & Forward between studied texts e.g. Hebrews 8 -> Revelation 5 -> John 3)
  const [passageHistory, setPassageHistory] = useState<string[]>(() => {
    try {
      const saved = sessionStorage.getItem("stba_bible_passage_history_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.stack) && parsed.stack.length > 0) {
          return parsed.stack;
        }
      }
    } catch {}
    const initRef = (reference || "").trim();
    return initRef ? [initRef] : [];
  });
  const [passageHistoryIdx, setPassageHistoryIdx] = useState<number>(() => {
    try {
      const saved = sessionStorage.getItem("stba_bible_passage_history_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.index === "number" && parsed.index >= 0) {
          return parsed.index;
        }
      }
    } catch {}
    return 0;
  });
  const isNavigatingHistoryRef = useRef<boolean>(false);

  // Record each new scripture reference into the Back/Forward history stack
  useEffect(() => {
    const cleanRef = (reference || "").trim();
    if (!cleanRef || cleanRef.startsWith("Search:")) return;

    if (isNavigatingHistoryRef.current) {
      isNavigatingHistoryRef.current = false;
      return;
    }

    setPassageHistory((prevStack) => {
      const currentAtIdx = prevStack[passageHistoryIdx];
      if (currentAtIdx && currentAtIdx.toLowerCase() === cleanRef.toLowerCase()) {
        return prevStack;
      }
      const sliced = prevStack.slice(0, passageHistoryIdx + 1);
      if (sliced.length > 0 && sliced[sliced.length - 1].toLowerCase() === cleanRef.toLowerCase()) {
        return prevStack;
      }
      const nextStack = [...sliced, cleanRef];
      const nextIdx = nextStack.length - 1;
      setPassageHistoryIdx(nextIdx);
      try {
        sessionStorage.setItem(
          "stba_bible_passage_history_v1",
          JSON.stringify({ stack: nextStack, index: nextIdx })
        );
      } catch {}
      return nextStack;
    });
  }, [reference]);

  const canGoBackHistory = passageHistoryIdx > 0;
  const canGoForwardHistory = passageHistoryIdx < passageHistory.length - 1;
  const prevHistoryRef = canGoBackHistory ? passageHistory[passageHistoryIdx - 1] : null;
  const nextHistoryRef = canGoForwardHistory ? passageHistory[passageHistoryIdx + 1] : null;

  const navigateToHistoryEntry = (targetIdx: number) => {
    const targetRef = passageHistory[targetIdx];
    if (!targetRef) return;
    isNavigatingHistoryRef.current = true;
    setPassageHistoryIdx(targetIdx);
    try {
      sessionStorage.setItem(
        "stba_bible_passage_history_v1",
        JSON.stringify({ stack: passageHistory, index: targetIdx })
      );
    } catch {}

    if (targetRef.startsWith("Topic:")) {
      const topicVal = targetRef.replace(/^Topic:\s*/i, "").trim();
      setQueryTopic && setQueryTopic(topicVal);
      setLastActiveSearchField && setLastActiveSearchField("topic");
      handleLoadExegesis && handleLoadExegesis("", topicVal);
    } else {
      setQueryRef && setQueryRef(targetRef);
      setLastActiveSearchField && setLastActiveSearchField("ref");
      if (handleLoadExegesis) {
        handleLoadExegesis(targetRef, "");
      } else if (onNavigateVerse) {
        onNavigateVerse(targetRef, 1);
      }
    }
  };

  const handleHistoryBack = () => {
    if (!canGoBackHistory) return;
    navigateToHistoryEntry(passageHistoryIdx - 1);
  };

  const handleHistoryForward = () => {
    if (!canGoForwardHistory) return;
    navigateToHistoryEntry(passageHistoryIdx + 1);
  };

  useEffect(() => {
    const handleOutsideClick = (ev: MouseEvent) => {
      if (refDropdownContainerRef.current && !refDropdownContainerRef.current.contains(ev.target as Node)) {
        setRefDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const scriptureAuto = React.useMemo(() => getScriptureAutocomplete(queryRef), [queryRef]);

  const highlightSearchTerms = (text: string): React.ReactNode => {
    if (!isTopicSearchActive || !topicHighlightTerms || topicHighlightTerms.length === 0) {
      return text;
    }
    const cleanTerms = topicHighlightTerms
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
      .sort((a, b) => b.length - a.length);
    if (cleanTerms.length === 0) return text;

    const escaped = cleanTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const regex = new RegExp(`(\\b(?:${escaped.join("|")})\\b)`, "gi");
    const parts = text.split(regex);
    if (parts.length <= 1) return text;

    return parts.map((part, i) => {
      if (i % 2 === 1) {
        return (
          <mark
            key={`kw-${i}`}
            className="font-semibold px-1 py-0.2 rounded-xs shadow-xs"
            style={{
              backgroundColor: "#A6731A",
              color: "#FFFFFF"
            }}
          >
            {part}
          </mark>
        );
      }
      return <React.Fragment key={`txt-${i}`}>{part}</React.Fragment>;
    });
  };
  const [selectedTextData, setSelectedTextData] = useState<{
    text: string;
    verseRef: string;
    verseNo: string;
    endVerseNo?: string;
    verseNumbers: number[];
    translation: string;
    x: number;
    y: number;
  } | null>(null);

  // Load persistent highlights on mount and reference change
  useEffect(() => {
    const loadSavedHighlights = async () => {
      try {
        const items = await fetchHighlightsFromSupabase();
        setAllHighlights(items);
      } catch (err) {
        console.warn("Failed loading primary highlights:", err);
      }
    };
    loadSavedHighlights();
  }, [reference]);

  // Audio reader states
  const [speakingVerse, setSpeakingVerse] = useState<string | number | null>(null); // active verse number being read
  const [speakingCharIndex, setSpeakingCharIndex] = useState<number | null>(null);

  // Biblical Name Pronunciation states
  const [pronouncingName, setPronouncingName] = useState<BiblicalName | null>(null);
  const [pronouncingLoading, setPronouncingLoading] = useState(false);
  const [pronouncingPlaying, setPronouncingPlaying] = useState(false);
  const [pronounceVoice, setPronounceVoice] = useState<string>("Puck");
  const nameAudioRef = useRef<AudioBufferSourceNode | null>(null);
  const nameAudioCtxRef = useRef<AudioContext | null>(null);
  const pronounceCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pronouncingName) return;
    const handleOutsidePronounceClick = (ev: MouseEvent) => {
      if (pronounceCardRef.current && !pronounceCardRef.current.contains(ev.target as Node)) {
        setPronouncingName(null);
        if (nameAudioRef.current) {
          try { nameAudioRef.current.stop(); } catch (e) {}
          nameAudioRef.current = null;
        }
      }
    };
    document.addEventListener("mousedown", handleOutsidePronounceClick);
    return () => document.removeEventListener("mousedown", handleOutsidePronounceClick);
  }, [pronouncingName]);

  useEffect(() => {
    return () => {
      if (nameAudioRef.current) {
        try { nameAudioRef.current.stop(); } catch (e) {}
      }
    };
  }, []);

  // Local font size fallback if parent doesn't provide
  const [localFontSize, setLocalFontSize] = useState(18);
  const currentFontSize = bibleFontSize !== undefined ? bibleFontSize : localFontSize;
  const setCurrentFontSize = setBibleFontSize !== undefined ? setBibleFontSize : setLocalFontSize;

  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const distanceToBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
    // Trigger loading more verses when approaching bottom (within 280px)
    if (distanceToBottom < 280) {
      if (hasMoreTopicVerses && !loadingMoreTopicVerses && onLoadMoreTopicVerses) {
        onLoadMoreTopicVerses();
      }
    }
  };

  const CHAPTER_VERSE_BATCH_SIZE = 20;
  const [visibleVerseCount, setVisibleVerseCount] = useState<number>(CHAPTER_VERSE_BATCH_SIZE);
  const [loadingMoreChapterVerses, setLoadingMoreChapterVerses] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const activeChapterRefSource = verses[0]?.reference || reference;
  const chapterMeta = !isTopicSearchActive ? getChapterMetadata(activeChapterRefSource) : null;
  const prevChapterTarget = !isTopicSearchActive ? getPreviousChapter(activeChapterRefSource) : null;
  const nextChapterTarget = !isTopicSearchActive ? getNextChapter(activeChapterRefSource) : null;

  const handlePrev = () => {
    if (!onNavigateVerse || !prevChapterTarget) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    onNavigateVerse(prevChapterTarget.reference, 1);
  };

  const handleNext = () => {
    if (!onNavigateVerse || !nextChapterTarget) return;
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    onNavigateVerse(nextChapterTarget.reference, 1);
  };

  // Load verses from preset or report
  useEffect(() => {
    if (customVerses !== undefined) {
      setVerses(customVerses);
      if (customVerses && customVerses.length > 0) {
        stbaStorage.savePassage(reference, customVerses).catch(() => {});
      }
    } else {
      const loaded = getParallelVerses(reference, translationsFromReport);
      setVerses(loaded);
      if (loaded && loaded.length > 0) {
        stbaStorage.savePassage(reference, loaded).catch(() => {});
      }
    }
  }, [reference, translationsFromReport, customVerses]);

  // Reset chapter pagination cleanly to first 20 verses on chapter/passage change
  useEffect(() => {
    if (isTopicSearchActive) return;
    const needed = activeVerseIndex && activeVerseIndex > CHAPTER_VERSE_BATCH_SIZE
      ? Math.ceil(activeVerseIndex / CHAPTER_VERSE_BATCH_SIZE) * CHAPTER_VERSE_BATCH_SIZE
      : CHAPTER_VERSE_BATCH_SIZE;
    setVisibleVerseCount(needed);
  }, [reference, isTopicSearchActive]);

  // Auto-expand visible chapter verses if user jumps directly to a deeper verse (e.g. Psalm 119:105)
  useEffect(() => {
    if (isTopicSearchActive || activeVerseIndex === null) return;
    const idxInLoaded = verses.findIndex((v) => v && v.verseNumber === activeVerseIndex);
    if (idxInLoaded >= visibleVerseCount) {
      setVisibleVerseCount(idxInLoaded + 5);
    }
  }, [activeVerseIndex, verses, visibleVerseCount, isTopicSearchActive]);

  const sanitizedVerses = React.useMemo(
    () => verses.filter((v) => v && typeof v === "object"),
    [verses]
  );

  const displayedVerses = React.useMemo(
    () => (isTopicSearchActive ? sanitizedVerses : sanitizedVerses.slice(0, visibleVerseCount)),
    [isTopicSearchActive, sanitizedVerses, visibleVerseCount]
  );

  const lastLoadedVerseNum = sanitizedVerses.length > 0
    ? Number(sanitizedVerses[sanitizedVerses.length - 1]?.verseNumber || sanitizedVerses.length)
    : 0;
  const remainingInLoaded = isTopicSearchActive
    ? 0
    : Math.max(0, sanitizedVerses.length - displayedVerses.length);
  const remainingUnfetchedInChapter = (!isTopicSearchActive && chapterMeta && lastLoadedVerseNum > 0)
    ? Math.max(0, chapterMeta.maxVerse - lastLoadedVerseNum)
    : 0;
  const totalRemainingInChapter = remainingInLoaded + remainingUnfetchedInChapter;
  const nextChapterBatchSize = Math.min(CHAPTER_VERSE_BATCH_SIZE, totalRemainingInChapter);

  const handleContinueWithVerses = async () => {
    if (isTopicSearchActive) {
      if (hasMoreTopicVerses && !loadingMoreTopicVerses && onLoadMoreTopicVerses) {
        onLoadMoreTopicVerses();
      }
      return;
    }

    // 1. Reveal the next batch of 20 already-loaded verses in the current chapter
    if (remainingInLoaded > 0) {
      setVisibleVerseCount((prev) => prev + CHAPTER_VERSE_BATCH_SIZE);
      return;
    }

    // 2. Fetch the next batch of 20 verses (or remaining verses) in the current chapter from backend
    if (chapterMeta && remainingUnfetchedInChapter > 0 && !loadingMoreChapterVerses) {
      const nextStart = lastLoadedVerseNum + 1;
      const nextEnd = Math.min(chapterMeta.maxVerse, lastLoadedVerseNum + CHAPTER_VERSE_BATCH_SIZE);
      const batchRef = `${chapterMeta.book} ${chapterMeta.chapter}:${nextStart}-${nextEnd}`;
      setLoadingMoreChapterVerses(true);
      try {
        const res = await apiFetch("/api/study/fetch-passage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reference: batchRef })
        });
        if (res.ok) {
          const data = await safeParseResponseJson<any>(res);
          const incoming = Array.isArray(data?.verses) ? data.verses : [];
          if (incoming.length > 0) {
            setVerses((prev) => {
              const existingNums = new Set(prev.filter(Boolean).map((v) => Number(v.verseNumber)));
              const appended = incoming
                .filter((v: any) => v && !existingNums.has(Number(v.verseNumber)))
                .map((v: any) => ({
                  ...v,
                  reference: `${chapterMeta.book} ${chapterMeta.chapter}`
                }));
              return [...prev, ...appended];
            });
            setVisibleVerseCount((prev) => prev + incoming.length);
          }
        }
      } catch (err) {
        console.warn("[ParallelBibleReader] Continue with verses fetch failed:", err);
      } finally {
        setLoadingMoreChapterVerses(false);
      }
    }
  };

  const lastAutoScrolledTargetRef = useRef<string>("");

  // Smoothly locate and scroll to the active verse when selected via Study Deeper or Daily Syllabus,
  // without snapping back to verse 1 when infinite-scroll appends more topic search results.
  useEffect(() => {
    if (activeVerseIndex !== null && verses.length > 0) {
      const targetKey = `${reference}::${activeVerseIndex}`;
      if (lastAutoScrolledTargetRef.current === targetKey) {
        return;
      }
      const timer = setTimeout(() => {
        const el = document.getElementById(`bible-verse-${activeVerseIndex}`);
        if (el) {
          lastAutoScrolledTargetRef.current = targetKey;
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 80);
      return () => clearTimeout(timer);
    }
  }, [activeVerseIndex, reference, verses.length]);

  const toggleVersion = (version: string) => {
    setSelectedVersions((prev) => {
      if (prev.includes(version)) {
        if (prev.length === 1) return prev;
        return prev.filter((v) => v !== version);
      } else {
        const logicalOrder = ["KJV", "NKJV", "ESV", "NASB"];
        const next = [...prev, version];
        return logicalOrder.filter((v) => next.includes(v));
      }
    });
  };

  // Get best high-fidelity natural local voice
  const getBestLocalNeuralVoice = () => {
    return getElderStephenVoice();
  };

  // Pre-warm Andrew's neural audio for the focused/first verse in the background when idle so clicking Listen starts instantaneously
  useEffect(() => {
    if (speakingVerse !== null || !verses || verses.length === 0) return;
    const targetVerse =
      (activeVerseIndex !== null
        ? verses.find((v) => v.verseNumber === activeVerseIndex)
        : null) || verses[0];
    if (!targetVerse) return;
    const primaryVer = selectedVersions[0] || "KJV";
    const textToWarm = (targetVerse.text?.[primaryVer] || targetVerse.text?.KJV || targetVerse.text?.NKJV || "").trim();
    if (!textToWarm) return;
    const timer = setTimeout(() => {
      prefetchGeminiSpeech(textToWarm, {
        voice: "Andrew",
        verbatimReadAloud: true,
        strictMicrosoftNatural: true,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [verses, activeVerseIndex, selectedVersions, speakingVerse]);

  // Speak verse aloud using strict Microsoft Edge Neural (Andrew US) with live word-pill tracking
  const speakVerseAloud = (verseNumber: string | number, textToSpeak: string) => {
    if (typeof window === "undefined") return;

    unlockGeminiSpeechAudio();

    if (speakingVerse === verseNumber) {
      stopActiveGeminiSpeech();
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSpeakingVerse(null);
      setSpeakingCharIndex(null);
      return;
    }

    stopActiveGeminiSpeech();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const cleanVerseText = (textToSpeak || "").trim();
    if (!cleanVerseText) return;

    setSpeakingVerse(verseNumber);
    setSpeakingCharIndex(0);

    playGeminiSpeech(cleanVerseText, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
      rate: 0.96,
      onStart: () => {
        setSpeakingVerse(verseNumber);
      },
      onProgress: (charIdx) => {
        setSpeakingCharIndex(charIdx);
      },
      onEnd: () => {
        setSpeakingVerse(null);
        setSpeakingCharIndex(null);
      },
      onError: () => {
        setSpeakingVerse(null);
        setSpeakingCharIndex(null);
      },
    });
  };

  // Safe voices refresh on mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      stopActiveGeminiSpeech();
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Smooth scroll to active verse when activeVerseIndex changes
  useEffect(() => {
    if (activeVerseIndex !== null && activeVerseIndex !== undefined) {
      const el = document.getElementById(`bible-verse-${activeVerseIndex}`) || document.querySelector(`[data-verse="${activeVerseIndex}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [activeVerseIndex]);

  // Reactive cross-panel synchronization listener (< 1ms inter-panel sync with SDABibleCommentary)
  useEffect(() => {
    const unsubVerse = panelSyncBus.subscribe("VERSE_SELECTED", (payload: any) => {
      if (!payload || payload.source === "ParallelBibleReader") return;
      if (typeof payload.verseNumber === "number") {
        setActiveVerseIndex(payload.verseNumber);
        setTimeout(() => {
          const el = document.getElementById(`bible-verse-${payload.verseNumber}`) || document.querySelector(`[data-verse="${payload.verseNumber}"]`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 60);
      }
    });

    const unsubCommentary = panelSyncBus.subscribe("COMMENTARY_SYNC", (payload: any) => {
      if (!payload || payload.source === "ParallelBibleReader") return;
      if (typeof payload.verseNumber === "number") {
        setActiveVerseIndex(payload.verseNumber);
        setTimeout(() => {
          const el = document.getElementById(`bible-verse-${payload.verseNumber}`) || document.querySelector(`[data-verse="${payload.verseNumber}"]`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 60);
      }
    });

    return () => {
      unsubVerse();
      unsubCommentary();
    };
  }, [setActiveVerseIndex]);

  // Clear floating selection tooltip when clicking away or when selection is cleared
  useEffect(() => {
    const handleDocumentMouseDown = (e: MouseEvent) => {
      const toolbarEl = document.getElementById("bible-floating-selection-toolbar");
      if (toolbarEl && toolbarEl.contains(e.target as Node)) {
        return;
      }
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.toString().trim().length === 0) {
        setSelectedTextData(null);
      }
    };

    const handleSelectionChange = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.toString().trim().length === 0) {
        setSelectedTextData(null);
      }
    };

    document.addEventListener("mousedown", handleDocumentMouseDown);
    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("mousedown", handleDocumentMouseDown);
      document.removeEventListener("selectionchange", handleSelectionChange);
    };
  }, []);

  // Helper to build a clean display reference for a single verse, e.g. "Revelation 14:6"
  const getSpecificVerseRef = (fullRef: string, verseNum: string | number): string => {
    const parts = fullRef.split(':');
    if (parts.length >= 1) {
      const bookAndChapter = parts[0].trim();
      return `${bookAndChapter}:${verseNum}`;
    }
    return `${fullRef} v. ${verseNum}`;
  };

  // Handle selection detection for floating tooltips — supports single AND multi-verse biblical text selections
  const handleMouseUp = (e: React.MouseEvent) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      setSelectedTextData(null);
      return;
    }

    const selectedText = selection.toString().trim();
    if (selectedText.length === 0) {
      setSelectedTextData(null);
      return;
    }

    const anchorEl =
      selection.anchorNode instanceof HTMLElement
        ? selection.anchorNode
        : selection.anchorNode?.parentElement;
    const focusEl =
      selection.focusNode instanceof HTMLElement
        ? selection.focusNode
        : selection.focusNode?.parentElement;

    const range = selection.getRangeAt(0);

    // Ensure the selection actually touches biblical text inside the reader container
    const anchorVerseCell = anchorEl?.closest("[data-verse][data-version]") as HTMLElement | null;
    const focusVerseCell = focusEl?.closest("[data-verse][data-version]") as HTMLElement | null;
    const primaryTranslation =
      anchorVerseCell?.dataset.version || focusVerseCell?.dataset.version || "";

    // Find every biblical text span intersected by the selection range so multi-verse drags capture all verses
    const allBiblicalSpans = Array.from(
      containerRef.current?.querySelectorAll('[data-verse][data-version] [data-biblical-text="true"]') || []
    ) as HTMLElement[];

    const intersectedVerseNums = new Set<number>();
    let detectedTranslation = primaryTranslation;

    for (const span of allBiblicalSpans) {
      try {
        if (!range.intersectsNode(span)) continue;
        const cell = span.closest("[data-verse][data-version]") as HTMLElement | null;
        if (!cell?.dataset.verse || !cell?.dataset.version) continue;
        if (!detectedTranslation) {
          detectedTranslation = cell.dataset.version;
        }
        // Keep parallel-column selections scoped to the translation column the user started dragging in
        if (cell.dataset.version !== detectedTranslation) continue;
        const parsedNum = parseInt(cell.dataset.verse, 10);
        if (!isNaN(parsedNum)) {
          intersectedVerseNums.add(parsedNum);
        }
      } catch {}
    }

    // Fallback to anchor/focus verse cells if range intersection was narrowly within a single text node
    if (intersectedVerseNums.size === 0) {
      const anchorBiblicalSpan = anchorEl?.closest('[data-biblical-text="true"]');
      const focusBiblicalSpan = focusEl?.closest('[data-biblical-text="true"]');
      if (!anchorBiblicalSpan && !focusBiblicalSpan) {
        setSelectedTextData(null);
        return;
      }
      if (anchorVerseCell?.dataset.verse) {
        const n = parseInt(anchorVerseCell.dataset.verse, 10);
        if (!isNaN(n)) intersectedVerseNums.add(n);
      }
      if (
        focusVerseCell?.dataset.verse &&
        (!detectedTranslation || focusVerseCell.dataset.version === detectedTranslation)
      ) {
        const n = parseInt(focusVerseCell.dataset.verse, 10);
        if (!isNaN(n)) intersectedVerseNums.add(n);
      }
    }

    if (intersectedVerseNums.size === 0 || !detectedTranslation) {
      setSelectedTextData(null);
      return;
    }

    const sortedVerseNums = Array.from(intersectedVerseNums).sort((a, b) => a - b);
    const startVerseNum = sortedVerseNums[0];
    const endVerseNum = sortedVerseNums[sortedVerseNums.length - 1];

    // Fill any contiguous verses between start and end (in case the user dragged smoothly across 9 -> 11)
    const fullVerseNumbers: number[] = [];
    for (let v = startVerseNum; v <= endVerseNum; v++) {
      fullVerseNumbers.push(v);
    }

    const verseRangeSpec =
      startVerseNum === endVerseNum ? String(startVerseNum) : `${startVerseNum}-${endVerseNum}`;
    const formattedVerseRef = getSpecificVerseRef(reference, verseRangeSpec);

    const rect = range.getBoundingClientRect();
    const containerRect = containerRef.current?.getBoundingClientRect();

    const relX = containerRect
      ? rect.left - containerRect.left + rect.width / 2
      : rect.left + window.scrollX + rect.width / 2;
    const relY = containerRect
      ? rect.top - containerRect.top - 48
      : rect.top + window.scrollY - 48;

    setSelectedTextData({
      text: selectedText,
      verseRef: formattedVerseRef,
      verseNo: String(startVerseNum),
      endVerseNo: startVerseNum !== endVerseNum ? String(endVerseNum) : undefined,
      verseNumbers: fullVerseNumbers,
      translation: detectedTranslation,
      x: relX,
      y: relY
    });
  };

  const clearSelection = () => {
    window.getSelection()?.removeAllRanges();
    setSelectedTextData(null);
  };

  const handleCopy = () => {
    if (!selectedTextData) return;
    navigator.clipboard.writeText(`"${selectedTextData.text}" (${selectedTextData.verseRef})`);
    clearSelection();
  };

  const applyHighlight = async (color: string) => {
    if (!selectedTextData) return;
    const parsedVerseRef = getSpecificVerseRef(reference, selectedTextData.verseNo);
    
    const newHighlight: HighlightItem = {
      id: `hl-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      user_id: (user as any)?.id || user?.email || "guest-local",
      translation: selectedTextData.translation,
      verse_reference: parsedVerseRef,
      text_snippet: selectedTextData.text,
      color: color,
      created_at: new Date().toISOString()
    };

    // Optimistic update
    setAllHighlights(prev => [...prev.filter(h => h.id !== newHighlight.id), newHighlight]);

    try {
      await saveHighlightToSupabase(newHighlight);
    } catch (err) {
      console.warn("Failed saving highlight to Supabase:", err);
    }

    clearSelection();
  };

  const clearHighlight = async () => {
    if (!selectedTextData) return;
    const parsedVerseRef = getSpecificVerseRef(reference, selectedTextData.verseNo);
    const trans = selectedTextData.translation;

    // Find and delete matching highlights
    const toDelete = allHighlights.filter(h => 
      h.verse_reference === parsedVerseRef && h.translation === trans
    );

    setAllHighlights(prev => prev.filter(h => 
      !(h.verse_reference === parsedVerseRef && h.translation === trans)
    ));

    for (const h of toDelete) {
      try {
        await deleteHighlightFromSupabase(h.id);
      } catch (err) {
        console.warn("Error deleting highlight:", err);
      }
    }

    clearSelection();
  };

  const handleAddNote = () => {
    if (!selectedTextData || !onAddNoteFromText) return;
    onAddNoteFromText(selectedTextData.text, selectedTextData.verseRef);
    clearSelection();
  };

  const handleSendToElder = () => {
    if (!selectedTextData || !onSendToElderStephen) return;
    onSendToElderStephen(`In studying ${selectedTextData.verseRef}, I selected: "${selectedTextData.text}". Can you elaborate on the theological weight of this specific excerpt?`);
    clearSelection();
  };

  const handleMemorizeSelectedVerse = () => {
    if (!selectedTextData) return;
    const targetVerseNums =
      selectedTextData.verseNumbers && selectedTextData.verseNumbers.length > 0
        ? selectedTextData.verseNumbers
        : [parseInt(selectedTextData.verseNo, 10)].filter((n) => !isNaN(n));

    const startNum = targetVerseNums[0];
    const endNum = targetVerseNums[targetVerseNums.length - 1];
    const verseSpec =
      startNum !== undefined && endNum !== undefined
        ? startNum === endNum
          ? String(startNum)
          : `${startNum}-${endNum}`
        : selectedTextData.verseNo;

    const firstVerseObj = verses.find((v) => String(v.verseNumber) === String(startNum ?? selectedTextData.verseNo));
    const parsedVerseRef = getSpecificVerseRef(
      firstVerseObj?.reference || reference,
      verseSpec
    );

    // Capture the full text of EVERY verse in the highlighted range (single or multi-verse)
    const verseTextParts: string[] = [];
    for (const vNum of targetVerseNums) {
      const vObj = verses.find((v) => Number(v.verseNumber) === vNum);
      const domCellEl = containerRef.current?.querySelector(
        `[data-verse="${vNum}"][data-version="${selectedTextData.translation}"] [data-biblical-text="true"]`
      ) as HTMLElement | null;
      const domVerseText = domCellEl?.innerText?.trim() || "";

      const vText =
        (vObj?.text?.[selectedTextData.translation as keyof typeof vObj.text] as string)?.trim() ||
        (vObj?.text?.KJV as string)?.trim() ||
        domVerseText;
      if (vText) {
        verseTextParts.push(vText);
      }
    }

    const fullVerseText =
      verseTextParts.length > 0
        ? verseTextParts.join(" ").replace(/\s+/g, " ").trim()
        : selectedTextData.text.trim();

    const scheduledItem = addScriptureToRecallQueue({
      reference: parsedVerseRef,
      text: fullVerseText,
      trackTitle: "Bible Study Selection",
      dueInDays: 5
    });

    clearSelection();

    navigate("/recall", {
      state: {
        scripture: {
          id: scheduledItem.id,
          reference: scheduledItem.reference,
          text: scheduledItem.text,
          keywords: scheduledItem.keywords
        }
      }
    });
  };

  // Double-clicking any word in the Bible text immediately opens Word Study synced to that exact word
  const handleBibleWordDoubleClick = (
    e: React.MouseEvent<HTMLSpanElement>,
    verseNum: number,
    verseRefStr: string,
    verseObj: any
  ) => {
    if (!onWordStudyTrigger) return;
    e.stopPropagation();

    let rawWord = "";
    try {
      const sel = window.getSelection();
      if (sel && sel.toString().trim()) {
        rawWord = sel.toString().trim();
      }
    } catch {}

    // Fallback: extract word under pointer via caretRangeFromPoint / caretPositionFromPoint if selection was empty
    if (!rawWord) {
      try {
        const doc: any = document;
        let node: Node | null = null;
        let offset = 0;
        if (typeof doc.caretPositionFromPoint === "function") {
          const pos = doc.caretPositionFromPoint(e.clientX, e.clientY);
          if (pos) { node = pos.offsetNode; offset = pos.offset; }
        } else if (typeof doc.caretRangeFromPoint === "function") {
          const range = doc.caretRangeFromPoint(e.clientX, e.clientY);
          if (range) { node = range.startContainer; offset = range.startOffset; }
        }
        if (node && node.nodeType === Node.TEXT_NODE && node.textContent) {
          const txt = node.textContent;
          let start = offset;
          let end = offset;
          while (start > 0 && /[\p{L}\p{N}']/u.test(txt[start - 1])) start--;
          while (end < txt.length && /[\p{L}\p{N}']/u.test(txt[end])) end++;
          rawWord = txt.slice(start, end).trim();
        }
      } catch {}
    }

    const cleanWord = rawWord
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
      .trim()
      .split(/\s+/)[0] || "";

    if (!cleanWord || cleanWord.length < 2) return;

    // Sync active verse
    setActiveVerseIndex(verseNum);
    panelSyncBus.selectVerse(verseNum, verseRefStr, "ParallelBibleReader");
    if (onVerseSelect) {
      onVerseSelect(verseNum, verseRefStr, verseObj);
    }
    clearSelection();

    // Check if the double-clicked word is a Biblical Personal Name:
    // - If it is a Biblical Name (e.g., Ephraim, Isaiah, Abraham, David, Paul), open the Biblical Name Pronunciation Guide
    // - Otherwise, open the Greek/Hebrew Word Study
    const matchedBiblicalName = lookupBiblicalName(cleanWord);
    if (matchedBiblicalName) {
      panelSyncBus.publish("BIBLICAL_NAME_SELECTED", {
        name: matchedBiblicalName.name,
        reference: verseRefStr,
        verseNumber: verseNum
      });
      if (onBiblicalNameTrigger) {
        onBiblicalNameTrigger(matchedBiblicalName.name);
        return;
      }
    }

    onWordStudyTrigger?.(cleanWord);
  };

  const getGridColsClass = (count: number) => {
    switch (count) {
      case 1: return "grid-cols-1";
      case 2: return "grid-cols-2";
      case 3: return "grid-cols-3";
      case 4:
      default: return "grid-cols-4";
    }
  };

  // Helper to render plain translation text with beautiful active word highlight sync
  const renderTextWithWordHighlight = (text: string, isSpeaking: boolean, activeIdx: number | null) => {
    if (!isSpeaking || activeIdx === null) return text;

    const parts = text.split(/(\s+)/);
    let accumulated = 0;

    return parts.map((part, index) => {
      const start = accumulated;
      accumulated += part.length;
      const end = accumulated;

      const isWord = !/\s+/.test(part);
      const isCurrent = isWord && activeIdx >= start && activeIdx < end;

      return (
        <span
          key={index}
          className={`transition-colors duration-75 rounded-sm ${
            isCurrent
              ? "bg-amber-300/90 text-gray-950 dark:bg-amber-400/90 dark:text-gray-950 px-[2px] -mx-[2px] py-[1px] -my-[1px] box-decoration-clone"
              : ""
          }`}
        >
          {part}
        </span>
      );
    });
  };

  const renderTextWithDifficultNames = (node: React.ReactNode): React.ReactNode => {
    if (typeof node !== "string") {
      return node;
    }

    // Fast O(1) word-token matching against all 1,800+ biblical personal names
    const tokens = node.split(/([A-Za-z]+(?:-[A-Za-z]+)?)/);
    if (tokens.length <= 1) return node;

    let hasAnyName = false;
    const rendered = tokens.map((part, idx) => {
      if (idx % 2 === 1 && /^[A-Z]/.test(part)) {
        const matchedName = lookupBiblicalName(part);
        if (matchedName) {
          hasAnyName = true;
          return (
            <button
              key={idx}
              onMouseEnter={() => prefetchNamePronunciation(matchedName.name, "Andrew")}
              onPointerDown={() => prefetchNamePronunciation(matchedName.name, "Andrew")}
              onClick={(e) => {
                e.stopPropagation();
                setPronouncingName(matchedName);
                playNamePronunciation(matchedName);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setPronouncingName(matchedName);
                panelSyncBus.publish("BIBLICAL_NAME_SELECTED", { name: matchedName.name });
                onBiblicalNameTrigger?.(matchedName.name);
              }}
              className="underline decoration-dotted decoration-[#C9973A] hover:decoration-solid hover:text-[#C9973A] font-semibold cursor-pointer transition-all inline bg-transparent border-none p-0 text-inherit focus:outline-hidden"
              title={`Click to hear pronunciation or double-click to open Biblical Name Pronunciation Guide for ${matchedName.name}`}
            >
              {part}
            </button>
          );
        }
      }
      return <span key={idx}>{part}</span>;
    });

    return hasAnyName ? rendered : node;
  };

  const playNamePronunciation = async (nameObj: BiblicalName) => {
    if (pronouncingLoading) return;

    if (nameAudioRef.current) {
      try { nameAudioRef.current.stop(); } catch (e) {}
      nameAudioRef.current = null;
    }

    setPronouncingLoading(false);
    setPronouncingPlaying(true);

    playInstantNamePronunciation(nameObj.name, {
      voice: "Andrew",
      rate: 0.92,
      onStart: () => setPronouncingPlaying(true),
      onEnd: () => setPronouncingPlaying(false),
      onError: () => setPronouncingPlaying(false),
    });
  };

  const playLocalBrowserPronunciation = (nameText: string) => {
    if (typeof window === "undefined") return;
    playInstantNamePronunciation(nameText, {
      voice: "Andrew",
      rate: 0.9,
      onStart: () => setPronouncingPlaying(true),
      onEnd: () => setPronouncingPlaying(false),
      onError: () => setPronouncingPlaying(false),
    });
  };

  // Helper to render persistent user-created highlights for verses or words/phrases
  const renderTextWithUserHighlights = (
    text: string, 
    cellHighlights: HighlightItem[], 
    isSpeaking: boolean, 
    activeIdx: number | null
  ) => {
    if (isSpeaking && activeIdx !== null) {
      return renderTextWithWordHighlight(text, isSpeaking, activeIdx);
    }

    if (!cellHighlights || cellHighlights.length === 0) {
      return renderTextWithDifficultNames(text);
    }

    // Sort highlights by length descending to match larger blocks before sub-phrases
    const sortedHighlights = [...cellHighlights]
      .filter(h => h.text_snippet && text.toLowerCase().includes(h.text_snippet.toLowerCase()))
      .sort((a, b) => (b.text_snippet?.length || 0) - (a.text_snippet?.length || 0));

    // If there is any highlight representing the whole verse (no snippet, or snippet equals full text)
    const wholeVerseHighlight = cellHighlights.find(h => 
      !h.text_snippet || h.text_snippet.trim() === "" || h.text_snippet.trim().toLowerCase() === text.trim().toLowerCase()
    );

    if (wholeVerseHighlight || sortedHighlights.length === 0) {
      const hColor = wholeVerseHighlight ? wholeVerseHighlight.color : cellHighlights[0].color;
      return (
        <span style={getHighlightInlineStyle(hColor)}>
          {renderTextWithDifficultNames(text)}
        </span>
      );
    }

    // Otherwise, do sub-string highlights & underlines
    const escapeRegex = (s: string) => s.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
    const pattern = sortedHighlights.map(h => `(${escapeRegex(h.text_snippet!)})`).join('|');
    const regex = new RegExp(pattern, 'gi');

    const parts = text.split(regex);
    if (parts.length <= 1) {
      return text;
    }

    return parts.map((part, idx) => {
      if (!part) return null;

      const matchingHighlight = sortedHighlights.find(
        h => h.text_snippet && h.text_snippet.toLowerCase() === part.toLowerCase()
      );

      if (matchingHighlight) {
        return (
          <span key={idx} style={getHighlightInlineStyle(matchingHighlight.color)}>
            {renderTextWithDifficultNames(part)}
          </span>
        );
      }

      return <span key={idx}>{renderTextWithDifficultNames(part)}</span>;
    });
  };

  return (
    <div 
      className="flex-1 flex flex-col h-full overflow-hidden select-text relative"
      ref={containerRef}
      onMouseUp={handleMouseUp}
    >
      {/* 1. DYNAMIC CONTEXTUAL BIBLE TEXT HEADER */}
      {(() => {
        // Simple internal parser helper to split passage from verse range safely
        const parseReference = (refStr: string) => {
          const trimmed = (refStr || "").trim();
          const colonIndex = trimmed.lastIndexOf(":");
          if (colonIndex !== -1) {
            return {
              passage: trimmed.substring(0, colonIndex).trim(),
              verseRange: trimmed.substring(colonIndex + 1).trim()
            };
          }
          return {
            passage: trimmed,
            verseRange: ""
          };
        };

        const { passage, verseRange } = parseReference(reference);
        const isTopicMode = (reference && (reference.startsWith("Topic:") || reference.startsWith("Search:"))) || (topic && (topic.startsWith("Topic:") || topic.startsWith("Search:")));
        const currentTopic = topic || report?.topic || (isTopicMode ? reference : "Custom Scripture Study");
        const currentTheme = report?.step2?.genre || "Covenant Sanctuary Truth";
        const briefSummary = report?.step1?.summary || report?.introduction || "Systematic verification of original language dictionary roots and covenant parallel references.";

        return (
          <div className={`px-4 py-3 border-b flex flex-col gap-2.5 select-none transition-all duration-150 ${
            theme === "dark" 
              ? "bg-[#141922] border-[#21262D]" 
              : "bg-[#FDFAF5] border-[#E8E2D5]"
          }`}>
            {/* Top Row: Scripture Input, Topic Search, Search Button, and Bible Version Buttons in a single horizontal row */}
            <div className="flex flex-wrap items-center justify-start md:justify-end gap-2 sm:gap-2.5 w-full">
              {/* Scripture Reference Input with Inline Ghost Pre-Fill, Book Dropdown & Pericope Preview */}
              <div className="relative flex items-center" ref={refDropdownContainerRef}>
                <div className="relative w-36 sm:w-44 md:w-48">
                  {/* Inline Ghost Assist Pre-Fill Mirror */}
                  {refDropdownOpen && queryRef && scriptureAuto.ghostSuffix && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 flex items-center px-2.5 py-1.5 text-xs font-serif whitespace-pre overflow-hidden"
                    >
                      <span className="invisible">{queryRef}</span>
                      <span className={theme === "dark" ? "text-amber-400/50" : "text-amber-700/50"}>
                        {scriptureAuto.ghostSuffix}
                      </span>
                    </div>
                  )}
                  <input
                    type="text"
                    value={queryRef}
                    onChange={(e) => {
                      setQueryRef && setQueryRef(e.target.value);
                      setLastActiveSearchField && setLastActiveSearchField('ref');
                      setRefDropdownOpen(true);
                    }}
                    onFocus={() => {
                      setLastActiveSearchField && setLastActiveSearchField('ref');
                      if (queryRef.trim()) setRefDropdownOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === "Tab" || e.key === "ArrowRight") && scriptureAuto.ghostSuffix) {
                        const inputEl = e.currentTarget;
                        if (inputEl.selectionStart === queryRef.length) {
                          e.preventDefault();
                          const completed = `${queryRef}${scriptureAuto.ghostSuffix}`;
                          setQueryRef && setQueryRef(completed);
                          return;
                        }
                      }
                      if (e.key === "Escape") {
                        setRefDropdownOpen(false);
                        return;
                      }
                      if (e.key === "Enter" && handleLoadExegesis) {
                        e.preventDefault();
                        setRefDropdownOpen(false);
                        setLastActiveSearchField && setLastActiveSearchField('ref');
                        const toSearch = scriptureAuto.chapterInfo?.hasTrailingHyphen && scriptureAuto.suggestedFullRef
                          ? scriptureAuto.suggestedFullRef
                          : queryRef;
                        if (toSearch !== queryRef && setQueryRef) {
                          setQueryRef(toSearch);
                        }
                        handleLoadExegesis(toSearch, "");
                      }
                    }}
                    placeholder="e.g. John 3:16 or Gen 1:1-5"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className={`relative z-10 w-full px-2.5 py-1.5 text-xs rounded outline-none font-serif border transition-all bg-transparent ${
                      queryRef && queryTopic && lastActiveSearchField === 'ref'
                        ? "border-[#C9973A] ring-1 ring-[#C9973A] shadow-[0_0_8px_rgba(201,151,58,0.3)]"
                        : theme === "dark" ? "border-[#30363D] text-white" : "border-gray-300 text-gray-800"
                    } ${theme === "dark" ? "text-white" : "text-gray-800"}`}
                    style={{
                      backgroundColor: theme === "dark" ? "rgba(22, 27, 34, 0.72)" : "rgba(255, 255, 255, 0.78)"
                    }}
                  />
                </div>
                {queryRef && queryTopic && lastActiveSearchField === 'ref' && (
                  <span 
                    className="absolute -top-2 right-1.5 z-20 bg-[#C9973A] text-white font-mono text-[8px] px-1 py-0.2 rounded font-bold uppercase tracking-tight pointer-events-none shadow-xs"
                    title="Prioritized search field (most recently edited)"
                  >
                    Priority
                  </span>
                )}

                {/* Logos-Style Clean Book Dropdown + Pericope Preview + Hyphen Range Helper */}
                {refDropdownOpen && queryRef.trim().length > 0 && scriptureAuto.topBook && (
                  <div
                    className={`absolute left-0 top-full mt-1.5 z-50 w-72 sm:w-80 rounded-xl border shadow-2xl overflow-hidden ${
                      theme === "dark"
                        ? "bg-[#141922] border-[#C9973A]/40 text-stone-100"
                        : "bg-white border-[#C9973A]/40 text-stone-900"
                    }`}
                  >
                    {/* Pericope / Section Heading Banner */}
                    {scriptureAuto.pericope && (
                      <div
                        className={`px-3 py-2 border-b text-[11px] flex flex-col gap-0.5 ${
                          theme === "dark"
                            ? "bg-[#1C2331] border-white/10"
                            : "bg-amber-50/70 border-amber-200/70"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[9px] uppercase tracking-wider text-[#C9973A] font-bold">
                            Pericope · {scriptureAuto.chapterInfo ? `${scriptureAuto.chapterInfo.book} ${scriptureAuto.chapterInfo.chapter}` : scriptureAuto.topBook.name}
                          </span>
                          {scriptureAuto.chapterInfo && (
                            <span className="font-mono text-[9px] text-stone-400">
                              {scriptureAuto.chapterInfo.maxVerse} verses
                            </span>
                          )}
                        </div>
                        <span className="font-serif font-semibold text-xs leading-snug">
                          {scriptureAuto.pericope}
                        </span>
                      </div>
                    )}

                    {/* Trailing Hyphen End-of-Chapter Helper (e.g. "James 1 2-") */}
                    {scriptureAuto.chapterInfo?.hasTrailingHyphen && scriptureAuto.suggestedFullRef && (
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          const full = scriptureAuto.suggestedFullRef;
                          setQueryRef && setQueryRef(full);
                          setRefDropdownOpen(false);
                          handleLoadExegesis && handleLoadExegesis(full, "");
                        }}
                        className={`w-full text-left px-3 py-2 border-b text-xs font-mono flex items-center justify-between cursor-pointer transition-colors ${
                          theme === "dark"
                            ? "bg-amber-500/15 hover:bg-amber-500/25 border-white/10 text-amber-300"
                            : "bg-amber-100/70 hover:bg-amber-200/70 border-amber-200 text-amber-900"
                        }`}
                      >
                        <span>Complete to end: <strong>{scriptureAuto.suggestedFullRef}</strong></span>
                        <span className="text-[10px] opacity-75">Tab ↵</span>
                      </button>
                    )}

                    {/* Clean Canonical Bible Book Matches Only (No Non-Book Clutter) */}
                    <div className="max-h-56 overflow-y-auto divide-y divide-current/5">
                      {scriptureAuto.matchingBooks.map((book, idx) => (
                        <button
                          key={book.name}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const target = `${book.name} 1`;
                            setQueryRef && setQueryRef(target);
                            setRefDropdownOpen(false);
                            handleLoadExegesis && handleLoadExegesis(target, "");
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer transition-colors ${
                            idx === 0
                              ? theme === "dark" ? "bg-[#C9973A]/15 text-amber-200" : "bg-amber-50 text-amber-950"
                              : theme === "dark" ? "hover:bg-white/5" : "hover:bg-stone-50"
                          }`}
                        >
                          <span className="font-serif font-semibold">{book.name}</span>
                          <span className="font-mono text-[10px] opacity-60">
                            {book.chapters.length} ch · Ch 1 ({book.chapters[0]}v)
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Topic / Keyword Search Input */}
              <div className="relative flex items-center">
                <input
                  type="text"
                  value={queryTopic}
                  onChange={(e) => {
                    setQueryTopic && setQueryTopic(e.target.value);
                    setLastActiveSearchField && setLastActiveSearchField('topic');
                  }}
                  onFocus={() => {
                    setLastActiveSearchField && setLastActiveSearchField('topic');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && handleLoadExegesis) {
                      e.preventDefault();
                      setLastActiveSearchField && setLastActiveSearchField('topic');
                      handleLoadExegesis("", queryTopic);
                    }
                  }}
                  placeholder='Topic, "exact phrase"'
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className={`px-2.5 py-1.5 text-xs rounded outline-none w-36 sm:w-44 md:w-48 font-sans border transition-all ${
                    queryRef && queryTopic && lastActiveSearchField === 'topic'
                      ? "border-[#C9973A] ring-1 ring-[#C9973A] shadow-[0_0_8px_rgba(201,151,58,0.3)]"
                      : theme === "dark" ? "bg-[#161B22] border-[#30363D] text-white" : "bg-white border-gray-300 text-gray-800"
                  } ${theme === "dark" ? "bg-[#161B22] text-white" : "bg-white text-gray-800"}`}
                />
                {queryRef && queryTopic && lastActiveSearchField === 'topic' && (
                  <span 
                    className="absolute -top-2 right-1.5 bg-[#C9973A] text-white font-mono text-[8px] px-1 py-0.2 rounded font-bold uppercase tracking-tight pointer-events-none shadow-xs"
                    title="Prioritized search field (most recently edited)"
                  >
                    Priority
                  </span>
                )}
              </div>

              {/* Search Button */}
              <button
                onClick={() => handleLoadExegesis && handleLoadExegesis(queryRef, queryTopic)}
                disabled={loading}
                className="bg-[#C9973A] hover:bg-[#B2822B] text-white px-3 py-1.5 text-xs rounded font-mono font-bold tracking-wide transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                title={
                  queryRef && queryTopic 
                    ? `Searching by ${lastActiveSearchField === 'topic' ? 'Topic ("' + queryTopic + '")' : 'Scripture ("' + queryRef + '")'} (most recently edited)` 
                    : "Search Scripture or Topic"
                }
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Search
              </button>

              {/* Translation selects picker check buttons */}
              <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                {["KJV", "NKJV", "ESV", "NASB"].map((version) => {
                  const isSelected = selectedVersions.includes(version);
                  return (
                    <button
                      key={version}
                      onClick={() => toggleVersion(version)}
                      className={`px-2.5 sm:px-3 py-1.5 text-xs font-mono font-bold tracking-wider transition-all rounded cursor-pointer border outline-none focus:outline-none focus:ring-0 ${
                        isSelected
                          ? theme === "dark"
                            ? "text-[#C9A86A] bg-[#C9A86A]/10 border-[#C9A86A]"
                            : "text-[#C9A86A] bg-[#C9A86A]/15 border-[#C9A86A]"
                          : theme === "dark"
                            ? "text-gray-300 bg-transparent border-transparent hover:text-[#C9A86A] hover:bg-[#C9A86A]/5 hover:border-[#C9A86A]/20 hover:shadow-[0_0_8px_rgba(201,168,106,0.25)]"
                            : "text-gray-700 bg-transparent border-transparent hover:text-[#C9A86A] hover:bg-[#C9A86A]/5 hover:border-[#C9A86A]/20 hover:shadow-[0_0_8px_rgba(201,168,106,0.25)]"
                      }`}
                    >
                      {version}
                    </button>
                  );
                })}
              </div>

              {/* Error Message (if any) */}
              {errorMsg && (
                <span className="text-red-500 font-mono text-[11px] animate-pulse self-center">
                  *{errorMsg}
                </span>
              )}
            </div>

            {/* Bottom Row: Topic search passage count and related details stacked horizontally along the bottom */}
            {(isTopicMode || isExegesisSynthesizing) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 border-t border-current/10 w-full">
                {isTopicMode && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 font-bold border border-amber-500/30 whitespace-nowrap shrink-0">
                    {topicTotalVerses !== null && topicTotalOccurrences !== null
                      ? `${topicTotalVerses} Scripture Passages (${topicTotalOccurrences} matches)`
                      : `${topicTotalVerses ?? verses.length} Scripture Passages`}
                  </span>
                )}

                {isTopicMode && (
                  <p className="text-xs text-stone-500 dark:text-stone-400 font-sans flex items-center gap-1.5 min-w-0">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Click any verse below to activate 7-step theological synthesis in the background.</span>
                  </p>
                )}

                {isExegesisSynthesizing && (
                  <div className="flex items-center gap-2 text-xs font-mono text-amber-500 dark:text-amber-400 font-bold animate-pulse">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C9973A] shrink-0" />
                    <span>Synthesizing exegesis for {synthesizingVerseRef || "selected verse"} in background...</span>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Styled Grid Header for active columns and navigation */}
      <div className={`flex items-center justify-between border-b transition-all ${
        theme === "dark" 
          ? "bg-[#1E2530] border-[#2C3545]" 
          : "bg-[#F3EFE9] border-[#E5DFD5]"
      }`}>
        <div className={`grid ${getGridColsClass(selectedVersions.length)} select-none px-4 py-2 text-[10px] sm:text-xs font-mono font-bold tracking-wider uppercase flex-1 transition-all ${
          theme === "dark" ? "text-amber-500/80" : "text-[#222]/70"
        }`}>
          {selectedVersions.map((version, idx) => (
            <div 
              key={version} 
              className={`pl-4 ${
                idx < selectedVersions.length - 1 
                  ? theme === "dark" ? "border-r border-[#2C3545]/50" : "border-r border-[#E5DFD5]/60"
                  : ""
              }`}
            >
              {version}
            </div>
          ))}
        </div>
        
        {/* Font Size Adjuster & Navigation Arrow Controls */}
        <div className="flex items-center gap-2 px-3 py-1 shrink-0">
          {/* Font scaling ergonomics panel positioned directly next to up/down verse navigation arrows */}
          <div className={`flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs ${
            theme === "dark" ? "bg-[#1C212B] border-gray-800" : "bg-white border-stone-200"
          }`}>
            <span className="text-[10px] font-mono text-gray-400 font-extrabold">&alpha;A</span>
            <input 
              type="range" 
              min="11" 
              max="26" 
              value={currentFontSize}
              onChange={(e) => setCurrentFontSize(parseInt(e.target.value))}
              className="w-16 sm:w-24 h-1 bg-gray-300 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-amber-500" 
              title="Readability Font Scaling"
            />
            <span className="text-[10px] font-mono text-gray-400 font-extrabold">{currentFontSize}px</span>
          </div>

          {/* Workspace Tools Collapse Toggle Button directly to the right of text size slider and font selector */}
          <div className="relative group hidden md:flex">
            <button 
              type="button"
              onClick={() => setGlobalHeaderCollapsed && setGlobalHeaderCollapsed(!globalHeaderCollapsed)}
              className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center ${
                theme === "dark" 
                  ? "bg-[#1C212B] border-gray-800 text-gray-300 hover:text-[#C9A86A] hover:border-[#C9A86A]/40" 
                  : "bg-white border-stone-200 text-gray-600 hover:text-[#C9A86A] hover:border-[#C9A86A]/40"
              }`}
              aria-label={globalHeaderCollapsed ? "Expand Workspace Tools" : "Collapse Workspace Tools"}
            >
              {globalHeaderCollapsed ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
              {globalHeaderCollapsed ? "Expand Workspace Tools" : "Collapse Workspace Tools"}
            </span>
          </div>

          {/* Back & Forward Scripture History Navigation Buttons (Placed right after Workspace Chevron, styled like Up/Down arrows) */}
          <div className="relative group flex">
            <button
              type="button"
              onClick={handleHistoryBack}
              disabled={!canGoBackHistory}
              aria-label={prevHistoryRef ? `Back to ${prevHistoryRef}` : "Back to previous scripture"}
              className={`p-1 rounded cursor-pointer transition-all border outline-none focus:outline-none focus:ring-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                theme === "dark"
                  ? "bg-[#161B22] border-gray-800 text-amber-500 hover:text-white hover:bg-stone-800/80 hover:border-[#C9A86A]/40"
                  : "bg-white border-stone-200 text-stone-700 hover:text-black hover:bg-amber-500/5 hover:border-[#C9A86A]/40 shadow-sm"
              }`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
              {prevHistoryRef ? `Back: ${prevHistoryRef}` : "No previous text"}
            </span>
          </div>

          <div className="relative group flex">
            <button
              type="button"
              onClick={handleHistoryForward}
              disabled={!canGoForwardHistory}
              aria-label={nextHistoryRef ? `Forward to ${nextHistoryRef}` : "Forward to next scripture"}
              className={`p-1 rounded cursor-pointer transition-all border outline-none focus:outline-none focus:ring-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                theme === "dark"
                  ? "bg-[#161B22] border-gray-800 text-amber-500 hover:text-white hover:bg-stone-800/80 hover:border-[#C9A86A]/40"
                  : "bg-white border-stone-200 text-stone-700 hover:text-black hover:bg-amber-500/5 hover:border-[#C9A86A]/40 shadow-sm"
              }`}
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
              {nextHistoryRef ? `Forward: ${nextHistoryRef}` : "No forward text"}
            </span>
          </div>

          <div className="relative group flex">
            <button 
              type="button" 
              onClick={handlePrev}
              disabled={!prevChapterTarget}
              aria-label="Previous Chapter"
              className={`p-1 rounded cursor-pointer transition-all border outline-none focus:outline-none focus:ring-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                theme === "dark"
                  ? "bg-[#161B22] border-gray-800 text-amber-500 hover:text-white hover:bg-stone-800/80 hover:border-[#C9A86A]/40"
                  : "bg-white border-stone-200 text-stone-700 hover:text-black hover:bg-amber-500/5 hover:border-[#C9A86A]/40 shadow-sm"
              }`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
              {prevChapterTarget ? `Previous Chapter (${prevChapterTarget.reference})` : "Previous Chapter"}
            </span>
          </div>

          <div className="relative group flex">
            <button 
              type="button" 
              onClick={handleNext}
              disabled={!nextChapterTarget}
              aria-label="Next Chapter"
              className={`p-1 rounded cursor-pointer transition-all border outline-none focus:outline-none focus:ring-0 disabled:opacity-40 disabled:cursor-not-allowed ${
                theme === "dark"
                  ? "bg-[#161B22] border-gray-800 text-amber-500 hover:text-white hover:bg-stone-800/80 hover:border-[#C9A86A]/40"
                  : "bg-white border-stone-200 text-stone-700 hover:text-black hover:bg-amber-500/5 hover:border-[#C9A86A]/40 shadow-sm"
              }`}
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 right-0 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
              {nextChapterTarget ? `Next Chapter (${nextChapterTarget.reference})` : "Next Chapter"}
            </span>
          </div>
        </div>
      </div>

      {/* Synchronously scrolled grid elements body */}
      <div 
        ref={scrollContainerRef}
        onScroll={handleContainerScroll}
        className={`flex-1 overflow-y-auto divide-y transition-colors ${
          theme === "dark" ? "divide-[#21262D]" : "divide-[#E5DFD5]"
        }`}
        style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", scrollBehavior: "auto" }}
      >
        {verses.length === 0 ? (
          (reference.toLowerCase().startsWith("search:") || reference.toLowerCase().includes("search") || (topic && topic.toLowerCase().includes("search"))) ? (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center max-w-lg mx-auto select-none space-y-6 animate-fade-in">
              <div className={`p-4 rounded-full border ${
                theme === "dark" ? "bg-stone-900 border-gray-800 text-[#C9973A]" : "bg-amber-50/50 border-amber-200 text-[#C9973A]"
              }`}>
                <BookOpen className="w-8 h-8 opacity-40" />
              </div>
              
              <div className="space-y-2">
                <h3 className="font-serif text-base sm:text-lg font-bold tracking-tight text-[#C9973A]">
                  No verses found for this topic.
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${
                  theme === "dark" ? "text-stone-400" : "text-stone-600"
                }`}>
                  We searched the entire Bible from Genesis to Revelation but found no verses containing all your search keywords. Try using singular or simpler terms (e.g., <span className="font-serif italic font-bold">faith</span>, <span className="font-serif italic font-bold">love</span>, <span className="font-serif italic font-bold">grace</span>).
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full p-8 text-center max-w-lg mx-auto select-none space-y-6 animate-fade-in">
              <div className={`p-4 rounded-full border ${
                theme === "dark" ? "bg-stone-900 border-gray-800 text-[#C9973A]" : "bg-amber-50/50 border-amber-200 text-[#C9973A]"
              }`}>
                <BookOpen className="w-8 h-8" />
              </div>
              
              <div className="space-y-2">
                <h3 className="font-serif text-base sm:text-lg font-bold tracking-tight text-[#C9973A]">
                  Unroll a Scripture Scroll
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${
                  theme === "dark" ? "text-stone-400" : "text-stone-600"
                }`}>
                  Input a custom Bible book and reference above (e.g., <span className="font-serif italic font-bold">Genesis 1</span> or <span className="font-serif italic font-bold">John 3</span>), or choose one of the preloaded tracks below to begin your dynamic parallel translations study instantly.
                </p>
              </div>

              <div className="w-full space-y-2.5">
                <span className={`text-[10px] uppercase font-mono tracking-wider block font-bold text-left mb-1 ${
                  theme === "dark" ? "text-stone-500" : "text-stone-400"
                }`}>
                  Recommended Biblical Studies:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                  {[
                    { ref: "Genesis 1:1-5", topic: "The Creation Sola Baseline" },
                    { ref: "Psalms 23:1-6", topic: "The Divine Shepherd Covenant" },
                    { ref: "Isaiah 53:1-6", topic: "The Suffering Servant Prophecy" },
                    { ref: "John 3:14-17", topic: "The Love of the Father" },
                    { ref: "Revelation 14:6-12", topic: "The Three Angels' Messages" },
                  ].map((track) => (
                    <button
                      key={track.ref}
                      onClick={() => onSelectTrack?.(track.ref, track.topic)}
                      className={`flex items-start gap-2.5 p-2.5 rounded text-xs select-none transition-all cursor-pointer border hover:shadow-sm ${
                        theme === "dark"
                          ? "bg-[#161B22] border-gray-800 hover:border-[#C9973A] text-gray-300 hover:text-white"
                          : "bg-[#FFF] border-stone-200 hover:border-[#C9973A] text-gray-700 hover:text-black"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5 mt-0.5 text-[#C9973A] shrink-0" />
                      <div>
                        <div className="font-serif font-extrabold tracking-tight">{track.ref}</div>
                        <div className="text-[10px] opacity-75 font-mono">{track.topic}</div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )
        ) : (
          displayedVerses.map((verse, vIdx) => {
            const isHighlightedRow = activeVerseIndex === verse.verseNumber;
            
            // Get the first highlight color of this verse (across any translation) to set optional left border
            const rowVerseRef = getSpecificVerseRef(verse.reference || reference, verse.verseNumber);
            const firstHL = allHighlights.find(h => h.verse_reference === rowVerseRef);
            const userHighlightColor = firstHL ? firstHL.color : undefined;
            
            const isSpeakingThis = speakingVerse === verse.verseNumber;
            const showSectionHeader = (vIdx === 0 || displayedVerses[vIdx - 1]?.reference !== verse.reference) && verse.reference;

            return (
              <React.Fragment key={`${verse.verseNumber}-${verse.reference || vIdx}`}>
                {showSectionHeader && (
                  <div 
                    className={`px-4 py-2.5 font-sans font-extrabold tracking-wider text-xs uppercase flex items-center justify-between gap-2 border-b select-none sticky top-0 z-10 ${
                      theme === "dark" 
                        ? "bg-[#161B22]/95 text-amber-400 border-[#21262D]" 
                        : "bg-amber-50/95 text-amber-800 border-amber-100"
                    }`}
                    style={{ backdropFilter: "blur(8px)" }}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-nowrap">
                      <BookOpen className="w-3.5 h-3.5 text-[#C9973A] shrink-0" />
                      <span className="truncate">{verse.reference}</span>
                      {/* Audio button directly next to Bible Book and Verse title on mobile */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          const textToSpeak = verse.text?.[selectedVersions[0] as keyof typeof verse.text] || verse.text?.KJV || "";
                          speakVerseAloud(verse.verseNumber, textToSpeak);
                        }}
                        className={`md:hidden p-1 rounded-full transition-all duration-250 cursor-pointer shrink-0 ml-1 ${
                          isSpeakingThis
                            ? "bg-amber-500 text-white animate-pulse"
                            : theme === "dark"
                              ? "text-gray-400 hover:text-amber-400 hover:bg-[#252E3C]"
                              : "text-gray-500 hover:text-amber-600 hover:bg-gray-100"
                        }`}
                        title={isSpeakingThis ? "Mute verse narrator" : "Listen to this verse in a pastoral voice"}
                      >
                        {isSpeakingThis ? <Pause className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                )}
                <div
                  id={`bible-verse-${verse.verseNumber}`}
                  data-verse={verse.verseNumber}
                  onClick={() => {
                    setActiveVerseIndex(verse.verseNumber);
                    const vRef = (verse as any).reference || rowVerseRef;
                    panelSyncBus.selectVerse(verse.verseNumber, vRef, "ParallelBibleReader");
                    if (onVerseSelect) {
                      onVerseSelect(verse.verseNumber, vRef, verse);
                    }
                  }}
                  className={`grid ${getGridColsClass(selectedVersions.length)} px-4 py-3 select-text leading-relaxed cursor-pointer transition-all font-bible ${
                    isHighlightedRow 
                      ? theme === "dark" ? "bg-[#332A1C]/60 border-l-2 border-amber-500" : "bg-amber-100/60 border-l-2 border-amber-600" 
                      : theme === "dark" ? "hover:bg-[#1C232E]" : "hover:bg-[#FDF9ED]"
                  }`}
                  style={{
                    fontSize: `${currentFontSize}px`,
                    // Beautiful fluid cubic font size transitions
                    transition: "font-size 0.35s cubic-bezier(0.4, 0, 0.2, 1), background-color 0.15s ease, border-left 0.15s ease",
                    ...(userHighlightColor ? {
                      borderLeft: `4px solid ${userHighlightColor.replace("underline:", "")}`,
                      backgroundColor: theme === "dark" ? "rgba(201, 151, 58, 0.08)" : "rgba(253, 230, 138, 0.2)"
                    } : {})
                  }}
                >
                  {selectedVersions.map((version, idx) => {
                    const isFirstColumn = idx === 0;
                    const columnText = verse.text?.[version as keyof typeof verse.text] || verse.text?.KJV || "Translation not set";
                    
                    // Get specifically matching cell highlights
                    const cellVerseRef = getSpecificVerseRef(verse.reference || reference, verse.verseNumber);
                    const cellHighlights = allHighlights.filter(h => 
                      h.verse_reference === cellVerseRef && h.translation === version
                    );
                    
                    return (
                      <div 
                        key={version} 
                        data-verse={verse.verseNumber}
                        data-version={version}
                        className={`py-1 ${
                          idx < selectedVersions.length - 1 
                            ? theme === "dark" ? "border-r border-gray-800/45" : "border-r border-stone-200/50"
                            : ""
                        } ${
                          isFirstColumn ? "px-2 md:pl-4 md:pr-3 md:flex md:gap-3 items-start" : "px-2 md:px-4"
                        } font-bible`}
                      >
                        {isFirstColumn && (
                          <div className="hidden md:flex flex-col items-center gap-1.5 select-none shrink-0" onClick={(e) => e.stopPropagation()}>
                            {/* Verse selection index */}
                            <span className={`text-[10px] md:text-sm font-semibold font-mono tracking-wide ${
                              theme === "dark" ? "text-amber-500/70" : "text-[#C9973A]"
                            }`}>
                              {verse.verseNumber}
                            </span>

                            {/* HIGH FIDELITY SPEAKER ICON KEY TO PLAY ACTIVE VERSE */}
                            <button
                              onClick={() => {
                                // Speak only active primary version
                                const textToSpeak = verse.text?.[selectedVersions[0] as keyof typeof verse.text] || verse.text?.KJV || "";
                                speakVerseAloud(verse.verseNumber, textToSpeak);
                              }}
                              className={`p-1 rounded-full transition-all duration-250 cursor-pointer ${
                                isSpeakingThis
                                  ? "bg-amber-500 text-white animate-pulse"
                                  : theme === "dark"
                                    ? "text-gray-500 hover:text-amber-400 hover:bg-[#252E3C]"
                                    : "text-gray-400 hover:text-amber-600 hover:bg-gray-100"
                              }`}
                              title={isSpeakingThis ? "Mute verse narrator" : "Listen to this verse in a pastoral voice"}
                            >
                              {isSpeakingThis ? <Pause className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        )}
                        <span className={`font-bible ${theme === "dark" ? "text-gray-100" : "text-gray-900"}`}>
                          {isFirstColumn && (
                            <sup className="inline md:hidden font-mono font-bold text-[11px] text-[#C9973A] mr-1.5 select-none">
                              {verse.verseNumber}
                            </sup>
                          )}
                          {/* Render biblical verse text inside explicit data-biblical-text container */}
                          <span
                            data-biblical-text="true"
                            className="select-text cursor-text"
                            title="Double-click any word to open Greek/Hebrew Word Study"
                            onDoubleClick={(e) => handleBibleWordDoubleClick(e, verse.verseNumber, (verse as any).reference || rowVerseRef, verse)}
                          >
                            {cellHighlights.length === 0 && !isSpeakingThis && isTopicSearchActive && topicHighlightTerms.length > 0
                              ? highlightSearchTerms(columnText)
                              : renderTextWithUserHighlights(
                                  columnText, 
                                  cellHighlights, 
                                  isSpeakingThis && version === selectedVersions[0], 
                                  speakingCharIndex
                                )}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </React.Fragment>
            );
          })
        )}
        {/* Continue with Verses Footer — Batch-loads next 20 verses in chapter or topic results */}
        <div className="min-h-[84px] md:min-h-[68px] w-full select-none flex flex-col items-center justify-center py-5 pb-20 md:pb-6 gap-2 text-center px-4">
          {isTopicSearchActive && hasMoreTopicVerses ? (
            loadingMoreTopicVerses ? (
              <div className="flex items-center gap-2 text-xs font-mono text-amber-500 font-bold">
                <Loader2 className="w-4 h-4 animate-spin text-[#C9973A]" />
                <span>Loading more verses...</span>
              </div>
            ) : (
              <button
                id="bible-continue-verses-btn"
                type="button"
                onClick={handleContinueWithVerses}
                className="px-4 py-2 rounded-full text-xs font-mono font-bold bg-[#C9973A]/20 hover:bg-[#C9973A]/30 text-amber-600 dark:text-amber-400 border border-[#C9973A]/45 transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <span>Continue with verses</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )
          ) : !isTopicSearchActive && totalRemainingInChapter > 0 ? (
            loadingMoreChapterVerses ? (
              <div className="flex items-center gap-2 text-xs font-mono text-amber-500 font-bold">
                <Loader2 className="w-4 h-4 animate-spin text-[#C9973A]" />
                <span>Loading next verses...</span>
              </div>
            ) : (
              <button
                id="bible-continue-verses-btn"
                type="button"
                onClick={handleContinueWithVerses}
                className="px-4 py-2 rounded-full text-xs font-mono font-bold bg-[#C9973A]/20 hover:bg-[#C9973A]/30 text-amber-600 dark:text-amber-400 border border-[#C9973A]/45 transition-all cursor-pointer flex items-center gap-2 shadow-xs"
              >
                <span>Continue with verses</span>
                <span className="opacity-80 text-[10.5px]">
                  ({displayedVerses.length} of {chapterMeta ? Math.max(chapterMeta.maxVerse, sanitizedVerses.length) : sanitizedVerses.length} · +{nextChapterBatchSize})
                </span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            )
          ) : displayedVerses.length > 0 ? (
            <div className="flex flex-col items-center gap-2">
              {nextChapterTarget && !isTopicSearchActive ? (
                <button
                  id="bible-continue-next-chapter-btn"
                  type="button"
                  onClick={handleNext}
                  className={`px-4 py-1.5 rounded-full text-xs font-mono font-semibold border transition-all cursor-pointer flex items-center gap-1.5 ${
                    theme === "dark"
                      ? "bg-[#161B22] hover:bg-stone-800/90 text-amber-400 border-[#C9973A]/35"
                      : "bg-amber-50/70 hover:bg-amber-100/80 text-amber-800 border-[#C9973A]/40"
                  }`}
                >
                  <span>Continue with {nextChapterTarget.reference}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="text-[11px] font-mono opacity-50">
                  — End of Scripture Passage ({displayedVerses.length} verses) —
                </span>
              )}
              {isTopicSearchActive && !activeVerseIndex && (
                <span className="text-[10px] text-amber-500 dark:text-amber-400 font-sans">
                  Click any verse above to activate in-depth theological synthesis
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] font-mono opacity-50">— End of Scripture Passage —</span>
          )}
        </div>
      </div>

      {/* Floating Interactive Context Tooltip Panel (Exclusively for Biblical Text) */}
      {selectedTextData && (
        <div 
          id="bible-floating-selection-toolbar"
          className="absolute z-50 flex items-center gap-1 p-1.5 shadow-2xl rounded-xl border text-xs select-none backdrop-blur-md animate-in fade-in zoom-in-95 duration-150"
          style={{
            left: `${Math.min((containerRef.current?.clientWidth || window.innerWidth) - 290, Math.max(12, selectedTextData.x - 130))}px`,
            top: `${Math.min((containerRef.current?.clientHeight || window.innerHeight) - 80, Math.max(8, selectedTextData.y))}px`
          }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className={`flex items-center gap-1 px-1.5 py-1 rounded-lg border ${
            theme === "dark" ? "bg-[#18202C] text-gray-100 border-[#2E3B4E]" : "bg-white text-gray-800 border-[#E5DFD5]"
          }`}>
            {/* Tiered Dropdown Menu offering color options for Full Highlights and Underlines */}
            <TieredHighlightDropdown
              onSelectColor={applyHighlight}
              onClear={clearHighlight}
              theme={theme}
              buttonLabel="Mark"
            />

            <div className={`h-4 w-[1px] ${theme === "dark" ? "bg-gray-700" : "bg-gray-300"} mx-0.5`} />

            {/* Quick action buttons with instant 0ms custom hover tooltips */}
            <div className="relative group flex">
              <button 
                onClick={handleCopy}
                className="p-1.5 hover:bg-amber-500/10 hover:text-amber-500 rounded cursor-pointer"
                aria-label="Copy citation"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
                Copy citation
              </span>
            </div>

            <div className="relative group flex">
              <button 
                onClick={handleAddNote}
                className="p-1.5 hover:bg-amber-500/10 hover:text-amber-500 rounded cursor-pointer"
                aria-label="Create note"
              >
                <FileText className="w-3.5 h-3.5" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
                Create note
              </span>
            </div>

            <div className="relative group flex">
              <button 
                onClick={handleMemorizeSelectedVerse}
                className="p-1.5 hover:bg-amber-500/10 hover:text-amber-500 rounded cursor-pointer"
                aria-label={selectedTextData.endVerseNo ? `Memorize ${selectedTextData.verseRef}` : "Memorize this verse"}
              >
                <Brain className="w-3.5 h-3.5" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
                {selectedTextData.endVerseNo ? `Memorize ${selectedTextData.verseRef}` : "Memorize this verse"}
              </span>
            </div>

            <div className="relative group flex">
              <button 
                onClick={handleSendToElder}
                className="p-1.5 hover:bg-amber-500/10 hover:text-amber-500 rounded cursor-pointer mr-0.5"
                aria-label="Consult Elder Stephen"
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-75 absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-[#1C2333] text-white text-[10px] font-mono font-semibold whitespace-nowrap shadow-lg border border-[#C9973A]/40 z-50">
                Consult Elder Stephen
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Pronunciation Guide Floating Overlay Card */}
      {pronouncingName && (
        <div
          ref={pronounceCardRef}
          className={`fixed bottom-4 left-4 right-4 mx-auto sm:mx-0 sm:left-auto sm:right-4 sm:absolute z-50 max-w-md w-auto sm:w-full p-5 rounded-xl border shadow-2xl transition-all duration-300 animate-in fade-in slide-in-from-left-6 sm:slide-in-from-bottom-3 ${
            theme === "dark" 
              ? "bg-[#1E2530] border-[#2C3545] text-gray-200" 
              : "bg-[#FDFBF7] border-[#E8E4DA] text-gray-900"
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-2 mb-3 ${theme === "dark" ? "border-gray-800" : "border-[#E8E4DA]"}`}>
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#C9973A] animate-pulse" />
              <span className="text-xs font-mono uppercase tracking-wider font-extrabold text-[#C9973A]">
                Biblical Name Pronunciation &amp; Definition
              </span>
            </div>
            <button 
              onClick={() => {
                setPronouncingName(null);
                if (nameAudioRef.current) {
                  try { nameAudioRef.current.stop(); } catch (e) {}
                  nameAudioRef.current = null;
                }
              }}
              className={`cursor-pointer p-1 rounded-md transition-colors ${
                theme === "dark"
                  ? "text-gray-400 hover:text-white hover:bg-gray-700/40"
                  : "text-gray-500 hover:text-black hover:bg-stone-200/70"
              }`}
              title="Close"
              aria-label="Close pronunciation guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-3" style={{ fontSize: "16.5px", lineHeight: 1.45 }}>
            <div>
              <h4
                className={`font-serif font-bold tracking-tight ${theme === "dark" ? "text-white" : "text-black"}`}
                style={{ fontSize: "18px" }}
              >
                {pronouncingName.name}
              </h4>
              <p className="font-mono text-[#C9973A] font-bold mt-0.5" style={{ fontSize: "14px" }}>
                [ {pronouncingName.phonetic} ]
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => playNamePronunciation(pronouncingName)}
                disabled={pronouncingLoading}
                className="flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-[#C9973A] hover:bg-[#B2822B] disabled:bg-[#C9973A]/50 text-white font-mono text-xs font-bold transition-all shadow-md active:scale-95 cursor-pointer justify-center"
              >
                {pronouncingLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : pronouncingPlaying ? (
                  <Volume2 className="w-3.5 h-3.5 animate-bounce" />
                ) : (
                  <Play className="w-3.5 h-3.5 ml-0.5" />
                )}
                {pronouncingLoading ? "Generating..." : pronouncingPlaying ? "Speaking..." : "Pronounce"}
              </button>
            </div>

            <div className={`leading-relaxed border-t pt-3 mt-2 space-y-2 ${
              theme === "dark" ? "text-gray-200 border-gray-800" : "text-gray-800 border-[#E8E4DA]"
            }`} style={{ fontSize: "16.5px", lineHeight: 1.45 }}>
              <div>
                <span className="font-bold text-[#C9973A] font-mono text-xs uppercase tracking-wider block">Hebrew / Greek Meaning</span>
                <span className="italic">“{pronouncingName.meaning}”</span>
              </div>
              <div className="pt-1">
                <span className="font-bold text-[#C9973A] font-mono text-xs uppercase tracking-wider block">Biblical Text Definition</span>
                <span>{pronouncingName.description}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
