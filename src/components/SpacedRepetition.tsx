/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Calendar,
  Clock,
  CheckCircle,
  AlertCircle,
  Play,
  RotateCcw,
  Sparkles,
  Bookmark,
  ChevronRight,
  ChevronDown,
  Layers,
  TrendingUp,
  Brain,
  ShieldAlert,
  ArrowRight,
  Info,
  SlidersHorizontal
} from "lucide-react";
import { Scripture } from "../types";
import { SCRIPTURE_DATABASE } from "../data/scriptureDb";
import {
  getRecallQueue,
  getUserRecallSettings,
  syncSequenceToRecallQueue,
  RecallQueueItem
} from "../utils/recallScheduler";
import { hydrateRecallStateFromCloud } from "../lib/recallCloudSync";
import {
  getRetentionEvents,
  getSunday6amResetTimestamp,
  recordActivity,
  recordRetentionInProgress,
  recordRetentionCompleted,
  RetentionInteractionEvent
} from "../utils/activityTracker";

const BOOK_ABBREVIATIONS: Record<string, string> = {
  genesis: "Gen", exodus: "Exod", leviticus: "Lev", numbers: "Num", deuteronomy: "Deut",
  joshua: "Josh", judges: "Judg", ruth: "Ruth", "1 samuel": "1 Sam", "2 samuel": "2 Sam",
  "1 kings": "1 Kgs", "2 kings": "2 Kgs", "1 chronicles": "1 Chr", "2 chronicles": "2 Chr",
  ezra: "Ezra", nehemiah: "Neh", esther: "Esth", job: "Job", psalm: "Ps", psalms: "Ps",
  proverbs: "Prov", ecclesiastes: "Eccl", "song of solomon": "Song", isaiah: "Isa",
  jeremiah: "Jer", lamentations: "Lam", ezekiel: "Ezek", daniel: "Dan", hosea: "Hos",
  joel: "Joel", amos: "Amos", obadiah: "Obad", jonah: "Jonah", micah: "Mic", nahum: "Nah",
  habakkuk: "Hab", zephaniah: "Zeph", haggai: "Hag", zechariah: "Zech", malachi: "Mal",
  matthew: "Matt", mark: "Mark", luke: "Luke", john: "John", acts: "Acts", romans: "Rom",
  "1 corinthians": "1 Cor", "2 corinthians": "2 Cor", galatians: "Gal", ephesians: "Eph",
  philippians: "Phil", colossians: "Col", "1 thessalonians": "1 Thess", "2 thessalonians": "2 Thess",
  "1 timothy": "1 Tim", "2 timothy": "2 Tim", titus: "Titus", philemon: "Phlm",
  hebrews: "Heb", james: "Jas", "1 peter": "1 Pet", "2 peter": "2 Pet",
  "1 john": "1 Jn", "2 john": "2 Jn", "3 john": "3 Jn", jude: "Jude", revelation: "Rev"
};

function abbreviateScriptureRef(reference: string): string {
  const clean = String(reference || "").trim();
  if (!clean) return "Scripture";
  const match = clean.match(/^((?:[1-3]\s+)?[A-Za-z]+(?:\s+of\s+[A-Za-z]+)?)\s*(.*)$/i);
  if (!match) return clean.slice(0, 14);
  const bookRaw = match[1].replace(/\s+/g, " ").trim().toLowerCase();
  const shortBook = BOOK_ABBREVIATIONS[bookRaw] || match[1].slice(0, 5);
  const rest = (match[2] || "").trim();
  return rest ? `${shortBook} ${rest}` : shortBook;
}

interface DueItem {
  scripture: Scripture;
  trackId: string;
  trackTitle: string;
  urgency: "now" | "soon" | "later";
  dueDateText: string;
  dayGroupKey: string;
  dayGroupLabel: string;
  daysLate: number; // Positive = overdue (exact fractional days), negative = upcoming
  effectiveDueAt: number; // Exact epoch ms for strict sequential sorting
  stage?: number;
  intervalDays?: number;
  proficiencyScore?: number;
}

interface SpacedRepetitionProps {
  onSelectReview?: (scripture: Scripture, queue?: Scripture[]) => void;
}

