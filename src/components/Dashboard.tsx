/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate, Link } from "react-router-dom";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";
import {
  computeUnifiedJourneyStats,
  JOURNEY_STATS_UPDATED_EVENT
} from "../lib/journeyProgress";
import {
  BookOpen,
  CheckCircle2,
  Play,
  RotateCcw,
  Sparkles,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  Brain,
  GraduationCap,
  Calendar,
  Compass,
  FileText,
  Headphones,
  HelpCircle,
  Video,
  Zap,
  Search,
  Mic,
  Clock,
  Send,
  X,
  ExternalLink,
  MessageSquare,
  Check,
  Flame,
  Award,
  Layers,
  Sliders,
  Bookmark,
  Share2,
  Ticket,
  BookOpenText,
  NotebookText,
  CalendarDays,
  Volume2,
  VolumeX,
  Pause,
  Headset,
  FileDown,
  Download,
  Lock,
  ChevronDown,
  ChevronUp,
  Loader2
} from "lucide-react";
import { jsPDF } from "jspdf";
import { Track, UserAccount, Scripture } from "../types";
import { useApp } from "../context/AppContext";
import { DailyGoalProgressBar } from "./DailyGoalProgressBar";
import { HelpCenterPanel } from "./HelpCenterPanel";
import { callElderStephen } from "../lib/callElderStephen";
import {
  PreloadedAnswer,
  getStoredPreloadedAnswers,
  savePreloadedAnswer
} from "../data/preloadedAiAnswers";
import { useSpeechReader } from "../hooks/useSpeechReader";
import { ExegesisRenderer } from "./ExegesisRenderer";
import {
  STBA_LOGO_URL,
  ELDER_STEVEN_PORTRAIT_URL,
  FEATURED_COVENANT_IMAGE_URL
} from "../assets/branding";
import { SCRIPTURE_DATABASE } from "../data/scriptureDb";
import { loadNotes, saveResponseAsNewNote } from "../data/notebookData";
import { aggregateUserStats } from "../utils/userStatsAggregator";
import { extractFirstName } from "../utils/elderSpacing";
import { supabase } from "../lib/supabase";
import { fetchNotesFromSupabase, getDeterministicUUID } from "../lib/notebookSync";
import { resolveTrackName } from "../lib/trackSync";
import { getCurrentWeekHeatmap } from "../utils/activityTracker";
import {
  getRecentStudySessions,
  logRecentStudySession,
  formatStudyDurationBadge,
  type RecentStudySessionEntry,
  type StudyModeKey
} from "../utils/recentStudiesTracker";

// Concept-art custom icons matching Study Modes Icons reference
const RoadTrackIcon: React.FC<React.SVGProps<SVGSVGElement>> = ({ className, ...props }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    {...props}
  >
    <path d="M4.5 21C6.8 14 9.8 8 11.6 3" />
    <path d="M19.5 21C17.2 14 14.2 8 12.4 3" />
    <path d="M12 20v-2.5" />
    <path d="M12 14.5v-2.5" />
    <path d="M12 9v-2.5" />
  </svg>
);

const DoctrineNodesIcon: React.FC<React.SVGProps<SVGSVGElement>> = ({ className, ...props }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    {...props}
  >
    <circle cx="12" cy="5.5" r="2.5" />
    <circle cx="6" cy="18.5" r="2.5" />
    <circle cx="18" cy="18.5" r="2.5" />
    <line x1="10.2" y1="7.6" x2="7.8" y2="16.4" />
    <line x1="13.8" y1="7.6" x2="16.2" y2="16.4" />
    <line x1="8.5" y1="18.5" x2="15.5" y2="18.5" />
  </svg>
);

function formatNoteDate(dateStr?: string): string {
  if (!dateStr) return "Recently";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffHours = diffMs / (1000 * 60 * 60);
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays <= 0) {
      if (diffHours < 1) return "Just now";
      return "Today";
    }
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return `${diffDays}d ago`;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return "Recently";
  }
}

