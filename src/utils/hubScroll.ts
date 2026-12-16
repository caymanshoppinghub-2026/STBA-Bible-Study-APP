/**
 * Scrolls the page to a section that lives inside the embedded Learn More hub iframe,
 * landing it just below the sticky navigation bar, then re-corrects once after layout settles.
 */
export const HUB_SECTION_ALIASES: Record<string, string> = {
  "active-study-engine": "study-engine",
  "quick-access-section": "study-tracks",
  "passive-recognition": "passive-vs-active",
  "method": "the-method",
  "forgetting-curve": "forgetting-curve",
  "cognitive-recall": "recall-platform",
  "beginner-map": "beginner-progression"
};

export function scrollToHubSection(elementId: string, navOffset = 84): boolean {
  const frame = document.querySelector("iframe[src*='learn-more-hub']") as HTMLIFrameElement | null;
  const doc = frame?.contentDocument;
  if (!frame || !doc) return false;
  const targetId = HUB_SECTION_ALIASES[elementId] || elementId;
  if (!doc.getElementById(targetId)) return false;

  const computeTop = (): number => {
    const el = doc.getElementById(targetId);
    if (!el) return 0;
    return Math.max(
      0,
      frame.getBoundingClientRect().top + window.scrollY + el.getBoundingClientRect().top - navOffset
    );
  };

  window.scrollTo({ top: computeTop(), behavior: "smooth" });
  // Layout (images/video) can shift while smooth-scrolling; settle precisely afterwards.
  window.setTimeout(() => {
    const desired = computeTop();
    if (Math.abs(window.scrollY - desired) > 8) {
      window.scrollTo({ top: desired, behavior: "smooth" });
    }
  }, 900);
  return true;
}