// Multi-track high yield scripture due data
const DEFAULT_DUE_ITEMS: DueItem[] = [
  {
    scripture: {
      id: "ta-3",
      reference: "Revelation 14:12",
      text: "Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.",
      keywords: ["patience", "saints", "commandments", "faith"]
    },
    trackId: "three-angels",
    trackTitle: "Three Angels' Messages",
    urgency: "now",
    dueDateText: "Due now (Overdue 2 days)",
    daysLate: 2
  },
  {
    scripture: {
      id: "fb-1",
      reference: "2 Timothy 3:16",
      text: "All scripture is given by inspiration of God, and is profitable for doctrine, for reproof, for correction, for instruction in righteousness.",
      keywords: ["inspiration", "profitable", "doctrine", "righteousness"]
    },
    trackId: "fundamental-beliefs",
    trackTitle: "28 Fundamental Beliefs",
    urgency: "now",
    dueDateText: "Due now (Overdue 4 hrs)",
    daysLate: 1
  },
  {
    scripture: {
      id: "sd-1",
      reference: "Daniel 8:14",
      text: "And he said unto me, Unto two thousand and three hundred days; then shall the sanctuary be cleansed.",
      keywords: ["sanctuary", "cleansed", "days"]
    },
    trackId: "sanctuary-doctrine",
    trackTitle: "Sanctuary Doctrine",
    urgency: "soon",
    dueDateText: "Due tomorrow",
    daysLate: -1
  },
  {
    scripture: {
      id: "fb-2",
      reference: "Romans 1:16",
      text: "For I am not ashamed of the gospel of Christ: for it is the power of God unto salvation to every one that believeth.",
      keywords: ["ashamed", "gospel", "power", "salvation"]
    },
    trackId: "fundamental-beliefs",
    trackTitle: "28 Fundamental Beliefs",
    urgency: "later",
    dueDateText: "Due in 3 days",
    daysLate: -3
  },
  {
    scripture: {
      id: "ss-1",
      reference: "Matthew 11:28",
      text: "Come unto me, all ye that labour and are heavy laden, and I will give you rest.",
      keywords: ["come", "labour", "heavy", "rest"]
    },
    trackId: "sabbath-school",
    trackTitle: "Sabbath School Quarterly",
    urgency: "later",
    dueDateText: "Due in 5 days",
    daysLate: -5
  }
];

export const SPACED_REP_STORAGE_KEY = "stba_spaced_repetition_reviews";

export interface SpacedReviewRecord {
  id: string;
  reference: string;
  lastReviewedAt: number;
  nextDueAt: number;
  score: number;
  intervalDays: number;
}

const normalizeRefKey = (ref?: string) =>
  String(ref || "").toLowerCase().replace(/\s+/g, "").trim();

