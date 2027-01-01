/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { addNotification, AppNotification } from "./notificationsManager";
import { playNotificationBellRingSound } from "./audioFeedback";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";

const LAST_NOTIFIED_SS_LESSON_KEY = "stba_last_notified_ss_lesson_key";

export interface LiveContentRelease {
  id: string;
  sectionId: "28-fundamentals" | "sabbath-school" | "stba-study" | "recall" | "notebook" | "general";
  sectionName: string;
  title: string;
  description: string;
  link: string;
  linkText: string;
  category: "doctrine" | "sabbath-school" | "recall" | "teaching" | "system";
  releaseTimestamp: number;
}

// LocalStorage key for tracking acknowledged live updates so we don't spam notifications on repeat reloads
const ACKNOWLEDGED_UPDATES_KEY = "stba_acknowledged_content_updates";

/**
 * Registry of live section updates.
 * Whenever an update to 28 Fundamentals, Sabbath School lessons, or STBA tracks
 * goes live, an entry here or a call to notifyLiveSectionUpdate() will automatically
 * generate a user notification with sound, animation, and direct navigation links.
 */
// Strictly empty: notifications only fire from genuine system events (Admin updates, activated due recalls, Sabbath School sync, and sequential 28 Fundamentals progression).
export const LIVE_SECTION_RELEASES: LiveContentRelease[] = [];

/**
 * Retrieve the list of update IDs that have already been acknowledged/notified
 */
export function getAcknowledgedUpdateIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ACKNOWLEDGED_UPDATES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (err) {
    return [];
  }
}

/**
 * Save an update ID to the acknowledged list
 */
export function markUpdateAsAcknowledged(updateId: string): void {
  if (typeof window === "undefined") return;
  try {
    const current = getAcknowledgedUpdateIds();
    if (!current.includes(updateId)) {
      current.push(updateId);
      localStorage.setItem(ACKNOWLEDGED_UPDATES_KEY, JSON.stringify(current));
    }
  } catch (err) {
    console.warn("Failed to mark update as acknowledged:", err);
  }
}

export interface LiveSectionUpdateOptions {
  sectionId: "28-fundamentals" | "sabbath-school" | "stba-study" | "recall" | "notebook" | "general";
  sectionName: string;
  title: string;
  description: string;
  link: string;
  linkText?: string;
  category?: "doctrine" | "sabbath-school" | "recall" | "teaching" | "system";
  updateId?: string;
  playSound?: boolean;
}

/**
 * Broadcast an update for any key section (28 Fundamentals, Sabbath School, STBA, etc.)
 * Immediately:
 * 1. Creates an in-app notification
 * 2. Plays the resonant notification bell chime
 * 3. Dispatches the swinging bell animation
 * 4. Shows desktop notification if permitted
 */
export function notifyLiveSectionUpdate(options: LiveSectionUpdateOptions): AppNotification {
  const isNotificationsEnabled = typeof window !== "undefined"
    ? localStorage.getItem("stba_notifications_enabled") !== "false"
    : true;

  const isSectionAlertsEnabled = typeof window !== "undefined"
    ? localStorage.getItem("stba_section_updates_notifications") !== "false"
    : true;

  if (!isNotificationsEnabled || !isSectionAlertsEnabled) {
    // If disabled in settings, still register silent notification
  }

  // Create notification in system
  const notification = addNotification(
    {
      title: options.title,
      description: options.description,
      link: options.link,
      linkText: options.linkText || `View in ${options.sectionName}`,
      category: options.category || (options.sectionId === "28-fundamentals" ? "doctrine" : options.sectionId === "sabbath-school" ? "sabbath-school" : "teaching")
    },
    { playSound: options.playSound !== false }
  );

  // If updateId provided, acknowledge it so it won't duplicate
  if (options.updateId) {
    markUpdateAsAcknowledged(options.updateId);
  }

  // Dispatch browser desktop notification if granted
  if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(`${options.sectionName} Live Update`, {
        body: `${options.title}: ${options.description}`,
        icon: "/favicon.ico",
        tag: `stba-update-${options.sectionId}-${Date.now()}`
      });
    } catch (e) {
      console.warn("Desktop notification dispatch skipped:", e);
    }
  }

  // Dispatch custom event for immediate UI awareness
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("stba-section-content-updated", {
        detail: { ...options, notification }
      })
    );
  }

  return notification;
}

