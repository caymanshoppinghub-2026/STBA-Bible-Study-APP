/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { safeLocalStorageSet } from "./safeStorage";

export type AppModuleId =
  | "bibleStudy"
  | "activeRecall"
  | "memoryVault"
  | "notebook"
  | "studyTracks"
  | "sabbathSchool"
  | "teachIt"
  | "doctrine";

export interface ModuleActivityCounts {
  bibleStudy: number;
  activeRecall: number;
  memoryVault: number;
  notebook: number;
  studyTracks: number;
  sabbathSchool: number;
  teachIt: number;
  doctrine: number;
}

export interface DayActivityRecord {
  date: string; // YYYY-MM-DD
  studyMinutes: number;
  totalActivities: number;
  modules: ModuleActivityCounts;
  notes?: string[];
  level: 0 | 1 | 2 | 3 | 4; // Intensity tier for heatmap
}

export interface HeatmapDayCell {
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  dayName: string; // "Sun", "Mon", ...
  shortLabel: string; // "Su", "Mo", ...
  isToday: boolean;
  isFuture: boolean;
  studyMinutes: number;
  totalActivities: number;
  level: 0 | 1 | 2 | 3 | 4;
  modules: ModuleActivityCounts;
}

export interface HeatmapWeekColumn {
  weekIndex: number;
  startDate: string;
  monthLabel?: string;
  days: (HeatmapDayCell | null)[]; // exactly 7 slots (0..6)
}

const STORAGE_KEY = "stba_daily_activity_map_v2";
const STREAK_KEY = "stba_study_streak_count_v2";
const WEEKLY_DAYS_KEY = "stba_weekly_streak_days_v2";
export const RETENTION_EVENTS_KEY = "stba_retention_chart_events_v3";

export interface RetentionInteractionEvent {
  timestamp: number;
  status: "in_progress" | "completed";
  reference: string;
  source?: string;
}

/**
 * Returns the local epoch timestamp of the most recent Sunday at 6:00 AM.
 * Used as the weekly reset boundary for the 7-Day Retention Chart.
 */
export function getSunday6amResetTimestamp(now: Date = new Date()): number {
  const boundary = new Date(now);
  boundary.setHours(6, 0, 0, 0);
  boundary.setDate(boundary.getDate() - boundary.getDay());
  if (now.getTime() < boundary.getTime()) {
    boundary.setDate(boundary.getDate() - 7);
  }
  return boundary.getTime();
}

export function getRetentionEvents(): RetentionInteractionEvent[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    localStorage.removeItem("stba_retention_chart_events_v1");
    localStorage.removeItem("stba_retention_chart_events_v2");
    const raw = localStorage.getItem(RETENTION_EVENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordRetentionInProgress(reference: string, source?: string): void {
  if (typeof window === "undefined" || !window.localStorage || !reference?.trim()) return;
  try {
    const events = getRetentionEvents();
    const now = Date.now();
    const cleanRef = reference.trim();
    const norm = cleanRef.toLowerCase().replace(/\s+/g, "");
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // Avoid duplicate in_progress entries for the same verse today
    const alreadyLoggedToday = events.some(
      (ev) =>
        ev.timestamp >= startOfToday.getTime() &&
        ev.reference.toLowerCase().replace(/\s+/g, "") === norm
    );
    if (!alreadyLoggedToday) {
      events.push({
        timestamp: now,
        status: "in_progress",
        reference: cleanRef,
        source
      });
      localStorage.setItem(RETENTION_EVENTS_KEY, JSON.stringify(events.slice(-500)));
      window.dispatchEvent(new CustomEvent("stba-retention-chart-updated"));
    }
  } catch {}
}

export function recordRetentionCompleted(reference: string, source?: string): void {
  if (typeof window === "undefined" || !window.localStorage || !reference?.trim()) return;
  try {
    const events = getRetentionEvents();
    const now = Date.now();
    const cleanRef = reference.trim();
    const norm = cleanRef.toLowerCase().replace(/\s+/g, "");
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // Remove any pending in_progress entry for this verse today so it upgrades cleanly to completed
    const filtered = events.filter(
      (ev) =>
        !(
          ev.status === "in_progress" &&
          ev.timestamp >= startOfToday.getTime() &&
          ev.reference.toLowerCase().replace(/\s+/g, "") === norm
        )
    );
    filtered.push({
      timestamp: now,
      status: "completed",
      reference: cleanRef,
      source
    });
    localStorage.setItem(RETENTION_EVENTS_KEY, JSON.stringify(filtered.slice(-500)));
    window.dispatchEvent(new CustomEvent("stba-retention-chart-updated"));
  } catch {}
}

/**
 * Format Date to YYYY-MM-DD in local time
 */
export function formatIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Calculate intensity level (0 to 4) based on activity count or minutes
 */
export function calculateActivityLevel(
  totalActivities: number,
  studyMinutes: number
): 0 | 1 | 2 | 3 | 4 {
  if (totalActivities === 0 && studyMinutes === 0) return 0;
  if (totalActivities >= 8 || studyMinutes >= 60) return 4;
  if (totalActivities >= 5 || studyMinutes >= 40) return 3;
  if (totalActivities >= 3 || studyMinutes >= 20) return 2;
  return 1;
}

/**
 * Generate seed data if no records exist yet
 */
function generateSeedActivityMap(_hasCompletedSession: boolean): Record<string, DayActivityRecord> {
  return {};
}

/**
 * Get all stored daily activity records
 */
export function getDailyActivityMap(): Record<string, DayActivityRecord> {
  if (typeof window === "undefined" || !window.localStorage) return {};

  // Clean up legacy seeded activity map if present
  try {
    if (localStorage.getItem("stba_daily_activity_map")) {
      localStorage.removeItem("stba_daily_activity_map");
    }
  } catch (e) {}

  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch (e) {}
  }

  return {};
}

/**
 * Save daily activity map to localStorage
 */
export function saveDailyActivityMap(map: Record<string, DayActivityRecord>): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (e) {}
}

