/**
 * Cloud + Server Persistence for Active Learning Studio (Spaced Repetition, Verbatim Recall Sequence, Retention Chart).
 * Syncs across localhost, Railway (/app/data), and authenticated Supabase user metadata.
 */
import { supabase, refreshOversizedSessionOnce } from "./supabase";
import { apiFetch, safeParseResponseJson } from "./apiFetch";

const QUEUE_KEY = "stba_recall_queue_items_v2";
const GYM_SEQ_KEY = "stba_gym_verse_sequence_v1";
const RETENTION_KEY = "stba_retention_chart_events_v3";
const DAILY_LIMIT_KEY = "stba_daily_verse_limit";
const DECAY_INTERVAL_KEY = "stba_recall_queue_frequency";
const POPUPS_ENABLED_KEY = "stba_recall_popups_enabled";

export interface CloudRecallSnapshot {
  queueItems: any[];
  gymSequence: any[];
  retentionEvents: any[];
  settings?: {
    dailyVerseLimit?: number;
    decayIntervalDays?: number;
    popupsEnabled?: boolean;
  };
  updatedAt: string;
}

function readLocalSnapshot(): CloudRecallSnapshot {
  const safeParse = (k: string, fallback: any) => {
    try {
      const raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };
  const queueItems = safeParse(QUEUE_KEY, []);
  const gymSequence = safeParse(GYM_SEQ_KEY, []);
  const retentionEvents = safeParse(RETENTION_KEY, []);
  return {
    queueItems: Array.isArray(queueItems) ? queueItems : [],
    gymSequence: Array.isArray(gymSequence) ? gymSequence : [],
    retentionEvents: Array.isArray(retentionEvents) ? retentionEvents : [],
    settings: {
      dailyVerseLimit: parseInt(localStorage.getItem(DAILY_LIMIT_KEY) || "1", 10) || 1,
      decayIntervalDays: parseInt(localStorage.getItem(DECAY_INTERVAL_KEY) || "3", 10) || 3,
      popupsEnabled: localStorage.getItem(POPUPS_ENABLED_KEY) === "true",
    },
    updatedAt: new Date().toISOString(),
  };
}

function normalizeRefKey(ref: string): string {
  return String(ref || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function mergeSnapshots(local: CloudRecallSnapshot, remote: CloudRecallSnapshot): CloudRecallSnapshot {
  const queueMap = new Map<string, any>();
  for (const item of remote.queueItems || []) {
    if (item?.reference) queueMap.set(normalizeRefKey(item.reference), item);
  }
  for (const item of local.queueItems || []) {
    if (!item?.reference) continue;
    const key = normalizeRefKey(item.reference);
    const existing = queueMap.get(key);
    if (!existing) {
      queueMap.set(key, item);
    } else {
      const existingAttempts = existing.retrievalAttempts || 0;
      const localAttempts = item.retrievalAttempts || 0;
      const existingTs = new Date(existing.lastReviewedAt || 0).getTime();
      const localTs = new Date(item.lastReviewedAt || 0).getTime();
      if (localAttempts > existingAttempts || localTs > existingTs) {
        queueMap.set(key, item);
      }
    }
  }

  const gymMap = new Map<string, any>();
  for (const v of [...(remote.gymSequence || []), ...(local.gymSequence || [])]) {
    if (v?.reference) {
      const k = normalizeRefKey(v.reference);
      if (!gymMap.has(k)) gymMap.set(k, v);
    }
  }

  const retMap = new Map<string, any>();
  for (const ev of [...(remote.retentionEvents || []), ...(local.retentionEvents || [])]) {
    if (ev?.id || ev?.timestamp) {
      retMap.set(String(ev.id || `${ev.reference || ""}_${ev.timestamp}`), ev);
    }
  }

  const localTs = new Date(local.updatedAt || 0).getTime();
  const remoteTs = new Date(remote.updatedAt || 0).getTime();

  return {
    queueItems: Array.from(queueMap.values()),
    gymSequence: Array.from(gymMap.values()),
    retentionEvents: Array.from(retMap.values()),
    settings: remoteTs > localTs && remote.settings ? remote.settings : local.settings,
    updatedAt: new Date(Math.max(localTs, remoteTs, Date.now())).toISOString(),
  };
}

function applySnapshotToLocalStorage(snap: CloudRecallSnapshot): void {
  if (typeof window === "undefined") return;
  if (Array.isArray(snap.queueItems) && snap.queueItems.length > 0) {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(snap.queueItems));
  }
  if (Array.isArray(snap.gymSequence) && snap.gymSequence.length > 0) {
    localStorage.setItem(GYM_SEQ_KEY, JSON.stringify(snap.gymSequence));
  }
  if (Array.isArray(snap.retentionEvents) && snap.retentionEvents.length > 0) {
    localStorage.setItem(RETENTION_KEY, JSON.stringify(snap.retentionEvents));
  }
  if (snap.settings) {
    if (typeof snap.settings.dailyVerseLimit === "number") {
      localStorage.setItem(DAILY_LIMIT_KEY, String(snap.settings.dailyVerseLimit));
    }
    if (typeof snap.settings.decayIntervalDays === "number") {
      localStorage.setItem(DECAY_INTERVAL_KEY, String(snap.settings.decayIntervalDays));
    }
    if (typeof snap.settings.popupsEnabled === "boolean") {
      localStorage.setItem(POPUPS_ENABLED_KEY, snap.settings.popupsEnabled ? "true" : "false");
    }
  }
}

let syncTimer: ReturnType<typeof setTimeout> | null = null;

async function getActiveUserId(): Promise<{ userId: string; isAuthed: boolean }> {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session;
    if (session?.access_token && session?.user?.id) {
      if (session.access_token.length > 4096) {
        await refreshOversizedSessionOnce();
      }
      return { userId: session.user.id, isAuthed: true };
    }
  } catch {}
  return { userId: "stba_default_user", isAuthed: false };
}

export async function pushRecallStateToCloud(): Promise<void> {
  if (typeof window === "undefined") return;
  const snapshot = readLocalSnapshot();
  const { userId, isAuthed } = await getActiveUserId();

  // 1. Persist to server /app/data/stba_recall_state_db.json
  try {
    await apiFetch("/api/recall/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, snapshot }),
    });
  } catch {}

  // 2. Persist to public.user_recall_state (NEVER auth.users user_metadata, which bloats JWT headers)
  if (isAuthed) {
    try {
      await supabase
        .from("user_recall_state")
        .upsert(
          {
            user_id: userId,
            snapshot,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        );
    } catch {}
  }
}

export function scheduleRecallCloudSync(): void {
  if (typeof window === "undefined") return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    pushRecallStateToCloud().catch(() => {});
  }, 800);
}

