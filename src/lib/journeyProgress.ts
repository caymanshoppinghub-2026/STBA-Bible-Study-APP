/**
 * Unified Spiritual Learning Journey Progress Aggregator
 *
 * Bridges Supabase live tables (`active_recall_mastery`, `track_progress`) with
 * all local study modules (Verbatim Recall, Doctrine Navigator, Visual Memory Grid,
 * CSMS Exegetical Coach, and Teach It Studio) so the Dashboard's 4 rings update
 * accurately in real time and never falsely reset to 0% when local progress exists.
 */

import { upsertActiveRecallMastery } from "./trackSync";
import { loadCsmsCoachProfile } from "./csmsCoachEngine";

export const JOURNEY_STATS_UPDATED_EVENT = "stba-journey-stats-updated";
const JOURNEY_TELEMETRY_STORAGE_KEY = "stba_journey_telemetry_v1";

export interface JourneyStatsResult {
  scriptureMastery: number;
  doctrineMastery: number;
  activeRecall: number;
  teachingConfidence: number;
}

interface LocalRecallEntry {
  reference: string;
  bestScore: number;
  lastScore: number;
  attempts: number;
  successes: number;
  updatedAt: string;
}

interface LocalTeachEntry {
  reference: string;
  score: number;
  updatedAt: string;
}

interface LocalJourneyTelemetry {
  recallVerses: Record<string, LocalRecallEntry>;
  teachSessions: Record<string, LocalTeachEntry>;
  doctrineNodes: string[];
  csmsStepsCompleted: number;
  csmsCompletedPassages: string[];
}