/**
 * Log or record an activity in a specific app module for today (or custom date)
 */
export function recordActivity(
  module: AppModuleId,
  details?: {
    minutes?: number;
    count?: number;
    date?: string;
    note?: string;
  }
): void {
  const map = getDailyActivityMap();
  const targetDate = details?.date || formatIsoDate(new Date());
  const countToAdd = details?.count || 1;
  const minutesToAdd = details?.minutes || 10;

  const existing: DayActivityRecord = map[targetDate] || {
    date: targetDate,
    studyMinutes: 0,
    totalActivities: 0,
    modules: {
      bibleStudy: 0,
      activeRecall: 0,
      memoryVault: 0,
      notebook: 0,
      studyTracks: 0,
      sabbathSchool: 0,
      teachIt: 0,
      doctrine: 0
    },
    level: 0
  };

  existing.modules[module] = (existing.modules[module] || 0) + countToAdd;
  existing.totalActivities += countToAdd;
  existing.studyMinutes += minutesToAdd;
  if (details?.note) {
    existing.notes = [...(existing.notes || []), details.note];
  }
  existing.level = calculateActivityLevel(existing.totalActivities, existing.studyMinutes);

  map[targetDate] = existing;
  saveDailyActivityMap(map);

  // Update weekly streak days and active streak
  updateStreakIndicators();

  // Dispatch custom window event so all UI components update live
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("stba-activity-recorded", {
        detail: { module, date: targetDate, record: existing }
      })
    );
  }
}

/**
 * Recalculates consecutive streak count and weekly days
 */
export function updateStreakIndicators(): { currentStreak: number; weeklyActiveDays: number } {
  if (typeof window === "undefined" || !window.localStorage) {
    return { currentStreak: 0, weeklyActiveDays: 0 };
  }

  const map = getDailyActivityMap();
  const today = new Date();
  let currentStreak = 0;

  // Walk backwards from today
  let checkDate = new Date(today);
  while (true) {
    const dStr = formatIsoDate(checkDate);
    const rec = map[dStr];
    if (rec && rec.totalActivities > 0) {
      currentStreak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      // If today has 0 activities yet, check if yesterday was active before breaking streak
      if (currentStreak === 0 && dStr === formatIsoDate(today)) {
        checkDate.setDate(checkDate.getDate() - 1);
        const yStr = formatIsoDate(checkDate);
        if (map[yStr] && map[yStr].totalActivities > 0) {
          // yesterday was active, current streak is alive from yesterday
          checkDate = new Date(today);
          checkDate.setDate(checkDate.getDate() - 1);
          while (true) {
            const innerStr = formatIsoDate(checkDate);
            if (map[innerStr] && map[innerStr].totalActivities > 0) {
              currentStreak++;
              checkDate.setDate(checkDate.getDate() - 1);
            } else {
              break;
            }
          }
        }
      }
      break;
    }
  }

  safeLocalStorageSet(STREAK_KEY, String(currentStreak));

  // Update weekly streak object
  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const currentWeekObj: Record<string, boolean> = {
    Sun: false,
    Mon: false,
    Tue: false,
    Wed: false,
    Thu: false,
    Fri: false,
    Sat: false
  };

  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay()); // Sunday

  let weeklyCount = 0;
  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const dStr = formatIsoDate(d);
    const dayName = daysOfWeek[i];
    const rec = map[dStr];
    if (rec && rec.totalActivities > 0) {
      currentWeekObj[dayName] = true;
      weeklyCount++;
    }
  }

  safeLocalStorageSet(WEEKLY_DAYS_KEY, JSON.stringify(currentWeekObj));
  return { currentStreak, weeklyActiveDays: weeklyCount };
}