/**
 * Check for newly live content releases and automatically generate notifications
 * for any that have not been delivered to the user yet.
 */
export function checkForLiveContentUpdates(): number {
  if (typeof window === "undefined") return 0;

  const isSectionAlertsEnabled = localStorage.getItem("stba_section_updates_notifications") !== "false";
  if (!isSectionAlertsEnabled) return 0;

  const acknowledged = getAcknowledgedUpdateIds();
  let newNotificationsCount = 0;

  // Check all releases in registry
  for (const release of LIVE_SECTION_RELEASES) {
    if (!acknowledged.includes(release.id)) {
      // New update went live! Generate user notification immediately
      notifyLiveSectionUpdate({
        sectionId: release.sectionId,
        sectionName: release.sectionName,
        title: release.title,
        description: release.description,
        link: release.link,
        linkText: release.linkText,
        category: release.category,
        updateId: release.id,
        playSound: true
      });
      newNotificationsCount++;
    }
  }

  return newNotificationsCount;
}

/**
 * Checks whether a newly scraped Sabbath School weekly lesson is available and
 * dispatches a Notification Bell alert once per new weekly lesson (or immediately when forceNotify is true).
 */
export async function checkAndNotifyNewSabbathSchoolSync(
  providedPayload?: any,
  forceNotify: boolean = false
): Promise<AppNotification | null> {
  if (typeof window === "undefined") return null;

  try {
    let payload = providedPayload;
    if (!payload) {
      const res = await apiFetch("/api/sabbath/sync/current");
      if (!res.ok) return null;
      payload = await safeParseResponseJson<any>(res);
    }

    if (!payload || (!payload.lessonTitle && !payload.lessonId)) {
      return null;
    }

    const quarterId = String(payload.quarterId || "2026-04").trim();
    const lessonId = String(payload.lessonId || "").trim();
    const lessonTitle = String(payload.lessonTitle || "").trim();
    const quarterlyTitle = String(payload.quarterlyTitle || "Sabbath School Quarterly").trim();
    const startDate = String(payload.startDate || "").trim();
    const endDate = String(payload.endDate || "").trim();

    const syncLessonKey = `${quarterId}:${lessonId}:${lessonTitle.toLowerCase()}`;
    const lastNotifiedKey = localStorage.getItem(LAST_NOTIFIED_SS_LESSON_KEY) || "";

    if (!forceNotify && lastNotifiedKey === syncLessonKey) {
      return null;
    }

    localStorage.setItem(LAST_NOTIFIED_SS_LESSON_KEY, syncLessonKey);

    const parsedNum = parseInt(lessonId, 10);
    const lessonPrefix = !isNaN(parsedNum) ? `Lesson ${parsedNum}: ` : "";
    const dateRangeLabel = startDate && endDate
      ? ` (${startDate} – ${endDate})`
      : startDate
      ? ` (${startDate})`
      : "";

    return notifyLiveSectionUpdate({
      sectionId: "sabbath-school",
      sectionName: "Sabbath School",
      title: `New Sabbath School Scrape: ${lessonPrefix}${lessonTitle || "Weekly Study"}`,
      description: `Official lesson readings, Ellen G. White notes, and commentary videos for "${quarterlyTitle}"${dateRangeLabel} are now live!`,
      link: "/sabbath-school",
      linkText: "Open Sabbath School",
      category: "sabbath-school",
      playSound: true
    });
  } catch (err) {
    console.warn("[ContentUpdatesWatcher] Sabbath School sync notification check skipped:", err);
    return null;
  }
}

/**
 * Initialize background watcher for live section updates.
 * - Checks immediately on app launch (including newly scraped Sabbath School weekly lessons)
 * - Sets up a recurring check every 45 seconds for section updates and every 30 minutes for weekly Sabbath School scrapes
 * - Listens for cross-tab storage and update broadcast events
 */
