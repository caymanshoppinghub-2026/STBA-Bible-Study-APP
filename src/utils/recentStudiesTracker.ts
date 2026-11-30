/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppModuleId, recordActivity } from "./activityTracker";

export type StudyModeKey =
  | "bible-study"
  | "study-tracks"
  | "doctrine-navigator"
  | "active-recall"
  | "teach-it"
  | "notebook"
  | "sabbath-school"
  | "ask-stba-ai";

export interface RecentStudySessionEntry {
  id: string;
  reference: string;          // Primary scripture or query headline (e.g., "Daniel 8:14" or "Sanctuary Doctrine")
  topic: string;              // Descriptive topic or prompt context
  modeKey: StudyModeKey;
  modeLabel: string;          // "Bible Study", "Study Tracks", "Doctrine Navigator", "Active Recall", "Teach It", "Notebook", "Sabbath School", "Ask STBA AI"
  tag: string;                // Compact badge label shown on Recent Studies card
  durationMinutes: number;    // Captured or accumulated study duration in minutes
  durationSeconds: number;    // Exact seconds accumulated
  timestamp: string;          // ISO timestamp for reverse chronological sorting
  dateLabel: string;          // Human-friendly relative/formatted timestamp
  targetRoute: string;        // Route to resume when clicked
  trackId?: string;
  trackLabel?: string;
}

const RECENT_STUDIES_STORAGE_KEY = "stba_recent_study_sessions_v1";
const MAX_RECENT_SESSIONS = 40;

const MODE_LABELS: Record<StudyModeKey, string> = {
  "bible-study": "Bible Study",
  "study-tracks": "Study Tracks",
  "doctrine-navigator": "Doctrine Navigator",
  "active-recall": "Active Recall",
  "teach-it": "Teach It",
  "notebook": "Notebook",
  "sabbath-school": "Sabbath School",
  "ask-stba-ai": "Ask STBA AI"
};

const MODE_DEFAULT_ROUTES: Record<StudyModeKey, string> = {
  "bible-study": "/stba",
  "study-tracks": "/tracks",
  "doctrine-navigator": "/doctrine",
  "active-recall": "/recall",
  "teach-it": "/teach",
  "notebook": "/notebook",
  "sabbath-school": "/sabbath-school",
  "ask-stba-ai": "/stba"
};

const MODE_TO_ACTIVITY_MODULE: Record<StudyModeKey, AppModuleId> = {
  "bible-study": "bibleStudy",
  "study-tracks": "studyTracks",
  "doctrine-navigator": "doctrine",
  "active-recall": "activeRecall",
  "teach-it": "teachIt",
  "notebook": "notebook",
  "sabbath-school": "sabbathSchool",
  "ask-stba-ai": "bibleStudy"
};

export function formatStudySessionDate(isoStr?: string): string {
  if (!isoStr) return "Just now";
  const d = new Date(isoStr);
  if (isNaN(d.getTime())) return "Just now";
  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatStudyDurationBadge(durationMinutes: number, durationSeconds?: number): string {
  const secs = typeof durationSeconds === "number" ? durationSeconds : durationMinutes * 60;
  if (secs > 0 && secs < 60 && durationMinutes <= 1) {
    return "1 min";
  }
  const mins = Math.max(1, Math.round(durationMinutes || secs / 60 || 1));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const r = mins % 60;
    return r > 0 ? `${h}h ${r}m` : `${h}h`;
  }
  return `${mins} min`;
}

/**
 * Retrieve all logged recent study sessions sorted in reverse chronological order (newest first).
 */
export function getRecentStudySessions(): RecentStudySessionEntry[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = localStorage.getItem(RECENT_STUDIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.reference === "string")
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .map((item) => ({
        ...item,
        dateLabel: formatStudySessionDate(item.timestamp)
      }));
  } catch {
    return [];
  }
}

function saveRecentStudySessions(entries: RecentStudySessionEntry[]): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const sorted = [...entries]
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, MAX_RECENT_SESSIONS);
    localStorage.setItem(RECENT_STUDIES_STORAGE_KEY, JSON.stringify(sorted));
  } catch {}
}

/**
 * Log or update a study session in Recent Studies across any of the 7 study modes or Ask STBA AI.
 * If the most recent session within the last 25 minutes matches the same mode + reference/topic,
 * it updates its timestamp and accumulates duration cleanly without cluttering duplicates.
 */