/**
 * Get current 7-day Weekly Scribe Heatmap data (Sunday to Saturday)
 */
export interface WeeklyHeatmapDay {
  dayAbbr: string; // "Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"
  dayName: string; // "Sunday", "Monday", ...
  dateStr: string; // "YYYY-MM-DD"
  formattedDate: string; // "Aug 24"
  active: boolean;
  studyMinutes: number;
  totalActivities: number;
  level: 0 | 1 | 2 | 3 | 4;
  modules: ModuleActivityCounts;
  isToday: boolean;
  isSabbath: boolean;
}

export function getCurrentWeekHeatmap(): {
  days: WeeklyHeatmapDay[];
  completedCount: number;
  totalGoal: number;
  totalMinutes: number;
  activeRank: "Beginner" | "Scholar" | "Sanctuary Master";
} {
  const map = getDailyActivityMap();
  const today = new Date();
  const todayIso = formatIsoDate(today);

  const startOfWeek = new Date(today);
  startOfWeek.setDate(today.getDate() - today.getDay()); // Sunday

  const dayAbbrs = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
  const dayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Sabbath (Saturday)"
  ];

  const days: WeeklyHeatmapDay[] = [];
  let completedCount = 0;
  let totalMinutes = 0;

  for (let i = 0; i < 7; i++) {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    const dStr = formatIsoDate(d);
    const rec = map[dStr] || {
      date: dStr,
      studyMinutes: 0,
      totalActivities: 0,
      modules: {
        bibleStudy: 0,
        activeRecall: 0,
        memoryVault: 0,
        notebook: 0,
        studyTracks: 0,
        sabbathSchool: 0,
        teachIt: 0,
        doctrine: 0
      },
      level: 0
    };

    const isActive = rec.totalActivities > 0 || rec.studyMinutes > 0;
    if (isActive) {
      completedCount++;
      totalMinutes += rec.studyMinutes;
    }

    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec"
    ];
    const formattedDate = `${monthNames[d.getMonth()]} ${d.getDate()}`;

    days.push({
      dayAbbr: dayAbbrs[i],
      dayName: dayNames[i],
      dateStr: dStr,
      formattedDate,
      active: isActive,
      studyMinutes: rec.studyMinutes,
      totalActivities: rec.totalActivities,
      level: rec.level,
      modules: rec.modules,
      isToday: dStr === todayIso,
      isSabbath: i === 6
    });
  }

  const activeRank =
    completedCount >= 5 ? "Sanctuary Master" : completedCount >= 3 ? "Scholar" : "Beginner";

  return {
    days,
    completedCount,
    totalGoal: 7,
    totalMinutes,
    activeRank
  };
}

/**
 * Generate GitHub-style contribution grid data
 */