export function initContentUpdatesWatcher(): () => void {
  if (typeof window === "undefined") return () => {};

  // First check on launch (delayed slightly so audio context is ready if user interacts)
  const initialTimer = setTimeout(() => {
    checkForLiveContentUpdates();
    checkAndNotifyNewSabbathSchoolSync();
  }, 1200);

  // Background interval check every 45 seconds for freshly published updates
  const intervalId = setInterval(() => {
    checkForLiveContentUpdates();
  }, 45000);

  // Periodic check for newly scraped weekly Sabbath School lessons (every 30 minutes)
  const ssScrapeIntervalId = setInterval(() => {
    checkAndNotifyNewSabbathSchoolSync();
  }, 30 * 60 * 1000);

  // Cross-tab and window focus sync: check whenever user returns to the tab
  const handleFocus = () => {
    checkForLiveContentUpdates();
  };

  const handleStorageChange = (e: StorageEvent) => {
    if (e.key === "stba_sabbath_school_state" || e.key === "stba_tracks_progress") {
      // Content updated in another window/tab
      checkForLiveContentUpdates();
    }
  };

  window.addEventListener("focus", handleFocus);
  window.addEventListener("storage", handleStorageChange);

  return () => {
    clearTimeout(initialTimer);
    clearInterval(intervalId);
    clearInterval(ssScrapeIntervalId);
    window.removeEventListener("focus", handleFocus);
    window.removeEventListener("storage", handleStorageChange);
  };
}

/**
 * Test helper for user or developer to simulate a live update to any key section
 */
export function simulateLiveSectionUpdate(
  section: "28-fundamentals" | "sabbath-school" | "stba-study"
): AppNotification {
  if (section === "28-fundamentals") {
    const beliefNumbers = [
      { num: 19, title: "The Law of God", focus: "Exodus 20 & Romans 3:31" },
      { num: 20, title: "The Sabbath", focus: "Genesis 2:1-3 & Revelation 14:7" },
      { num: 24, title: "Christ's Ministry in the Heavenly Sanctuary", focus: "Daniel 8:14 & Hebrews 8" },
      { num: 25, title: "The Second Coming of Christ", focus: "1 Thessalonians 4:16-17 & Titus 2:13" },
      { num: 28, title: "The New Earth", focus: "Isaiah 65:17 & Revelation 21:1-4" }
    ];
    const picked = beliefNumbers[Math.floor(Math.random() * beliefNumbers.length)];

    return notifyLiveSectionUpdate({
      sectionId: "28-fundamentals",
      sectionName: "28 Fundamental Beliefs",
      title: `28 Fundamentals: Belief #${picked.num} (${picked.title}) Updated`,
      description: `New exegesis notes, supporting scriptures (${picked.focus}), and outline points have gone live.`,
      link: "/doctrine",
      linkText: "Study in Doctrine Navigator",
      category: "doctrine",
      playSound: true
    });
  } else if (section === "sabbath-school") {
    const lessons = [
      "Love-driven Ministry in Corinth",
      "The Ministry of Reconciliation",
      "Spiritual Gifts for Edification",
      "Comfort in All Our Tribulation",
      "The Heavenly Sanctuary and the Judgment"
    ];
    const picked = lessons[Math.floor(Math.random() * lessons.length)];

    return notifyLiveSectionUpdate({
      sectionId: "sabbath-school",
      sectionName: "Sabbath School",
      title: `Sabbath School Live: ${picked}`,
      description: `New lesson materials, Ellen G. White commentary, and classroom discussion cards are now active.`,
      link: "/sabbath-school",
      linkText: "Open Sabbath School",
      category: "sabbath-school",
      playSound: true
    });
  } else {
    return notifyLiveSectionUpdate({
      sectionId: "stba-study",
      sectionName: "STBA Exegesis Track",
      title: "STBA Prophetic Outline Live: Revelation 14",
      description: "Comprehensive exegesis of the Three Angels' Messages and the everlasting gospel has gone live.",
      link: "/stba",
      linkText: "Open STBA Study",
      category: "teaching",
      playSound: true
    });
  }
}


