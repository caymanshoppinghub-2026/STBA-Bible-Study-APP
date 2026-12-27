// 24-Hour Verified Devotional Cycle Tracker
// Rules:
// - Brand-new accounts start at 0 verified days / 0 currentStreak / 0 longestStreak.
// - The 24-hour clock starts when the user first logs in (cycleStartedAt).
// - When the user logs out, hasLoggedOutSinceCycleStart becomes true while cycleStartedAt continues ticking.
// - A devotional day / streak ONLY increments when the user logs back in AFTER a full 24-hour period
//   has elapsed AND they had logged out during that cycle.

const CYCLE_STORAGE_PREFIX = "stba_devotional_cycle_v1:";
const LAST_ACTIVE_USER_KEY = "stba_last_active_user_email_v1";
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export interface DevotionalCycleState {
  email: string;
  cycleStartedAt: number;
  hasLoggedOutSinceCycleStart: boolean;
  lastLogoutAt: number | null;
  lastVerifiedAt: number | null;
  verifiedDays: number;
  currentStreak: number;
  longestStreak: number;
}

function normalizeEmail(email?: string | null): string {
  return String(email || "").trim().toLowerCase();
}

function storageKeyFor(email?: string | null): string {
  const norm = normalizeEmail(email);
  return `${CYCLE_STORAGE_PREFIX}${norm || "guest"}`;
}

export function getDevotionalCycleState(email?: string | null): DevotionalCycleState {
  const norm = normalizeEmail(email);
  const blank: DevotionalCycleState = {
    email: norm,
    cycleStartedAt: 0,
    hasLoggedOutSinceCycleStart: false,
    lastLogoutAt: null,
    lastVerifiedAt: null,
    verifiedDays: 0,
    currentStreak: 0,
    longestStreak: 0,
  };
  if (typeof localStorage === "undefined" || !norm) return blank;
  try {
    const raw = localStorage.getItem(storageKeyFor(norm));
    if (!raw) return blank;
    const parsed = JSON.parse(raw);
    return {
      email: norm,
      cycleStartedAt: Number(parsed?.cycleStartedAt || 0),
      hasLoggedOutSinceCycleStart: Boolean(parsed?.hasLoggedOutSinceCycleStart),
      lastLogoutAt: parsed?.lastLogoutAt ? Number(parsed.lastLogoutAt) : null,
      lastVerifiedAt: parsed?.lastVerifiedAt ? Number(parsed.lastVerifiedAt) : null,
      verifiedDays: Math.max(0, Number(parsed?.verifiedDays || 0)),
      currentStreak: Math.max(0, Number(parsed?.currentStreak || 0)),
      longestStreak: Math.max(0, Number(parsed?.longestStreak || 0)),
    };
  } catch {
    return blank;
  }
}

function saveDevotionalCycleState(state: DevotionalCycleState): void {
  if (typeof localStorage === "undefined" || !state.email) return;
  try {
    localStorage.setItem(storageKeyFor(state.email), JSON.stringify(state));
  } catch {}
}

/**
 * Initialize a brand-new user's 24-hour devotional clock at 0 streak / 0 verified days.
 */
export function initFreshDevotionalCycle(email?: string | null): DevotionalCycleState {
  const norm = normalizeEmail(email);
  const now = Date.now();
  const state: DevotionalCycleState = {
    email: norm,
    cycleStartedAt: now,
    hasLoggedOutSinceCycleStart: false,
    lastLogoutAt: null,
    lastVerifiedAt: null,
    verifiedDays: 0,
    currentStreak: 0,
    longestStreak: 0,
  };
  if (typeof localStorage !== "undefined" && norm) {
    saveDevotionalCycleState(state);
    try {
      localStorage.setItem(LAST_ACTIVE_USER_KEY, norm);
    } catch {}
  }
  return state;
}

/**
 * Called on user sign-in.
 * - Starts the 24-hour clock if this is their first login.
 * - If the user previously logged out AND >= 24 hours have elapsed since cycleStartedAt,
 *   credits 1 verified devotional day and increments/maintains the streak.
 */