export function logRecentStudySession(params: {
  modeKey: StudyModeKey;
  reference: string;
  topic?: string;
  tag?: string;
  durationMinutes?: number;
  durationSeconds?: number;
  targetRoute?: string;
  trackId?: string;
  trackLabel?: string;
  recordInHeatmap?: boolean;
}): RecentStudySessionEntry {
  const cleanRef = (params.reference || "").trim() || MODE_LABELS[params.modeKey];
  const cleanTopic = (params.topic || "").trim() || `${MODE_LABELS[params.modeKey]} Session`;
  const modeLabel = MODE_LABELS[params.modeKey] || "Bible Study";
  const tag = (params.tag || modeLabel).trim();
  const nowIso = new Date().toISOString();

  const addedSeconds =
    typeof params.durationSeconds === "number" && params.durationSeconds > 0
      ? Math.round(params.durationSeconds)
      : typeof params.durationMinutes === "number" && params.durationMinutes > 0
        ? Math.round(params.durationMinutes * 60)
        : 60;
  const addedMinutes = Math.max(1, Math.round(addedSeconds / 60));

  const targetRoute =
    params.targetRoute ||
    (params.modeKey === "bible-study" || params.modeKey === "ask-stba-ai"
      ? `/stba?ref=${encodeURIComponent(cleanRef)}&topic=${encodeURIComponent(cleanTopic)}`
      : MODE_DEFAULT_ROUTES[params.modeKey]);

  const list = getRecentStudySessions();
  const normKey = `${params.modeKey}::${cleanRef.toLowerCase()}::${cleanTopic.toLowerCase()}`;

  const existingIdx = list.findIndex((item) => {
    const itemKey = `${item.modeKey}::${item.reference.toLowerCase()}::${item.topic.toLowerCase()}`;
    const ageMs = Date.now() - new Date(item.timestamp || 0).getTime();
    return itemKey === normKey && ageMs < 45 * 60 * 1000;
  });

  let updatedEntry: RecentStudySessionEntry;

  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    const nextSeconds = (prev.durationSeconds || prev.durationMinutes * 60 || 60) + addedSeconds;
    const nextMinutes = Math.max(1, Math.round(nextSeconds / 60));
    updatedEntry = {
      ...prev,
      reference: cleanRef,
      topic: cleanTopic,
      tag,
      modeLabel,
      durationSeconds: nextSeconds,
      durationMinutes: nextMinutes,
      timestamp: nowIso,
      dateLabel: "Just now",
      targetRoute: params.targetRoute || prev.targetRoute || targetRoute,
      trackId: params.trackId || prev.trackId,
      trackLabel: params.trackLabel || prev.trackLabel
    };
    list.splice(existingIdx, 1);
    list.unshift(updatedEntry);
  } else {
    updatedEntry = {
      id: `study_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      reference: cleanRef,
      topic: cleanTopic,
      modeKey: params.modeKey,
      modeLabel,
      tag,
      durationMinutes: addedMinutes,
      durationSeconds: addedSeconds,
      timestamp: nowIso,
      dateLabel: "Just now",
      targetRoute,
      trackId: params.trackId,
      trackLabel: params.trackLabel
    };
    list.unshift(updatedEntry);
  }

  saveRecentStudySessions(list);

  // Also record in the 7-day daily activity heatmap so the Weekly Recap 7-day strip & Time in Word stay synchronized
  if (params.recordInHeatmap !== false) {
    try {
      recordActivity(MODE_TO_ACTIVITY_MODULE[params.modeKey], {
        minutes: addedMinutes,
        count: 1,
        note: `${modeLabel}: ${cleanRef} — ${cleanTopic}`
      });
    } catch {}
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("stba-recent-studies-updated", {
        detail: { entry: updatedEntry, sessions: list }
      })
    );
  }

  return updatedEntry;
}

/**
 * Increment elapsed study duration for an active session when a user stays engaged in a study mode
 * or unmounts/leaves the page.
 */
export function addStudySessionElapsedSeconds(
  sessionId: string,
  elapsedSeconds: number,
  modeKey?: StudyModeKey
): void {
  if (!sessionId || elapsedSeconds < 10) return;
  const list = getRecentStudySessions();
  const idx = list.findIndex((s) => s.id === sessionId);
  if (idx === -1) return;

  const entry = list[idx];
  const nextSeconds = Math.max(entry.durationSeconds || 60, Math.round(elapsedSeconds));
  const prevMinutes = entry.durationMinutes || 1;
  const nextMinutes = Math.max(1, Math.round(nextSeconds / 60));
  const deltaMinutes = Math.max(0, nextMinutes - prevMinutes);

  list[idx] = {
    ...entry,
    durationSeconds: nextSeconds,
    durationMinutes: nextMinutes,
    timestamp: new Date().toISOString(),
    dateLabel: "Just now"
  };

  saveRecentStudySessions(list);

  if (deltaMinutes > 0 && (modeKey || entry.modeKey)) {
    try {
      recordActivity(MODE_TO_ACTIVITY_MODULE[modeKey || entry.modeKey], {
        minutes: deltaMinutes,
        count: 0
      });
    } catch {}
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("stba-recent-studies-updated", {
        detail: { entry: list[idx], sessions: list }
      })
    );
  }
}