let hasHydratedOnce = false;

export async function hydrateRecallStateFromCloud(force = false): Promise<void> {
  if (typeof window === "undefined") return;
  if (hasHydratedOnce && !force) return;
  hasHydratedOnce = true;

  const { userId, isAuthed } = await getActiveUserId();
  let remote: CloudRecallSnapshot | null = null;

  // 1. Check public.user_recall_state table first (keeps JWT headers compact & works across localhost & Railway)
  if (isAuthed) {
    try {
      const { data } = await supabase
        .from("user_recall_state")
        .select("snapshot")
        .eq("user_id", userId)
        .maybeSingle();
      const snap = data?.snapshot;
      if (snap && typeof snap === "object") {
        remote = snap as CloudRecallSnapshot;
      }
    } catch {}
  }

  // 2. Check server /app/data/stba_recall_state_db.json
  try {
    const res = await apiFetch(`/api/recall/state?userId=${encodeURIComponent(userId)}`);
    if (res.ok) {
      const json = await safeParseResponseJson<any>(res);
      if (json?.ok && json.snapshot) {
        remote = remote ? mergeSnapshots(remote, json.snapshot) : json.snapshot;
      }
    }
  } catch {}

  const local = readLocalSnapshot();
  if (remote && ((remote.queueItems?.length || 0) > 0 || (remote.gymSequence?.length || 0) > 0)) {
    const merged = mergeSnapshots(local, remote);
    applySnapshotToLocalStorage(merged);
    window.dispatchEvent(new CustomEvent("stba-recall-queue-updated", { detail: { queue: merged.queueItems } }));
    window.dispatchEvent(new CustomEvent("stba-recall-settings-changed", { detail: merged.settings }));
  }

  // Push local -> cloud if local has items so localhost uploads its stacks immediately
  if ((local.queueItems?.length || 0) > 0 || (local.gymSequence?.length || 0) > 0) {
    pushRecallStateToCloud().catch(() => {});
  }
}
