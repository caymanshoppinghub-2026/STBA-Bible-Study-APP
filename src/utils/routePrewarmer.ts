import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { apiFetch } from "../lib/apiFetch";
import { loadBookTimestampIndex } from "../data/kjvAudioCatalog";
import { prefetchGeminiSpeech } from "./geminiSpeechPlayer";

const warmedKeys = new Set<string>();

function runOnce(key: string, fn: () => void) {
  if (warmedKeys.has(key)) return;
  warmedKeys.add(key);
  try {
    fn();
  } catch {
    // Non-fatal background warm-up
  }
}

/**
 * Proactively pre-warms AI, audio, and data caches in the background as soon as
 * the user navigates into a route, so Elder Stephen and interactive tools launch immediately.
 */
export function useRoutePrewarmer() {
  const location = useLocation();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const path = (location.pathname || "/").toLowerCase();

    const timer = window.setTimeout(() => {
      // 1. Always keep backend server & Elder Stephen voice pipeline warm
      runOnce("core-health", () => {
        void apiFetch("/api/health").catch(() => {});
      });

      // 2. Route-specific background pre-caching
      if (path === "/dashboard" || path === "/") {
        runOnce("warm-dashboard", () => {
          void apiFetch("/api/sabbath/current-week").catch(() => {});
          prefetchGeminiSpeech("Welcome back to Study To Be Approved. Let us open the Word together.", {
            voice: "Andrew",
            strictMicrosoftNatural: true,
          });
        });
      } else if (path.startsWith("/stba")) {
        runOnce("warm-stba", () => {
          void loadBookTimestampIndex("revelation").catch(() => {});
          void apiFetch("/api/strongs/G5083").catch(() => {});
          prefetchGeminiSpeech("Let us examine this passage carefully in its biblical context.", {
            voice: "Andrew",
            strictMicrosoftNatural: true,
          });
        });
      } else if (path.startsWith("/sabbath-school")) {
        runOnce("warm-sabbath", () => {
          void apiFetch("/api/sabbath/current-week").catch(() => {});
        });
      } else if (path.startsWith("/tracks") || path.startsWith("/doctrine")) {
        runOnce("warm-tracks-doctrine", () => {
          void loadBookTimestampIndex("revelation").catch(() => {});
        });
      } else if (path.startsWith("/teach") || path.startsWith("/recall")) {
        runOnce("warm-teach-recall", () => {
          prefetchGeminiSpeech("Ready to guide your active recall and teaching session.", {
            voice: "Andrew",
            strictMicrosoftNatural: true,
          });
        });
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [location.pathname]);
}