/**
 * Strategic system notification checks:
 * 1. Admin-published app updates (/api/system/updates)
 * 2. Conditional Active Recall alerts (ONLY when user has activated recalls that are due)
 * 3. Sequential 28 Fundamentals track progression (starts at #1 only, advances on completion, notes Scholar upgrade on #5+)
 */
export async function syncStrategicSystemNotifications(userTier: string = "Beginner"): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    // 1. Admin-published app updates
    const res = await apiFetch("/api/system/updates", { attachAuthToken: false });
    if (res.ok) {
      const data = await safeParseResponseJson<any>(res);
      const updates = Array.isArray(data?.updates) ? data.updates : [];
      const acked = getAcknowledgedUpdateIds();
      for (const u of updates.slice(0, 5)) {
        if (u?.id && !acked.includes(u.id)) {
          notifyLiveSectionUpdate({
            sectionId: "general",
            sectionName: "STBA Update",
            title: u.title,
            description: u.summary,
            link: u.link || "/dashboard",
            linkText: "View Update",
            category: "system",
            updateId: u.id,
            playSound: false,
          });
        }
      }
    }
  } catch {}

  try {
    // 2. Conditional Active Recall — ONLY if user has activated recalls AND at least one is actually due
    const rawQueue = localStorage.getItem("stba_recall_queue_v1") || localStorage.getItem("stba_spaced_repetition_queue");
    if (rawQueue) {
      const q = JSON.parse(rawQueue);
      const items = Array.isArray(q) ? q : [];
      const now = Date.now();
      const dueCount = items.filter((it: any) => !it?.nextReviewAt || new Date(it.nextReviewAt).getTime() <= now).length;
      if (items.length > 0 && dueCount > 0) {
        const dayKey = `recall-due-${new Date().toISOString().slice(0, 10)}`;
        if (!getAcknowledgedUpdateIds().includes(dayKey)) {
          notifyLiveSectionUpdate({
            sectionId: "recall",
            sectionName: "Active Recall",
            title: `${dueCount} Scripture Recall${dueCount > 1 ? "s" : ""} Ready`,
            description: "Your scheduled spaced-repetition scripture review is ready to complete.",
            link: "/recall",
            linkText: "Open Active Recall",
            category: "recall",
            updateId: dayKey,
            playSound: false,
          });
        }
      }
    }
  } catch {}

  try {
    // 3. Sequential 28 Fundamentals Track Progression (starts ONLY with #1 until completed)
    const rawCompleted = localStorage.getItem("stba_completed_fundamentals_v1") || "[]";
    const completedList: number[] = Array.isArray(JSON.parse(rawCompleted)) ? JSON.parse(rawCompleted) : [];
    const maxDone = completedList.length > 0 ? Math.max(...completedList) : 0;
    const nextNum = Math.min(28, maxDone + 1);
    const trackNotifKey = `track-fundamental-next-${nextNum}`;
    if (!getAcknowledgedUpdateIds().includes(trackNotifKey)) {
      const isLockedForBeginner = nextNum >= 5 && String(userTier).toLowerCase() === "beginner";
      notifyLiveSectionUpdate({
        sectionId: "28-fundamentals",
        sectionName: "28 Fundamental Beliefs",
        title: isLockedForBeginner
          ? `Ready for Fundamental #${nextNum} (Scholar Upgrade Required)`
          : nextNum === 1
          ? "Begin 28 Fundamentals — Belief #1: The Holy Scriptures"
          : `Next Up: 28 Fundamentals — Belief #${nextNum}`,
        description: isLockedForBeginner
          ? `You've completed Fundamental #${nextNum - 1}! Try Fundamental #${nextNum} — upgrade to Scholar tier to unlock and finish it.`
          : nextNum === 1
          ? "Start your structured doctrinal mastery with Fundamental Belief #1."
          : `Great progress! Continue your sequential study with Fundamental Belief #${nextNum}.`,
        link: isLockedForBeginner ? "/pricing" : "/doctrine",
        linkText: isLockedForBeginner ? "Upgrade to Scholar" : `Open Belief #${nextNum}`,
        category: "doctrine",
        updateId: trackNotifKey,
        playSound: false,
      });
    }
  } catch {}
}
