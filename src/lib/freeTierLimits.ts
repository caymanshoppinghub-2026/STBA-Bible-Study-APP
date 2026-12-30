/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export const FREE_FUNDAMENTAL_BELIEF_LIMIT = 3;
export const FREE_TRIAL_SESSION_LIMIT = 3;

export const TIER_LOCKED_STUDY_TRACK_IDS = new Set<string>([
  "three-angels",
  "sanctuary-doctrine",
  "book-by-book",
]);

export function isStudyTrackLockedForTier(trackId: string, hasScholarAccess: boolean): boolean {
  if (hasScholarAccess) return false;
  return TIER_LOCKED_STUDY_TRACK_IDS.has((trackId || "").toLowerCase());
}

export function isFundamentalBeliefLockedForTier(
  trackId: string,
  lessonNumber: number,
  hasScholarAccess: boolean
): boolean {
  if (hasScholarAccess) return false;
  if ((trackId || "").toLowerCase() !== "fundamental-beliefs") return false;
  return lessonNumber > FREE_FUNDAMENTAL_BELIEF_LIMIT;
}

export type TrialSessionModule = "teach_it" | "gemini_recall" | "voice_cube_recall" | "app_blueprint" | "scripture_game_pack";

function buildTrialStorageKey(moduleKey: TrialSessionModule, userKey?: string): string {
  const safeUser = (userKey || "guest").toLowerCase().trim().replace(/[^a-z0-9@._-]/g, "_") || "guest";
  return `stba_free_trial_sessions_v1_${moduleKey}_${safeUser}`;
}

export function getFreeTrialSessionsUsed(moduleKey: TrialSessionModule, userKey?: string): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(buildTrialStorageKey(moduleKey, userKey));
    const parsed = parseInt(raw || "0", 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function incrementFreeTrialSessionsUsed(moduleKey: TrialSessionModule, userKey?: string): number {
  const next = getFreeTrialSessionsUsed(moduleKey, userKey) + 1;
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(buildTrialStorageKey(moduleKey, userKey), String(next));
    } catch {}
  }
  return next;
}