export function getSpacedRepetitionReviews(): Record<string, SpacedReviewRecord> {
  try {
    const raw = localStorage.getItem(SPACED_REP_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function recordSpacedRepetitionReview(
  scriptureId?: string,
  reference?: string,
  score: number = 100
): SpacedReviewRecord {
  const reviews = getSpacedRepetitionReviews();
  const intervalDays = score >= 90 ? 7 : score >= 70 ? 3 : 1;
  const now = Date.now();
  const record: SpacedReviewRecord = {
    id: scriptureId || normalizeRefKey(reference) || `sr-${now}`,
    reference: reference || "",
    lastReviewedAt: now,
    nextDueAt: now + intervalDays * 24 * 60 * 60 * 1000,
    score,
    intervalDays
  };

  if (scriptureId) {
    reviews[scriptureId] = record;
  }
  const refKey = normalizeRefKey(reference);
  if (refKey) {
    reviews[`ref:${refKey}`] = record;
  }

  try {
    localStorage.setItem(SPACED_REP_STORAGE_KEY, JSON.stringify(reviews));
    recordActivity("activeRecall", {
      count: 1,
      minutes: 5,
      note: `Spaced review: ${reference || scriptureId || "Scripture"}`
    });
    if (reference) {
      recordRetentionCompleted(reference, "Spaced Repetition");
    }
    window.dispatchEvent(
      new CustomEvent("stba-spaced-rep-updated", { detail: record })
    );
  } catch {}

  return record;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const GYM_SEQUENCE_STORAGE_KEY = "stba_gym_verse_sequence_v1";

function loadUnifiedRecallQueue(): RecallQueueItem[] {
  // Ensure any Active Verse Sequence scriptures already saved in Verbatim Recall
  // are reflected in the unified Spaced Repetition queue
  try {
    const rawGym = localStorage.getItem(GYM_SEQUENCE_STORAGE_KEY);
    if (rawGym) {
      const parsedGym = JSON.parse(rawGym);
      if (Array.isArray(parsedGym) && parsedGym.length > 0) {
        syncSequenceToRecallQueue(
          parsedGym.map((s: Scripture) => ({
            id: s.id,
            reference: s.reference,
            text: s.text,
            keywords: s.keywords,
            trackTitle: "Active Verse Sequence"
          }))
        );
      }
    }
  } catch {}

  return getRecallQueue();
}

const buildDueItemsFromQueue = (
  queue: RecallQueueItem[],
  reviews: Record<string, SpacedReviewRecord>
): DueItem[] => {
  const now = Date.now();

  return queue.map((qItem) => {
    const byId = reviews[qItem.scriptureId] || reviews[qItem.id];
    const byRef = reviews[`ref:${normalizeRefKey(qItem.reference)}`];
    const matched = byId || byRef;

    const queueDueTs = new Date(qItem.dueAt).getTime();
    const effectiveDueAt =
      matched && Number.isFinite(matched.nextDueAt)
        ? Math.max(matched.nextDueAt, Number.isFinite(queueDueTs) ? queueDueTs : 0)
        : Number.isFinite(queueDueTs)
        ? queueDueTs
        : now;

    const msUntilDue = effectiveDueAt - now;
    const hoursUntilDue = msUntilDue / HOUR_MS;
    const daysUntilDue = Math.ceil(msUntilDue / DAY_MS);

    let urgency: "now" | "soon" | "later";
    let dueDateText: string;
    let dayGroupKey: string;
    let dayGroupLabel: string;
    const daysLate = -msUntilDue / DAY_MS;

    if (msUntilDue <= 0) {
      const overdueHours = Math.floor(Math.abs(msUntilDue) / HOUR_MS);
      const overdueDays = Math.floor(Math.abs(msUntilDue) / DAY_MS);
      urgency = "now";
      dayGroupKey = "urgent-now";
      dayGroupLabel = "Urgent · Due Now";
      if (overdueDays >= 1) {
        dueDateText = `Due now (Overdue ${overdueDays} ${overdueDays === 1 ? "day" : "days"})`;
      } else if (overdueHours >= 1) {
        dueDateText = `Due now (${overdueHours}h ago)`;
      } else {
        dueDateText = "Due now · Ready to recall";
      }
    } else if (hoursUntilDue <= 24) {
      urgency = "soon";
      const roundedHours = Math.max(1, Math.round(hoursUntilDue));
      dueDateText = roundedHours <= 2 ? `Due in ${roundedHours}h (Pop-up window)` : `Due in ${roundedHours} hrs`;
      dayGroupKey = "due-hours";
      dayGroupLabel = "Due Within Hours";
    } else if (daysUntilDue <= 4) {
      urgency = "soon";
      dueDateText = daysUntilDue === 1 ? "Due tomorrow" : `Due in ${daysUntilDue} days`;
      dayGroupKey = "due-1-4-days";
      dayGroupLabel = "Due in 1–4 Days";
    } else {
      urgency = "later";
      dueDateText = `Due in ${daysUntilDue} days`;
      dayGroupKey = "due-5-plus-days";
      dayGroupLabel = "Due in 5–10+ Days";
    }

    return {
      scripture: {
        id: qItem.scriptureId || qItem.id,
        reference: qItem.reference,
        text: qItem.text,
        keywords: qItem.keywords || []
      },
      trackId: qItem.id,
      trackTitle: qItem.trackTitle || "Scripture Memory",
      urgency,
      dueDateText,
      dayGroupKey,
      dayGroupLabel,
      daysLate,
      effectiveDueAt,
      stage: qItem.stage,
      intervalDays: qItem.intervalDays,
      proficiencyScore: qItem.proficiencyScore
    };
  });
};

export const SpacedRepetition: React.FC<SpacedRepetitionProps> = ({ onSelectReview }) => {
  const [reviewsMap, setReviewsMap] = useState<Record<string, SpacedReviewRecord>>(() =>
    getSpacedRepetitionReviews()
  );
  const [recallSettings, setRecallSettings] = useState(() => getUserRecallSettings());
  const [items, setItems] = useState<DueItem[]>(() =>
    buildDueItemsFromQueue(loadUnifiedRecallQueue(), getSpacedRepetitionReviews())
  );
  const [sortMethod, setSortMethod] = useState<"urgency" | "reference">("urgency");
  const [activeStackKey, setActiveStackKey] = useState<string | null>(null);
  const [showCompletedToast, setShowCompletedToast] = useState<string | null>(null);
  const [retentionEvents, setRetentionEvents] = useState<RetentionInteractionEvent[]>(() =>
    getRetentionEvents()
  );
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  const toggleStack = (groupKey: string) => {
    setActiveStackKey((prev) => (prev === groupKey ? null : groupKey));
  };

  useEffect(() => {
    const syncAll = (evt?: Event) => {
      const latestReviews = getSpacedRepetitionReviews();
      const latestQueue = loadUnifiedRecallQueue();
      setReviewsMap(latestReviews);
      setRecallSettings(getUserRecallSettings());
      setItems(buildDueItemsFromQueue(latestQueue, latestReviews));
      setRetentionEvents(getRetentionEvents());
      setClockTick(Date.now());

      const detail = (evt as CustomEvent<SpacedReviewRecord> | undefined)?.detail;
      if (detail?.reference && typeof detail?.intervalDays === "number") {
        setShowCompletedToast(
          `Reviewed ${detail.reference} — rescheduled for ${detail.intervalDays}d decay spacing.`
        );
        setTimeout(() => setShowCompletedToast(null), 4000);
      }
    };

    syncAll();
    hydrateRecallStateFromCloud().catch(() => {});
    const timer = window.setInterval(() => setClockTick(Date.now()), 60000);
    window.addEventListener("stba-spaced-rep-updated", syncAll);
    window.addEventListener("stba-recall-queue-updated", syncAll);
    window.addEventListener("stba-recall-completed", syncAll);
    window.addEventListener("stba-recall-settings-changed", syncAll);
    window.addEventListener("stba-retention-chart-updated", syncAll);
    window.addEventListener("stba-activity-recorded", syncAll);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("stba-spaced-rep-updated", syncAll);
      window.removeEventListener("stba-recall-queue-updated", syncAll);
      window.removeEventListener("stba-recall-completed", syncAll);
      window.removeEventListener("stba-recall-settings-changed", syncAll);
      window.removeEventListener("stba-retention-chart-updated", syncAll);
      window.removeEventListener("stba-activity-recorded", syncAll);
    };
  }, []);

  const reviewedTodayCount = React.useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const seen = new Set<string>();
    Object.values(reviewsMap).forEach((rec) => {
      if (rec.lastReviewedAt >= startOfDay.getTime()) {
        seen.add(normalizeRefKey(rec.reference) || rec.id);
      }
    });
    return seen.size;
  }, [reviewsMap]);

  const handleResetQueue = () => {
    try {
      localStorage.removeItem(SPACED_REP_STORAGE_KEY);
    } catch {}
    setReviewsMap({});
    setItems(buildDueItemsFromQueue(loadUnifiedRecallQueue(), {}));
  };

  const remainingUrgentCount = React.useMemo(
    () => items.filter((i) => i.urgency === "now").length,
    [items]
  );

  // Live 7-Day Retention Chart: resets blank every Sunday at 6:00 AM local time.
  // Nothing appears on the bar until the user explicitly clicks Complete on a review.
  // Partial completion shows gold ("In Progress"); completing all urgent due scriptures turns teal ("Target Met").
  // Historical data remains permanently logged in User Stats (stba_daily_activity_map_v2).
  const completionData = React.useMemo(() => {
    const now = new Date(clockTick);
    const todayIdx = now.getDay();
    const weekResetMs = getSunday6amResetTimestamp(now);
    const dailyTarget = Math.max(1, recallSettings.dailyVerseLimit || 1);
    const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const completedCounts = [0, 0, 0, 0, 0, 0, 0];
    const completedRefs: string[][] = [[], [], [], [], [], [], []];

    for (const ev of retentionEvents) {
      if (typeof ev?.timestamp !== "number" || ev.timestamp < weekResetMs) continue;
      if (ev.status !== "completed") continue;
      const evDate = new Date(ev.timestamp);
      const dayIdx = evDate.getDay(); // 0 = Sun ... 6 = Sat
      if (dayIdx < 0 || dayIdx > 6) continue;

      completedCounts[dayIdx] += 1;
      if (ev.reference && !completedRefs[dayIdx].includes(ev.reference)) {
        completedRefs[dayIdx].push(ev.reference);
      }
    }

    return dayLabels.map((day, idx) => {
      const isToday = idx === todayIdx;
      const completed = completedCounts[idx];
      const target = isToday
        ? Math.max(1, completed + remainingUrgentCount)
        : idx === 6
        ? 0
        : dailyTarget;

      return {
        day,
        isToday,
        completed,
        completedRefs: completedRefs[idx],
        target,
        targetMet: isToday
          ? completed > 0 && remainingUrgentCount === 0
          : completed > 0 && (idx === 6 || completed >= target)
      };
    });
  }, [retentionEvents, clockTick, recallSettings.dailyVerseLimit, remainingUrgentCount]);

  const maxWeeklyCount = React.useMemo(
    () => Math.max(recallSettings.dailyVerseLimit || 1, ...completionData.map((d) => Math.max(d.completed, d.target)), 1),
    [completionData, recallSettings.dailyVerseLimit]
  );

  // Sorting: strict chronological urgency (most overdue -> least overdue -> due now -> soonest upcoming)
  const sortedItems = [...items].sort((a, b) => {
    if (sortMethod === "urgency") {
      const timeDiff = a.effectiveDueAt - b.effectiveDueAt;
      if (Math.abs(timeDiff) > 500) {
        return timeDiff;
      }
      return a.scripture.reference.localeCompare(b.scripture.reference);
    } else {
      return a.scripture.reference.localeCompare(b.scripture.reference);
    }
  });

  // Group sequentially sorted items by day bucket so same-day items stack cleanly
  const groupedStacks = React.useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      urgency: "now" | "soon" | "later";
      items: DueItem[];
    }> = [];
    const byKey = new Map<string, (typeof groups)[number]>();

    for (const item of sortedItems) {
      let group = byKey.get(item.dayGroupKey);
      if (!group) {
        group = {
          key: item.dayGroupKey,
          label: item.dayGroupLabel,
          urgency: item.urgency,
          items: []
        };
        byKey.set(item.dayGroupKey, group);
        groups.push(group);
      }
      group.items.push(item);
    }

    return groups;
  }, [sortedItems]);

  // Launch a review for a single item -> activates Verbatim Recall tab (no chart credit until Complete is clicked)
  const handleReviewSingle = (item: DueItem) => {
    if (onSelectReview) {
      onSelectReview(item.scripture);
    }
  };

  // Launch full study of all "now" items -> activates Verbatim Recall tab in exact overdue-first sequence
  const handleStudyAllDue = () => {
    const dueNow = sortedItems.filter(i => i.urgency === "now");
    if (dueNow.length === 0) {
      alert("All caught up! No items currently due for urgent study.");
      return;
    }
    if (onSelectReview) {
      onSelectReview(dueNow[0].scripture, dueNow.map(d => d.scripture));
    }
  };

  return (
    <div className="w-full space-y-6 text-left max-w-5xl mx-auto py-1" id="spaced-rep-container">
      
      {/* SUCCESS OVERLAY TOAST */}
      <AnimatePresence>
        {showCompletedToast && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed top-24 left-1/2 -translate-x-1/2 z-50 bg-[#2A9D8F] text-white py-3 px-6 rounded-xl border border-[#20796E] flex items-center space-x-2.5 shadow-lg max-w-sm"
          >
            <CheckCircle className="w-5 h-5 shrink-0 text-white" />
            <span className="text-xs font-semibold">{showCompletedToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* UPPER STUDY OVERVIEW BANNER */}
      <div className="p-6 bg-white border border-[#E8E4DA] rounded-2xl shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[#C9973A]">
            <Brain className="w-5 h-5" />
            <span className="text-[10px] font-mono uppercase tracking-widest font-extrabold bg-[#C9973A]/10 px-2.5 py-0.5 rounded">
              Spaced Repetition System
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider font-bold bg-stone-100 text-stone-600 px-2.5 py-0.5 rounded">
              {recallSettings.decayIntervalDays}-Day Decay · {recallSettings.dailyVerseLimit}/Day Goal
            </span>
          </div>
          <h2 className="font-serif text-2xl font-bold text-[#1A1A1A]">
            Memory Pathway Consolidation
          </h2>
          <p
            className="text-[#4B4B4B] leading-relaxed max-w-2xl not-italic"
            style={{ fontFamily: "var(--font-lato)", fontSize: "14pt", lineHeight: 1.45 }}
          >
            Based on active recall decay curves, these scriptures are systematically scheduled before you reach the 'fluency illusion' boundary.
          </p>
        </div>

        {/* Study triggers */}
        <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
          <button
            onClick={handleStudyAllDue}
            disabled={items.filter(i => i.urgency === "now").length === 0}
            className="px-6 py-3 bg-[#1C2333] hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-xl uppercase tracking-wider transition-all flex items-center justify-center space-x-2 cursor-pointer"
          >
            <Play className="w-4 h-4 text-[#C9973A]" />
            <span>Study All Due ({items.filter(i => i.urgency === "now").length})</span>
          </button>
        </div>
      </div>

      {/* DASHBOARD MODULE GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: LIST OF DUE ITEMS */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex justify-between items-center px-1">
            <h3 className="font-serif text-lg font-bold text-[#1A1A1A]">
              Consolidation Queue ({items.length} Verses)
            </h3>
            
            {/* Sort toggle bar */}
            <div className="flex items-center space-x-2 text-xs">
              <SlidersHorizontal className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-stone-500 font-medium">Sort:</span>
              <button
                onClick={() => setSortMethod("urgency")}
                className={`px-2 py-1 rounded transition-colors ${
                  sortMethod === "urgency"
                    ? "bg-[#C9973A]/10 text-[#C9973A] font-bold"
                    : "text-stone-500 hover:text-stone-900"
                }`}
                id="spaced-sort-urgency"
              >
                Urgency
              </button>
              <button
                onClick={() => setSortMethod("reference")}
                className={`px-2 py-1 rounded transition-colors ${
                  sortMethod === "reference"
                    ? "bg-[#C9973A]/10 text-[#C9973A] font-bold"
                    : "text-stone-500 hover:text-stone-900"
                }`}
                id="spaced-sort-ref"
              >
                Reference
              </button>
            </div>
          </div>

          <div className="space-y-3" id="due-items-queue-list">
            {sortedItems.length === 0 ? (
              <div className="bg-white p-8 rounded-2xl border border-[#E8E4DA] text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-[#C9973A]/10 text-[#C9973A] flex items-center justify-center mx-auto">
                  <Brain className="w-6 h-6" />
                </div>
                <h4 className="font-serif text-lg font-bold text-[#1A1A1A]">
                  No Scriptures Scheduled Yet
                </h4>
                <p className="text-xs text-[#6B6B6B] max-w-sm mx-auto">
                  Select a scripture to memorize from the Bible Reader, Verbatim Recall, or the 30-Day Discipleship Plan and it will be automatically scheduled here using your {recallSettings.decayIntervalDays}-day decay spacing.
                </p>
              </div>
            ) : sortMethod === "reference" ? (
              sortedItems.map((item) => {
                const pillColors = {
                  now: "bg-red-500/10 text-red-600 border border-red-500/15",
                  soon: "bg-[#C9973A]/10 text-[#A67D2E] border border-[#C9973A]/15",
                  later: "bg-[#2A9D8F]/10 text-[#2A9D8F] border border-[#2A9D8F]/15"
                };

                return (
                  <div
                    key={item.scripture.id}
                    className="bg-white p-4 rounded-xl border border-[#E8E4DA] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:shadow-xs transition-shadow text-left"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="font-serif font-bold text-base text-[#1A1A1A]">
                          {item.scripture.reference}
                        </span>
                        <span className="text-[10px] font-mono uppercase bg-stone-100 text-stone-500 px-2 py-0.5 rounded-full font-bold">
                          {item.trackTitle}
                        </span>
                      </div>

                      <p className="font-bible text-xs text-[#6B6B6B] line-clamp-1 leading-normal">
                        "{item.scripture.text.split(" ").slice(0, 10).join(" ")}..."
                      </p>

                      <div className="flex items-center space-x-1.5 pt-0.5">
                        <Clock className="w-3.5 h-3.5 text-stone-400" />
                        <span className={`text-[11px] font-medium font-mono px-2 py-0.5 rounded ${pillColors[item.urgency]}`}>
                          {item.dueDateText}
                        </span>
                      </div>
                    </div>

                    <motion.button
                      onClick={() => handleReviewSingle(item)}
                      animate={
                        item.urgency === "now"
                          ? {
                              backgroundColor: ["#C9973A", "#C0392B", "#C9973A"],
                              boxShadow: [
                                "0 0 0 0 rgba(201, 151, 58, 0.45)",
                                "0 0 12px 2px rgba(192, 57, 43, 0.45)",
                                "0 0 0 0 rgba(201, 151, 58, 0.45)"
                              ]
                            }
                          : undefined
                      }
                      transition={
                        item.urgency === "now"
                          ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" }
                          : undefined
                      }
                      className={`px-4.5 py-2.5 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1 w-full sm:w-auto justify-center ${
                        item.urgency === "now"
                          ? "bg-[#C9973A] hover:bg-[#B0822F] text-white"
                          : "bg-stone-100 hover:bg-stone-200 text-stone-800"
                      }`}
                    >
                      <span>Review now</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </motion.button>
                  </div>
                );
              })
            ) : (
              groupedStacks.map((group) => {
                const pillColors = {
                  now: "bg-red-500/10 text-red-600 border border-red-500/15",
                  soon: "bg-[#C9973A]/10 text-[#A67D2E] border border-[#C9973A]/15",
                  later: "bg-[#2A9D8F]/10 text-[#2A9D8F] border border-[#2A9D8F]/15"
                };

                // Single verse in this day bucket -> render clean standalone card
                if (group.items.length === 1) {
                  const item = group.items[0];
                  return (
                    <div
                      key={item.scripture.id}
                      className="bg-white p-4 rounded-xl border border-[#E8E4DA] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:shadow-xs transition-shadow text-left"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-serif font-bold text-base text-[#1A1A1A]">
                            {item.scripture.reference}
                          </span>
                          <span className="text-[10px] font-mono uppercase bg-stone-100 text-stone-500 px-2 py-0.5 rounded-full font-bold">
                            {item.trackTitle}
                          </span>
                        </div>

                        <p className="font-bible text-xs text-[#6B6B6B] line-clamp-1 leading-normal">
                          "{item.scripture.text.split(" ").slice(0, 10).join(" ")}..."
                        </p>

                        <div className="flex items-center space-x-1.5 pt-0.5">
                          <Clock className="w-3.5 h-3.5 text-stone-400" />
                          <span className={`text-[11px] font-medium font-mono px-2 py-0.5 rounded ${pillColors[item.urgency]}`}>
                            {item.dueDateText}
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => handleReviewSingle(item)}
                        className={`px-4.5 py-2.5 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1 w-full sm:w-auto justify-center ${
                          item.urgency === "now"
                            ? "bg-[#C9973A] hover:bg-[#B0822F] text-white"
                            : "bg-stone-100 hover:bg-stone-200 text-stone-800"
                        }`}
                      >
                        <span>Review now</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                // Multiple verses aligned on the same day -> render interactive stacked card deck
                const isExpanded = activeStackKey === group.key;
                const previewRefs = group.items
                  .slice(0, 3)
                  .map((i) => i.scripture.reference)
                  .join(" · ");
                const remainingCount = Math.max(0, group.items.length - 3);

                return (
                  <div key={group.key} className={`relative ${!isExpanded ? "pb-3" : ""}`}>
                    {/* Clearly visible layered peeking card edges when collapsed */}
                    {!isExpanded && (
                      <>
                        <div className="pointer-events-none absolute inset-x-4 bottom-0 h-5 rounded-b-xl bg-[#EAE4D7] border border-[#D4CCB9] shadow-2xs z-0" />
                        <div className="pointer-events-none absolute inset-x-2 bottom-1.5 h-5 rounded-b-xl bg-[#F5F1E8] border border-[#DDD6C5] shadow-2xs z-0" />
                      </>
                    )}

                    <div
                      className={`relative z-10 bg-white rounded-xl border transition-all ${
                        isExpanded
                          ? "border-[#C9973A]/55 shadow-md"
                          : "border-[#DDD6C5] hover:border-[#C9973A]/55 shadow-xs hover:shadow-sm"
                      }`}
                    >
                      {/* Clickable Stack Header */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => toggleStack(group.key)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            toggleStack(group.key);
                          }
                        }}
                        className="w-full p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 cursor-pointer select-none text-left"
                      >
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold font-mono px-2.5 py-0.5 rounded ${pillColors[group.urgency]}`}>
                              <Clock className="w-3 h-3" />
                              <span>{group.label}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase bg-[#1C2333] text-[#DFC57B] px-2.5 py-0.5 rounded-full font-bold">
                              <Layers className="w-3 h-3" />
                              <span>{group.items.length} Verses Stacked</span>
                            </span>
                          </div>

                          <p className="font-serif font-semibold text-sm text-[#1A1A1A] truncate">
                            {previewRefs}
                            {remainingCount > 0 ? ` + ${remainingCount} more` : ""}
                          </p>
                          <p className="text-[11px] text-[#6B6B6B]">
                            {isExpanded
                              ? "Click to collapse this day's stack"
                              : "Click to open and review each stacked scripture"}
                          </p>
                        </div>

                        <div className="flex items-center gap-2.5 self-end sm:self-center shrink-0">
                          {group.urgency === "now" && (
                            <motion.button
                              type="button"
                              animate={{
                                backgroundColor: ["#C9973A", "#C0392B", "#C9973A"],
                                boxShadow: [
                                  "0 0 0 0 rgba(201, 151, 58, 0.45)",
                                  "0 0 12px 2px rgba(192, 57, 43, 0.45)",
                                  "0 0 0 0 rgba(201, 151, 58, 0.45)"
                                ]
                              }}
                              transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onSelectReview) {
                                  onSelectReview(
                                    group.items[0].scripture,
                                    group.items.map((g) => g.scripture)
                                  );
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-[#C9973A] hover:bg-[#B0822F] text-white text-[11px] uppercase tracking-wider font-bold transition-all shadow-xs cursor-pointer inline-flex items-center gap-1"
                            >
                              <Play className="w-3 h-3" />
                              <span>Study Stack ({group.items.length})</span>
                            </motion.button>
                          )}
                          <div className="w-8 h-8 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 flex items-center justify-center transition-colors">
                            <ChevronDown
                              className={`w-4 h-4 transition-transform duration-200 ${
                                isExpanded ? "rotate-180 text-[#C9973A]" : ""
                              }`}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Fan-out Expanded Stack Items */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: "easeOut" }}
                            className="overflow-hidden border-t border-[#E8E4DA] bg-[#FAF8F4]/70 rounded-b-xl"
                          >
                            <div className="p-3 space-y-2.5">
                              {group.items.map((item) => (
                                <div
                                  key={item.scripture.id}
                                  className="bg-white p-3.5 rounded-xl border border-[#E8E4DA] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 hover:shadow-xs transition-shadow text-left"
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-serif font-bold text-sm text-[#1A1A1A]">
                                        {item.scripture.reference}
                                      </span>
                                      <span className="text-[10px] font-mono uppercase bg-stone-100 text-stone-500 px-2 py-0.5 rounded-full font-bold">
                                        {item.trackTitle}
                                      </span>
                                    </div>

                                    <p className="font-bible text-xs text-[#6B6B6B] line-clamp-1 leading-normal">
                                      "{item.scripture.text.split(" ").slice(0, 10).join(" ")}..."
                                    </p>

                                    <div className="flex items-center space-x-1.5 pt-0.5">
                                      <Clock className="w-3 h-3 text-stone-400" />
                                      <span className={`text-[10.5px] font-medium font-mono px-2 py-0.5 rounded ${pillColors[item.urgency]}`}>
                                        {item.dueDateText}
                                      </span>
                                    </div>
                                  </div>

                                  <motion.button
                                    onClick={() => handleReviewSingle(item)}
                                    animate={
                                      item.urgency === "now"
                                        ? {
                                            backgroundColor: ["#C9973A", "#C0392B", "#C9973A"],
                                            boxShadow: [
                                              "0 0 0 0 rgba(201, 151, 58, 0.45)",
                                              "0 0 12px 2px rgba(192, 57, 43, 0.45)",
                                              "0 0 0 0 rgba(201, 151, 58, 0.45)"
                                            ]
                                          }
                                        : undefined
                                    }
                                    transition={
                                      item.urgency === "now"
                                        ? { duration: 2.4, repeat: Infinity, ease: "easeInOut" }
                                        : undefined
                                    }
                                    className={`px-4 py-2 rounded-xl text-xs uppercase tracking-wider font-bold transition-all shadow-xs cursor-pointer inline-flex items-center space-x-1 w-full sm:w-auto justify-center ${
                                      item.urgency === "now"
                                        ? "bg-[#C9973A] hover:bg-[#B0822F] text-white"
                                        : "bg-stone-100 hover:bg-stone-200 text-stone-800"
                                    }`}
                                  >
                                    <span>Review now</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </motion.button>
                                </div>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: REASSURING ANALYTICS AND HISTORIC GRID */}
        <div className="space-y-6">
          
          {/* VISUAL RECALL PROGRESS BAR CHART */}
          <div id="recall-retention-chart-card" className="bg-[#1C2333] text-white p-5 rounded-2xl border border-stone-800 shadow-sm flex flex-col justify-between min-h-[300px]">
            <header className="text-left">
              <span className="text-[9px] font-mono uppercase text-[#C9973A] font-bold tracking-widest block">
                Activity Logs
              </span>
              <h3 className="font-serif text-base font-bold text-white mt-0.5">
                7-Day Retention Chart
              </h3>
              <p className="text-[11px] text-stone-400 leading-normal mt-0.5">
                Weekly memory interactions · Resets every Sunday at 6:00 AM (all history saved to User Stats).
              </p>
            </header>

            {/* Custom Bar Chart representing live weekly memory interactions (logged strictly on Complete) */}
            <div className="flex items-end justify-between gap-2 h-36 pt-6 px-1" id="custom-bar-chart">
              {completionData.map((d) => {
                const isTargetMet = d.targetMet;
                const isSabbath = d.day === "Sat";
                const heightPercentage = isTargetMet
                  ? 100
                  : d.completed > 0
                  ? Math.min(88, Math.max(24, Math.round((d.completed / Math.max(1, d.target)) * 100)))
                  : 4;

                const latestDoneShort =
                  d.completedRefs.length > 0
                    ? abbreviateScriptureRef(d.completedRefs[d.completedRefs.length - 1])
                    : "";

                let tooltipLabel: string;
                if (isTargetMet) {
                  tooltipLabel = `Target Met (${d.completed}/${Math.max(1, d.target)})`;
                } else if (d.completed > 0) {
                  tooltipLabel = latestDoneShort
                    ? `${latestDoneShort} · In Progress (${d.completed}/${Math.max(1, d.target)})`
                    : `In Progress (${d.completed}/${Math.max(1, d.target)})`;
                } else if (isSabbath) {
                  tooltipLabel = "Sabbath Rest 🕊️";
                } else {
                  tooltipLabel = "0 Reviews";
                }

                return (
                  <div key={d.day} className="flex-1 flex flex-col items-center group relative h-full">
                    {/* Compact Tooltip on hover */}
                    <div className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-stone-900 border border-[#C9973A]/35 text-[10px] text-[#F3CF65] px-2 py-0.5 rounded font-mono font-bold whitespace-nowrap z-20 shadow-md">
                      {tooltipLabel}
                    </div>

                    {/* Cylinder representation */}
                    <div className="w-full bg-stone-800/40 rounded-t-md h-full flex flex-col justify-end">
                      <motion.div
                        initial={{ height: 0 }}
                        animate={{ height: `${heightPercentage}%` }}
                        transition={{ duration: 0.6, ease: "easeOut" }}
                        className={`w-full rounded-t-md transition-all ${
                          d.completed === 0
                            ? "bg-stone-700/40 hover:bg-stone-600/50"
                            : isTargetMet
                            ? "bg-[#2A9D8F] hover:bg-[#20796E]"
                            : "bg-[#C9973A] hover:bg-[#B0822F]"
                        }`}
                      />
                    </div>

                    <span className="text-[10px] font-mono text-stone-400 mt-2 font-bold uppercase">
                      {d.day}
                    </span>
                  </div>
                );
              })}
            </div>

            <footer className="pt-3 border-t border-stone-800 mt-3 flex items-center justify-between text-xs text-stone-400">
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 bg-[#2A9D8F] rounded-full inline-block" />
                <span>Target met</span>
              </span>
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 bg-[#C9973A] rounded-full inline-block" />
                <span>In progress</span>
              </span>
            </footer>
          </div>

          {/* RETENTION DECAY CHART CARD CITATION */}
          <div className="bg-white p-5 rounded-2xl border border-[#E8E4DA] text-left space-y-3 shadow-xs">
            <div className="flex items-center space-x-2 text-[#C9973A]">
              <TrendingUp className="w-4.5 h-4.5" />
              <h4 className="font-serif text-sm font-bold text-stone-900">
                Spaced Interval Science
              </h4>
            </div>
            
            <p className="text-[11px] text-[#6B6B6B] leading-relaxed">
              In cognitive psychology, the <strong>Ebbinghaus Forgetting Curve</strong> demonstrates that memory retention decays exponentially within 48 hours without active rehearsal.
            </p>
            
            <p className="text-[11px] text-[#6B6B6B] leading-relaxed">
              Our algorithm resets your intervals using an expansion scale: <strong>1 day, 3 days, 7 days, 15 days, 30 days</strong>. Every successful verbatim check cements the truth for longer periods.
            </p>

            <div className="p-2.5 bg-[#FAF7F0] border-l-3 border-[#C9973A] rounded-r text-[10.5px] leading-relaxed text-stone-700">
              "The sword of the Spirit, the word of God, must be kept polished by active retention... that the heart might carry its immediate power." — SDA Historical Epistles
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};

export default SpacedRepetition;