// Automatically scans text for Protestant canon book chapter:verse patterns
function extractScripturesFromText(text: string): string[] {
  if (!text) return [];
  const pattern = /\b(?:(?:1|2|3)\s+)?(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s+\d+:\d+(?:[-–—]\d+)?\b/g;
  const matches = text.match(pattern) || [];
  return Array.from(new Set(matches.map(m => m.trim()))).slice(0, 8);
}

// Cleans raw markdown and provides an executive summary of the note
function cleanNoteSummary(summary?: string, content?: string): string {
  if (
    summary &&
    summary.trim() &&
    summary.trim().toLowerCase() !== "theological scratchpad" &&
    summary.trim().toLowerCase() !== "untitled"
  ) {
    return summary.trim();
  }
  if (!content || !content.trim()) {
    return "Personal theological reflection and study notes recorded in your STBA Notebook.";
  }
  const stripped = content
    .replace(/^#+\s+/gm, "")
    .replace(/^>\s+/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~]/g, "")
    .replace(/\n+/g, " ")
    .trim();

  if (!stripped) return "Personal theological reflection and study notes recorded in your STBA Notebook.";
  if (stripped.length <= 260) return stripped;
  return stripped.slice(0, 255).trim() + "...";
}

interface DashboardProps {
  user: UserAccount;
  isSabbathMode?: boolean;
  sabbathMode?: boolean;
  onToggleSabbathMode?: () => void;
  onLogOut: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  user,
  isSabbathMode = false,
  sabbathMode,
  onToggleSabbathMode,
  onLogOut
}) => {
  const navigate = useNavigate();
  const userName = extractFirstName(user?.name, "Noble Berean");

  const { completedVerseIds = [], favoriteScriptures = [], userTier, openUpgradeModal } = useApp();
  const [isExegesisDownloadOpen, setIsExegesisDownloadOpen] = useState(false);
  const [exegesisSavedToNotebook, setExegesisSavedToNotebook] = useState(false);
  const [savedExegesisNoteId, setSavedExegesisNoteId] = useState<string | null>(null);

  // Weekly Study Recap State
  const [isGeneratingRecap, setIsGeneratingRecap] = useState(false);
  const [weeklyRecap, setWeeklyRecap] = useState<any | null>(() => {
    try {
      const saved = localStorage.getItem("stba_latest_weekly_recap");
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return null;
  });
  const [showRecapModal, setShowRecapModal] = useState(false);
  const [recapSavedToast, setRecapSavedToast] = useState(false);
  const [recapCopiedToast, setRecapCopiedToast] = useState(false);

  // Recent Studies dynamic dataset: combines live logged sessions across all 7 study modes & Ask STBA AI (reverse chronological) with Supabase records
  const [recentStudiesList, setRecentStudiesList] = useState<
    Array<{
      id?: string;
      reference: string;
      topic: string;
      date: string;
      tag: string;
      modeKey?: StudyModeKey;
      modeLabel?: string;
      durationMinutes?: number;
      durationSeconds?: number;
      timestamp?: string;
      targetRoute?: string;
    }>
  >(() =>
    getRecentStudySessions().map((s) => ({
      id: s.id,
      reference: s.reference,
      topic: s.topic,
      date: s.dateLabel,
      tag: s.tag || s.modeLabel,
      modeKey: s.modeKey,
      modeLabel: s.modeLabel,
      durationMinutes: s.durationMinutes,
      durationSeconds: s.durationSeconds,
      timestamp: s.timestamp,
      targetRoute: s.targetRoute
    }))
  );
  const [isRecentStudiesLoading, setIsRecentStudiesLoading] = useState(true);
  const [aiRecommendedStudy, setAiRecommendedStudy] = useState<{
    reference: string;
    title: string;
    description: string;
    minutes: number;
    source?: string;
  } | null>(() => {
    try {
      const cached = localStorage.getItem("stba_ai_recommended_next_v1");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.recommendation?.title) return parsed.recommendation;
      }
    } catch {}
    return null;
  });

  // Dynamically derive Elder Stephen's Recommended Next Study from recent teachings, active sessions & conversation history.
  // Returns null for brand-new accounts with zero study activity so nothing is pre-populated until the user begins studying.
  const fallbackRecommendedNextStudy = React.useMemo(() => {
    try {
      let recentPassage = "";
      let recentText = "";

      const savedElderState = localStorage.getItem("stba_elder_stephen_persistent_state_v2");
      if (savedElderState) {
        const parsed = JSON.parse(savedElderState);
        recentPassage = parsed?.studyFlow?.currentPassage || "";
        const msgs = Array.isArray(parsed?.messages) ? parsed.messages : [];
        recentText = msgs
          .slice(-6)
          .map((m: any) => `${m?.passage || ""} ${m?.topic || ""} ${m?.text || ""}`)
          .join(" ")
          .toLowerCase();
      }

      if (!recentPassage) {
        recentPassage = localStorage.getItem("stba_last_studied_passage") || "";
      }

      // Include live recent study sessions so any study dynamically updates Recommended Next
      const latestSessionContext = recentStudiesList
        .slice(0, 4)
        .map((s) => `${s.reference || ""} ${s.topic || ""}`)
        .join(" ");

      // Also inspect the user's most recently updated Notebook note so Notebook studies flow into Recommended Next
      let notebookContext = "";
      try {
        const notes = loadNotes();
        if (Array.isArray(notes) && notes.length > 0) {
          const sortedNotes = [...notes].sort(
            (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
          );
          const latestNote = sortedNotes[0];
          if (latestNote) {
            notebookContext = `${latestNote.title || ""} ${(latestNote.scriptureTags || []).join(" ")} ${(latestNote.content || "").slice(0, 240)}`;
          }
        }
      } catch (e) {}

      const combined = `${recentPassage} ${recentText} ${latestSessionContext} ${notebookContext}`.trim().toLowerCase();

      // Zero-state: do not show a canned recommendation until the user has at least one active study
      if (!combined) {
        return null;
      }

      const nextStudyProgression: Array<{
        match: RegExp;
        reference: string;
        title: string;
        description: string;
        minutes: number;
      }> = [
        {
          match: /john 3:16|love of god|for god so loved/i,
          reference: "1 John 3:4",
          title: "1 John 3:4 — What Is Sin?",
          description: "Following your study on God's love in John 3:16, examine how Scripture defines sin and God's law.",
          minutes: 12
        },
        {
          match: /1 john 3:4|transgression of the law|what is sin/i,
          reference: "Romans 3:23-24",
          title: "Romans 3:23-24 — Grace & Redemption",
          description: "After studying the definition of sin, explore how Christ freely justifies believers by His grace.",
          minutes: 14
        },
        {
          match: /2 timothy 3:16|inspiration of god|sola scriptura/i,
          reference: "2 Timothy 2:15",
          title: "2 Timothy 2:15 — Rightly Dividing the Word",
          description: "Build on Scripture's inspiration by mastering the principles of faithful biblical exegesis.",
          minutes: 15
        },
        {
          match: /2 timothy 2:15|rightly dividing/i,
          reference: "Isaiah 28:9-10",
          title: "Isaiah 28:9-10 — Line Upon Line",
          description: "Continue from 2 Timothy 2:15 into how Scripture interprets Scripture across both Testaments.",
          minutes: 12
        },
        {
          match: /revelation 14:12|revelation 14:6|three angels/i,
          reference: "Daniel 8:14",
          title: "Daniel 8:14 — The Heavenly Sanctuary",
          description: "Deepen your Three Angels' Messages study with Christ's high-priestly ministry in the sanctuary.",
          minutes: 18
        },
        {
          match: /daniel 8:14|sanctuary/i,
          reference: "Hebrews 8:1-6",
          title: "Hebrews 8 — Christ Our High Priest",
          description: "Connect Daniel's sanctuary prophecy with Jesus ministering in the true heavenly tabernacle.",
          minutes: 16
        },
        {
          match: /exodus 20:8|sabbath/i,
          reference: "Hebrews 4:9-10",
          title: "Hebrews 4:9-10 — Entering God's Rest",
          description: "Explore how the seventh-day Sabbath reveals the Gospel rest we have in Jesus Christ.",
          minutes: 14
        },
        {
          match: /john 1:1|in the beginning was the word/i,
          reference: "Colossians 1:16-17",
          title: "Colossians 1:16-17 — Creator & Sustainer",
          description: "Trace the deity of Christ from John 1:1 to His eternal supremacy as Creator of all things.",
          minutes: 15
        }
      ];

      for (const item of nextStudyProgression) {
        if (item.match.test(combined)) {
          return item;
        }
      }

      // Dynamic fallback once the user has started studying another passage
      const latestRef = recentStudiesList[0]?.reference || recentPassage || "2 Timothy 2:15";
      return {
        reference: latestRef,
        title: `Deepen Your Study — ${latestRef}`,
        description: `Continue building line-upon-line exegesis and cross-references from your active study in ${latestRef}.`,
        minutes: 15
      };
    } catch (e) {}

    return null;
  }, [recentStudiesList]);

  useEffect(() => {
    if (!fallbackRecommendedNextStudy) {
      setAiRecommendedStudy(null);
      return;
    }
    let cancelled = false;
    const recentPassage = localStorage.getItem("stba_last_studied_passage") || "";
    const recentSlice = recentStudiesList.slice(0, 5);
    const fingerprint = JSON.stringify({
      p: recentPassage,
      r: recentSlice.map((s) => `${s.reference}|${s.topic}`),
    });

    try {
      const cachedRaw = localStorage.getItem("stba_ai_recommended_next_v1");
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached?.fingerprint === fingerprint && cached?.recommendation?.title) {
          setAiRecommendedStudy(cached.recommendation);
          return;
        }
      }
    } catch {}

    let latestNote = "";
    try {
      const notes = loadNotes();
      if (Array.isArray(notes) && notes.length > 0) {
        const sorted = [...notes].sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());
        latestNote = `${sorted[0]?.title || ""} ${(sorted[0]?.content || "").slice(0, 200)}`;
      }
    } catch {}

    let recentMessages = "";
    try {
      const savedElder = localStorage.getItem("stba_elder_stephen_persistent_state_v2");
      if (savedElder) {
        const parsed = JSON.parse(savedElder);
        const msgs = Array.isArray(parsed?.messages) ? parsed.messages : [];
        recentMessages = msgs.slice(-4).map((m: any) => m?.text || "").join(" ").slice(0, 350);
      }
    } catch {}

    apiFetch("/api/study/recommend-next", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        recentPassage,
        recentStudies: recentSlice,
        recentMessages,
        latestNote,
        userTier: user?.tier || "Beginner",
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data?.recommendation?.title) {
          setAiRecommendedStudy(data.recommendation);
          try {
            localStorage.setItem(
              "stba_ai_recommended_next_v1",
              JSON.stringify({ fingerprint, recommendation: data.recommendation })
            );
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [recentStudiesList, fallbackRecommendedNextStudy, user?.tier]);

  const recommendedNextStudy = aiRecommendedStudy || fallbackRecommendedNextStudy;

  // Live Spiritual Learning Journey stats unified across Supabase + Verbatim Recall + Doctrine Navigator + CSMS Coach + Teach It Studio
  const latestSupabaseRowsRef = useRef<{ recallRows: any[] | null; trackRows: any[] | null }>({
    recallRows: null,
    trackRows: null
  });
  const activeJourneyUserKey = (user as any)?.id || user?.email || user?.name || "guest";
  const [journeyStats, setJourneyStats] = useState(() =>
    computeUnifiedJourneyStats({ userKey: activeJourneyUserKey })
  );

  // Listen for real-time journey progress updates across all study modes
  useEffect(() => {
    const syncJourneyStats = () => {
      setJourneyStats(
        computeUnifiedJourneyStats({
          recallRows: latestSupabaseRowsRef.current.recallRows,
          trackRows: latestSupabaseRowsRef.current.trackRows,
          userKey: activeJourneyUserKey
        })
      );
    };

    window.addEventListener(JOURNEY_STATS_UPDATED_EVENT, syncJourneyStats);
    window.addEventListener("focus", syncJourneyStats);
    return () => {
      window.removeEventListener(JOURNEY_STATS_UPDATED_EVENT, syncJourneyStats);
      window.removeEventListener("focus", syncJourneyStats);
    };
  }, [activeJourneyUserKey]);

  // Listen for real-time study session logs across all 7 study modes & Ask STBA AI
  useEffect(() => {
    const syncLocalRecentSessions = () => {
      const latestLocal = getRecentStudySessions().map((s) => ({
        id: s.id,
        reference: s.reference,
        topic: s.topic,
        date: s.dateLabel,
        tag: s.tag || s.modeLabel,
        modeKey: s.modeKey,
        modeLabel: s.modeLabel,
        durationMinutes: s.durationMinutes,
        durationSeconds: s.durationSeconds,
        timestamp: s.timestamp,
        targetRoute: s.targetRoute
      }));
      setRecentStudiesList((prev) => {
        const merged = [...latestLocal];
        const seenKeys = new Set(merged.map((m) => `${m.reference.toLowerCase()}::${m.topic.toLowerCase()}`));
        for (const p of prev) {
          const k = `${p.reference.toLowerCase()}::${p.topic.toLowerCase()}`;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            merged.push(p);
          }
        }
        return merged.sort(
          (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
        );
      });
    };

    window.addEventListener("stba-recent-studies-updated", syncLocalRecentSessions);
    return () => window.removeEventListener("stba-recent-studies-updated", syncLocalRecentSessions);
  }, []);

  // Strictly fetch user state & study data directly from Supabase upon login & load, merging with local logged sessions in reverse chronological order
  useEffect(() => {
    let isMounted = true;
    const fetchLiveDashboardData = async () => {
      const localSessions = getRecentStudySessions().map((s) => ({
        id: s.id,
        reference: s.reference,
        topic: s.topic,
        date: s.dateLabel,
        tag: s.tag || s.modeLabel,
        modeKey: s.modeKey,
        modeLabel: s.modeLabel,
        durationMinutes: s.durationMinutes,
        durationSeconds: s.durationSeconds,
        timestamp: s.timestamp,
        targetRoute: s.targetRoute
      }));

      if (!user) {
        latestSupabaseRowsRef.current = { recallRows: null, trackRows: null };
        if (isMounted) {
          setRecentStudiesList(localSessions);
          setIsRecentStudiesLoading(false);
          setJourneyStats(computeUnifiedJourneyStats({ userKey: activeJourneyUserKey }));
        }
        return;
      }

      try {
        const { data: { session } } = await supabase.auth.getSession();
        const activeUserId = session?.user?.id || user.id;

        if (!activeUserId) {
          latestSupabaseRowsRef.current = { recallRows: null, trackRows: null };
          if (isMounted) {
            setRecentStudiesList(localSessions);
            setIsRecentStudiesLoading(false);
            setJourneyStats(computeUnifiedJourneyStats({ userKey: activeJourneyUserKey }));
          }
          return;
        }

        // 1. Fetch live active recall mastery from Supabase
        const { data: recallRows } = await supabase
          .from("active_recall_mastery")
          .select("verse_reference, track_id, mastery_level, attempts, successes, last_review_at, updated_at")
          .eq("user_id", activeUserId)
          .order("updated_at", { ascending: false });

        // 2. Fetch live track progress from Supabase
        const { data: trackRows } = await supabase
          .from("track_progress")
          .select("track_id, track_name, pre_test_score, studied_texts, active_recall, teach_it, updated_at")
          .eq("user_id", activeUserId)
          .order("updated_at", { ascending: false });

        // Merge local logged sessions across all 7 study modes + Ask STBA AI with database records in reverse chronological order
        const liveStudies: typeof localSessions = [...localSessions];
        const seen = new Set<string>(
          localSessions.map((s) => `${s.reference.toLowerCase()}::${(s.modeLabel || s.tag || "").toLowerCase()}`)
        );

        if (recallRows && Array.isArray(recallRows)) {
          recallRows.forEach((r: any) => {
            const key = `${String(r.verse_reference || "").toLowerCase()}::active recall`;
            if (r.verse_reference && !seen.has(key)) {
              seen.add(key);
              const ts = r.last_review_at || r.updated_at || new Date(0).toISOString();
              liveStudies.push({
                reference: r.verse_reference,
                topic: `${resolveTrackName(r.track_id)} — Active Recall`,
                date: formatNoteDate(ts),
                tag: "Active Recall",
                modeKey: "active-recall",
                modeLabel: "Active Recall",
                durationMinutes: Math.max(2, (r.attempts || 1) * 3),
                timestamp: ts,
                targetRoute: "/recall"
              });
            }
          });
        }

        if (trackRows && Array.isArray(trackRows)) {
          trackRows.forEach((t: any) => {
            if (Array.isArray(t.studied_texts)) {
              t.studied_texts.forEach((verse: string) => {
                const key = `${String(verse || "").toLowerCase()}::study tracks`;
                if (!seen.has(key)) {
                  seen.add(key);
                  const ts = t.updated_at || new Date(0).toISOString();
                  liveStudies.push({
                    reference: verse,
                    topic: `${t.track_name || resolveTrackName(t.track_id)} — Study Tracks`,
                    date: formatNoteDate(ts),
                    tag: "Study Tracks",
                    modeKey: "study-tracks",
                    modeLabel: "Study Tracks",
                    durationMinutes: 10,
                    timestamp: ts,
                    targetRoute: t.track_id ? `/tracks/${t.track_id}/intro` : "/tracks"
                  });
                }
              });
            }
          });
        }

        liveStudies.sort(
          (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
        );

        // Compute 4 learning journey stats by unifying live Supabase tables with all local study modules
        latestSupabaseRowsRef.current = {
          recallRows: Array.isArray(recallRows) ? recallRows : null,
          trackRows: Array.isArray(trackRows) ? trackRows : null
        };
        const unifiedStats = computeUnifiedJourneyStats({
          recallRows: latestSupabaseRowsRef.current.recallRows,
          trackRows: latestSupabaseRowsRef.current.trackRows,
          userKey: activeJourneyUserKey
        });

        if (isMounted) {
          setRecentStudiesList(liveStudies.slice(0, 20));
          setIsRecentStudiesLoading(false);
          setJourneyStats(unifiedStats);
        }
      } catch (err) {
        console.warn("Failed fetching live dashboard telemetry from Supabase:", err);
        if (isMounted) {
          setRecentStudiesList(localSessions);
          setIsRecentStudiesLoading(false);
          setJourneyStats(
            computeUnifiedJourneyStats({
              recallRows: latestSupabaseRowsRef.current.recallRows,
              trackRows: latestSupabaseRowsRef.current.trackRows,
              userKey: activeJourneyUserKey
            })
          );
        }
      }
    };

    fetchLiveDashboardData();
  }, [user, completedVerseIds]);

  // Local SDA theological fallback for Weekly Study Recap
  const createLocalWeeklyRecapFallback = (
    name: string,
    completedVersesCount: number,
    vaultList: any[] = [],
    tracksList: any[] = []
  ) => {
    const weekHeatmap = getCurrentWeekHeatmap();
    const recentSessions = getRecentStudySessions();
    const defaultMastered = [
      {
        concept: "The True Heavenly Sanctuary & High Priestly Mediation",
        keyScriptures: ["Hebrews 8:1–6", "Hebrews 9:11–14", "Daniel 8:14"],
        summary: "You have firmly anchored the truth that Christ ministers in the genuine heavenly tabernacle pitched by the Lord. The earthly sanctuary was a miniature shadow, while Christ's present intercession provides complete pardon and empowering grace.",
        masteryTier: "Mastered"
      },
      {
        concept: "The Perpetuity of the Seventh-Day Sabbath Memorial",
        keyScriptures: ["Genesis 2:1–3", "Exodus 20:8–11", "Luke 4:16"],
        summary: "Solidified the Edenic origin and moral perpetuity of the Sabbath as the seal of the living Creator God, recognizing it as a palace in time for spiritual communion rather than a ceremonial shadow.",
        masteryTier: "Mastered"
      },
      {
        concept: "The Three Angels' Messages & Remnant Calling",
        keyScriptures: ["Revelation 14:6–12", "Revelation 18:1–4", "2 Timothy 2:15"],
        summary: "Grasped the everlasting gospel in the critical hour of God's judgment, understanding the patience of the saints who keep the commandments of God and hold fast the faith of Jesus.",
        masteryTier: "Proficient"
      }
    ];

    const dynamicMastered = recentSessions.slice(0, 2).map((s, idx) => ({
      concept: s.topic || `${s.reference} — ${s.modeLabel}`,
      keyScriptures: [s.reference, idx === 0 ? "2 Timothy 2:15" : "Isaiah 28:10"],
      summary: `Engaged in ${s.modeLabel} on ${s.reference} (${s.durationMinutes || 1} min), reinforcing line-upon-line biblical exegesis and Seventh-day Adventist doctrinal harmony.`,
      masteryTier: idx === 0 ? "Mastered" : "Proficient"
    }));

    const combinedMastered = [...dynamicMastered, ...defaultMastered].slice(0, 3);

    const defaultReviews = [
      {
        topic: "The 2,300-Day Prophetic Timeline & 1844 Baseline",
        scriptureAnchor: "Daniel 8:14; Daniel 9:24–27",
        reasonForReview: "Deepen chronological precision regarding the 457 B.C. decree of Artaxerxes and the day-year principle connecting the 70 prophetic weeks to the commencement of the Investigative Judgment in 1844.",
        suggestedAction: "Run an Active Recall drill focusing on prophecy keywords and dates.",
        targetMode: "/recall",
        modeName: "Active Recall Mode"
      },
      {
        topic: "Levitical Day of Atonement Typology & The Scapegoat",
        scriptureAnchor: "Leviticus 16:15–22; Hebrews 9:23–26",
        reasonForReview: "Reinforce the theological distinction between Christ's once-for-all blood sacrifice on Calvary and the ultimate transfer of confessed sin to Azazel, confirming the cosmic eradication of rebellion.",
        suggestedAction: "Explore the Sanctuary and Covenant nodes in Doctrine Navigator.",
        targetMode: "/doctrine",
        modeName: "Doctrine Navigator Mode"
      },
      {
        topic: "Instructing Seekers on the Righteousness of Christ",
        scriptureAnchor: "Romans 8:1–4; Steps to Christ, p. 62",
        reasonForReview: "Translate doctrinal knowledge of justification and sanctification into a clear, loving lesson outline accessible to children and new believers.",
        suggestedAction: "Create a simplified 4-part discipleship teaching outline in Teach It Studio.",
        targetMode: "/teach",
        modeName: "Teach It Mode"
      }
    ];

    const now = new Date();
    const startOfWeek = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
    const periodStr = `${startOfWeek.toLocaleDateString("en-US", { month: "short", day: "numeric" })} – ${now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;

    const studiedVersesCount = Math.max(
      vaultList.length,
      completedVersesCount,
      recentSessions.length,
      recentStudiesList.length
    );
    const activeDaysCount = weekHeatmap.completedCount || (studiedVersesCount > 0 ? 1 : 0);
    const sessionMinutes = recentSessions.reduce((acc, s) => acc + (s.durationMinutes || 1), 0);
    const totalMinutes = Math.max(weekHeatmap.totalMinutes, sessionMinutes, completedVersesCount * 15);
    const consistencyScore =
      activeDaysCount > 0
        ? Math.min(100, Math.round((activeDaysCount / 7) * 100))
        : studiedVersesCount > 0
          ? 40
          : 0;
    const hasActivity = studiedVersesCount > 0 || totalMinutes > 0 || activeDaysCount > 0;

    return {
      title: "Weekly Scripture Mastery & Doctrinal Recap",
      period: periodStr,
      overview: hasActivity
        ? `Brother/Sister ${name}, your discipleship journey this week demonstrates faithful momentum across ${studiedVersesCount} studied verse${studiedVersesCount === 1 ? "" : "s"}, ${totalMinutes} minutes in God's Word, an active ${activeDaysCount}-day study streak, and a ${consistencyScore}% consistency score. You are building enduring retention across Scripture and historic Seventh-day Adventist doctrine.`
        : `Brother/Sister ${name}, welcome to your AI Mastery Engine Weekly Recap. Explore any of the seven study modes or submit a question in Ask STBA AI to populate your Studied Verses, Study Streak, Time in Word, and 7-day Consistency Score.`,
      stats: {
        studiedVersesCount,
        masteredCount: studiedVersesCount,
        streakDays: activeDaysCount,
        totalMinutes,
        consistencyScore,
        overallMastery: consistencyScore
      },
      dailyActivityStrip: weekHeatmap.days,
      masteredConcepts: combinedMastered,
      suggestedReviewAreas: defaultReviews,
      elderStephenCounsel: {
        title: "Elder Stephen's AI Counsel",
        scriptureRef: "2 Timothy 2:15; Hebrews 8:1–2",
        scriptureQuote: "“Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.” (2 Timothy 2:15)",
        counsel: `Beloved ${name}, true Scripture mastery is not merely intellectual accumulation; it is letting the Holy Spirit write God's living law upon the fleshy tables of your heart as you behold Christ, our living High Priest in the heavenly sanctuary (Hebrews 8:1–2). Continue comparing spiritual things with spiritual in your Study Tracks below.`,
        studyTrackTitle: "Sanctuary Doctrine & 28 Fundamental Beliefs Track",
        studyTrackRoute: "/tracks/sanctuary-doctrine/intro"
      },
      pastoralEncouragement: `Beloved ${name}, true Scripture mastery is not merely intellectual accumulation; it is letting the Holy Spirit write God's living law upon the fleshy tables of your heart as you behold Christ, our living High Priest in the heavenly sanctuary (Hebrews 8:1–2).`,
      nextAction: "Continue your Sanctuary Doctrine & 28 Fundamental Beliefs Study Track to solidify your prophetic timeline proofs."
    };
  };

  // Generate Weekly Study Recap handler
  const handleGenerateWeeklyRecap = async () => {
    setIsGeneratingRecap(true);
    let vaultVerses: any[] = [];
    let tracksProgress: any[] = [];
    try {
      try {
        const rawVault = localStorage.getItem("stba_memory_vault_list_v2") || localStorage.getItem("stba_memory_vault_list");
        if (rawVault) {
          vaultVerses = JSON.parse(rawVault);
        }
      } catch (e) {}

      try {
        const rawTracks = localStorage.getItem("stba_tracks_progress");
        if (rawTracks) {
          tracksProgress = JSON.parse(rawTracks);
        }
      } catch (e) {}

      const weekHeatmap = getCurrentWeekHeatmap();
      const recentSessionObjects = getRecentStudySessions();
      const recentPayload = recentStudiesList.map(
        (s) => `${s.reference} (${s.topic}${s.durationMinutes ? ` • ${s.durationMinutes} min` : ""})`
      );
      const statsSnapshot = aggregateUserStats(user, completedVerseIds, favoriteScriptures);
      const studiedVersesCount = Math.max(
        completedVerseIds.length,
        Array.isArray(vaultVerses) ? vaultVerses.length : 0,
        recentStudiesList.length,
        recentSessionObjects.length
      );
      const sessionMinutes = recentSessionObjects.reduce((acc, s) => acc + (s.durationMinutes || 1), 0);
      const totalMinutes = Math.max(statsSnapshot.totalStudyMinutes, weekHeatmap.totalMinutes, sessionMinutes);
      const streakDays = Math.max(statsSnapshot.currentStreakDays, weekHeatmap.completedCount);
      const consistencyScore =
        weekHeatmap.completedCount > 0
          ? Math.min(100, Math.round((weekHeatmap.completedCount / 7) * 100))
          : statsSnapshot.overallMasteryScore || (studiedVersesCount > 0 ? 45 : 0);

      const response = await apiFetch("/api/study/weekly-recap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName,
          vaultVerses,
          tracksProgress,
          completedCount: studiedVersesCount,
          recentStudies: recentPayload,
          recentSessionObjects,
          streakDays,
          totalMinutes,
          overallMastery: consistencyScore,
          consistencyScore,
          dailyActivityStrip: weekHeatmap.days
        })
      });

      if (response.ok) {
        const data = await safeParseResponseJson<any>(response);
        if (!data || data.ok === false || !data.title) {
          throw new Error(data?.error || "Weekly recap endpoint returned non-JSON payload");
        }
        const enrichedData = {
          ...data,
          dailyActivityStrip: Array.isArray(data.dailyActivityStrip) && data.dailyActivityStrip.length === 7
            ? data.dailyActivityStrip
            : weekHeatmap.days
        };
        setWeeklyRecap(enrichedData);
        setShowRecapModal(true);
        try {
          localStorage.setItem("stba_latest_weekly_recap", JSON.stringify(enrichedData));
        } catch (e) {}
      } else {
        throw new Error("Weekly recap endpoint returned error");
      }
    } catch (err) {
      console.warn("Failed to generate AI weekly recap, engaging local engine:", err);
      const localFallback = createLocalWeeklyRecapFallback(userName, completedVerseIds.length, vaultVerses, tracksProgress);
      setWeeklyRecap(localFallback);
      setShowRecapModal(true);
      try {
        localStorage.setItem("stba_latest_weekly_recap", JSON.stringify(localFallback));
      } catch (e) {}
    } finally {
      setIsGeneratingRecap(false);
    }
  };

  const handleSaveRecapToNotebook = () => {
    if (!weeklyRecap) return;
    const counselText = weeklyRecap.elderStephenCounsel?.counsel || weeklyRecap.pastoralEncouragement || "";
    const counselScripture = weeklyRecap.elderStephenCounsel?.scriptureQuote || "“Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.” (2 Timothy 2:15)";
    const content = `# ${weeklyRecap.title} (${weeklyRecap.period})\n\n` +
      `**Executive Summary:** ${weeklyRecap.overview}\n\n` +
      `## Mastered Concepts\n` +
      (weeklyRecap.masteredConcepts || []).map((m: any) => `### ${m.concept} (${m.masteryTier || "Mastered"})\n* **Scriptures:** ${(m.keyScriptures || []).join(", ")}\n* ${m.summary}`).join("\n\n") +
      `\n\n## Spaced Repetition Review Items\n` +
      (weeklyRecap.suggestedReviewAreas || []).map((r: any) => `### ${r.topic}\n* **Anchor:** ${r.scriptureAnchor}\n* **Why Review:** ${r.reasonForReview}\n* **Action:** ${r.suggestedAction}`).join("\n\n") +
      `\n\n## Elder Stephen's AI Counsel\n* **Scripture:** ${counselScripture}\n> "${counselText}"\n— Elder Stephen`;

    saveResponseAsNewNote({
      title: `Weekly Study Recap: ${weeklyRecap.period}`,
      content,
      summary: weeklyRecap.overview?.slice(0, 240) + "...",
      category: "theology",
      scriptureTags: ["2 Timothy 2:15", "Hebrews 8:1-2"]
    });

    setRecapSavedToast(true);
    setTimeout(() => setRecapSavedToast(false), 3000);
  };

  const handleCopyRecap = () => {
    if (!weeklyRecap) return;
    const counselText = weeklyRecap.elderStephenCounsel?.counsel || weeklyRecap.pastoralEncouragement || "";
    const counselScripture = weeklyRecap.elderStephenCounsel?.scriptureQuote || "2 Timothy 2:15";
    const text = `=== WEEKLY STUDY RECAP (${weeklyRecap.period}) ===\n\n` +
      `Executive Summary: ${weeklyRecap.overview}\n\n` +
      `--- MASTERED CONCEPTS ---\n` +
      (weeklyRecap.masteredConcepts || []).map((m: any) => `* ${m.concept}: ${m.summary} (${(m.keyScriptures || []).join(", ")})`).join("\n") +
      `\n\n--- SPACED REPETITION REVIEW ITEMS ---\n` +
      (weeklyRecap.suggestedReviewAreas || []).map((r: any) => `* ${r.topic}: ${r.reasonForReview} (Action: ${r.suggestedAction})`).join("\n") +
      `\n\n--- ELDER STEPHEN'S AI COUNSEL ---\nScripture: ${counselScripture}\n"${counselText}"`;

    navigator.clipboard.writeText(text);
    setRecapCopiedToast(true);
    setTimeout(() => setRecapCopiedToast(false), 3000);
  };

  // Ask STBA AI Teacher state & Dynamic Preloaded Answers Lineup
  const [aiPrompt, setAiPrompt] = useState("");
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [showAiModal, setShowAiModal] = useState(false);
  const [activePromptTopic, setActivePromptTopic] = useState("");
  const [preloadedAnswers, setPreloadedAnswers] = useState<PreloadedAnswer[]>(() =>
    getStoredPreloadedAnswers()
  );
  const [activeAnswerItem, setActiveAnswerItem] = useState<PreloadedAnswer | null>(null);
  const [isExegesisControlsCollapsed, setIsExegesisControlsCollapsed] = useState(false);

  // General Assistant state (adaptive Ask AI on Dashboard)
  const [showGeneralAssistantModal, setShowGeneralAssistantModal] = useState(false);
  const [generalAssistantInput, setGeneralAssistantInput] = useState("");
  const [generalAssistantResponse, setGeneralAssistantResponse] = useState<string | null>(null);
  const [isGeneralAssistantLoading, setIsGeneralAssistantLoading] = useState(false);

  // Read aloud audio player for AI answers
  const speechReader = useSpeechReader();

  // Modals state
  const [showFeaturedVideoModal, setShowFeaturedVideoModal] = useState(false);
  const [featuredSlideIdx, setFeaturedSlideIdx] = useState(0);
  const [isFeaturedHovered, setIsFeaturedHovered] = useState(false);
  const [liveSabbathVideo, setLiveSabbathVideo] = useState<{
    id: string;
    title: string;
    channelName: string;
    lessonTitle: string;
    videoId: string;
    embedUrl: string;
    thumbnail: string;
  } | null>(null);
  const [teachingViews, setTeachingViews] = useState<Record<string, number>>({});
  const [adminContentConfig, setAdminContentConfig] = useState<any>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/sabbath/sync/current");
        if (res.ok) {
          const data = await safeParseResponseJson<any>(res);
          const vidsObj = data?.videos || {};
          const candidates = [
            vidsObj.featured,
            vidsObj.itiswritten,
            vidsObj.hope,
            vidsObj.threeABN,
            data?.egwVideo
          ].filter((v: any) => v && v.videoId);
          if (!cancelled && candidates.length > 0) {
            const pick = candidates[Math.floor(Math.random() * candidates.length)];
            setLiveSabbathVideo({
              id: `sabbath-${pick.videoId}`,
              title: pick.title || data?.lessonTitle || "Weekly Sabbath School Lesson",
              channelName: pick.channelName || "Sabbath School Channel",
              lessonTitle: data?.lessonTitle || "Current Weekly Lesson",
              videoId: pick.videoId,
              embedUrl: `https://www.youtube-nocookie.com/embed/${pick.videoId}?autoplay=1&rel=0`,
              thumbnail: `https://img.youtube.com/vi/${pick.videoId}/hqdefault.jpg`
            });
          }
        }
      } catch {}
      try {
        const vRes = await apiFetch("/api/teaching/views");
        if (vRes.ok) {
          const vData = await safeParseResponseJson<any>(vRes);
          if (!cancelled && vData?.views) setTeachingViews(vData.views);
        }
      } catch {}
      try {
        const cRes = await apiFetch("/api/admin/content-config");
        if (cRes.ok) {
          const cData = await safeParseResponseJson<any>(cRes);
          if (!cancelled && cData?.config) setAdminContentConfig(cData.config);
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  const featuredSlides = React.useMemo(() => {
    const sabbathSlide = {
      id: liveSabbathVideo?.id || "sabbath-weekly",
      badge: "Latest Sabbath School",
      tag: liveSabbathVideo?.channelName || "Auto-Synced Weekly",
      title: liveSabbathVideo?.title || "Weekly Sabbath School Study",
      subtitle: liveSabbathVideo
        ? `${liveSabbathVideo.lessonTitle} • Live channel broadcast`
        : "Auto-synced from EGW Notes, It Is Written, Hope TV & 3ABN.",
      thumbnail: liveSabbathVideo?.thumbnail || FEATURED_COVENANT_IMAGE_URL,
      embedUrl: liveSabbathVideo?.embedUrl || "",
      ctaLabel: "Watch Sabbath School",
      isLivePlayable: Boolean(liveSabbathVideo?.embedUrl),
      navTarget: "/sabbath-school",
      navLabel: "Open Sabbath School Hub →",
      summary: liveSabbathVideo
        ? `Current weekly Sabbath School broadcast from ${liveSabbathVideo.channelName} covering "${liveSabbathVideo.lessonTitle}".`
        : "Weekly auto-synced Sabbath School lesson broadcast."
    };

    const ft = adminContentConfig?.featuredTeaching || {};
    const extractYtId = (rawUrl?: string) => {
      if (!rawUrl) return "";
      const m = String(rawUrl).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|live\/|shorts\/))([A-Za-z0-9_-]{11})/);
      return m ? m[1] : /^[A-Za-z0-9_-]{11}$/.test(String(rawUrl).trim()) ? String(rawUrl).trim() : "";
    };
    const ftYtId = extractYtId(ft.youtubeUrl);
    const ftEmbed = ftYtId ? `https://www.youtube-nocookie.com/embed/${ftYtId}?autoplay=1&rel=0` : "";
    const ftThumb = ft.thumbnailUrl || (ftYtId ? `https://img.youtube.com/vi/${ftYtId}/hqdefault.jpg` : FEATURED_COVENANT_IMAGE_URL);
    const latestUploadSlide = {
      id: ftYtId ? `featured-${ftYtId}` : "featured-new-covenant",
      badge: "Featured Teaching",
      tag: ftYtId ? "Live Teaching" : "Latest Release",
      title: ft.title || "The New Covenant — God's Everlasting Promise",
      subtitle: ft.subtitle || "Jeremiah 31:31–34 & Hebrews 8. Mon / Tue / Fri teaching slot ready.",
      thumbnail: ftThumb,
      embedUrl: ftEmbed,
      ctaLabel: "Watch Teaching",
      isLivePlayable: Boolean(ftEmbed),
      navTarget: "/stba",
      navLabel: "Open in Bible Study Mode →",
      summary: ft.summary || "The New Covenant is not a change in God's moral law, but a change in the heart of the believer. By grace through faith, God writes His holy law on our hearts and minds through the Holy Spirit."
    };

    const topViewedCount = Math.max(0, ...Object.values(teachingViews).map((n) => Number(n) || 0));
    const mostViewedSlide = {
      id: "most-viewed-teaching",
      badge: "Most Viewed Teaching",
      tag: topViewedCount > 0 ? `${topViewedCount} Views` : "Trending Preview",
      title: liveSabbathVideo && (teachingViews[liveSabbathVideo.id] || 0) >= topViewedCount && topViewedCount > 0
        ? liveSabbathVideo.title
        : "Three Angels' Messages — End-Time Calling",
      subtitle: topViewedCount > 0
        ? "Top watched study across the STBA community this week."
        : "Automatically updates with the community's most watched teaching.",
      thumbnail: liveSabbathVideo && (teachingViews[liveSabbathVideo.id] || 0) >= topViewedCount && topViewedCount > 0
        ? liveSabbathVideo.thumbnail
        : FEATURED_COVENANT_IMAGE_URL,
      embedUrl: liveSabbathVideo && (teachingViews[liveSabbathVideo.id] || 0) >= topViewedCount && topViewedCount > 0
        ? liveSabbathVideo.embedUrl
        : "",
      ctaLabel: "Watch Most Viewed",
      isLivePlayable: Boolean(liveSabbathVideo && (teachingViews[liveSabbathVideo.id] || 0) >= topViewedCount && topViewedCount > 0),
      navTarget: "/stba?ref=Revelation%2014%3A6-12",
      navLabel: "Study Revelation 14 →",
      summary: "Tracks real community views across your teachings and automatically highlights the top-watched session here."
    };

    return [sabbathSlide, latestUploadSlide, mostViewedSlide];
  }, [liveSabbathVideo, teachingViews, adminContentConfig]);

  const activeFeaturedSlide = featuredSlides[featuredSlideIdx % featuredSlides.length] || featuredSlides[0];

  const handleOpenFeaturedSlide = () => {
    setShowFeaturedVideoModal(true);
    const slideId = activeFeaturedSlide?.id;
    if (slideId) {
      apiFetch("/api/teaching/views", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: slideId })
      })
        .then((r) => (r.ok ? safeParseResponseJson<any>(r) : null))
        .then((d) => {
          if (d?.views) setTeachingViews(d.views);
        })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (isFeaturedHovered || showFeaturedVideoModal) return;
    const timer = window.setInterval(() => {
      setFeaturedSlideIdx((prev) => (prev + 1) % 3);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [isFeaturedHovered, showFeaturedVideoModal]);
  const [showFaqModal, setShowFaqModal] = useState(false);
  const [showZoomModal, setShowZoomModal] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [showNoteModal, setShowNoteModal] = useState<string | null>(null);
  const [showHelpCenterPanel, setShowHelpCenterPanel] = useState(false);
  const [helpCenterInitialView, setHelpCenterInitialView] = useState<"overview" | "ticket" | "faq">("overview");

  // Ticket Form state
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMessage, setTicketMessage] = useState("");
  const [ticketSent, setTicketSent] = useState(false);

  // Voice dictation simulation
  const [isListening, setIsListening] = useState(false);

  // Listener for custom events from Sidebar/TopBar
  useEffect(() => {
    const handleFaq = () => navigate("/help#faq");
    const handleTicket = () => navigate("/help#ticket");
    const handleSupport = () => navigate("/help#contact");
    const handleHelpCenter = () => navigate("/help");

    const handleIntroCoursePrompt = (e: any) => {
      const promptText =
        e?.detail?.prompt ||
        "Guide me in starting my first Study Track on the 28 Fundamental Beliefs and 2 Timothy 2:15.";
      setAiPrompt(promptText);
      handleAskAi(promptText);
    };

    window.addEventListener("open-stba-faq-modal", handleFaq);
    window.addEventListener("open-stba-ticket-modal", handleTicket);
    window.addEventListener("open-stba-support-modal", handleSupport);
    window.addEventListener("open-stba-help-center-modal", handleHelpCenter);
    window.addEventListener("stba-trigger-intro-course-prompt", handleIntroCoursePrompt);

    return () => {
      window.removeEventListener("open-stba-faq-modal", handleFaq);
      window.removeEventListener("open-stba-ticket-modal", handleTicket);
      window.removeEventListener("open-stba-support-modal", handleSupport);
      window.removeEventListener("open-stba-help-center-modal", handleHelpCenter);
      window.removeEventListener("stba-trigger-intro-course-prompt", handleIntroCoursePrompt);
    };
  }, []);

  // Lock background page scroll when Weekly Scripture Mastery & Doctrinal Recap modal is open
  useEffect(() => {
    if (showRecapModal && weeklyRecap) {
      const originalBodyOverflow = document.body.style.overflow;
      const originalHtmlOverflow = document.documentElement.style.overflow;
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalBodyOverflow;
        document.documentElement.style.overflow = originalHtmlOverflow;
      };
    }
  }, [showRecapModal, weeklyRecap]);

  // Select and immediately view a pre-loaded answer with zero lag
  const handleSelectPreloadedAnswer = (item: PreloadedAnswer) => {
    speechReader.stop();
    setAiPrompt(item.question);
    setActivePromptTopic(item.question);
    setAiResponse(item.answer);
    setActiveAnswerItem(item);
    setShowAiModal(true);
    setIsAiLoading(false);

    // Log Ask STBA AI interaction in Recent Studies (reverse chronological)
    const refForLog = item.reference || extractScripturesFromText(`${item.question} ${item.answer}`)[0] || "2 Timothy 2:15";
    logRecentStudySession({
      modeKey: "ask-stba-ai",
      reference: refForLog,
      topic: `${item.topic || item.question} — Ask STBA AI`,
      tag: "Ask STBA AI",
      durationMinutes: 3,
      targetRoute: `/stba?ref=${encodeURIComponent(refForLog)}&topic=${encodeURIComponent(item.topic || item.question)}`
    });
  };

  // Handle Ask STBA AI submission & dynamically take 1 of 4 preloaded spots
  const handleAskAi = async (customQuestion?: string) => {
    const question = customQuestion || aiPrompt;
    if (!question.trim()) return;

    // Clear the search input box immediately after submitting
    setAiPrompt("");
    speechReader.stop();

    // Check if already pre-loaded
    const existing = preloadedAnswers.find(
      (p) => p.question.toLowerCase().trim() === question.toLowerCase().trim()
    );
    if (existing) {
      handleSelectPreloadedAnswer(existing);
      return;
    }

    setActivePromptTopic(question);
    setIsAiLoading(true);
    setShowAiModal(true);
    setAiResponse(null);
    setActiveAnswerItem(null);

    const queryStartMs = Date.now();
    // Immediately log Ask STBA AI query in Recent Studies
    const initialDetectedRef = extractScripturesFromText(question)[0] || "2 Timothy 2:15";
    logRecentStudySession({
      modeKey: "ask-stba-ai",
      reference: initialDetectedRef,
      topic: `${question} — Ask STBA AI`,
      tag: "Ask STBA AI",
      durationMinutes: 2,
      targetRoute: `/stba?ref=${encodeURIComponent(initialDetectedRef)}&topic=${encodeURIComponent(question)}`
    });

    try {
      const response = await callElderStephen({
        currentMode: "Explain",
        noteTitle: question,
        user_explanation: question,
        userAction: `Generate a comprehensive exegesis for: "${question}". Follow the exact 6-section commentary structure identical to our loaded answers:
### Study Summary
(Comprehensive overview of the passage or theme incorporating Ellen White references and SDA context)

### 1. Context & Scriptural Foundation
* Historical Setting: ...
* Primary Scripture Passage: ...
* Foundation Cross-References: ...

### 2. Key Terms & Original Language
* **Term (transliteration)** — Definition and biblical usage

### 3. Exegetical Insight
* Key doctrinal insights connecting Scripture with Scripture

### 4. Spirit of Prophecy (Ellen White Insights)
* [Book Title, p. XX]:
> “[Exact Ellen White quote]”
* [Second Book Title, p. XX]:
> “[Second Ellen White quote]”

### 5. Theological Meaning (SDA Hermeneutics)
* Core SDA doctrines (Sanctuary, Law, Sabbath, or Three Angels' Messages)

### 6. Application & Discussion
* Devotional application and reflection question`,
        historyLog: [{ role: "user", text: question }]
      });
      const fullAnswer = response?.text || "No response received.";
      setAiResponse(fullAnswer);

      // Automatically take one of the four pre-loaded spots in the lineup
      const updated = savePreloadedAnswer(question, fullAnswer);
      setPreloadedAnswers(updated);
      const savedItem =
        updated.find(
          (u) => u.question.toLowerCase().trim() === question.toLowerCase().trim()
        ) || updated[0];
      setActiveAnswerItem(savedItem);

      // Update Recent Studies entry with resolved scripture reference & duration
      const resolvedRef =
        savedItem?.reference ||
        extractScripturesFromText(`${question} ${fullAnswer}`)[0] ||
        initialDetectedRef;
      const elapsedSec = Math.max(60, Math.round((Date.now() - queryStartMs) / 1000));
      logRecentStudySession({
        modeKey: "ask-stba-ai",
        reference: resolvedRef,
        topic: `${question} — Ask STBA AI`,
        tag: "Ask STBA AI",
        durationSeconds: elapsedSec,
        targetRoute: `/stba?ref=${encodeURIComponent(resolvedRef)}&topic=${encodeURIComponent(question)}`
      });
    } catch (err) {
      const fallbackAnswer = `### Study Summary
Scripture interprets Scripture under the guidance of the Holy Spirit (*2 Timothy 3:16–17*). In exploring ${question}, Christ remains the focal point of all doctrine and prophecy. As Ellen White writes in Steps to Christ, p. 62: “If you give yourself to Him, and accept Him as your Saviour, then, sinful as your life may have been, for His sake you are accounted righteous.”

### 1. Context & Scriptural Foundation
* Primary Hermeneutic: *Isaiah 28:10* — “For precept must be upon precept, precept upon precept; line upon line, line upon line; here a little, and there a little.”
* Foundational Scripture: *John 5:39* — “Search the scriptures; for in them ye think ye have eternal life: and they are they which testify of me.”
* Covenant Context: *2 Timothy 2:15* — “Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.”

### 2. Key Terms & Original Language
* Theopneustos (θεόπνευστος) — God-breathed or divinely inspired (*2 Timothy 3:16*).
* Hermeneuein (ἑρμηνεύειν) — To interpret, translate, or explain according to the divine pattern.

### 3. Exegetical Insight
* Line upon Line: Every doctrine must be weighed against the totality of biblical testimony.
* The Living Word: The Scriptures are living and powerful (*Hebrews 4:12*), designed not for mere academic curiosity but for character transformation.

### 4. Spirit of Prophecy (Ellen White Insights)
* Steps to Christ, p. 90:
> “The Word of God, like the character of its divine Author, presents mysteries that can never be fully comprehended by finite beings... But we need not on this account doubt God's Word because we cannot understand the mysteries of His providences.”
* The Great Controversy, p. 599:
> “The first and highest duty of every rational being is to learn from the Scriptures what is truth, and then to walk in the light and encourage others to follow his example.”

### 5. Theological Meaning (SDA Hermeneutics)
* The Seventh-day Adventist movement was founded on prayerful immersion in Scripture, discovering the Heavenly Sanctuary truth, the perpetuity of the Decalogue, and the Blessed Hope of the Second Coming.

### 6. Application & Discussion
* Study this passage with an open heart in quiet reflection.
* Click any scripture button above or Start Lesson to explore this topic interactively in Bible Study Mode!`;
      setAiResponse(fallbackAnswer);
      const updated = savePreloadedAnswer(question, fallbackAnswer);
      setPreloadedAnswers(updated);
      setActiveAnswerItem(updated[0]);
    } finally {
      setIsAiLoading(false);
    }
  };

  // Start Lesson Bridge to Bible Study Mode
  const handleStartBibleStudyLesson = (targetRef?: string, targetTopic?: string) => {
    speechReader.stop();
    setShowAiModal(false);
    setShowGeneralAssistantModal(false);

    const finalRef = targetRef || activeAnswerItem?.reference || "Romans 8:1-4";
    const finalTopic = targetTopic || activeAnswerItem?.topic || activePromptTopic || "Scripture Exegesis";

    localStorage.setItem("stba_pending_search_ref", finalRef);
    localStorage.setItem("stba_pending_search_topic", finalTopic);
    localStorage.setItem("stba_pending_search_tool", "stephen");

    navigate(`/stba?ref=${encodeURIComponent(finalRef)}&topic=${encodeURIComponent(finalTopic)}&tool=stephen`);
  };

  // Download beautifully formatted scriptural exegesis record as PDF
  const handleDownloadPDF = () => {
    if (!aiResponse) return;
    try {
      const doc = new jsPDF("p", "mm", "a4");
      const marginX = 14;
      const contentWidth = 182; // 210 - 28
      let y = 18;

      const checkPageOverflow = (neededHeight: number) => {
        if (y + neededHeight > 272) {
          doc.addPage();
          drawHeaderAndFooter();
          y = 18;
        }
      };

      const drawHeaderAndFooter = () => {
        // Top accent bar
        doc.setDrawColor(201, 151, 58); // Gold accent
        doc.setLineWidth(0.6);
        doc.line(marginX, 8, marginX + contentWidth, 8);

        // Bottom footer bar
        doc.setDrawColor(220, 215, 200);
        doc.setLineWidth(0.3);
        doc.line(marginX, 282, marginX + contentWidth, 282);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(130, 130, 130);
        doc.text(
          "STUDY TO BE APPROVED (STBA) • ELDER STEPHEN EXEGESIS GUIDE • 2 TIMOTHY 2:15",
          marginX,
          286
        );

        const pageNumStr = `Page ${doc.getNumberOfPages()}`;
        doc.text(pageNumStr, marginX + contentWidth - doc.getTextWidth(pageNumStr), 286);
      };

      // Draw header and footer for page 1
      drawHeaderAndFooter();

      // 1. Header Card
      doc.setFillColor(250, 248, 243);
      doc.setDrawColor(201, 151, 58);
      doc.setLineWidth(0.4);
      doc.roundedRect(marginX, y, contentWidth, 34, 2.5, 2.5, "FD");

      doc.setFont("times", "bold");
      doc.setFontSize(17);
      doc.setTextColor(10, 28, 55); // Deep Navy
      doc.text("Study To Be Approved (STBA)", marginX + 8, y + 9);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(180, 135, 45); // Gold
      doc.text("ELDER STEPHEN EXEGESIS & BEREAN SCRIPTURE GUIDE", marginX + 8, y + 16);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(70, 70, 70);
      const topicLine = doc.splitTextToSize(`Study Query: "${activePromptTopic}"`, contentWidth - 16);
      doc.text(topicLine, marginX + 8, y + 23);

      const dateStr = new Date().toLocaleDateString(undefined, { dateStyle: "long" });
      doc.text(`Hermeneutic: Sola Scriptura & Historic SDA • Date: ${dateStr}`, marginX + 8, y + 29);

      y += 40;

      // Clean and split lines of aiResponse
      const rawLines = aiResponse.split("\n");

      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i].trim();
        if (!line) {
          y += 3;
          continue;
        }

        // Section Headers: ### Title or ## Title
        if (line.startsWith("###") || line.startsWith("##")) {
          const headingText = line.replace(/^#+\s*/, "").trim();
          checkPageOverflow(14);
          y += 3;
          doc.setFillColor(243, 246, 252);
          doc.setDrawColor(180, 135, 45);
          doc.setLineWidth(0.3);
          doc.roundedRect(marginX, y, contentWidth, 7.5, 1, 1, "FD");

          doc.setFont("helvetica", "bold");
          doc.setFontSize(9.5);
          doc.setTextColor(10, 28, 55);
          doc.text(headingText, marginX + 4, y + 5.2);
          y += 10.5;
          continue;
        }

        // Ellen White / Spirit of Prophecy quotes: > "..."
        if (line.startsWith(">")) {
          const quoteContent = line.replace(/^>\s*/, "").replace(/^["“]|["”]$/g, "").trim();
          doc.setFont("times", "italic");
          doc.setFontSize(9.5);
          doc.setTextColor(45, 45, 45);

          const wrappedQuote = doc.splitTextToSize(`“${quoteContent}”`, contentWidth - 16);
          const quoteHeight = wrappedQuote.length * 4.5 + 5;
          checkPageOverflow(quoteHeight);

          // Draw light gold tint box with left accent line
          doc.setFillColor(254, 252, 247);
          doc.setDrawColor(201, 151, 58);
          doc.setLineWidth(0.8);
          doc.rect(marginX + 2, y, 1.5, quoteHeight, "F");
          doc.setLineWidth(0.2);
          doc.setDrawColor(230, 220, 200);
          doc.rect(marginX + 3.5, y, contentWidth - 5.5, quoteHeight, "FD");

          wrappedQuote.forEach((qLine: string, qIdx: number) => {
            doc.text(qLine, marginX + 7, y + 4.5 + qIdx * 4.5);
          });

          y += quoteHeight + 3;
          continue;
        }

        // Bullet points: * or -
        if (line.startsWith("*") || line.startsWith("-")) {
          const bulletText = line.replace(/^[-*]\s*/, "").replace(/\*\*([^*]+)\*\*/g, "$1").trim();
          doc.setFont("helvetica", "normal");
          doc.setFontSize(9);
          doc.setTextColor(40, 40, 40);

          const wrappedBullet = doc.splitTextToSize(bulletText, contentWidth - 10);
          checkPageOverflow(wrappedBullet.length * 4.2 + 2);

          doc.setFillColor(201, 151, 58);
          doc.circle(marginX + 3, y + 2.5, 0.7, "F");

          wrappedBullet.forEach((bLine: string, bIdx: number) => {
            doc.text(bLine, marginX + 7, y + 3.2 + bIdx * 4.2);
          });

          y += wrappedBullet.length * 4.2 + 2;
          continue;
        }

        // Standard body paragraph
        const cleanPara = line.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
        doc.setFont("times", "normal");
        doc.setFontSize(9.5);
        doc.setTextColor(40, 40, 40);

        const wrappedPara = doc.splitTextToSize(cleanPara, contentWidth);
        checkPageOverflow(wrappedPara.length * 4.4 + 2);

        wrappedPara.forEach((pLine: string, pIdx: number) => {
          doc.text(pLine, marginX, y + 3.2 + pIdx * 4.4);
        });

        y += wrappedPara.length * 4.4 + 2;
      }

      const safeTitle = (activePromptTopic || "Exegesis")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 35);
      doc.save(`STBA-Exegesis-${safeTitle}.pdf`);
    } catch (err) {
      console.error("Failed to export PDF:", err);
    }
  };

  // Download beautifully formatted scriptural exegesis record as Word Doc (.doc)
  const handleDownloadDoc = () => {
    if (!aiResponse) return;
    try {
      const dateStr = new Date().toLocaleDateString(undefined, { dateStyle: "long" });

      const htmlBody = aiResponse
        .split("\n")
        .map((line) => {
          const trimmed = line.trim();
          if (!trimmed) return "<br/>";
          if (trimmed.startsWith("###")) {
            return `<h3 style="color: #06162c; font-family: 'Segoe UI', Arial, sans-serif; margin-top: 18px; margin-bottom: 6px; border-bottom: 1.5px solid #DFC57B; padding-bottom: 4px;">${trimmed.replace(/^###\s*/, "")}</h3>`;
          }
          if (trimmed.startsWith("##")) {
            return `<h2 style="color: #06162c; font-family: 'Segoe UI', Arial, sans-serif; margin-top: 22px; margin-bottom: 8px;">${trimmed.replace(/^##\s*/, "")}</h2>`;
          }
          if (trimmed.startsWith(">")) {
            return `<blockquote style="background-color: #fdfaf3; border-left: 4px solid #C9973A; padding: 10px 14px; margin: 8px 0; font-style: italic; color: #2c2518; font-family: 'Georgia', serif;">${trimmed.replace(/^>\s*/, "")}</blockquote>`;
          }
          if (trimmed.startsWith("*") || trimmed.startsWith("-")) {
            const content = trimmed.replace(/^[-*]\s*/, "").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
            return `<li style="margin-bottom: 5px; color: #222; font-family: 'Segoe UI', Arial, sans-serif;">${content}</li>`;
          }
          const formatted = trimmed
            .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
            .replace(/\*([^*]+)\*/g, "<em>$1</em>");
          return `<p style="margin: 6px 0; line-height: 1.6; color: #222; font-family: 'Georgia', serif; font-size: 11pt;">${formatted}</p>`;
        })
        .join("\n");

      const docContent = `<!DOCTYPE html>
<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
<head>
  <meta charset="utf-8">
  <title>STBA Exegesis Guide - ${activePromptTopic}</title>
  <style>
    body { font-family: 'Georgia', serif; margin: 30px; color: #222; }
    h1 { color: #06162c; font-family: 'Segoe UI', Arial, sans-serif; font-size: 20pt; margin-bottom: 2px; }
    .subtitle { color: #C9973A; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; font-weight: bold; margin-bottom: 15px; }
    .meta-box { background: #f8f9fa; border: 1px solid #ddd; padding: 12px; margin-bottom: 20px; font-family: 'Segoe UI', Arial, sans-serif; font-size: 9.5pt; }
    .footer { margin-top: 30px; border-top: 1px solid #ccc; padding-top: 10px; font-size: 8pt; color: #666; font-family: 'Segoe UI', Arial, sans-serif; }
  </style>
</head>
<body>
  <h1>Study To Be Approved (STBA)</h1>
  <div class="subtitle">ELDER STEPHEN EXEGESIS & BEREAN SCRIPTURE GUIDE</div>
  <div class="meta-box">
    <strong>Study Query:</strong> "${activePromptTopic}"<br/>
    ${activeAnswerItem?.reference ? `<strong>Primary Reference:</strong> ${activeAnswerItem.reference}<br/>` : ""}
    <strong>Date Generated:</strong> ${dateStr}<br/>
    <strong>Hermeneutic Framework:</strong> Sola Scriptura & Historic Seventh-day Adventist Hermeneutics
  </div>
  <div>
    ${htmlBody}
  </div>
  <div class="footer">
    STBA Scriptural Mastery System • 2 Timothy 2:15 • Retain Scripture • Understand SDA Doctrine • Apply Truth Faithfully
  </div>
</body>
</html>`;

      const blob = new Blob(["\ufeff", docContent], { type: "application/msword;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeTitle = (activePromptTopic || "Exegesis")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .slice(0, 35);
      link.href = url;
      link.download = `STBA-Exegesis-${safeTitle}.doc`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export Word Document:", err);
    }
  };

  const handleSaveExegesisToNotebook = () => {
    if (exegesisSavedToNotebook) {
      navigate("/notebook", savedExegesisNoteId ? { state: { selectedNoteId: savedExegesisNoteId } } : undefined);
      return;
    }
    if (!aiResponse) return;
    const title = activePromptTopic ? `Exegesis: ${activePromptTopic}` : "Elder Stephen Exegesis Study";
    // Only store genuine biblical Scripture references in scriptureTags (never non-biblical labels like "Exegesis Guide")
    const extractedFromResponse = extractScripturesFromText(
      `${activeAnswerItem?.reference || ""} ${aiResponse}`
    );
    const refTags = Array.from(new Set(extractedFromResponse)).slice(0, 6);
    const headerMeta = activeAnswerItem?.reference
      ? `**Primary Reference:** ${activeAnswerItem.reference}\n\n`
      : "";
    const createdNote = saveResponseAsNewNote({
      title,
      content: `${headerMeta}${aiResponse}`,
      summary: aiResponse.replace(/[#>*_`]/g, "").replace(/\s+/g, " ").trim().slice(0, 220),
      category: "theology",
      scriptureTags: refTags
    });
    setSavedExegesisNoteId(createdNote?.id || null);
    setExegesisSavedToNotebook(true);
  };

  // Reset Save to Notebook button whenever a different Exegesis study loads
  useEffect(() => {
    setExegesisSavedToNotebook(false);
    setSavedExegesisNoteId(null);
  }, [activePromptTopic, aiResponse]);

  // Adaptive Ask AI Button handler on the Dashboard (General Assistant)
  const handleAskAiButton = () => {
    if (aiPrompt.trim()) {
      handleAskAi(aiPrompt);
    } else {
      setShowGeneralAssistantModal(true);
    }
  };

  // General Assistant handler inside the General Assistant modal
  const handleAskGeneralAssistant = async (queryText?: string) => {
    const q = queryText || generalAssistantInput;
    if (!q.trim()) return;

    setIsGeneralAssistantLoading(true);
    setGeneralAssistantResponse(null);

    try {
      const response = await callElderStephen({
        currentMode: "Explain",
        noteTitle: `General Assistant Guidance: ${q}`,
        user_explanation: `The user is on the Dashboard and needs general assistance or guidance: ${q}`,
        historyLog: [{ role: "user", text: q }]
      });
      const text = response?.text || "I am here to guide your study journey in Scripture.";
      setGeneralAssistantResponse(text);

      // Also register this in the preloaded lineup for the user!
      const updated = savePreloadedAnswer(q, text);
      setPreloadedAnswers(updated);
      const refFromReply = extractScripturesFromText(`${q} ${text}`)[0] || "2 Timothy 2:15";
      logRecentStudySession({
        modeKey: "ask-stba-ai",
        reference: refFromReply,
        topic: `${q} — Ask STBA AI`,
        tag: "Ask STBA AI",
        durationMinutes: 2,
        targetRoute: `/stba?ref=${encodeURIComponent(refFromReply)}&topic=${encodeURIComponent(q)}`
      });
    } catch (err) {
      setGeneralAssistantResponse(
        `### STBA General Guidance\n\nWelcome! Here are the primary resources ready for your study:\n- **Bible Study Mode**: For deep, verse-by-verse exegesis with the Parallel Reader.\n- **Doctrine Navigator**: To explore the 28 Fundamental Doctrines of the Seventh-day Adventist Church.\n- **Active Recall**: For mastering Scripture verses through spaced repetition.\n- **Teach It Studio**: To organize lessons and prepare to instruct others.\n\nType any Scripture or question in the box above to study immediately.`
      );
    } finally {
      setIsGeneralAssistantLoading(false);
    }
  };

  // 7 Study Modes Metadata
  const studyModes = [
    {
      id: "bible-study",
      title: "Bible Study Mode",
      icon: BookOpenText,
      tagline: "Deep study. Guided understanding.",
      path: "/stba"
    },
    {
      id: "study-tracks",
      title: "Study Tracks Mode",
      icon: RoadTrackIcon,
      tagline: "A structured path to mastery.",
      path: "/tracks"
    },
    {
      id: "doctrine-navigator",
      title: "Doctrine Navigator Mode",
      icon: DoctrineNodesIcon,
      tagline: "See how truth connects.",
      path: "/doctrine"
    },
    {
      id: "active-recall",
      title: "Active Recall Mode",
      icon: Brain,
      tagline: "Keep what you learn.",
      path: "/recall"
    },
    {
      id: "teach-it",
      title: "Teach It Mode",
      icon: GraduationCap,
      tagline: "Can you teach what you learned?",
      path: "/teach"
    },
    {
      id: "notebook",
      title: "Notebook Mode",
      icon: NotebookText,
      tagline: "Your personal theological archive.",
      path: "/notebook"
    },
    {
      id: "sabbath-school",
      title: "Sabbath School Mode",
      icon: CalendarDays,
      tagline: "Prepare deeper. Study smarter.",
      path: "/sabbath-school"
    }
  ];

  const [showFullNoteContent, setShowFullNoteContent] = useState<boolean>(false);
  const [noteModalTextSize, setNoteModalTextSize] = useState<"sm" | "md" | "lg">("sm");

  const stripHtmlToPlainText = (raw?: string | null): string => {
    if (!raw || typeof raw !== "string") return "";
    return raw
      .replace(/<\s*br\s*\/?>/gi, "\n")
      .replace(/<\/\s*(?:p|div|li|h[1-6]|blockquote|tr)\s*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#\d+;/g, "")
      .replace(/^\s*#{1,6}\s*/gm, "")
      .replace(/^\s*>\s?/gm, "")
      .replace(/\*\*|__|~~|`/g, "")
      .replace(/#{1,6}/g, "")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  };

  // Helper to map and enrich raw StudyNote objects with clean summary & auto-extracted scriptures
  const mapStudyNoteToEntry = (n: any) => {
    const plainTitle = stripHtmlToPlainText(n.title || "Untitled Note") || "Untitled Note";
    const plainContent = stripHtmlToPlainText(n.content || "");
    // Preserve clean markdown structure (without raw HTML tags) for Read Mode rendering in View Full Note
    const readContent = String(n.content || "")
      .replace(/<\s*br\s*\/?>/gi, "\n")
      .replace(/<\/\s*(?:p|div|li|h[1-6]|blockquote|tr)\s*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .trim();

    const contentScriptures = extractScripturesFromText(plainContent + " " + plainTitle);
    const validScriptureTags = (n.scriptureTags || []).filter(
      (tag: any) => typeof tag === "string" && extractScripturesFromText(tag).length > 0
    );
    const combinedVerses = Array.from(
      new Set([...validScriptureTags, ...contentScriptures])
    ).filter(Boolean);

    const summary = stripHtmlToPlainText(cleanNoteSummary(n.summary, plainContent));

    return {
      id: n.id,
      title: plainTitle,
      category: n.category
        ? n.category.charAt(0).toUpperCase() + n.category.slice(1).replace(/-/g, " ")
        : "Theology",
      date: formatNoteDate(n.updatedAt || n.createdAt),
      summary,
      preview: summary,
      content: plainContent,
      readContent,
      verses: combinedVerses
    };
  };

  // Dynamically load saved notes by merging local notebook storage, server DB, and Supabase (newest updated first)
  const [allNotebookEntries, setAllNotebookEntries] = useState<any[]>(() => {
    try {
      return loadNotes()
        .slice()
        .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime())
        .map(mapStudyNoteToEntry);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    let isMounted = true;
    const loadLiveNotes = async () => {
      const localNotes = loadNotes();
      const mergedMap = new Map<string, any>();
      localNotes.forEach((n) => {
        const uid = getDeterministicUUID(n.id);
        mergedMap.set(uid, { ...n, id: uid });
      });

      try {
        const liveNotes = await fetchNotesFromSupabase();
        liveNotes.forEach((cn) => {
          const cid = getDeterministicUUID(cn.id);
          const existing = mergedMap.get(cid);
          if (!existing || new Date(cn.updatedAt) >= new Date(existing.updatedAt)) {
            mergedMap.set(cid, { ...cn, id: cid });
          }
        });
      } catch {}

      if (isMounted) {
        const sorted = Array.from(mergedMap.values()).sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt || 0).getTime() -
            new Date(a.updatedAt || a.createdAt || 0).getTime()
        );
        setAllNotebookEntries(sorted.map(mapStudyNoteToEntry));
      }
    };

    loadLiveNotes();

    const refreshNotes = () => {
      loadLiveNotes();
    };

    window.addEventListener("storage", refreshNotes);
    window.addEventListener("stba_notebook_updated", refreshNotes);
    return () => {
      isMounted = false;
      window.removeEventListener("storage", refreshNotes);
      window.removeEventListener("stba_notebook_updated", refreshNotes);
    };
  }, [user]);

  // Backward-compatible alias for legacy references
  const notebookEntries = allNotebookEntries;

  return (
    <div
      id="dashboard-full-container"
      className="w-full text-left font-sans text-stone-100 select-none pb-16 space-y-6 sm:space-y-8 animate-in fade-in duration-300"
    >
      {/* ========================================================================= */}
      {/* 1. HERO BANNER: UNIFIED ELDER STEVEN'S CORNER & FEATURED TEACHING PANEL   */}
      {/* ========================================================================= */}
      <section
        id="elder-stevens-corner-hero"
        className="relative rounded-[28px] sm:rounded-[36px] bg-gradient-to-r from-[#030914] via-[#081932] to-[#040D1E] border-2 border-[#DFC57B]/75 hover:border-[#F3CF65] p-5 sm:p-7 md:p-8 lg:p-9 overflow-hidden shadow-[0_16px_50px_rgba(0,0,0,0.7),0_0_30px_rgba(223,197,123,0.2)] transition-all duration-300 group"
      >
        {/* Subtle radial golden glow accents */}
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-[#F3CF65]/12 blur-3xl pointer-events-none" />
        <div className="absolute top-1/2 right-1/4 w-80 h-80 rounded-full bg-[#DFC57B]/10 blur-3xl pointer-events-none" />

        {/* Top & Bottom Golden Glint Border Accent Flares */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 sm:w-72 h-[2px] bg-gradient-to-r from-transparent via-[#FFF2A8] to-transparent shadow-[0_0_12px_#F3CF65] pointer-events-none" />
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-48 sm:w-72 h-[2px] bg-gradient-to-r from-transparent via-[#FFF2A8] to-transparent shadow-[0_0_12px_#F3CF65] pointer-events-none" />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          {/* LEFT & CENTER: ELDER STEVEN PORTRAIT & GREETING / THEOLOGICAL QUOTE */}
          <div className="lg:col-span-8 flex flex-col sm:flex-row items-center sm:items-center gap-5 sm:gap-6 md:gap-8 text-center sm:text-left">
            {/* Elder Steven Portrait Avatar with gold ring & ambient backlight */}
            <div className="relative shrink-0 group/avatar">
              <div className="w-32 h-32 sm:w-36 sm:h-36 md:w-44 md:h-44 lg:w-48 lg:h-48 rounded-2xl md:rounded-[22px] p-0.5 bg-gradient-to-br from-[#F3CF65] via-[#DFC57B] to-[#0d3060] shadow-[0_8px_24px_rgba(0,0,0,0.5),0_0_20px_rgba(223,197,123,0.25)] overflow-hidden ring-2 ring-[#DFC57B]/40 group-hover:ring-[#F3CF65]">
                <img
                  src={ELDER_STEVEN_PORTRAIT_URL}
                  alt="Elder Steven - Senior Theological AI Mentor"
                  className="w-full h-full object-cover rounded-[20px] transition-transform duration-500 group-hover/avatar:scale-105"
                  referrerPolicy="no-referrer"
                />
              </div>
              <span className="absolute -bottom-2 -right-2 px-2.5 py-0.5 bg-gradient-to-r from-[#F3CF65] to-[#E5B842] text-[#06162c] text-[10px] font-mono font-black rounded-md uppercase tracking-wider shadow-md">
                AI Mentor
              </span>
            </div>

            {/* Typography & Golden Motto */}
            <div className="space-y-2 max-w-xl">
              {/* Eyebrow */}
              <div className="flex items-center justify-center sm:justify-start gap-2.5 mb-1.5">
                <span className="h-px w-8 sm:w-12 bg-gradient-to-r from-transparent to-[#DFC57B]" />
                <span className="text-[11px] sm:text-xs font-mono font-black uppercase tracking-[0.22em] text-[#DFC57B]">
                  Elder Steven's Corner
                </span>
                <span className="h-px w-8 sm:w-12 bg-gradient-to-l from-transparent to-[#DFC57B]" />
              </div>

              {/* Main Headline */}
              <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl lg:text-[40px] font-bold text-white tracking-tight leading-tight">
                Understanding Scripture{" "}
                <span className="block sm:inline lg:block text-[#F3CF65] font-serif">
                  Transforms Lives
                </span>
              </h1>

              {/* Doctrinal Hermeneutic Quote */}
              <blockquote className="elder-stephen-output font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] italic text-xs sm:text-sm md:text-[14.5px] text-stone-200/90 leading-relaxed border-l-2 border-[#DFC57B]/60 pl-3.5 my-2 antialiased">
                “Understanding Scripture requires more than reading the words. It requires
                allowing Scripture to interpret Scripture.”
              </blockquote>

              <div className="text-xs sm:text-sm font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] italic font-bold text-[#DFC57B] text-right sm:text-left pr-2 antialiased">
                — Elder Steven
              </div>
            </div>
          </div>

          {/* RIGHT: FEATURED TEACHING 3-SLIDE AUTO-ROTATING CAROUSEL */}
          <div className="lg:col-span-4 w-full flex justify-center lg:justify-end">
            <div
              id="featured-teaching-card"
              onMouseEnter={() => setIsFeaturedHovered(true)}
              onMouseLeave={() => setIsFeaturedHovered(false)}
              className="p-4 sm:p-5 rounded-2xl bg-[#040C1A]/90 border border-[#DFC57B]/40 hover:border-[#F3CF65]/80 transition-all duration-300 shadow-[0_8px_30px_rgba(0,0,0,0.5)] space-y-3 relative group/card backdrop-blur-md w-full max-w-sm"
            >
              {/* Card Tag & Slide Controls */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-mono font-black uppercase tracking-widest text-[#DFC57B] flex items-center gap-1.5 truncate">
                  {activeFeaturedSlide.badge === "Most Viewed Teaching" ? (
                    <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-[#DFC57B] shrink-0" />
                  )}
                  <span className="truncate">{activeFeaturedSlide.badge}</span>
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setFeaturedSlideIdx((prev) => (prev + 2) % 3)}
                    aria-label="Previous teaching"
                    className="p-1 rounded-md bg-[#0a1c38] hover:bg-[#133261] text-stone-300 hover:text-[#F3CF65] border border-[#DFC57B]/25 cursor-pointer transition-colors"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeaturedSlideIdx((prev) => (prev + 1) % 3)}
                    aria-label="Next teaching"
                    className="p-1 rounded-md bg-[#0a1c38] hover:bg-[#133261] text-stone-300 hover:text-[#F3CF65] border border-[#DFC57B]/25 cursor-pointer transition-colors"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Video Thumbnail with Play Button & Channel Tag */}
              <div
                onClick={handleOpenFeaturedSlide}
                className="relative h-32 sm:h-36 rounded-xl overflow-hidden cursor-pointer group/thumb shadow-inner border border-[#DFC57B]/25"
              >
                <img
                  src={activeFeaturedSlide.thumbnail}
                  alt={activeFeaturedSlide.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover/thumb:scale-105"
                />
                <div className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-[#06162c]/85 border border-[#DFC57B]/40 text-[9.5px] font-mono font-bold text-[#F3CF65] flex items-center gap-1 backdrop-blur-xs">
                  {activeFeaturedSlide.isLivePlayable && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                  <span className="truncate max-w-[180px]">{activeFeaturedSlide.tag}</span>
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex items-center justify-center">
                  <div className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#E5B842] to-[#F3CF65] text-[#06162c] flex items-center justify-center shadow-lg transform group-hover/thumb:scale-110 transition-transform">
                    <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
                  </div>
                </div>
              </div>

              {/* Title & Subtitle */}
              <div className="space-y-1 min-h-[46px]">
                <h3 className="font-serif font-bold text-sm sm:text-base text-white group-hover/card:text-[#F3CF65] transition-colors leading-snug line-clamp-1">
                  {activeFeaturedSlide.title}
                </h3>
                <p className="text-[11px] text-stone-300 font-sans line-clamp-1">
                  {activeFeaturedSlide.subtitle}
                </p>
              </div>

              {/* Action CTA + 3-Slide Dot Indicators */}
              <div className="space-y-2">
                <button
                  onClick={handleOpenFeaturedSlide}
                  className="w-full py-2.5 px-4 rounded-xl gold-metallic-btn font-mono font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>{activeFeaturedSlide.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center justify-center gap-1.5 pt-0.5">
                  {featuredSlides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setFeaturedSlideIdx(idx)}
                      aria-label={`Show ${s.badge}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === featuredSlideIdx % featuredSlides.length
                          ? "w-6 bg-[#F3CF65]"
                          : "w-1.5 bg-stone-600 hover:bg-stone-400"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. QUICK ACCESS STRIP (PREMIUM CONCEPT-ART REDESIGN) */}
      {/* ========================================================================= */}
      <section
        id="quick-access-bar"
        className="mt-3.5 sm:mt-4 lg:mt-5 rounded-2xl sm:rounded-3xl bg-gradient-to-r from-[#06162c]/95 via-[#081e3a]/90 to-[#06162c]/95 border border-[#DFC57B]/40 p-3.5 sm:px-6 sm:py-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4 shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-md relative overflow-hidden group/bar"
      >
        {/* Subtle Ambient Gold Sheen on Bar */}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#DFC57B]/5 to-transparent opacity-0 group-hover/bar:opacity-100 transition-opacity duration-700 pointer-events-none" />

        {/* Left: Lightning Icon, Typography & Active Tier / Upgrade Action */}
        <div className="flex items-center justify-between lg:justify-start gap-3.5 shrink-0 z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-[#0e274a] via-[#091b35] to-[#040e1c] border border-[#DFC57B]/70 shadow-[0_4px_16px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,242,168,0.3)] flex items-center justify-center text-[#F3CF65] shrink-0">
              <Zap className="w-5.5 h-5.5 sm:w-6 sm:h-6 stroke-[2.2] fill-[#F3CF65]/15 text-[#F3CF65] drop-shadow-[0_0_8px_rgba(243,207,101,0.6)]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif font-bold text-base sm:text-lg text-[#DFC57B] tracking-wide leading-tight drop-shadow-xs">
                  Quick Access
                </h3>
                <span className="px-2 py-0.5 rounded-md bg-[#DFC57B]/15 border border-[#DFC57B]/40 text-[#F3CF65] text-[10px] font-bold uppercase tracking-wider font-heading">
                  {userTier} Plan
                </span>
              </div>
              <p className="text-xs text-sky-200/80 font-sans">
                Get what you need, when you need it.
              </p>
            </div>
          </div>
          {userTier !== "Leader" && (
            <button
              type="button"
              onClick={() =>
                openUpgradeModal(
                  userTier === "Beginner" ? "Scholar" : "Leader",
                  "Scholar & Leader Discipleship Suite"
                )
              }
              className="min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-xl gold-metallic-btn text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shrink-0 font-heading"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Upgrade</span>
            </button>
          )}
        </div>

        {/* Center: Horizontally Centered Extended Action Buttons with Refined #DFC57B Gold Trim */}
        <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-3.5 sm:gap-5 z-10">
          {/* FAQs Button */}
          <button
            onClick={() => setShowFaqModal(true)}
            className="w-full sm:w-auto min-w-[210px] md:min-w-[240px] flex items-center justify-between gap-3.5 px-4.5 py-3 rounded-2xl bg-[#06162c]/75 hover:bg-[#0d3060]/80 border border-[#DFC57B] hover:border-[#F3CF65] text-stone-200 hover:text-white transition-all duration-300 ease-out cursor-pointer group text-left shadow-md hover:-translate-y-0.5 hover:shadow-[0_0_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.99]"
            title="Frequently Asked Questions"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e274a] via-[#091b35] to-[#040e1c] border border-[#DFC57B]/70 group-hover:border-[#F3CF65] shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,242,168,0.25)] flex items-center justify-center text-[#F3CF65] group-hover:text-white transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_14px_rgba(243,207,101,0.4)] shrink-0">
                <HelpCircle className="w-5 h-5 stroke-[2.2] drop-shadow-[0_0_6px_rgba(223,197,123,0.5)]" />
              </div>
              <div className="flex flex-col">
                <span className="font-sans font-bold text-xs sm:text-sm text-white tracking-wide">
                  FAQs
                </span>
                <span className="text-[11px] font-sans text-stone-300/90">
                  Get answers quickly
                </span>
              </div>
            </div>
            <div className="w-6 h-6 rounded-lg bg-[#040e1c]/60 border border-[#DFC57B]/30 group-hover:border-[#DFC57B] flex items-center justify-center transition-all duration-300 shrink-0">
              <ChevronRight className="w-3.5 h-3.5 text-[#DFC57B] group-hover:translate-x-0.5 group-hover:text-white transition-all duration-300" />
            </div>
          </button>

          {/* Zoom Live Bible Study Link */}
          <a
            id="zoom-bible-study-link"
            href="https://us06web.zoom.us/j/2345380933?pwd=NXl2U3FueGljd2NJTTRNRE1UMlpCQT09"
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto min-w-[210px] md:min-w-[240px] flex items-center justify-between gap-3.5 px-4.5 py-3 rounded-2xl bg-[#06162c]/75 hover:bg-[#0d3060]/80 border border-[#DFC57B] hover:border-[#F3CF65] text-stone-200 hover:text-white transition-all duration-300 ease-out cursor-pointer group text-left shadow-md hover:-translate-y-0.5 hover:shadow-[0_0_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.99] no-underline"
            title="Join Live Zoom Bible Study"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e274a] via-[#091b35] to-[#040e1c] border border-[#DFC57B]/70 group-hover:border-[#F3CF65] shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,242,168,0.25)] flex items-center justify-center text-[#F3CF65] group-hover:text-white transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_14px_rgba(243,207,101,0.4)] shrink-0">
                <Video className="w-5 h-5 stroke-[2.2] drop-shadow-[0_0_6px_rgba(223,197,123,0.5)]" />
              </div>
              <div className="flex flex-col">
                <span className="font-sans font-bold text-xs sm:text-sm text-white tracking-wide">
                  Zoom Link
                </span>
                <span className="text-[11px] font-sans text-stone-300/90">
                  Join the live Bible study
                </span>
              </div>
            </div>
            <div className="w-6 h-6 rounded-lg bg-[#040e1c]/60 border border-[#DFC57B]/30 group-hover:border-[#DFC57B] flex items-center justify-center transition-all duration-300 shrink-0">
              <ChevronRight className="w-3.5 h-3.5 text-[#DFC57B] group-hover:translate-x-0.5 group-hover:text-white transition-all duration-300" />
            </div>
          </a>

          {/* Tour Dashboard Button */}
          <button
            id="start-onboarding-tour-btn"
            type="button"
            onClick={() => {
              localStorage.setItem("stba_onboarding_stage", "welcome_modal");
              window.dispatchEvent(new CustomEvent("start-stba-onboarding-flow"));
            }}
            className="w-full sm:w-auto min-w-[210px] md:min-w-[230px] flex items-center justify-between gap-3.5 px-4.5 py-3 rounded-2xl bg-[#06162c]/75 hover:bg-[#0d3060]/80 border border-[#DFC57B] hover:border-[#F3CF65] text-stone-200 hover:text-white transition-all duration-300 ease-out cursor-pointer group text-left shadow-md hover:-translate-y-0.5 hover:shadow-[0_0_16px_rgba(223,197,123,0.3)] active:translate-y-0 active:scale-[0.99]"
            title="Launch Elder Stephen's Guided Onboarding & Dashboard Tour"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0e274a] via-[#091b35] to-[#040e1c] border border-[#DFC57B]/70 group-hover:border-[#F3CF65] shadow-[0_4px_12px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,242,168,0.25)] flex items-center justify-center text-[#F3CF65] group-hover:text-white transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_14px_rgba(243,207,101,0.4)] shrink-0">
                <Compass className="w-5 h-5 stroke-[2.2] drop-shadow-[0_0_6px_rgba(223,197,123,0.5)]" />
              </div>
              <div className="flex flex-col">
                <span className="font-sans font-bold text-xs sm:text-sm text-white tracking-wide">
                  Guided Tour
                </span>
                <span className="text-[11px] font-sans text-stone-300/90">
                  Walkthrough with Elder Stephen
                </span>
              </div>
            </div>
            <div className="w-6 h-6 rounded-lg bg-[#040e1c]/60 border border-[#DFC57B]/30 group-hover:border-[#DFC57B] flex items-center justify-center transition-all duration-300 shrink-0">
              <ChevronRight className="w-3.5 h-3.5 text-[#DFC57B] group-hover:translate-x-0.5 group-hover:text-white transition-all duration-300" />
            </div>
          </button>
        </div>

        {/* Right Balance Spacer for Large Screens */}
        <div className="hidden xl:block w-[80px] shrink-0 pointer-events-none" />
      </section>

      {/* ========================================================================= */}
      {/* 3. CHOOSE YOUR STUDY EXPERIENCE (7 STUDY MODES) */}
      {/* ========================================================================= */}
      <section id="choose-study-experience-section" className="pt-2 sm:pt-3 lg:pt-3.5 space-y-4 sm:space-y-5">
        {/* Section Header: Visible at a Glance with Natural Proximity */}
        <div className="w-full flex flex-col items-center justify-center text-center space-y-1 sm:space-y-1.5 pb-0.5 px-4 -translate-y-[10px]">
          <h2 className="font-serif text-2xl sm:text-3xl lg:text-[32px] font-black text-white tracking-tight leading-tight drop-shadow-sm text-center">
            Choose Your Study Experience
          </h2>
          <p className="text-xs sm:text-sm lg:text-[15px] text-stone-200/90 font-sans max-w-2xl mx-auto font-medium leading-relaxed text-center">
            Seven powerful ways to study, understand, remember, and teach scripture
          </p>
        </div>

        {/* 7 Modes Cards Grid - Matching Study Modes Icons Concept-Art Style Exactly */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-3 sm:gap-3.5">
          {studyModes.map((mode) => {
            const Icon = mode.icon;
            const isBibleStudy = mode.id === "bible-study";
            return (
              <div
                key={mode.id}
                id={`study-mode-card-${mode.id}`}
                onClick={() => {
                  const defaultRefByMode: Record<string, { ref: string; topic: string }> = {
                    "bible-study": { ref: "2 Timothy 2:15", topic: "Rightly Dividing the Word — Bible Study Mode" },
                    "study-tracks": { ref: "2 Timothy 3:16–17", topic: "28 Fundamental Beliefs & Prophecy Curricula — Study Tracks" },
                    "doctrine-navigator": { ref: "2 Timothy 3:16", topic: "28 Fundamental Beliefs Blueprint — Doctrine Navigator" },
                    "active-recall": { ref: "2 Timothy 2:15", topic: "Spaced Repetition & Verbatim Recall — Active Recall" },
                    "teach-it": { ref: "2 Timothy 2:15", topic: "5-Stage Discipleship Teaching Studio — Teach It" },
                    "notebook": { ref: "2 Timothy 2:15", topic: "Personal Theological Archive — Notebook Mode" },
                    "sabbath-school": { ref: "2 Timothy 3:16", topic: "Weekly Quarterly Lesson Study — Sabbath School Mode" }
                  };
                  const meta = defaultRefByMode[mode.id] || { ref: "2 Timothy 2:15", topic: mode.title };
                  logRecentStudySession({
                    modeKey: mode.id as StudyModeKey,
                    reference: meta.ref,
                    topic: meta.topic,
                    tag: mode.title.replace(/\s+Mode$/i, ""),
                    durationMinutes: 1,
                    targetRoute: mode.path
                  });
                  navigate(mode.path);
                }}
                className="col-span-1 p-4 sm:p-4.5 rounded-2xl bg-gradient-to-b from-[#08172c]/95 via-[#051121]/95 to-[#030914]/95 border border-[#152a4a] hover:border-[#DFC57B]/70 shadow-[0_6px_20px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,242,168,0.06)] hover:shadow-[0_10px_28px_rgba(0,0,0,0.7),0_0_20px_rgba(223,197,123,0.22)] hover:-translate-y-1 transition-all duration-300 cursor-pointer flex flex-col items-center justify-between text-center min-h-[195px] sm:min-h-[210px] group relative overflow-hidden"
              >
                {/* Floating Prominent Concept Icon */}
                <div className="pt-1 flex items-center justify-center">
                  <Icon className="w-9 h-9 sm:w-10 sm:h-10 text-[#F3CF65] drop-shadow-[0_0_8px_rgba(243,207,101,0.5)] group-hover:scale-110 transition-transform duration-300 stroke-[1.85]" />
                </div>

                {/* Mode Title & Tagline */}
                <div className="space-y-1.5 flex-1 flex flex-col justify-center py-2">
                  <h3 className="font-serif font-bold text-[13px] sm:text-[14px] text-white tracking-tight leading-snug group-hover:text-[#F3CF65] transition-colors">
                    {mode.title}
                  </h3>

                  <p
                    className={`text-[11px] font-sans leading-relaxed max-w-[130px] mx-auto ${
                      isBibleStudy
                        ? "text-[#DFC57B] font-medium"
                        : "text-stone-300/85 font-normal"
                    }`}
                  >
                    {mode.tagline}
                  </p>
                </div>

                {/* Bottom Gold Indicator Arrow */}
                <div className="pt-1 flex justify-center text-[#DFC57B] group-hover:text-[#F3CF65] transition-colors">
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" />
                </div>
              </div>
            );
          })}

          {/* 8th Slot (Mobile Layout Only): Help Center Card */}
          <div
            id="mobile-help-center-card"
            onClick={() => {
              navigate("/help");
            }}
            className="col-span-1 p-4 sm:p-4.5 rounded-2xl bg-gradient-to-b from-[#08172c]/95 via-[#051121]/95 to-[#030914]/95 border border-[#152a4a] hover:border-[#DFC57B]/70 shadow-[0_6px_20px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,242,168,0.06)] hover:shadow-[0_10px_28px_rgba(0,0,0,0.7),0_0_20px_rgba(223,197,123,0.22)] hover:-translate-y-1 active:scale-[0.98] transition-all duration-300 cursor-pointer flex sm:hidden flex-col items-center justify-between text-center min-h-[195px] sm:min-h-[210px] group relative overflow-hidden"
          >
            {/* Floating Prominent Concept Icon */}
            <div className="pt-1 flex items-center justify-center">
              <Headset className="w-9 h-9 sm:w-10 sm:h-10 text-[#F3CF65] drop-shadow-[0_0_8px_rgba(243,207,101,0.5)] group-hover:scale-110 transition-transform duration-300 stroke-[1.85]" />
            </div>

            {/* Mode Title & Tagline */}
            <div className="space-y-1.5 flex-1 flex flex-col justify-center py-2">
              <h3 className="font-serif font-bold text-[13px] sm:text-[14px] text-white tracking-tight leading-snug group-hover:text-[#F3CF65] transition-colors">
                Help Center
              </h3>

              <p className="text-[11px] font-sans leading-relaxed max-w-[130px] mx-auto text-stone-300/85 font-normal">
                Need assistance? Report an issue.
              </p>
            </div>

            {/* Bottom Gold Indicator Arrow */}
            <div className="pt-1 flex justify-center text-[#DFC57B] group-hover:text-[#F3CF65] transition-colors">
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-300" />
            </div>
          </div>
        </div>
      </section>

      {/* DAILY RECALL TARGET PROGRESS BAR */}
      <DailyGoalProgressBar />

      {/* ========================================================================= */}
      {/* 4. LOWER 3-COLUMN DASHBOARD MODULES */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* ------------------------------------------------------------- */}
        {/* COLUMN 1 (4 Cols): LEARNING JOURNEY & MY NOTEBOOK */}
        {/* ------------------------------------------------------------- */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* CARD A: YOUR SPIRITUAL LEARNING JOURNEY */}
          <div
            id="spiritual-learning-journey-card"
            className="flex-1 flex flex-col justify-between p-5 rounded-3xl glass-card border border-[#0d3060] shadow-xl sheen-overlay"
          >
            <div className="flex items-center justify-between border-b border-[#0d3060] pb-3">
              <div>
                <h3 className="font-serif font-bold text-base text-white flex items-center gap-2">
                  <span>Your Spiritual Learning Journey</span>
                </h3>
                <span className="text-[10px] font-mono text-[#F3CF65] font-semibold">
                  Progress Overview
                </span>
              </div>
            </div>

            {/* 4 Circular Gauge Progress Rings with smooth animations */}
            <div className="grid grid-cols-4 gap-2 my-auto py-2">
              {[
                { label: "Scripture Mastery", value: journeyStats.scriptureMastery, color: "#F3CF65" },
                { label: "Doctrine Mastery", value: journeyStats.doctrineMastery, color: "#2A9D8F" },
                { label: "Active Recall", value: journeyStats.activeRecall, color: "#E76F51" },
                { label: "Teaching Confidence", value: journeyStats.teachingConfidence, color: "#E9C46A" }
              ].map((item, idx) => {
                const radius = 22;
                const circumference = 2 * Math.PI * radius;
                const strokeDashoffset = circumference - (item.value / 100) * circumference;

                return (
                  <div key={idx} className="flex flex-col items-center text-center space-y-1.5">
                    <div className="relative w-14 h-14 flex items-center justify-center">
                      <svg className="w-14 h-14 -rotate-90">
                        {/* Background track */}
                        <circle
                          cx="28"
                          cy="28"
                          r={radius}
                          stroke="#06162c"
                          strokeWidth="4"
                          fill="transparent"
                        />
                        {/* Animated progress ring */}
                        <motion.circle
                          cx="28"
                          cy="28"
                          r={radius}
                          stroke={item.color}
                          strokeWidth="4"
                          strokeDasharray={circumference}
                          initial={{ strokeDashoffset: circumference }}
                          animate={{ strokeDashoffset }}
                          transition={{ duration: 1.2, delay: idx * 0.15, ease: "easeOut" }}
                          strokeLinecap="round"
                          fill="transparent"
                        />
                      </svg>
                      <span className="absolute font-serif font-bold text-xs text-white">
                        {item.value}%
                      </span>
                    </div>

                    <span className="text-[9.5px] font-sans text-stone-200 font-medium leading-tight line-clamp-2">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* CARD B: MY NOTEBOOK */}
          <div
            id="dashboard-my-notebook-widget"
            className="flex-1 min-h-0 flex flex-col justify-between p-5 rounded-3xl glass-card border border-[#0d3060] shadow-xl sheen-overlay space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[#0d3060] pb-3 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="p-1.5 rounded-lg bg-[#E5B842]/20 text-[#F3CF65] shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif font-bold text-sm text-white leading-tight whitespace-nowrap">My Notebook</h3>
                  <p className="text-[10px] text-stone-300 font-sans whitespace-nowrap leading-tight">
                    Your personal knowledge base
                  </p>
                </div>
              </div>

              <Link
                to="/notebook"
                className="text-[11px] font-mono font-bold text-[#F3CF65] hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
              >
                <span className="whitespace-nowrap">Open Notebook</span>
                <ArrowRight className="w-3 h-3 shrink-0" />
              </Link>
            </div>

            {/* List of Recent Notes - Scrollable Container */}
            <div className="flex-1 min-h-0 flex flex-col justify-start">
              <div className="flex items-center justify-between mb-1.5 shrink-0">
                <span className="text-[9px] font-mono uppercase tracking-widest text-[#F3CF65] font-bold">
                  Recently Saved —
                </span>
                {allNotebookEntries.length > 2 && (
                  <span className="text-[9px] font-mono text-stone-400">
                    {allNotebookEntries.length} notes • Scroll
                  </span>
                )}
              </div>

              {/* Scrollable list with visible, custom gold-trimmed scrollbar */}
              <div
                tabIndex={0}
                role="region"
                aria-label="Recently saved notes list"
                className="flex-1 min-h-0 max-h-[175px] sm:max-h-[195px] overflow-y-auto overscroll-contain space-y-1.5 pr-1.5 notebook-card-scroll"
              >
                {allNotebookEntries.length === 0 ? (
                  <div className="p-3 text-center rounded-xl bg-[#06162c]/50 border border-[#0d3060] text-stone-400 text-xs font-sans">
                    No notes saved yet.{" "}
                    <Link to="/notebook" className="text-[#F3CF65] hover:underline">
                      Open Notebook
                    </Link>{" "}
                    to create your first note.
                  </div>
                ) : (
                  allNotebookEntries.map((note) => (
                    <button
                      key={note.id}
                      onClick={() => setShowNoteModal(note.id)}
                      className="w-full p-2.5 rounded-xl bg-[#06162c]/70 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/40 transition-all flex items-center justify-between text-left cursor-pointer group shrink-0"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#F3CF65] shrink-0 transition-colors" />
                        <span className="font-serif font-medium text-xs text-stone-200 group-hover:text-white truncate">
                          {note.title}
                        </span>
                      </div>
                      <span className="text-[10px] font-mono text-stone-400 group-hover:text-stone-300 shrink-0 ml-2">
                        {note.date}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* COLUMN 2 (4 Cols): ASK STBA AI (PERSONAL BIBLE TEACHER) */}
        {/* ------------------------------------------------------------- */}
        <div className="lg:col-span-4 flex flex-col">
          <div
            id="ask-stba-ai-card"
            className="h-full flex flex-col justify-between p-5 sm:p-6 rounded-3xl glass-card border border-[#E5B842]/40 shadow-2xl relative overflow-hidden sheen-overlay font-lato font-['Lato',sans-serif]"
          >
            {/* Background Glow */}
            <div className="absolute top-0 right-0 w-48 h-48 bg-[#F3CF65]/10 rounded-full blur-2xl pointer-events-none" />

            {/* Main Content Container */}
            <div className="space-y-4 flex-1 flex flex-col min-h-0">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3 relative z-10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-[#E5B842]/20 text-[#F3CF65] border border-[#E5B842]/30">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-lato font-['Lato',sans-serif] font-bold text-lg sm:text-xl text-white">Ask STBA AI</h3>
                    <span className="text-xs sm:text-sm font-lato font-['Lato',sans-serif] text-[#F3CF65] font-semibold block">
                      Your Personal Bible Teacher
                    </span>
                  </div>
                </div>
              </div>

              {/* Interactive Prompt Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskAi();
                }}
                className="relative"
              >
                <input
                  id="ask-stba-ai-input"
                  type="text"
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ask me anything about Scripture..."
                  className="w-full py-3.5 pl-4 pr-20 bg-[#06162c] border border-[#0d3060] focus:border-[#F3CF65] rounded-2xl text-sm sm:text-base text-white placeholder-stone-400 focus:outline-none shadow-inner transition-all font-lato font-['Lato',sans-serif]"
                />

                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsListening(!isListening);
                      if (!isListening) {
                        setAiPrompt("Explain Hebrews 8 and the New Covenant sanctuary promise");
                      }
                    }}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                      isListening
                        ? "bg-rose-500/20 text-rose-400 animate-pulse"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                    title="Dictate with voice"
                  >
                    <Mic className="w-4 h-4" />
                  </button>

                  <button
                    type="submit"
                    disabled={!aiPrompt.trim() || isAiLoading}
                    className="p-2 rounded-xl gold-metallic-btn disabled:opacity-40 text-[#06162c] transition-all cursor-pointer font-bold shadow-xs active:scale-95"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              {/* Dynamic Pre-loaded Answers Lineup with Continuous Scroll */}
              <div className="flex-1 flex flex-col min-h-0">
                <div className="flex items-center justify-center text-center pt-1 pb-3">
                  <span className="text-xs sm:text-sm font-lato font-['Lato',sans-serif] uppercase tracking-wider text-[#F3CF65] font-bold block">
                    Pre-loaded Answers Lineup:
                  </span>
                </div>

                <div
                  tabIndex={0}
                  role="region"
                  aria-label="Pre-loaded Scripture and Doctrine questions list"
                  className="flex-1 min-h-0 max-h-[300px] sm:max-h-[340px] overflow-y-auto overscroll-contain space-y-2 pr-1.5 notebook-card-scroll"
                >
                  {preloadedAnswers.length === 0 ? (
                    <div className="p-6 text-center rounded-2xl bg-[#06162c]/50 border border-dashed border-[#0d3060] text-stone-400 font-lato">
                      <MessageSquare className="w-6 h-6 mx-auto mb-2 text-[#F3CF65]/60" />
                      <p className="text-sm text-stone-300 font-semibold">No questions answered yet</p>
                      <p className="text-xs text-stone-400 mt-1 max-w-xs mx-auto">
                        Type any Scripture reference or theological topic above to generate your first Berean answer lineup.
                      </p>
                    </div>
                  ) : (
                    preloadedAnswers.slice(0, 6).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectPreloadedAnswer(item)}
                        className="w-full px-3.5 py-3 sm:py-3.5 rounded-2xl bg-[#06162c]/70 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-stone-200 hover:text-white transition-all flex items-center justify-between text-left cursor-pointer group font-lato font-['Lato',sans-serif] shadow-xs active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 pr-2">
                          <MessageSquare className="w-4 h-4 text-stone-400 group-hover:text-[#F3CF65] shrink-0" />
                          <div className="min-w-0">
                            <span className="truncate block font-semibold group-hover:text-white text-sm sm:text-base text-stone-100">
                              {item.question}
                            </span>
                            <span className="text-xs sm:text-sm text-stone-300 block truncate mt-0.5">
                              {item.reference} • {item.topic}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.isRecent ? (
                            <span className="text-[10px] sm:text-xs font-lato font-semibold px-2 py-0.5 rounded-full bg-[#F3CF65]/15 text-[#F3CF65] border border-[#F3CF65]/30">
                              Recent
                            </span>
                          ) : (
                            <span className="text-[10px] sm:text-xs font-lato font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              Loaded
                            </span>
                          )}
                          <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-[#F3CF65] group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------------- */}
        {/* COLUMN 3 (4 Cols): WEEKLY STUDY RECAP & RECOMMENDED NEXT */}
        {/* ------------------------------------------------------------- */}
        <div className="lg:col-span-4 flex flex-col gap-5">
          {/* CARD A: WEEKLY STUDY RECAP */}
          <div
            id="dashboard-weekly-study-recap-card"
            className="flex-1 flex flex-col justify-between p-4 sm:p-5 rounded-3xl glass-card border border-[#0d3060] shadow-xl sheen-overlay space-y-2.5 font-lato font-['Lato',sans-serif]"
          >
            {/* Card Header */}
            <div className="flex items-center justify-between border-b border-[#0d3060] pb-2 shrink-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#F3CF65] shrink-0" />
                <h3 className="font-lato font-bold text-base sm:text-lg text-white">Weekly Study Recap</h3>
              </div>
              <span className="text-xs sm:text-sm font-lato font-semibold text-[#DFC57B] bg-[#06162c] px-2.5 py-1 rounded-full border border-[#0d3060] shrink-0">
                AI Mastery Engine
              </span>
            </div>

            {/* AI Recap Action Button & Active Recap Pill */}
            <div className="space-y-1.5 shrink-0">
              <button
                id="generate-weekly-recap-btn"
                type="button"
                onClick={handleGenerateWeeklyRecap}
                disabled={isGeneratingRecap}
                className="w-full py-2 px-3 gold-metallic-btn rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-md hover:scale-[1.01] active:scale-[0.98] disabled:opacity-60"
                title="Generate an AI-powered Weekly Study Recap analyzing Tracks and Memory Vault progress"
              >
                {isGeneratingRecap ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-stone-950" />
                    <span>Analyzing Tracks & Memory Vault...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-stone-950 fill-stone-950" />
                    <span>Generate Weekly Study Recap</span>
                  </>
                )}
              </button>

              {weeklyRecap && (
                <div
                  onClick={() => setShowRecapModal(true)}
                  className="p-2 sm:p-2.5 rounded-xl bg-[#06162c] hover:bg-[#0d3060]/60 border border-[#E5B842]/40 flex flex-col shadow-sm font-lato font-['Lato',sans-serif] cursor-pointer transition-colors"
                  title="Click to open Weekly Scripture Mastery & Doctrinal Recap"
                >
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-lato text-stone-300">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 font-medium">
                      {weeklyRecap.stats?.studiedVersesCount ?? weeklyRecap.stats?.masteredCount ?? 0} Studied Verses
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#E5B842]/10 text-[#F3CF65] border border-[#E5B842]/20 font-medium">
                      {weeklyRecap.suggestedReviewAreas?.length ?? 0} Review Items
                    </span>
                    <span className="text-stone-300 ml-auto font-medium">
                      {weeklyRecap.stats?.consistencyScore ?? weeklyRecap.stats?.overallMastery ?? 0}% Consistency
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Recent Studies Section with Continuous Vertical Scroll Container */}
            <div className="space-y-1.5 min-h-0 flex-1 flex flex-col justify-start">
              <div className="flex items-center justify-between shrink-0">
                <span className="text-[11px] font-lato uppercase tracking-wider text-[#F3CF65] font-bold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#F3CF65] shrink-0" />
                  Recent Studies:
                </span>
                <span className="text-[11px] font-lato text-stone-300">
                  Latest First • Resume
                </span>
              </div>

              <div
                id="weekly-recap-recent-studies-scroll-container"
                tabIndex={0}
                role="region"
                aria-label="Recent Studies list"
                className="space-y-1.5 overflow-y-auto overscroll-contain max-h-[175px] sm:max-h-[200px] notebook-card-scroll pr-1 focus:outline-none"
              >
                {recentStudiesList.length === 0 ? (
                  <div className="p-3 text-center rounded-xl bg-[#06162c]/50 border border-[#0d3060] text-stone-400 text-xs font-sans">
                    No recent study sessions recorded yet. Engage with any of the seven study modes or{" "}
                    <span className="text-[#F3CF65] font-semibold">Ask STBA AI</span> to automatically log your study sessions.
                  </div>
                ) : (
                  recentStudiesList.slice(0, 14).map((study, idx) => (
                    <div
                      key={study.id || `${study.reference}-${idx}`}
                      onClick={() => {
                        if (study.targetRoute && !study.targetRoute.startsWith("/stba")) {
                          navigate(study.targetRoute);
                        } else {
                          handleStartBibleStudyLesson(study.reference, study.topic);
                        }
                      }}
                      className="p-2 sm:p-2.5 rounded-xl bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/40 transition-all cursor-pointer flex items-center justify-between gap-2 group shrink-0"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-lato font-bold text-xs sm:text-sm text-[#F3CF65] group-hover:underline truncate">
                            {study.reference}
                          </span>
                          <span className="text-[10px] font-lato px-1.5 py-0.5 rounded-full bg-[#0d3060] text-stone-200 border border-[#1b3a6b] font-medium shrink-0">
                            {study.modeLabel || study.tag}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 font-semibold shrink-0 flex items-center gap-0.5">
                            <Clock className="w-2.5 h-2.5" />
                            {formatStudyDurationBadge(study.durationMinutes || 1, study.durationSeconds)}
                          </span>
                          {study.date && (
                            <span className="text-[9.5px] font-mono text-stone-400 ml-auto shrink-0">
                              {study.date}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] sm:text-xs text-stone-300 truncate font-lato">
                          {study.topic}
                        </p>
                      </div>
                      <div className="p-1.5 rounded-lg bg-[#0d3060]/70 group-hover:bg-[#E5B842] text-[#F3CF65] group-hover:text-stone-950 transition-colors shrink-0">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* CARD B: RECOMMENDED NEXT */}
          <div
            id="dashboard-recommended-next-card"
            className="flex-1 flex flex-col justify-between p-5 rounded-3xl glass-card border border-[#0d3060] shadow-xl sheen-overlay space-y-3.5"
          >
            <div className="flex items-center gap-2 border-b border-[#0d3060] pb-3">
              <Sparkles className="w-4 h-4 text-[#F3CF65]" />
              <div>
                <h3 className="font-serif font-bold text-sm text-white">Recommended Next</h3>
                <span className="text-[10px] font-mono text-stone-300">
                  Based on your learning activity
                </span>
              </div>
            </div>

            {recommendedNextStudy ? (
              <>
                <div className="flex items-center gap-3 my-auto py-1">
                  <div className="w-20 h-20 rounded-xl overflow-hidden shrink-0 border border-[#E5B842]/40">
                    <img
                      src={FEATURED_COVENANT_IMAGE_URL}
                      alt={recommendedNextStudy.title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="space-y-1 min-w-0">
                    <h4 className="font-serif font-bold text-xs sm:text-sm text-white truncate leading-snug">
                      {recommendedNextStudy.title}
                    </h4>
                    <p className="text-[11px] text-stone-300 font-sans line-clamp-2 leading-tight">
                      {recommendedNextStudy.description}
                    </p>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#F3CF65]">
                      <Clock className="w-3 h-3" />
                      <span>{recommendedNextStudy.minutes} min</span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => navigate(`/stba?ref=${encodeURIComponent(recommendedNextStudy.reference)}`)}
                  className="w-full py-2.5 px-3 rounded-xl gold-metallic-btn font-mono font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>Continue Study</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <div className="my-auto py-3 px-3 rounded-2xl bg-[#06162c]/60 border border-dashed border-[#0d3060] text-center space-y-1.5">
                  <p className="font-serif font-bold text-xs sm:text-sm text-white">
                    Awaiting Your First Study
                  </p>
                  <p className="text-[11px] text-stone-300 font-sans leading-relaxed">
                    Begin any Scripture study and Elder Stephen will analyze your session to recommend your next logical study.
                  </p>
                </div>

                <button
                  onClick={() => navigate("/stba")}
                  className="w-full py-2.5 px-3 rounded-xl gold-metallic-btn font-mono font-bold text-xs uppercase tracking-wider transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <span>Start First Study</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. INTERACTIVE OVERLAYS & MODALS */}
      {/* ========================================================================= */}

      {/* A. FEATURED TEACHING VIDEO MODAL */}
      <AnimatePresence>
        {showFeaturedVideoModal && (
          <div
            id="featured-video-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06162c]/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl glass-card border border-[#E5B842]/50 rounded-3xl p-6 shadow-2xl space-y-4 text-left sheen-overlay"
            >
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3 gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Play className="w-5 h-5 text-[#F3CF65] fill-current shrink-0" />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-mono uppercase tracking-wider text-[#DFC57B]">
                      {activeFeaturedSlide.badge} • {activeFeaturedSlide.tag}
                    </span>
                    <h3 className="font-serif font-bold text-base sm:text-lg text-white truncate">
                      {activeFeaturedSlide.title}
                    </h3>
                  </div>
                </div>
                <button
                  onClick={() => setShowFeaturedVideoModal(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Video Player Frame (Live YouTube Embed or Teaching Preview) */}
              <div className="relative aspect-video rounded-2xl overflow-hidden border border-[#0d3060] bg-black">
                {activeFeaturedSlide.embedUrl ? (
                  <iframe
                    src={activeFeaturedSlide.embedUrl}
                    title={activeFeaturedSlide.title}
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : (
                  <>
                    <img
                      src={activeFeaturedSlide.thumbnail}
                      alt={activeFeaturedSlide.title}
                      className="w-full h-full object-cover opacity-70"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 space-y-3 bg-gradient-to-t from-black/90 via-black/40 to-transparent">
                      <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-[#E5B842] to-[#F3CF65] text-[#06162c] flex items-center justify-center shadow-2xl">
                        <Play className="w-6 h-6 fill-current ml-0.5" />
                      </div>
                      <p className="font-serif text-sm text-stone-200 max-w-md">
                        {activeFeaturedSlide.subtitle}
                      </p>
                      <span className="text-[10px] font-mono uppercase tracking-widest px-3 py-1 rounded-full bg-[#06162c]/90 border border-[#DFC57B]/40 text-[#F3CF65]">
                        Ready for Uploaded Video Broadcast
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Study Summary & Launch Exegesis */}
              <div className="p-3.5 bg-[#06162c]/80 border border-[#0d3060] rounded-xl space-y-2">
                <span className="text-[10px] font-mono text-[#F3CF65] font-bold uppercase tracking-wider block">
                  Study Highlights
                </span>
                <p className="text-xs text-stone-300 font-sans leading-relaxed">
                  {activeFeaturedSlide.summary}
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setShowFeaturedVideoModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#06162c] text-stone-300 text-xs font-mono font-bold cursor-pointer hover:bg-[#0d3060] border border-[#0d3060]"
                >
                  Close
                </button>
                <button
                  onClick={() => {
                    setShowFeaturedVideoModal(false);
                    navigate(activeFeaturedSlide.navTarget);
                  }}
                  className="px-4 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                >
                  {activeFeaturedSlide.navLabel}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* B. ASK STBA AI RESPONSE MODAL */}
      <AnimatePresence>
        {showAiModal && (
          <div
            id="ai-response-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#06162c]/85 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl lg:max-w-3xl glass-card border border-[#E5B842]/50 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-left max-h-[90vh] overflow-y-auto sheen-overlay"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3 gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#F3CF65] shrink-0" />
                  <div>
                    <h3 className="font-serif font-bold text-base text-white">
                      Elder Stevens Exegesis Guide
                    </h3>
                    <span className="text-[10px] font-mono text-[#F3CF65] block">
                      Scripture Interprets Scripture • Comprehensive SDA Exegesis
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {aiResponse && !isAiLoading && (
                    <button
                      type="button"
                      onClick={() => setIsExegesisControlsCollapsed((prev) => !prev)}
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#0d3060] hover:border-[#E5B842]/60 text-stone-300 hover:text-[#F3CF65] bg-[#06162c]/80 hover:bg-[#0d3060] transition-all text-xs font-mono cursor-pointer shadow-xs active:scale-95"
                      title={
                        isExegesisControlsCollapsed
                          ? "Expand top controls (Audio, PDF, Doc options)"
                          : "Collapse top controls for expanded reading area"
                      }
                    >
                      {isExegesisControlsCollapsed ? (
                        <>
                          <ChevronDown className="w-3.5 h-3.5 text-[#F3CF65]" />
                          <span className="hidden sm:inline">Show Controls</span>
                        </>
                      ) : (
                        <>
                          <ChevronUp className="w-3.5 h-3.5 text-[#F3CF65]" />
                          <span className="hidden sm:inline">Collapse Controls</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    onClick={() => {
                      speechReader.stop();
                      setShowAiModal(false);
                    }}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-[#0d3060] transition-colors cursor-pointer"
                    title="Close modal"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Natural AI Voice Audio Toolbar & Document Options (Collapsible) */}
              {aiResponse && !isAiLoading && (
                <div className="space-y-1.5 transition-all duration-300">
                  {isExegesisControlsCollapsed ? (
                    /* Collapsed Strip: Quick mini-bar to expand or control audio */
                    <div className="flex items-center justify-between gap-2.5 bg-[#06162c]/90 px-3 py-2 rounded-xl border border-[#0d3060]">
                      <div className="flex items-center gap-2 min-w-0">
                        {speechReader.isSpeaking ? (
                          <div className="flex items-center gap-2 text-[#F3CF65] font-mono text-xs">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F3CF65] opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#E5B842]"></span>
                            </span>
                            <span className="font-semibold text-[11px] truncate">
                              {speechReader.isPaused ? "Audio Paused" : "Reading Aloud..."}
                            </span>
                            <button
                              type="button"
                              onClick={() => speechReader.togglePlay(aiResponse, "male-stevens")}
                              className="p-1 rounded-lg bg-[#0d3060] hover:bg-[#153e74] text-[#F3CF65] cursor-pointer"
                              title={speechReader.isPaused ? "Resume Audio (Andrew Dragon HD)" : "Pause Audio (Andrew Dragon HD)"}
                            >
                              {speechReader.isPaused ? (
                                <Play className="w-3 h-3 fill-current" />
                              ) : (
                                <Pause className="w-3 h-3 fill-current" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={speechReader.stop}
                              className="p-1 rounded-lg bg-[#0d3060] hover:bg-[#153e74] text-rose-400 cursor-pointer"
                              title="Stop Audio"
                            >
                              <VolumeX className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-stone-400 text-[11px] font-mono">
                            <Headphones className="w-3.5 h-3.5 text-[#F3CF65]/70" />
                            <span>Controls (Audio, PDF & Doc) collapsed</span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsExegesisControlsCollapsed(false)}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#06162c] hover:bg-[#0d3060] text-[#F3CF65] border border-[#DFC57B]/40 hover:border-[#F3CF65] font-mono text-xs font-semibold transition-all cursor-pointer shrink-0 active:scale-95"
                        title="Expand audio, PDF, and doc options"
                      >
                        <span>Expand Options</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    /* Expanded Full Controls Toolbar */
                    <div className="bg-[#06162c]/90 p-3 rounded-2xl border border-[#0d3060] space-y-2.5">
                      <div className="flex items-center justify-between pb-1 border-b border-[#0d3060]/60">
                        <span className="text-[10px] font-mono font-bold tracking-wider uppercase text-[#DFC57B] flex items-center gap-1.5">
                          <Headphones className="w-3.5 h-3.5 text-[#F3CF65]" />
                          Audio, PDF & Document Options
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsExegesisControlsCollapsed(true)}
                          className="flex items-center gap-1 text-[11px] text-stone-400 hover:text-[#F3CF65] font-mono transition-colors cursor-pointer px-1.5 py-0.5 rounded hover:bg-[#0d3060]"
                          title="Collapse top controls to expand reading area"
                        >
                          <span>Collapse</span>
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                        {/* Play/Pause, Stop & Download Doc/PDF */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => speechReader.togglePlay(aiResponse, "male-stevens")}
                            className="flex items-center gap-2 px-3 py-1.5 rounded-xl gold-metallic-btn text-[#06162c] font-mono text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95 shrink-0"
                            title={
                              speechReader.isSpeaking && !speechReader.isPaused
                                ? "Pause read aloud (Andrew Dragon HD)"
                                : speechReader.isPaused
                                ? "Resume read aloud (Andrew Dragon HD)"
                                : "Listen to Elder Stephen Exegesis Guide read aloud by Andrew Dragon HD (Male, US)"
                            }
                          >
                            {speechReader.isSpeaking && !speechReader.isPaused ? (
                              <>
                                <Pause className="w-3.5 h-3.5 fill-current" />
                                <span>Pause Audio</span>
                                {/* Equalizer animation */}
                                <span className="flex items-end gap-0.5 h-3 px-1">
                                  <span className="w-0.5 bg-[#06162c] h-full animate-pulse" />
                                  <span className="w-0.5 bg-[#06162c] h-2/3 animate-ping" />
                                  <span className="w-0.5 bg-[#06162c] h-4/5 animate-pulse" />
                                </span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>
                                  {speechReader.isPaused ? "Resume" : "Listen"}
                                </span>
                              </>
                            )}
                          </button>

                          {speechReader.isSpeaking && (
                            <button
                              type="button"
                              onClick={speechReader.stop}
                              className="p-1.5 text-stone-400 hover:text-rose-400 bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] rounded-xl transition-colors cursor-pointer"
                              title="Stop read aloud"
                            >
                              <VolumeX className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Unified Download Dropdown (PDF / DOCS) — Locked to Scholar+ tier */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                if (userTier === "Beginner") {
                                  openUpgradeModal(
                                    "Scholar",
                                    "Download Elder Stephen Exegesis Guides (PDF & DOCS)"
                                  );
                                  return;
                                }
                                setIsExegesisDownloadOpen((prev) => !prev);
                              }}
                              className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-mono text-xs font-semibold transition-all cursor-pointer active:scale-95 shadow-xs shrink-0 border ${
                                userTier === "Beginner"
                                  ? "bg-[#06162c]/80 hover:bg-[#0d3060] text-stone-400 hover:text-[#F3CF65] border-stone-600/50 hover:border-[#DFC57B]/60"
                                  : "bg-[#06162c] hover:bg-[#0d3060] text-[#F3CF65] border-[#DFC57B]/40 hover:border-[#F3CF65]"
                              }`}
                              title={
                                userTier === "Beginner"
                                  ? "Scholar tier required — upgrade to download exegesis guides as PDF or DOCS"
                                  : "Download exegesis guide as PDF or DOCS"
                              }
                            >
                              {userTier === "Beginner" ? (
                                <>
                                  <Lock className="w-3.5 h-3.5 text-[#DFC57B]" />
                                  <span>Download</span>
                                  <span className="ml-0.5 px-1.5 py-0.5 rounded bg-[#DFC57B]/15 border border-[#DFC57B]/40 text-[#F3CF65] text-[9px] font-bold uppercase tracking-wider">
                                    Scholar
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Download className="w-3.5 h-3.5" />
                                  <span>Download</span>
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </>
                              )}
                            </button>
                            {userTier !== "Beginner" && isExegesisDownloadOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-40"
                                  onClick={() => setIsExegesisDownloadOpen(false)}
                                />
                                <div className="absolute left-0 mt-1.5 w-48 rounded-xl bg-[#06162c] border border-[#DFC57B]/50 shadow-2xl z-50 py-1.5 overflow-hidden">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsExegesisDownloadOpen(false);
                                      handleDownloadPDF();
                                    }}
                                    className="w-full min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-left text-xs font-mono font-semibold text-[#F3CF65] hover:bg-[#0d3060] flex items-center gap-2 transition-colors cursor-pointer border-b border-white/10"
                                  >
                                    <FileDown className="w-4 h-4 shrink-0" />
                                    <span>Download PDF (.pdf)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsExegesisDownloadOpen(false);
                                      handleDownloadDoc();
                                    }}
                                    className="w-full min-h-[44px] sm:min-h-[38px] px-3.5 py-2 text-left text-xs font-mono font-semibold text-stone-200 hover:bg-[#0d3060] flex items-center gap-2 transition-colors cursor-pointer"
                                  >
                                    <FileText className="w-4 h-4 shrink-0" />
                                    <span>Download DOCS (.doc)</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>

                          {/* Save Study to Notebook -> View Notebook Button */}
                          <button
                            type="button"
                            onClick={handleSaveExegesisToNotebook}
                            className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-mono text-xs font-semibold transition-all cursor-pointer active:scale-95 shadow-xs shrink-0 border ${
                              exegesisSavedToNotebook
                                ? "bg-[#DFC57B]/20 hover:bg-[#DFC57B]/30 text-[#FDF0BE] border-[#F3CF65]"
                                : "bg-[#06162c] hover:bg-[#0d3060] text-[#F3CF65] border-[#DFC57B]/40 hover:border-[#F3CF65]"
                            }`}
                            title={
                              exegesisSavedToNotebook
                                ? "Open this saved study in your Notebook"
                                : "Save this exegesis study to your Notebook"
                            }
                          >
                            {exegesisSavedToNotebook ? (
                              <>
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>View Notebook</span>
                              </>
                            ) : (
                              <>
                                <NotebookText className="w-3.5 h-3.5" />
                                <span>Save to Notebook</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Locked Narrator: Jenny (Female, US) — no alternative voice options */}
                        <div className="flex items-center">
                          <span className="bg-[#06162c] border border-[#DFC57B]/40 text-[#F3CF65] text-xs font-mono rounded-xl px-3 py-1.5 select-none">
                            Jenny (Female, US)
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Question & Topic Header */}
              <div className="p-3 bg-[#06162c] rounded-xl border border-[#0d3060] flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <span className="text-[10px] font-mono text-[#F3CF65] font-bold block">
                    Question Asked:
                  </span>
                  <span className="font-serif font-bold text-sm text-white block truncate">
                    "{activePromptTopic}"
                  </span>
                </div>
                {activeAnswerItem?.reference && (
                  <span className="px-2.5 py-1 rounded-full bg-[#E5B842]/15 text-[#F3CF65] border border-[#E5B842]/30 text-xs font-mono shrink-0 font-semibold">
                    {activeAnswerItem.reference}
                  </span>
                )}
              </div>

              {/* Exegesis Content */}
              {isAiLoading ? (
                <div className="py-12 flex flex-col items-center justify-center space-y-3">
                  <div className="w-8 h-8 rounded-full border-2 border-[#F3CF65] border-t-transparent animate-spin" />
                  <span className="font-serif text-xs text-[#F3CF65] animate-pulse">
                    Elder Steven is consulting Scripture and historic SDA hermeneutics...
                  </span>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Visually Neat & Scrollable Exegesis with Clickable Verse Buttons */}
                  <div
                    className={`bg-[#06162c]/90 p-4 sm:p-5 pb-12 sm:pb-14 rounded-2xl border border-[#0d3060] ${
                      isExegesisControlsCollapsed
                        ? "max-h-[64vh] sm:max-h-[68vh]"
                        : "max-h-[50vh] sm:max-h-[54vh]"
                    } overflow-y-auto scrollbar-thin scrollbar-thumb-[#DFC57B]/30 scrollbar-track-[#06162c] shadow-inner transition-all duration-300`}
                  >
                    <ExegesisRenderer
                      content={aiResponse}
                      onVerseClick={(verse) => {
                        handleStartBibleStudyLesson(verse, activePromptTopic);
                      }}
                    />
                  </div>

                  {/* Bridge Callout: Start Lesson Bridge to Bible Study Mode */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-[#06162c] via-[#081e3a] to-[#0c2b54] border border-[#DFC57B]/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 text-[#F3CF65]">
                        <BookOpenText className="w-4 h-4" />
                        <span className="font-mono text-xs font-bold uppercase tracking-wider">
                          Bridge to Bible Study Mode
                        </span>
                      </div>
                      <p className="text-xs text-stone-300 elder-stephen-output font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] max-w-md leading-relaxed antialiased">
                        Explore this passage interactively with Elder Stephen in Bible Study Mode, where the AI guides you through the Greek/Hebrew, historical context, and deeper study.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleStartBibleStudyLesson(
                          activeAnswerItem?.reference,
                          activeAnswerItem?.topic
                        )
                      }
                      className="w-full sm:w-auto px-4 py-2.5 gold-metallic-btn rounded-xl font-mono font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-95 shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Start Bible Study Lesson →</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Modal Footer */}
              <div className="flex justify-between items-center pt-2 border-t border-[#0d3060]">
                <span className="text-[10px] font-mono text-stone-400">
                  Scripture interprets Scripture • 2 Tim 2:15
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      speechReader.stop();
                      setShowAiModal(false);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] text-stone-300 text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* GENERAL ASSISTANT MODAL (Dashboard Adaptive AI) */}
      <AnimatePresence>
        {showGeneralAssistantModal && (
          <div
            id="general-assistant-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#06162c]/85 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-2xl glass-card border border-[#E5B842]/50 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 text-left max-h-[88vh] overflow-y-auto sheen-overlay"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-[#E5B842]/20 text-[#F3CF65] border border-[#E5B842]/30">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-serif font-bold text-base text-white">
                      STBA General Assistant
                    </h3>
                    <span className="text-[10.5px] font-mono text-[#F3CF65] font-semibold">
                      Dashboard Guide & Adaptive Resource Assistant
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => setShowGeneralAssistantModal(false)}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-[#0d3060] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Context Banner */}
              <div className="p-3.5 bg-[#06162c] rounded-2xl border border-[#0d3060] text-xs text-stone-300 leading-relaxed font-sans">
                <p>
                  Welcome! As your <strong>Dashboard General Assistant</strong>, I can help you find resources, answer broad theological questions, or guide you directly to the ideal study mode for your current devotional goals.
                </p>
              </div>

              {/* Interactive Query Input */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAskGeneralAssistant();
                }}
                className="space-y-2"
              >
                <div className="relative">
                  <input
                    type="text"
                    value={generalAssistantInput}
                    onChange={(e) => setGeneralAssistantInput(e.target.value)}
                    placeholder="Ask any general question or request guidance..."
                    className="w-full py-3.5 pl-4 pr-12 bg-[#06162c] border border-[#0d3060] focus:border-[#F3CF65] rounded-2xl text-xs sm:text-sm text-white placeholder-stone-400 focus:outline-none shadow-inner transition-all"
                  />
                  <button
                    type="submit"
                    disabled={!generalAssistantInput.trim() || isGeneralAssistantLoading}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-xl gold-metallic-btn text-[#06162c] font-bold cursor-pointer disabled:opacity-40 active:scale-95"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>

              {/* Assistant Response if available */}
              {isGeneralAssistantLoading && (
                <div className="py-8 flex flex-col items-center justify-center space-y-2 bg-[#06162c]/60 rounded-2xl border border-[#0d3060]">
                  <div className="w-6 h-6 rounded-full border-2 border-[#F3CF65] border-t-transparent animate-spin" />
                  <span className="text-xs font-mono text-[#F3CF65]">
                    Consulting study resources...
                  </span>
                </div>
              )}

              {generalAssistantResponse && !isGeneralAssistantLoading && (
                <div className="p-4 rounded-2xl bg-[#06162c]/90 border border-[#DFC57B]/40 text-xs sm:text-sm text-stone-200 font-sans space-y-2 whitespace-pre-line leading-relaxed">
                  {generalAssistantResponse}
                </div>
              )}

              {/* Mode Bridges: 7 Quick Mode Portals */}
              <div className="space-y-2 pt-2">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#F3CF65] font-bold block">
                  Where would you like to study?
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/stba");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <BookOpenText className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Bible Study Mode
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Deep verse-by-verse exegesis with the Parallel Reader
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/doctrine");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <Compass className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Doctrine Navigator
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Explore the 28 Fundamental Beliefs & scripture links
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/tracks");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <Layers className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Study Tracks
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Structured discipleship pathways & guided curricula
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/recall");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <Brain className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Active Recall Mode
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Spaced repetition scripture memorization mastery
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/teach");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <GraduationCap className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Teach It Studio
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Prepare sermons, lessons, and child outlines
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowGeneralAssistantModal(false);
                      navigate("/sabbath-school");
                    }}
                    className="p-3 rounded-xl bg-[#06162c]/80 hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/50 text-left transition-all cursor-pointer group flex items-start gap-2.5"
                  >
                    <CalendarDays className="w-4 h-4 text-[#F3CF65] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-bold text-white block group-hover:text-[#F3CF65]">
                        Sabbath School
                      </span>
                      <span className="text-[10px] text-stone-400 block leading-tight">
                        Weekly quarterly lessons & memory golden verses
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="flex justify-between items-center pt-2 border-t border-[#0d3060]">
                <span className="text-[10px] font-mono text-stone-400">
                  STBA AI Study Ecosystem • 2 Tim 2:15
                </span>
                <button
                  onClick={() => setShowGeneralAssistantModal(false)}
                  className="px-4 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* C. FAQs MODAL */}
      <AnimatePresence>
        {showFaqModal && (
          <div
            id="faq-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06162c]/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl glass-card border border-[#0d3060] rounded-3xl p-6 shadow-2xl space-y-4 text-left max-h-[85vh] overflow-y-auto sheen-overlay"
            >
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-5 h-5 text-[#F3CF65]" />
                  <h3 className="font-serif font-bold text-base text-white">
                    Frequently Asked Questions
                  </h3>
                </div>
                <button
                  onClick={() => setShowFaqModal(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs sm:text-sm font-sans">
                {[
                  {
                    q: "What is the mission of STBA?",
                    a: "Study To Be Approved (STBA) is an SDA-aligned cognitive scripture mastery engine designed to help disciples retain God's Word, master foundational doctrines, and effectively teach others."
                  },
                  {
                    q: "How does the Spaced Repetition engine work?",
                    a: "Our active recall algorithm tracks your recall accuracy and schedules reviews at scientifically optimized intervals so scriptures move from short-term memory into permanent retention."
                  },
                  {
                    q: "What are the 7 study modes?",
                    a: "1. Bible Study Mode, 2. Study Tracks, 3. Doctrine Navigator, 4. Active Recall, 5. Teach It Studio, 6. Theological Notebook, and 7. Sabbath School Mastery."
                  },
                  {
                    q: "How do I set my daily scripture goal?",
                    a: "Click 'Target' on the Daily Recall Goal card on the dashboard to choose between 1 to 10 verses per day."
                  }
                ].map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-xl bg-[#06162c] border border-[#0d3060] space-y-1">
                    <h4 className="font-serif font-bold text-white text-xs sm:text-sm">
                      {item.q}
                    </h4>
                    <p className="text-stone-300 text-xs leading-relaxed">{item.a}</p>
                  </div>
                ))}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setShowFaqModal(false)}
                  className="px-4 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* D. ZOOM LIVE BIBLE STUDY MODAL */}
      <AnimatePresence>
        {showZoomModal && (
          <div
            id="zoom-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06162c]/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md glass-card border border-[#E5B842]/50 rounded-3xl p-6 shadow-2xl space-y-4 text-left sheen-overlay"
            >
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3">
                <div className="flex items-center gap-2">
                  <Video className="w-5 h-5 text-[#F3CF65]" />
                  <h3 className="font-serif font-bold text-base text-white">
                    Live Bible Study on Zoom
                  </h3>
                </div>
                <button
                  onClick={() => setShowZoomModal(false)}
                  className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 bg-[#06162c] rounded-2xl border border-[#0d3060] space-y-2">
                <div className="flex items-center gap-2 text-xs font-mono text-[#F3CF65] font-bold">
                  <Calendar className="w-4 h-4" />
                  <span>Every Wednesday & Sabbath @ 7:00 PM EST</span>
                </div>
                <p className="text-xs text-stone-300 font-sans leading-relaxed">
                  Join Elder Steven and global Berean scholars for deep theological exegesis,
                  line-upon-line study, and Q&A fellowship.
                </p>
                <div className="p-2.5 bg-[#0d3060]/50 rounded-xl border border-[#0d3060] text-[11px] font-mono text-stone-300 space-y-0.5">
                  <div>Meeting ID: 234 538 0933</div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setShowZoomModal(false)}
                  className="px-4 py-2 rounded-xl bg-[#06162c] text-stone-300 text-xs font-mono font-bold cursor-pointer hover:bg-[#0d3060] border border-[#0d3060]"
                >
                  Dismiss
                </button>
                <a
                  href="https://us06web.zoom.us/j/2345380933?pwd=NXl2U3FueGljd2NJTTRNRE1UMlpCQT09"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <span>Launch Zoom</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* E. SUBMIT TICKET / SUPPORT MODAL */}
      <AnimatePresence>
        {showTicketModal && (
          <div
            id="ticket-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06162c]/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg glass-card border border-[#E5B842]/50 rounded-3xl p-6 shadow-2xl space-y-4 text-left sheen-overlay"
            >
              <div className="flex items-center justify-between border-b border-[#0d3060] pb-3">
                <div className="flex items-center gap-2">
                  <Headphones className="w-5 h-5 text-[#F3CF65]" />
                  <h3 className="font-serif font-bold text-base text-white">
                    STBA Help & Support Ticket
                  </h3>
                </div>
                <button
                  onClick={() => {
                    setShowTicketModal(false);
                    setTicketSent(false);
                  }}
                  className="p-1 rounded-lg text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {ticketSent ? (
                <div className="py-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center border border-emerald-500/30">
                    <Check className="w-6 h-6" />
                  </div>
                  <h4 className="font-serif font-bold text-lg text-white">
                    Ticket Submitted Successfully
                  </h4>
                  <p className="text-xs text-stone-300 max-w-sm mx-auto font-sans">
                    Thank you! Our pastoral and technical study support team has received your
                    request and will respond shortly.
                  </p>
                  <button
                    onClick={() => {
                      setShowTicketModal(false);
                      setTicketSent(false);
                    }}
                    className="px-5 py-2 rounded-xl gold-metallic-btn font-mono font-bold text-xs uppercase cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!ticketSubject.trim() || !ticketMessage.trim()) return;
                    setTicketSent(true);
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="text-[11px] font-mono uppercase tracking-wider text-stone-300 font-bold block mb-1">
                      Subject / Doctrinal Inquiry
                    </label>
                    <input
                      type="text"
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      placeholder="e.g. Question on Sanctuary timeline or Recall sync"
                      required
                      className="w-full p-3 bg-[#06162c] border border-[#0d3060] focus:border-[#F3CF65] rounded-xl text-xs text-white placeholder-stone-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-mono uppercase tracking-wider text-stone-300 font-bold block mb-1">
                      Message Details
                    </label>
                    <textarea
                      rows={4}
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      placeholder="Describe your inquiry or question in detail..."
                      required
                      className="w-full p-3 bg-[#06162c] border border-[#0d3060] focus:border-[#F3CF65] rounded-xl text-xs text-white placeholder-stone-400 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-[#0d3060]">
                    <button
                      type="button"
                      onClick={() => setShowTicketModal(false)}
                      className="px-4 py-2 rounded-xl bg-[#06162c] text-stone-300 text-xs font-mono font-bold cursor-pointer hover:bg-[#0d3060] border border-[#0d3060]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer"
                    >
                      Submit Ticket →
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* F. NOTE VIEWER MODAL */}
      <AnimatePresence>
        {showNoteModal && (
          <div
            id="note-viewer-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#06162c]/80 backdrop-blur-md"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`w-full transition-all duration-300 glass-card border border-[#E5B842]/50 rounded-3xl px-5 pt-5 pb-7 sm:px-6 sm:pt-6 sm:pb-8 shadow-2xl space-y-4 text-left max-h-[90vh] overflow-y-auto sheen-overlay ${
                showFullNoteContent ? "max-w-2xl lg:max-w-3xl" : "max-w-lg"
              }`}
            >
              {(() => {
                const note =
                  allNotebookEntries.find((n) => n.id === showNoteModal) ||
                  (() => {
                    const fallbackStored = loadNotes().find((n) => n.id === showNoteModal);
                    return fallbackStored ? mapStudyNoteToEntry(fallbackStored) : null;
                  })();

                if (!note) return null;

                const hasExtendedContent =
                  Boolean(note.content && note.content.trim().length > (note.summary || "").length + 30);

                return (
                  <>
                    {/* Header */}
                    <div className="flex items-start justify-between border-b border-[#0d3060] pb-3.5 gap-3">
                      <div className="flex items-start gap-3 min-w-0 pr-2">
                        <div className="p-2 rounded-xl bg-[#E5B842]/20 text-[#F3CF65] border border-[#E5B842]/30 shrink-0 mt-0.5">
                          <FileText className="w-5 h-5 text-[#F3CF65]" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-serif font-bold text-base sm:text-lg text-white whitespace-normal break-words leading-snug">
                            {note.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="text-[11px] font-mono text-stone-300">
                              Saved: {note.date} • Theological Archive
                            </span>
                            {note.category && (
                              <span className="text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#E5B842]/15 text-[#F3CF65] border border-[#E5B842]/30">
                                {note.category}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        onClick={() => {
                          setShowNoteModal(null);
                          setShowFullNoteContent(false);
                        }}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/5 cursor-pointer shrink-0 transition-colors"
                        title="Close popup"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Body */}
                    <div className="space-y-4 pt-1">
                      {/* Summary / Full Note Section */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono text-[#F3CF65] font-bold uppercase tracking-wider flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[#F3CF65]" />
                            {showFullNoteContent ? "Full Study Note" : "Note Summary"}
                          </span>
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setNoteModalTextSize((prev) =>
                                  prev === "sm" ? "md" : prev === "md" ? "lg" : "sm"
                                )
                              }
                              title="Increase text size"
                              className="px-2 py-0.5 rounded-lg border border-[#0d3060] hover:border-[#E5B842]/60 bg-[#06162c] text-[11px] font-mono font-bold text-stone-200 hover:text-[#F3CF65] transition-colors cursor-pointer"
                            >
                              A+ {noteModalTextSize === "sm" ? "1x" : noteModalTextSize === "md" ? "1.2x" : "1.4x"}
                            </button>
                            {hasExtendedContent && (
                              <button
                                type="button"
                                onClick={() => setShowFullNoteContent(!showFullNoteContent)}
                                className="text-[11px] font-mono font-bold text-[#F3CF65] hover:underline cursor-pointer flex items-center gap-1"
                              >
                                {showFullNoteContent ? "Show Summary Only" : "View Full Note"}
                              </button>
                            )}
                          </div>
                        </div>

                        {showFullNoteContent ? (
                          <div
                            className={`p-4 sm:p-5 bg-[#06162c] rounded-2xl border border-[#0d3060] max-h-[46vh] overflow-y-auto notebook-card-scroll shadow-inner ${
                              noteModalTextSize === "lg"
                                ? "text-base sm:text-lg leading-relaxed"
                                : noteModalTextSize === "md"
                                ? "text-sm sm:text-base leading-relaxed"
                                : "text-xs sm:text-sm leading-relaxed"
                            }`}
                          >
                            <ExegesisRenderer
                              content={note.readContent || note.content}
                              onVerseClick={(v) => {
                                setShowNoteModal(null);
                                setShowFullNoteContent(false);
                                handleStartBibleStudyLesson(v, note.title);
                              }}
                            />
                          </div>
                        ) : (
                          <p
                            className={`text-stone-200 font-sans leading-relaxed p-4 bg-[#06162c] rounded-2xl border border-[#0d3060] whitespace-pre-line shadow-inner ${
                              noteModalTextSize === "lg"
                                ? "text-base sm:text-lg"
                                : noteModalTextSize === "md"
                                ? "text-sm sm:text-base"
                                : "text-xs sm:text-sm"
                            }`}
                          >
                            {note.summary || note.preview}
                          </p>
                        )}
                      </div>

                      {/* Associated Scriptures Section */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono text-[#F3CF65] font-bold uppercase tracking-wider block">
                            Associated Scriptures{note.verses && note.verses.length > 0 ? ` (${note.verses.length}):` : ":"}
                          </span>
                          {note.verses && note.verses.length > 0 && (
                            <span className="text-[9px] font-mono text-stone-400">
                              Click any verse to study
                            </span>
                          )}
                        </div>

                        {note.verses && note.verses.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {note.verses.map((v: string, i: number) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  setShowNoteModal(null);
                                  setShowFullNoteContent(false);
                                  handleStartBibleStudyLesson(v, note.title);
                                }}
                                title={`Click to study ${v} in Parallel Bible Reader`}
                                className="px-3 py-1.5 bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#F3CF65] text-xs font-serif font-bold text-stone-200 hover:text-white rounded-xl transition-all cursor-pointer flex items-center gap-1.5 group shadow-sm hover:scale-[1.02] active:scale-95"
                              >
                                <BookOpen className="w-3.5 h-3.5 text-[#F3CF65] group-hover:scale-110 transition-transform" />
                                <span>{v}</span>
                                <span className="text-[9px] font-mono font-normal text-stone-400 group-hover:text-[#F3CF65] transition-colors ml-0.5">
                                  Study →
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="p-3 bg-[#06162c]/60 rounded-xl border border-[#0d3060]/70 flex items-center justify-between text-xs text-stone-400">
                            <span className="italic">No specific scriptures tagged in this note.</span>
                            <button
                              type="button"
                              onClick={() => {
                                setShowNoteModal(null);
                                setShowFullNoteContent(false);
                                handleStartBibleStudyLesson(note.title, note.title);
                              }}
                              className="text-[11px] font-mono font-bold text-[#F3CF65] hover:underline flex items-center gap-1 shrink-0 ml-2 cursor-pointer"
                            >
                              <span>Explore Topic →</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Footer */}
                    <div className="flex justify-between items-center pt-4 pb-2 border-t border-[#0d3060]">
                      <button
                        onClick={() => {
                          setShowNoteModal(null);
                          setShowFullNoteContent(false);
                          navigate("/notebook", { state: { selectedNoteId: note.id } });
                        }}
                        className="text-xs font-mono font-bold text-[#F3CF65] hover:underline flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Open Full Notebook</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          setShowNoteModal(null);
                          setShowFullNoteContent(false);
                        }}
                        className="px-5 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer shadow-lg active:scale-95"
                      >
                        Close
                      </button>
                    </div>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* G. WEEKLY STUDY RECAP MODAL */}
      <AnimatePresence>
        {showRecapModal && weeklyRecap && (
          <div
            id="weekly-study-recap-modal"
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#06162c]/85 backdrop-blur-md overflow-hidden overscroll-none"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="w-full max-w-2xl lg:max-w-3xl glass-card border border-[#E5B842]/50 rounded-3xl p-5 sm:p-7 shadow-2xl space-y-5 text-left max-h-[90vh] overflow-y-auto overscroll-contain notebook-card-scroll font-lato font-['Lato',sans-serif]"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between border-b border-[#0d3060] pb-4 gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#E5B842] to-[#F3CF65] text-[#06162c] flex items-center justify-center shadow-lg shrink-0">
                    <Sparkles className="w-6 h-6 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-lato font-black text-lg sm:text-xl text-white tracking-tight truncate">
                        {weeklyRecap.title || "Weekly Scripture Mastery & Doctrinal Recap"}
                      </h3>
                      <span className="text-xs sm:text-sm font-lato font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#E5B842]/15 text-[#F3CF65] border border-[#E5B842]/30">
                        {weeklyRecap.period || "Current Week"}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-lato text-stone-300 mt-0.5">
                      Cognitive Discipleship Engine • Sola Scriptura • 2 Tim 2:15
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowRecapModal(false)}
                  className="p-1.5 rounded-xl text-stone-400 hover:text-white hover:bg-[#0d3060] transition-colors cursor-pointer shrink-0"
                  title="Close recap modal"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Stats Overview Grid: Studied Verses, Study Streaks, Time in Word, Consistency Score */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-2xl bg-[#06162c] border border-[#0d3060] text-center space-y-0.5">
                  <span className="text-[10px] font-mono text-stone-400 uppercase tracking-wider block">
                    Studied Verses
                  </span>
                  <div className="text-xl sm:text-2xl font-serif font-black text-[#F3CF65]">
                    {weeklyRecap.stats?.studiedVersesCount ?? weeklyRecap.stats?.masteredCount ?? Math.max(completedVerseIds.length, recentStudiesList.length)}
                  </div>
                  <span className="text-[9px] font-mono text-emerald-400 flex items-center justify-center gap-0.5">
                    <CheckCircle2 className="w-2.5 h-2.5" /> Scripture & Vault
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-[#06162c] border border-[#0d3060] text-center space-y-0.5">
                  <span className="text-[10px] font-mono text-stone-400 uppercase tracking-wider block">
                    Study Streaks
                  </span>
                  <div className="text-xl sm:text-2xl font-serif font-black text-[#DFC57B]">
                    {weeklyRecap.stats?.streakDays ?? 0} Days
                  </div>
                  <span className="text-[9px] font-mono text-[#F3CF65] flex items-center justify-center gap-0.5">
                    <Flame className="w-2.5 h-2.5" /> Active Momentum
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-[#06162c] border border-[#0d3060] text-center space-y-0.5">
                  <span className="text-[10px] font-mono text-stone-400 uppercase tracking-wider block">
                    Time in Word
                  </span>
                  <div className="text-xl sm:text-2xl font-serif font-black text-[#F3CF65]">
                    {weeklyRecap.stats?.totalMinutes ?? 0} Min
                  </div>
                  <span className="text-[9px] font-mono text-stone-400 flex items-center justify-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" /> Deep Exegesis
                  </span>
                </div>

                <div className="p-3 rounded-2xl bg-[#06162c] border border-[#0d3060] text-center space-y-0.5">
                  <span className="text-[10px] font-mono text-stone-400 uppercase tracking-wider block">
                    Consistency Score
                  </span>
                  <div className="text-xl sm:text-2xl font-serif font-black text-emerald-400">
                    {weeklyRecap.stats?.consistencyScore ?? weeklyRecap.stats?.overallMastery ?? 0}%
                  </div>
                  <span className="text-[9px] font-mono text-emerald-400 flex items-center justify-center gap-0.5">
                    <Award className="w-2.5 h-2.5" /> Weekly Fidelity
                  </span>
                </div>
              </div>

              {/* 7-Day Daily Activity Strip */}
              {(() => {
                const stripDays =
                  Array.isArray(weeklyRecap.dailyActivityStrip) && weeklyRecap.dailyActivityStrip.length === 7
                    ? weeklyRecap.dailyActivityStrip
                    : getCurrentWeekHeatmap().days;
                const activeCount = stripDays.filter((d: any) => d?.active || Number(d?.studyMinutes) > 0).length;
                return (
                  <div
                    id="weekly-recap-7day-activity-strip"
                    className="p-3.5 sm:p-4 rounded-2xl bg-[#06162c]/95 border border-[#0d3060] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#F3CF65] font-bold flex items-center gap-1.5">
                        <CalendarDays className="w-3.5 h-3.5 text-[#F3CF65]" />
                        7-Day Daily Activity Strip (Sun – Sabbath)
                      </span>
                      <span className="text-[10px] font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                        {activeCount} / 7 Days Active
                      </span>
                    </div>

                    <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                      {stripDays.map((day: any, dIdx: number) => {
                        const isActive = Boolean(day?.active || Number(day?.studyMinutes) > 0);
                        const mins = Number(day?.studyMinutes) || 0;
                        return (
                          <div
                            key={day?.dateStr || dIdx}
                            className={`p-2 rounded-xl border text-center flex flex-col items-center justify-between transition-all ${
                              isActive
                                ? "bg-gradient-to-b from-emerald-500/20 to-[#092242] border-emerald-400/50 text-white shadow-sm"
                                : day?.isToday
                                  ? "bg-[#091f3d] border-[#E5B842]/60 text-stone-200"
                                  : "bg-[#041022] border-[#0d3060]/80 text-stone-400"
                            }`}
                          >
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#DFC57B]">
                              {day?.dayAbbr || ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"][dIdx]}
                            </span>
                            <div
                              className={`my-1 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                isActive
                                  ? "bg-emerald-500/25 text-emerald-300 border border-emerald-400/50"
                                  : "bg-[#06162c] text-stone-500 border border-[#0d3060]"
                              }`}
                            >
                              {isActive ? <Check className="w-3.5 h-3.5" /> : "–"}
                            </div>
                            <span className="text-[9px] font-mono text-stone-300">
                              {mins > 0 ? `${mins}m` : day?.formattedDate || "0m"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Personalized Executive Summary Banner */}
              <div className="p-4 rounded-2xl bg-[#06162c]/90 border border-[#0d3060] space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#DFC57B] font-bold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#F3CF65]" />
                  Executive Summary
                </span>
                <p className="text-xs sm:text-sm text-stone-200 font-sans leading-relaxed">
                  {weeklyRecap.overview}
                </p>
              </div>

              {/* SECTION 1: MASTERED CONCEPTS */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#0d3060]/70 pb-1.5">
                  <span className="text-xs font-mono uppercase tracking-widest text-[#F3CF65] font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    1. Mastered Concepts ({weeklyRecap.masteredConcepts?.length || 0})
                  </span>
                  <span className="text-[10px] font-mono text-stone-400">
                    Retained in Memory Vault & Study Sessions
                  </span>
                </div>

                <div className="space-y-2.5">
                  {weeklyRecap.masteredConcepts?.map((item: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3.5 sm:p-4 rounded-2xl bg-[#06162c] border border-[#0d3060] hover:border-[#E5B842]/40 transition-all space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h4 className="font-serif font-bold text-sm sm:text-base text-white">
                            {item.concept}
                          </h4>
                        </div>
                        <span className="text-[9px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                          {item.masteryTier || "Mastered"}
                        </span>
                      </div>

                      <p className="text-xs text-stone-300 font-sans leading-relaxed pl-7">
                        {item.summary}
                      </p>

                      {item.keyScriptures && item.keyScriptures.length > 0 && (
                        <div className="flex items-center gap-1.5 flex-wrap pl-7 pt-1">
                          <span className="text-[10px] font-mono text-stone-400">
                            Anchor Texts:
                          </span>
                          {item.keyScriptures.map((scrip: string, sIdx: number) => (
                            <button
                              key={sIdx}
                              type="button"
                              onClick={() => {
                                setShowRecapModal(false);
                                handleStartBibleStudyLesson(scrip, item.concept);
                              }}
                              className="text-[10px] font-serif font-bold px-2 py-0.5 rounded-lg bg-[#0d3060]/70 hover:bg-[#E5B842] text-[#F3CF65] hover:text-[#06162c] border border-[#1b3a6b] hover:border-[#E5B842] transition-colors cursor-pointer flex items-center gap-1"
                              title={`Study ${scrip} in Parallel Bible Reader`}
                            >
                              <BookOpenText className="w-2.5 h-2.5 shrink-0" />
                              <span>{scrip}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION 2: SPACED REPETITION REVIEW ITEMS */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#0d3060]/70 pb-1.5">
                  <span className="text-xs font-mono uppercase tracking-widest text-[#DFC57B] font-bold flex items-center gap-2">
                    <RotateCcw className="w-4 h-4 text-[#F3CF65]" />
                    2. Spaced Repetition Review Items ({weeklyRecap.suggestedReviewAreas?.length || 0})
                  </span>
                  <span className="text-[10px] font-mono text-stone-400">
                    Reinforce Before Memory Decay
                  </span>
                </div>

                <div className="space-y-2.5">
                  {weeklyRecap.suggestedReviewAreas?.map((area: any, idx: number) => (
                    <div
                      key={idx}
                      className="p-3.5 sm:p-4 rounded-2xl bg-[#06162c] border border-[#0d3060] hover:border-[#E5B842]/40 transition-all space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-[#E5B842]/20 text-[#F3CF65] font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <h4 className="font-serif font-bold text-sm sm:text-base text-white">
                            {area.topic}
                          </h4>
                        </div>
                        {area.scriptureAnchor && (
                          <span className="text-[10px] font-mono text-[#F3CF65] px-2 py-0.5 rounded-full bg-[#0d3060] border border-[#1b3a6b]">
                            {area.scriptureAnchor}
                          </span>
                        )}
                      </div>

                      <div className="pl-7 space-y-1.5 text-xs">
                        <div className="text-stone-300 font-sans leading-relaxed">
                          <strong className="text-[#DFC57B] font-mono text-[11px] block sm:inline mr-1">
                            Why Review:
                          </strong>
                          {area.reasonForReview}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                          <span className="text-stone-400 italic">
                            Action: {area.suggestedAction}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setShowRecapModal(false);
                              navigate(area.targetMode || "/recall");
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[#0d3060] hover:bg-[#E5B842] text-[#F3CF65] hover:text-[#06162c] border border-[#E5B842]/40 font-mono text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                          >
                            <span>Launch {area.modeName || "Study Mode"}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* SECTION 3: ELDER STEPHEN'S AI COUNSEL WITH RELEVANT SCRIPTURE & STUDY TRACK DEEP LINK */}
              <div
                id="elder-stephen-ai-counsel-box"
                className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#06162c] via-[#091f3d] to-[#06162c] border border-[#E5B842]/45 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-full overflow-hidden border border-[#E5B842]/70 shrink-0">
                      <img
                        src={ELDER_STEVEN_PORTRAIT_URL}
                        alt="Elder Stephen"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <h5 className="font-serif font-bold text-sm text-white">
                        Elder Stephen's AI Counsel
                      </h5>
                      <span className="text-[10px] font-mono text-[#F3CF65]">
                        {weeklyRecap.elderStephenCounsel?.scriptureRef || "2 Timothy 2:15 • Hebrews 8:1–2"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const trackRoute =
                        weeklyRecap.elderStephenCounsel?.studyTrackRoute || "/tracks/fundamental-beliefs/intro";
                      const trackTitle =
                        weeklyRecap.elderStephenCounsel?.studyTrackTitle ||
                        "28 Fundamental Beliefs & Sanctuary Study Track";
                      logRecentStudySession({
                        modeKey: "study-tracks",
                        reference: weeklyRecap.elderStephenCounsel?.scriptureRef?.split(";")[0]?.trim() || "2 Timothy 2:15",
                        topic: `${trackTitle} — Study Tracks`,
                        tag: "Study Tracks",
                        durationMinutes: 1,
                        targetRoute: trackRoute
                      });
                      setShowRecapModal(false);
                      navigate(trackRoute);
                    }}
                    className="px-3.5 py-1.5 rounded-xl gold-metallic-btn font-mono text-xs font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1.5 shadow-md active:scale-95"
                    title="Open recommended Study Track"
                  >
                    <Compass className="w-3.5 h-3.5 text-stone-950" />
                    <span>
                      Open {weeklyRecap.elderStephenCounsel?.studyTrackTitle || "Recommended Study Track"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-stone-950" />
                  </button>
                </div>

                {/* Relevant Scripture Highlight Pill */}
                <div className="p-2.5 rounded-xl bg-[#041022]/85 border border-[#0d3060] flex items-start justify-between gap-2">
                  <p className="text-xs text-[#F3CF65] font-serif italic leading-relaxed">
                    {weeklyRecap.elderStephenCounsel?.scriptureQuote ||
                      "“Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.” (2 Timothy 2:15)"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const primaryRef =
                        (weeklyRecap.elderStephenCounsel?.scriptureRef || "2 Timothy 2:15")
                          .split(";")[0]
                          .trim() || "2 Timothy 2:15";
                      setShowRecapModal(false);
                      handleStartBibleStudyLesson(primaryRef, "Elder Stephen's AI Counsel");
                    }}
                    className="text-[10px] font-mono font-bold px-2 py-1 rounded-lg bg-[#0d3060] hover:bg-[#E5B842] text-[#F3CF65] hover:text-[#06162c] border border-[#1b3a6b] transition-colors cursor-pointer shrink-0"
                  >
                    Open Verse
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-stone-200 font-serif italic leading-relaxed pl-3 border-l-2 border-[#E5B842]">
                  "{weeklyRecap.elderStephenCounsel?.counsel || weeklyRecap.pastoralEncouragement}"
                </p>

                {weeklyRecap.nextAction && (
                  <div className="pt-1 flex items-center gap-2 text-xs font-mono text-[#DFC57B]">
                    <ArrowRight className="w-3.5 h-3.5 text-[#F3CF65] shrink-0" />
                    <span>
                      Next Week Focus: <strong>{weeklyRecap.nextAction}</strong>
                    </span>
                  </div>
                )}
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#0d3060]">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveRecapToNotebook}
                    className="px-3.5 py-2 rounded-xl bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/60 text-stone-200 hover:text-white font-mono text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    title="Save recap as a note in your personal Notebook"
                  >
                    <Bookmark className="w-3.5 h-3.5 text-[#F3CF65]" />
                    <span>Save to Notebook</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyRecap}
                    className="px-3.5 py-2 rounded-xl bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] hover:border-[#E5B842]/60 text-stone-200 hover:text-white font-mono text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    title="Copy formatted recap text to clipboard"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#F3CF65]" />
                    <span>Copy Recap</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRecapModal(false);
                      handleGenerateWeeklyRecap();
                    }}
                    className="px-3 py-2 rounded-xl bg-[#06162c] hover:bg-[#0d3060] border border-[#0d3060] text-stone-300 font-mono text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5"
                    title="Regenerate recap with updated data"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Regenerate</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowRecapModal(false)}
                    className="px-5 py-2 rounded-xl gold-metallic-btn text-xs font-mono font-bold uppercase tracking-wider cursor-pointer shadow-md active:scale-95"
                  >
                    Done
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Notifications */}
      {recapSavedToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#06162c] border border-[#E5B842] text-[#F3CF65] px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 font-mono text-xs animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>Weekly Study Recap saved to Notebook!</span>
        </div>
      )}
      {recapCopiedToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#06162c] border border-[#E5B842] text-[#F3CF65] px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 font-mono text-xs animate-in fade-in slide-in-from-bottom-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>Recap summary copied to clipboard!</span>
        </div>
      )}
      <HelpCenterPanel
        isOpen={showHelpCenterPanel}
        onClose={() => setShowHelpCenterPanel(false)}
        initialView={helpCenterInitialView}
        onOpenFaqModal={() => setShowFaqModal(true)}
      />
    </div>
  );
};
export default Dashboard;
