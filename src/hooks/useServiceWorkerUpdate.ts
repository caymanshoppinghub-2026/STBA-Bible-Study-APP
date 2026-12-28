import { useState, useEffect, useCallback, useRef } from "react";

export interface ServiceWorkerUpdateState {
  updateAvailable: boolean;
  isReloading: boolean;
  reloadApp: () => void;
  dismiss: () => void;
}

/**
 * Reads the running client's own production build version hash from the HTML
 * that booted this bundle. Returns null in local Vite dev mode so the update
 * banner never appears during development.
 */
function getRunningClientVersion(): string | null {
  if (typeof document === "undefined") return null;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="stba-build-version"]');
  const metaVersion = meta?.content?.trim();
  if (metaVersion && metaVersion !== "stba-dev") {
    return metaVersion;
  }

  const scripts = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'));
  for (const script of scripts) {
    const match = script.getAttribute("src")?.match(/\/assets\/index-([A-Za-z0-9_-]+)\.js/);
    if (match?.[1]) {
      return `stba-${match[1]}`;
    }
  }

  return null;
}

/**
 * Verifies the live deployed version hash against /version.json and coordinates
 * with /sw.js so the update banner ONLY appears when a genuinely new production
 * build hash is live on the server.
 */
export function useServiceWorkerUpdate(): ServiceWorkerUpdateState {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [liveVersionHash, setLiveVersionHash] = useState<string | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [isReloading, setIsReloading] = useState(false);
  const reloadingRef = useRef(false);

  // Restore exact scroll & active pane position after a user-initiated update reload
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = sessionStorage.getItem("stba_update_restore_state_v1");
      if (!raw) return;
      sessionStorage.removeItem("stba_update_restore_state_v1");
      const saved = JSON.parse(raw);
      if (!saved || Date.now() - Number(saved.savedAt || 0) > 30000) return;
      const restoreScroll = () => {
        if (typeof saved.windowScrollY === "number" && saved.windowScrollY > 0) {
          window.scrollTo(0, saved.windowScrollY);
        }
        const mainPane = document.getElementById("stba-app-main-pane");
        if (mainPane && typeof saved.mainScrollTop === "number" && saved.mainScrollTop > 0) {
          mainPane.scrollTop = saved.mainScrollTop;
        }
      };
      setTimeout(restoreScroll, 150);
      setTimeout(restoreScroll, 500);
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const clientVersion = getRunningClientVersion();
    // Stay completely hidden in dev mode (when no production bundle hash is running)
    if (!clientVersion) {
      return;
    }

    let isMounted = true;
    let registrationRef: ServiceWorkerRegistration | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let checkInFlight = false;

    const verifyLiveManifestVersion = async (candidateWorker?: ServiceWorker | null) => {
      if (checkInFlight || !isMounted) return;
      checkInFlight = true;
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (!res.ok) return;

        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) return;

        const manifest = (await res.json()) as { version?: string; dev?: boolean };
        const serverVersion = typeof manifest?.version === "string" ? manifest.version.trim() : "";

        // Ignore dev manifests or empty responses
        if (!serverVersion || manifest?.dev || serverVersion === "stba-dev") {
          return;
        }

        if (!isMounted) return;

        if (serverVersion !== clientVersion) {
          const workerToActivate = candidateWorker || registrationRef?.waiting || null;
          if (workerToActivate) {
            setWaitingWorker(workerToActivate);
          }
          setLiveVersionHash(serverVersion);
        } else {
          // Live production hash still matches the running client: keep banner hidden
          setLiveVersionHash(null);
          if (candidateWorker) {
            try {
              candidateWorker.postMessage({ type: "SKIP_WAITING" });
            } catch {}
          }
        }
      } catch {
        // Offline or transient network error: keep banner hidden
      } finally {
        checkInFlight = false;
      }
    };

    const triggerUpdateCheck = () => {
      if (registrationRef) {
        registrationRef.update().catch(() => {});
      }
      void verifyLiveManifestVersion();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        triggerUpdateCheck();
      }
    };

    const handleControllerChange = () => {
      if (reloadingRef.current) {
        window.location.reload();
      }
    };

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((registration) => {
          if (!isMounted) return;
          registrationRef = registration;

          if (registration.waiting && navigator.serviceWorker.controller) {
            void verifyLiveManifestVersion(registration.waiting);
          }

          const trackInstallingWorker = (worker: ServiceWorker | null) => {
            if (!worker) return;
            worker.addEventListener("statechange", () => {
              if (!isMounted) return;
              if (worker.state === "installed" && navigator.serviceWorker.controller) {
                void verifyLiveManifestVersion(worker);
              }
            });
          };

          if (registration.installing) {
            trackInstallingWorker(registration.installing);
          }

          registration.addEventListener("updatefound", () => {
            trackInstallingWorker(registration.installing);
          });
        })
        .catch((err) => {
          console.warn("[SW Update] Registration skipped:", err);
        });
    }

    // Initial check & periodic checks while visible
    void verifyLiveManifestVersion();
    window.addEventListener("focus", triggerUpdateCheck);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    pollTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        triggerUpdateCheck();
      }
    }, 60_000);

    return () => {
      isMounted = false;
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      }
      window.removeEventListener("focus", triggerUpdateCheck);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  const reloadApp = useCallback(() => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    setIsReloading(true);

    // Snapshot active session scroll & trigger any in-memory editors to flush before updating
    try {
      window.dispatchEvent(new CustomEvent("stba-before-update-reload"));
      const mainPane = document.getElementById("stba-app-main-pane");
      sessionStorage.setItem(
        "stba_update_restore_state_v1",
        JSON.stringify({
          pathname: window.location.pathname,
          windowScrollY: window.scrollY || 0,
          mainScrollTop: mainPane ? mainPane.scrollTop : 0,
          savedAt: Date.now(),
        })
      );
    } catch {}

    if (waitingWorker) {
      try {
        waitingWorker.postMessage({ type: "SKIP_WAITING" });
      } catch {
        window.location.reload();
        return;
      }
      // Safety fallback in case controllerchange does not fire promptly on iOS Safari PWA
      setTimeout(() => {
        window.location.reload();
      }, 1200);
    } else {
      window.location.reload();
    }
  }, [waitingWorker]);

  const dismiss = useCallback(() => {
    if (liveVersionHash) {
      setDismissedVersion(liveVersionHash);
    }
  }, [liveVersionHash]);

  const updateAvailable = Boolean(liveVersionHash && liveVersionHash !== dismissedVersion);

  return {
    updateAvailable,
    isReloading,
    reloadApp,
    dismiss,
  };
}