function normalizeRef(ref: string): string {
  return String(ref || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function loadTelemetry(): LocalJourneyTelemetry {
  const empty: LocalJourneyTelemetry = {
    recallVerses: {},
    teachSessions: {},
    doctrineNodes: [],
    csmsStepsCompleted: 0,
    csmsCompletedPassages: []
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = localStorage.getItem(JOURNEY_TELEMETRY_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      recallVerses: parsed?.recallVerses && typeof parsed.recallVerses === "object" ? parsed.recallVerses : {},
      teachSessions: parsed?.teachSessions && typeof parsed.teachSessions === "object" ? parsed.teachSessions : {},
      doctrineNodes: Array.isArray(parsed?.doctrineNodes) ? parsed.doctrineNodes : [],
      csmsStepsCompleted: typeof parsed?.csmsStepsCompleted === "number" ? parsed.csmsStepsCompleted : 0,
      csmsCompletedPassages: Array.isArray(parsed?.csmsCompletedPassages) ? parsed.csmsCompletedPassages : []
    };
  } catch {
    return empty;
  }
}

function saveTelemetry(data: LocalJourneyTelemetry): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(JOURNEY_TELEMETRY_STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function notifyJourneyStatsUpdated(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(JOURNEY_STATS_UPDATED_EVENT));
  } catch {}
}

/**
 * Records a Verbatim Recall completion locally and upserts into Supabase `active_recall_mastery`.
 */
export async function recordVerbatimRecallProgress(params: {
  userId?: string;
  reference: string;
  score: number;
  trackId?: string;
}): Promise<void> {
  const { userId, reference, score, trackId = "verbatim-recall" } = params;
  const cleanRef = String(reference || "").trim();
  if (!cleanRef) return;

  const clampedScore = Math.max(0, Math.min(100, Math.round(score || 0)));
  const isSuccess = clampedScore >= 75;
  const key = normalizeRef(cleanRef);

  const telemetry = loadTelemetry();
  const prev = telemetry.recallVerses[key];
  telemetry.recallVerses[key] = {
    reference: cleanRef,
    bestScore: prev ? Math.max(prev.bestScore, clampedScore) : clampedScore,
    lastScore: clampedScore,
    attempts: (prev?.attempts || 0) + 1,
    successes: (prev?.successes || 0) + (isSuccess ? 1 : 0),
    updatedAt: new Date().toISOString()
  };
  saveTelemetry(telemetry);
  notifyJourneyStatsUpdated();

  if (userId) {
    const masteryLevel: "Mastered" | "Developing" | "Weak" =
      clampedScore >= 85 ? "Mastered" : clampedScore >= 60 ? "Developing" : "Weak";
    try {
      await upsertActiveRecallMastery({
        userId,
        trackId,
        verseReference: cleanRef,
        masteryLevel,
        isSuccess
      });
      notifyJourneyStatsUpdated();
    } catch (err) {
      console.warn("[JourneyProgress] Supabase recall sync skipped:", err);
    }
  }
}

/**
 * Records a Teach It Studio evaluation score locally so Teaching Confidence updates in real time.
 */
export function recordTeachItConfidenceProgress(params: {
  reference: string;
  score: number;
}): void {
  const cleanRef = String(params.reference || "").trim();
  const clampedScore = Math.max(0, Math.min(100, Math.round(params.score || 0)));
  if (!cleanRef || clampedScore <= 0) return;

  const key = normalizeRef(cleanRef);
  const telemetry = loadTelemetry();
  const prev = telemetry.teachSessions[key];
  telemetry.teachSessions[key] = {
    reference: cleanRef,
    score: prev ? Math.max(prev.score, clampedScore) : clampedScore,
    updatedAt: new Date().toISOString()
  };
  saveTelemetry(telemetry);
  notifyJourneyStatsUpdated();
}

/**
 * Records Doctrine Navigator node study/mastery progress and notifies the dashboard.
 */
export function recordDoctrineNavigatorProgress(nodeKey: string): void {
  const cleanKey = String(nodeKey || "").trim();
  if (!cleanKey) return;
  const telemetry = loadTelemetry();
  if (!telemetry.doctrineNodes.includes(cleanKey)) {
    telemetry.doctrineNodes.push(cleanKey);
    saveTelemetry(telemetry);
  }
  notifyJourneyStatsUpdated();
}

/**
 * Records CSMS Exegetical Coach step/passage mastery and notifies the dashboard.
 */
export function recordCsmsCoachProgress(params: {
  reference: string;
  completedStepCount: number;
}): void {
  const cleanRef = String(params.reference || "").trim();
  const telemetry = loadTelemetry();
  telemetry.csmsStepsCompleted = Math.max(telemetry.csmsStepsCompleted, params.completedStepCount);
  if (cleanRef && params.completedStepCount >= 7) {
    const refKey = normalizeRef(cleanRef);
    if (!telemetry.csmsCompletedPassages.includes(refKey)) {
      telemetry.csmsCompletedPassages.push(refKey);
    }
  }
  saveTelemetry(telemetry);
  notifyJourneyStatsUpdated();
}

/**
 * Computes the 4 Spiritual Learning Journey gauges by unifying Supabase rows with
 * local Verbatim Recall, Doctrine Navigator, Visual Memory Grid, CSMS Coach, and Teach It Studio progress.
 */
export function computeUnifiedJourneyStats(params: {
  recallRows?: any[] | null;
  trackRows?: any[] | null;
  userKey?: string;
}): JourneyStatsResult {
  const { recallRows, trackRows, userKey = "guest" } = params;
  const telemetry = loadTelemetry();

  // ---------------------------------------------------------------------------
  // 1. SCRIPTURE MASTERY (Mastered verses across Supabase, Verbatim Recall, Vault, & CSMS Coach)
  // ---------------------------------------------------------------------------
  const masteredScriptureKeys = new Set<string>();

  if (Array.isArray(recallRows)) {
    recallRows.forEach((r: any) => {
      if (r?.verse_reference && (r.mastery_level >= 2 || (r.successes || 0) >= 1)) {
        masteredScriptureKeys.add(normalizeRef(r.verse_reference));
      }
    });
  }

  Object.entries(telemetry.recallVerses).forEach(([k, entry]) => {
    if (entry.bestScore >= 75 || entry.successes >= 1) {
      masteredScriptureKeys.add(k);
    }
  });

  if (typeof window !== "undefined") {
    try {
      const vaultedRaw = localStorage.getItem("stba_vaulted_verses");
      const vaulted = vaultedRaw ? JSON.parse(vaultedRaw) : [];
      if (Array.isArray(vaulted)) {
        vaulted.forEach((ref: any) => {
          if (typeof ref === "string" && ref.trim()) {
            masteredScriptureKeys.add(normalizeRef(ref));
          }
        });
      }
    } catch {}
  }

  // Include CSMS Exegetical Coach completed passages & step progress
  const csmsProfile = loadCsmsCoachProfile(userKey);
  const csmsCompletedCount = Math.max(
    csmsProfile.completedPassages?.length || 0,
    telemetry.csmsCompletedPassages.length
  );
  const csmsStepCredit = Math.min(3, (csmsProfile.totalEvaluatedSteps || 0) * 0.25);

  const scriptureMasteryUnits = masteredScriptureKeys.size + csmsCompletedCount + csmsStepCredit;
  const scriptureMastery =
    scriptureMasteryUnits > 0
      ? Math.min(100, Math.max(1, Math.round((scriptureMasteryUnits / 10) * 100)))
      : 0;

  // ---------------------------------------------------------------------------
  // 2. DOCTRINE MASTERY (Study Tracks + Doctrine Navigator Nodes + Visual Memory Grid)
  // ---------------------------------------------------------------------------
  const doctrineUnits = new Set<string>();

  if (Array.isArray(trackRows)) {
    trackRows.forEach((t: any) => {
      if (Array.isArray(t?.studied_texts)) {
        t.studied_texts.forEach((verse: string) => {
          if (typeof verse === "string" && verse.trim()) {
            doctrineUnits.add(`track:${normalizeRef(verse)}`);
          }
        });
      }
    });
  }

  telemetry.doctrineNodes.forEach((n) => doctrineUnits.add(`node:${n}`));

  if (typeof window !== "undefined") {
    try {
      // Visual Memory Grid mastered beliefs (1–28)
      const vmgRaw = localStorage.getItem("stba_vmg_mastered_beliefs");
      const vmgArr = vmgRaw ? JSON.parse(vmgRaw) : [];
      if (Array.isArray(vmgArr)) {
        vmgArr.forEach((num: any) => {
          if (num !== null && num !== undefined) {
            doctrineUnits.add(`belief:${num}`);
          }
        });
      }
    } catch {}

    try {
      // Doctrine Navigator node step clicks (v3: map of nodeKey -> click count)
      const nodeStepsRaw = localStorage.getItem("stba_doctrine_node_steps_v3");
      const nodeSteps = nodeStepsRaw ? JSON.parse(nodeStepsRaw) : {};
      if (nodeSteps && typeof nodeSteps === "object") {
        Object.entries(nodeSteps).forEach(([nodeKey, count]) => {
          if (typeof count === "number" && count >= 1) {
            doctrineUnits.add(`nav:${nodeKey}`);
          }
        });
      }
    } catch {}
  }

  const doctrineMastery =
    doctrineUnits.size > 0
      ? Math.min(100, Math.max(1, Math.round((doctrineUnits.size / 28) * 100)))
      : 0;

  // ---------------------------------------------------------------------------
  // 3. ACTIVE RECALL (Supabase recall rows + Track recall scores + Local Verbatim Recall)
  // ---------------------------------------------------------------------------
  let totalAttempts = 0;
  let totalSuccesses = 0;
  const seenDbRefs = new Set<string>();

  if (Array.isArray(recallRows)) {
    recallRows.forEach((r: any) => {
      if (r?.verse_reference) seenDbRefs.add(normalizeRef(r.verse_reference));
      totalAttempts += r?.attempts || 0;
      totalSuccesses += r?.successes || 0;
    });
  }

  const localRecallEntries = Object.entries(telemetry.recallVerses);
  let localScoreSum = 0;
  let localScoreCount = 0;
  localRecallEntries.forEach(([refKey, entry]) => {
    localScoreSum += entry.bestScore;
    localScoreCount += 1;
    if (!seenDbRefs.has(refKey)) {
      totalAttempts += entry.attempts || 0;
      totalSuccesses += entry.successes || 0;
    }
  });

  let trackRecallScoreSum = 0;
  let trackRecallCount = 0;
  if (Array.isArray(trackRows)) {
    trackRows.forEach((t: any) => {
      if (t?.active_recall && typeof t.active_recall.score === "number" && t.active_recall.score > 0) {
        trackRecallScoreSum += t.active_recall.score;
        trackRecallCount += 1;
      }
    });
  }

  let activeRecall = 0;
  if (localScoreCount > 0 && totalAttempts > 0) {
    const dbSuccessRate = Math.round((totalSuccesses / totalAttempts) * 100);
    const localAvg = Math.round(localScoreSum / localScoreCount);
    activeRecall = Math.min(100, Math.round((dbSuccessRate + localAvg) / 2));
  } else if (totalAttempts > 0) {
    activeRecall = Math.min(100, Math.round((totalSuccesses / totalAttempts) * 100));
  } else if (localScoreCount > 0) {
    activeRecall = Math.min(100, Math.round(localScoreSum / localScoreCount));
  } else if (trackRecallCount > 0) {
    activeRecall = Math.min(100, Math.round(trackRecallScoreSum / trackRecallCount));
  }

  // ---------------------------------------------------------------------------
  // 4. TEACHING CONFIDENCE (Study Track Teach It + Standalone Teach It Studio + CSMS Coach readiness)
  // ---------------------------------------------------------------------------
  const teachScores: number[] = [];
  if (Array.isArray(trackRows)) {
    trackRows.forEach((t: any) => {
      if (t?.teach_it && typeof t.teach_it.score === "number" && t.teach_it.score > 0) {
        teachScores.push(t.teach_it.score);
      }
    });
  }
  Object.values(telemetry.teachSessions).forEach((s) => {
    if (typeof s.score === "number" && s.score > 0) {
      teachScores.push(s.score);
    }
  });

  const csmsReadiness =
    (csmsProfile.totalEvaluatedSteps || 0) > 0 && csmsProfile.comprehensionScore > 0
      ? Math.round(csmsProfile.comprehensionScore)
      : 0;

  let teachingConfidence = 0;
  if (teachScores.length > 0 && csmsReadiness > 0) {
    const teachAvg = teachScores.reduce((a, b) => a + b, 0) / teachScores.length;
    teachingConfidence = Math.min(100, Math.round(teachAvg * 0.75 + csmsReadiness * 0.25));
  } else if (teachScores.length > 0) {
    teachingConfidence = Math.min(
      100,
      Math.round(teachScores.reduce((a, b) => a + b, 0) / teachScores.length)
    );
  } else if (csmsReadiness > 0) {
    // Exegetical mastery in CSMS Coach builds foundational teaching readiness
    teachingConfidence = Math.min(100, Math.round(csmsReadiness * 0.6));
  }

  return {
    scriptureMastery,
    doctrineMastery,
    activeRecall,
    teachingConfidence
  };
}
