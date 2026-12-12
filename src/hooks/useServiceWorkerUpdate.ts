import { useState, useEffect, useCallback, useRef } from "react";

export interface ServiceWorkerUpdateState {
  updateAvailable: boolean;
  isReloading: boolean;
  reloadApp: () => void;
  dismiss: () => void;
}

/**
 * Registers the lightweight /sw.js update-detector service worker, polls for
 * newly deployed builds on focus / visibility resume / interval, and exposes a
 * clean Reload trigger that activates the waiting worker without closing the app.
 */
export function useServiceWorkerUpdate(): ServiceWorkerUpdateState {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const reloadingRef = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let isMounted = true;
    let registrationRef: ServiceWorkerRegistration | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const triggerUpdateCheck = () => {
      if (registrationRef) {
        registrationRef.update().catch(() => {});
      }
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

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((registration) => {
        if (!isMounted) return;
        registrationRef = registration;

        // If a newer worker is already waiting when the app loads, show the banner immediately
        if (registration.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(registration.waiting);
          setDismissed(false);
        }

        const trackInstallingWorker = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (!isMounted) return;
            if (worker.state === "installed" && navigator.serviceWorker.controller) {
              setWaitingWorker(worker);
              setDismissed(false);
            }
          });
        };

        if (registration.installing) {
          trackInstallingWorker(registration.installing);
        }

        registration.addEventListener("updatefound", () => {
          trackInstallingWorker(registration.installing);
        });

        // Check for updates whenever the user returns to the app/PWA or every 60s while visible
        window.addEventListener("focus", triggerUpdateCheck);
        document.addEventListener("visibilitychange", handleVisibilityChange);
        pollTimer = setInterval(() => {
          if (document.visibilityState === "visible") {
            triggerUpdateCheck();
          }
        }, 60_000);
      })
      .catch((err) => {
        console.warn("[SW Update] Registration skipped:", err);
      });

    return () => {
      isMounted = false;
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
      window.removeEventListener("focus", triggerUpdateCheck);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  const reloadApp = useCallback(() => {
    if (reloadingRef.current) return;
    reloadingRef.current = true;
    setIsReloading(true);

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
    setDismissed(true);
  }, []);

  return {
    updateAvailable: Boolean(waitingWorker) && !dismissed,
    isReloading,
    reloadApp,
    dismiss,
  };
}
