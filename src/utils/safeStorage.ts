/**
 * Quota-safe localStorage helpers for STBA.
 * Prevents QuotaExceededError inside React effects/renders from crashing the app
 * while automatically pruning disposable study caches and preserving auth/profile keys.
 */

const DISPOSABLE_CACHE_PREFIXES = [
  "stba_study_exegesis_cache_",
  "stba_elder_stephen_session_",
  "stba_xref_insight_",
  "stba_last_study_report_",
  "stba_customVerses_",
  "stba_stepChats_",
  "stba_chatInputs_",
];

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { name?: string; code?: number; message?: string };
  return (
    anyErr.name === "QuotaExceededError" ||
    anyErr.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    anyErr.code === 22 ||
    anyErr.code === 1014 ||
    /quota/i.test(String(anyErr.message || ""))
  );
}

/**
 * Safely read a localStorage key without throwing in restricted storage modes.
 */
export function safeLocalStorageGet(key: string): string | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Safely remove a localStorage key.
 */
export function safeLocalStorageRemove(key: string): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Prunes largest disposable STBA study cache entries (never touches Supabase auth tokens,
 * user profile, Sabbath School progress, or user settings).
 */
export function pruneStbaLocalStorageCaches(preserveKey?: string): number {
  if (typeof window === "undefined" || !window.localStorage) return 0;
  let removed = 0;
  try {
    const candidates: Array<{ key: string; size: number }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || k === preserveKey) continue;
      if (k.startsWith("sb-") || k === "stba_user_profile" || k === "stba_user_tier") continue;
      if (DISPOSABLE_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix))) {
        const val = window.localStorage.getItem(k) || "";
        candidates.push({ key: k, size: val.length });
      }
    }
    // Remove largest disposable caches first so quota recovers immediately
    candidates.sort((a, b) => b.size - a.size);
    for (const item of candidates) {
      try {
        window.localStorage.removeItem(item.key);
        removed++;
      } catch {
        // Continue pruning remaining entries
      }
    }
  } catch {
    // Non-fatal
  }
  return removed;
}

/**
 * Caps the number of localStorage keys sharing a given prefix (e.g. per-passage Elder Stephen sessions)
 * so repeated Bible searches never exhaust browser storage quota over time.
 */
export function capLocalStoragePrefixKeys(
  prefix: string,
  maxKeep: number,
  activeKey?: string
): void {
  if (typeof window === "undefined" || !window.localStorage || maxKeep < 1) return;
  try {
    const matching: Array<{ key: string; size: number }> = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const val = window.localStorage.getItem(k) || "";
      matching.push({ key: k, size: val.length });
    }
    if (matching.length <= maxKeep) return;
    const removable = matching.filter((item) => item.key !== activeKey);
    // Drop largest/oldest excess entries until within cap
    removable.sort((a, b) => b.size - a.size);
    const excess = matching.length - maxKeep;
    for (let i = 0; i < excess && i < removable.length; i++) {
      try {
        window.localStorage.removeItem(removable[i].key);
      } catch {
        // Ignore
      }
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Quota-safe localStorage.setItem wrapper.
 * Automatically prunes disposable STBA study caches and retries once on QuotaExceededError.
 * Never throws an uncaught exception into React renders or effects.
 */
export function safeLocalStorageSet(key: string, value: string): boolean {
  if (typeof window === "undefined" || !window.localStorage) return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch (err) {
    if (isQuotaError(err)) {
      pruneStbaLocalStorageCaches(key);
      try {
        window.localStorage.setItem(key, value);
        return true;
      } catch {
        // Storage remains full (e.g., private browsing or huge payload); fail silently
        return false;
      }
    }
    return false;
  }
}


let lastQuotaWarnAt = 0;

/**
 * Installs a one-time boot guard on Storage.prototype.setItem for window.localStorage.
 * If any legacy or third-party module triggers QuotaExceededError, disposable STBA caches
 * are pruned and retried once; if storage remains unavailable, the failure is logged and
 * absorbed instead of crashing the React tree into a blank screen.
 */
export function installGlobalLocalStorageQuotaGuard(): void {
  if (typeof window === "undefined" || typeof Storage === "undefined" || !Storage.prototype) return;
  const proto = Storage.prototype as Storage & { __stbaQuotaGuarded?: boolean };
  if (proto.__stbaQuotaGuarded) return;
  const origSetItem = proto.setItem;
  if (typeof origSetItem !== "function") return;
  proto.__stbaQuotaGuarded = true;

  proto.setItem = function (key: string, value: string): void {
    try {
      origSetItem.call(this, key, value);
    } catch (err) {
      let isLocal = false;
      try {
        isLocal = this === window.localStorage;
      } catch {
        isLocal = false;
      }
      if (isQuotaError(err)) {
        if (isLocal) {
          pruneStbaLocalStorageCaches(String(key));
          try {
            origSetItem.call(this, key, value);
            return;
          } catch {
            // Fall through to graceful warning
          }
        }
        const now = Date.now();
        if (now - lastQuotaWarnAt > 10000) {
          lastQuotaWarnAt = now;
          console.warn("[STBA Storage] Web Storage quota full; skipped persisting non-critical key:", key);
        }
        return;
      }
      throw err;
    }
  };
}