export function recordDevotionalLogin(email?: string | null): DevotionalCycleState {
  const norm = normalizeEmail(email);
  if (!norm) return getDevotionalCycleState(null);

  // If switching to a different account on the same browser, clear previous account's local telemetry
  if (typeof localStorage !== "undefined") {
    try {
      const prevEmail = localStorage.getItem(LAST_ACTIVE_USER_KEY);
      if (prevEmail && prevEmail !== norm) {
        clearLocalStudyTelemetryForAccountSwitch();
      }
      localStorage.setItem(LAST_ACTIVE_USER_KEY, norm);
    } catch {}
  }

  const now = Date.now();
  const existing = getDevotionalCycleState(norm);

  if (!existing.cycleStartedAt) {
    return initFreshDevotionalCycle(norm);
  }

  const elapsed = now - existing.cycleStartedAt;
  if (existing.hasLoggedOutSinceCycleStart && elapsed >= TWENTY_FOUR_HOURS_MS) {
    const nextStreak = elapsed <= FORTY_EIGHT_HOURS_MS ? existing.currentStreak + 1 : 1;
    const updated: DevotionalCycleState = {
      ...existing,
      cycleStartedAt: now,
      hasLoggedOutSinceCycleStart: false,
      lastVerifiedAt: now,
      verifiedDays: existing.verifiedDays + 1,
      currentStreak: nextStreak,
      longestStreak: Math.max(existing.longestStreak, nextStreak),
    };
    saveDevotionalCycleState(updated);
    return updated;
  }

  return existing;
}

/**
 * Called on user sign-out.
 * Marks logout so the running 24-hour cycle can be verified on the next login after 24h.
 */
export function recordDevotionalLogout(email?: string | null): void {
  const norm = normalizeEmail(email);
  if (!norm) return;
  const existing = getDevotionalCycleState(norm);
  const now = Date.now();
  const updated: DevotionalCycleState = {
    ...existing,
    email: norm,
    cycleStartedAt: existing.cycleStartedAt || now,
    hasLoggedOutSinceCycleStart: true,
    lastLogoutAt: now,
  };
  saveDevotionalCycleState(updated);
}

/**
 * Clears non-profile local study telemetry keys so a new/different account on the same browser
 * never inherits another user's local stats, badges, or points.
 */
export function clearLocalStudyTelemetryForAccountSwitch(): void {
  if (typeof localStorage === "undefined") return;
  const telemetryKeys = [
    "stba_recent_studies",
    "stba_daily_activity_map",
    "stba_daily_activity_map_v2",
    "stba_study_activity_v1",
    "stba_memory_vault_list_v2",
    "stba_notebook_notes_v2",
    "stba_tracks_completed_lessons_v1",
    "stba_tracks_progress",
    "stba_strongs_lookup_count_v1",
    "stba_translations_examined_v1",
    "stba_stba_completed_sessions_v1",
    "stba_teach_it_active_session_v1",
    "stba_teach_it_lifetime_digest_v1",
    "stba_completed_verses",
  ];
  telemetryKeys.forEach((k) => {
    try { localStorage.removeItem(k); } catch {}
  });
}

/**
 * Record an examined Bible translation (KJV, NKJV, ESV, NASB) for Polyglot Scribe badge accuracy.
 */
export function recordTranslationExamined(version: string): void {
  if (typeof localStorage === "undefined") return;
  const v = String(version || "").trim().toUpperCase();
  if (!v) return;
  try {
    const raw = localStorage.getItem("stba_translations_examined_v1");
    const arr: string[] = raw ? JSON.parse(raw) : [];
    const set = new Set(Array.isArray(arr) ? arr : []);
    set.add(v);
    localStorage.setItem("stba_translations_examined_v1", JSON.stringify(Array.from(set)));
  } catch {}
}

/**
 * Record a genuinely completed STBA study session (for Disciple's Spark badge).
 */
export function recordCompletedStbaSession(): void {
  if (typeof localStorage === "undefined") return;
  try {
    const cur = parseInt(localStorage.getItem("stba_stba_completed_sessions_v1") || "0", 10) || 0;
    localStorage.setItem("stba_stba_completed_sessions_v1", String(cur + 1));
  } catch {}
}