export function getContributionGridData(
  rangeInWeeks: 16 | 26 | 52 = 26,
  filteredModule: AppModuleId | "all" = "all"
): {
  weeks: HeatmapWeekColumn[];
  monthLabels: { month: string; weekIndex: number }[];
  summary: {
    totalContributions: number;
    totalMinutes: number;
    currentStreak: number;
    longestStreak: number;
    activeDaysCount: number;
    totalDaysInRange: number;
    consistencyPercent: number;
  };
} {
  const map = getDailyActivityMap();
  const today = new Date();
  const todayIso = formatIsoDate(today);

  // Determine starting Sunday for the range
  const totalDays = rangeInWeeks * 7;
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - (totalDays - (7 - today.getDay())));
  startDate.setDate(startDate.getDate() - startDate.getDay()); // align to Sunday

  const weeks: HeatmapWeekColumn[] = [];
  const monthLabels: { month: string; weekIndex: number }[] = [];
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec"
  ];
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const shortLabels = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  let totalContributions = 0;
  let totalMinutes = 0;
  let activeDaysCount = 0;
  let currentStreak = 0;
  let longestStreak = 0;
  let runningStreak = 0;

  let lastMonth = -1;

  for (let w = 0; w < rangeInWeeks; w++) {
    const weekDays: (HeatmapDayCell | null)[] = [];
    const weekStart = new Date(startDate);
    weekStart.setDate(startDate.getDate() + w * 7);

    // Track month label on first week of new month
    const m = weekStart.getMonth();
    if (m !== lastMonth && (w === 0 || weekStart.getDate() <= 7)) {
      monthLabels.push({ month: monthNames[m], weekIndex: w });
      lastMonth = m;
    }

    for (let d = 0; d < 7; d++) {
      const cur = new Date(weekStart);
      cur.setDate(weekStart.getDate() + d);
      const curIso = formatIsoDate(cur);
      const isFuture = cur.getTime() > today.getTime() && curIso !== todayIso;

      if (isFuture) {
        weekDays.push(null);
        continue;
      }

      const rec = map[curIso];
      let activitiesCount = 0;
      let minutes = 0;
      let level: 0 | 1 | 2 | 3 | 4 = 0;

      if (rec) {
        if (filteredModule === "all") {
          activitiesCount = rec.totalActivities;
          minutes = rec.studyMinutes;
          level = rec.level;
        } else {
          activitiesCount = rec.modules[filteredModule] || 0;
          minutes = Math.round(rec.studyMinutes * (activitiesCount / Math.max(1, rec.totalActivities)));
          level = calculateActivityLevel(activitiesCount, minutes);
        }
      }

      if (activitiesCount > 0) {
        totalContributions += activitiesCount;
        totalMinutes += minutes;
        activeDaysCount++;
        runningStreak++;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else {
        runningStreak = 0;
      }

      weekDays.push({
        date: curIso,
        dayOfWeek: d,
        dayName: dayNames[d],
        shortLabel: shortLabels[d],
        isToday: curIso === todayIso,
        isFuture: false,
        studyMinutes: minutes,
        totalActivities: activitiesCount,
        level,
        modules: rec?.modules || {
          bibleStudy: 0,
          activeRecall: 0,
          memoryVault: 0,
          notebook: 0,
          studyTracks: 0,
          sabbathSchool: 0,
          teachIt: 0,
          doctrine: 0
        }
      });
    }

    weeks.push({
      weekIndex: w,
      startDate: formatIsoDate(weekStart),
      days: weekDays
    });
  }

  // Calculate current streak from today backwards
  currentStreak = 0;
  let streakCheck = new Date(today);
  while (true) {
    const sIso = formatIsoDate(streakCheck);
    const r = map[sIso];
    if (r && r.totalActivities > 0) {
      currentStreak++;
      streakCheck.setDate(streakCheck.getDate() - 1);
    } else {
      if (currentStreak === 0 && sIso === todayIso) {
        streakCheck.setDate(streakCheck.getDate() - 1);
        const prevIso = formatIsoDate(streakCheck);
        if (map[prevIso] && map[prevIso].totalActivities > 0) {
          streakCheck = new Date(today);
          streakCheck.setDate(streakCheck.getDate() - 1);
          while (true) {
            const inIso = formatIsoDate(streakCheck);
            if (map[inIso] && map[inIso].totalActivities > 0) {
              currentStreak++;
              streakCheck.setDate(streakCheck.getDate() - 1);
            } else {
              break;
            }
          }
        }
      }
      break;
    }
  }

  const consistencyPercent = Math.min(
    100,
    Math.round((activeDaysCount / Math.max(1, totalDays)) * 100)
  );

  return {
    weeks,
    monthLabels,
    summary: {
      totalContributions,
      totalMinutes,
      currentStreak,
      longestStreak,
      activeDaysCount,
      totalDaysInRange: totalDays,
      consistencyPercent
    }
  };
}

/**
 * Toggle active state for a day (useful for quick devotional logging or testing)
 */
export function toggleDayDevotional(dateStr: string): DayActivityRecord {
  const map = getDailyActivityMap();
  const existing = map[dateStr];

  if (existing && existing.totalActivities > 0) {
    // Reset
    existing.totalActivities = 0;
    existing.studyMinutes = 0;
    existing.level = 0;
    existing.modules = {
      bibleStudy: 0,
      activeRecall: 0,
      memoryVault: 0,
      notebook: 0,
      studyTracks: 0,
      sabbathSchool: 0,
      teachIt: 0,
      doctrine: 0
    };
    map[dateStr] = existing;
  } else {
    // Add full devotional session
    map[dateStr] = {
      date: dateStr,
      studyMinutes: 45,
      totalActivities: 6,
      modules: {
        bibleStudy: 2,
        activeRecall: 2,
        memoryVault: 1,
        notebook: 1,
        studyTracks: 0,
        sabbathSchool: 0,
        teachIt: 0,
        doctrine: 0
      },
      level: 3
    };
  }

  saveDailyActivityMap(map);
  updateStreakIndicators();

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("stba-activity-recorded", {
        detail: { date: dateStr, record: map[dateStr] }
      })
    );
  }

  return map[dateStr];
}
