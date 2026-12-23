import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Languages, ArrowUpRight, Loader2, X } from "lucide-react";
import { apiFetch, safeParseResponseJson } from "../../lib/apiFetch";

interface StrongsPreviewData {
  strongs: string;
  language: string;
  lemma: string;
  transliteration: string;
  pronunciation: string;
  definition: string;
  derivation?: string;
  kjvUsage?: string;
}

const strongsClientCache = new Map<string, StrongsPreviewData>();

const LEXICON_ABBR_REGEX =
  /\b(i\.e|e\.g|esp|fig|lit|prop|spec|gen|impl|comp|cf|etc|pl|sing|caus|pass|trans|intrans|metaph|prob|abbr|orig|usu|Heb|Gr|Chald|N\.T|O\.T|vs|v)\./gi;

function toBriefOneSentence(raw: string): string {
  const clean = String(raw || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  // Protect Strong's abbreviations (i.e., e.g., fig., esp., lit., etc.) so sentence splitting doesn't cut off mid-definition
  const protectedText = clean.replace(LEXICON_ABBR_REGEX, (m) => m.replace(/\./g, "\u0000"));
  const firstClause = (protectedText.split(/(?<=[.!?])\s+|;\s+/)[0] || protectedText)
    .replace(/\u0000/g, ".")
    .trim();

  // Extract the full main takeaway cleanly (up to ~280 chars without cutting off mid-thought)
  let concise = clean;
  if (concise.length > 280) {
    const cut = concise.slice(0, 276);
    const lastSpace = cut.lastIndexOf(" ");
    concise = `${(lastSpace > 120 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, "")}…`;
  }

  // Capitalize first letter cleanly if lowercase
  concise = concise.replace(/^[a-z]/, (ch) => ch.toUpperCase());
  return /[.!?…]$/.test(concise) ? concise : `${concise}.`;
}

interface StrongsHoverTriggerProps {
  code: string;
  theme?: "light" | "dark";
  onOpenWordStudy: (strongsCode: string) => void;
}

/**
 * Interactive Strong's number pill (e.g. G1657, H1285) with a frosted glassmorphic
 * hover preview card showing the Greek/Hebrew word study and one-click navigation
 * straight into the Word Study tab.
 */
export const StrongsHoverTrigger: React.FC<StrongsHoverTriggerProps> = ({
  code,
  theme = "dark",
  onOpenWordStudy,
}) => {
  const isStrongsCode = /^[gh]\d{1,5}$/i.test(code.trim());
  const normalizedCode = isStrongsCode ? code.toUpperCase().trim() : code.trim();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<StrongsPreviewData | null>(
    () => strongsClientCache.get(normalizedCode) || null
  );
  const [coords, setCoords] = useState<{ top: number; left: number; placeAbove: boolean }>({
    top: 0,
    left: 0,
    placeAbove: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isTouchInteraction = () => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(hover: none), (pointer: coarse)").matches ||
      (window.navigator.maxTouchPoints > 0 && window.innerWidth < 1024)
    );
  };

  const clearTimers = () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("touchstart", handleOutside);
    };
  }, [isOpen]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const cardWidth = Math.min(368, viewportW - 24);
    const placeAbove = rect.bottom + 220 > viewportH && rect.top > 220;
    let left = rect.left + rect.width / 2 - cardWidth / 2;
    left = Math.max(12, Math.min(left, viewportW - cardWidth - 12));
    const top = placeAbove ? rect.top - 10 : rect.bottom + 10;
    setCoords({ top, left, placeAbove });
  };

  const fetchPreview = async () => {
    if (strongsClientCache.has(normalizedCode)) {
      setData(strongsClientCache.get(normalizedCode)!);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch(`/api/strongs/${encodeURIComponent(normalizedCode)}`);
      if (res.ok) {
        const json = await safeParseResponseJson<any>(res);
        if (json?.ok && json?.strongs) {
          const entry: StrongsPreviewData = {
            strongs: json.strongs,
            language: json.language || (normalizedCode.startsWith("G") ? "Greek" : "Hebrew"),
            lemma: json.lemma || "",
            transliteration: json.transliteration || "",
            pronunciation: json.pronunciation || "",
            definition: json.definition || "Tap to view full lexical study.",
            derivation: json.derivation || "",
            kjvUsage: json.kjvUsage || "",
          };
          strongsClientCache.set(normalizedCode, entry);
          setData(entry);
        }
      }
    } catch {
      // Non-fatal: user can still click through to full Word Study
    } finally {
      setLoading(false);
    }
  };

  const handleMouseEnter = () => {
    if (isTouchInteraction()) return;
    clearTimers();
    openTimerRef.current = setTimeout(() => {
      updatePosition();
      setIsOpen(true);
      fetchPreview();
    }, 150);
  };

  const handleMouseLeave = () => {
    if (isTouchInteraction()) return;
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 180);
  };

  const handleTriggerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearTimers();
    if (isTouchInteraction()) {
      if (!isOpen) {
        updatePosition();
        setIsOpen(true);
        fetchPreview();
      } else {
        setIsOpen(false);
        onOpenWordStudy(normalizedCode);
      }
      return;
    }
    setIsOpen(false);
    onOpenWordStudy(normalizedCode);
  };

  const handleOpenFullStudy = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearTimers();
    setIsOpen(false);
    onOpenWordStudy(normalizedCode);
  };

  const isDark = theme === "dark";

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleTriggerClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md border font-mono text-[0.78em] font-bold tracking-wide align-baseline transition-all cursor-pointer active:scale-95 touch-manipulation ${
          isDark
            ? "bg-teal-500/15 hover:bg-teal-500/30 border-teal-400/40 text-teal-300 hover:text-white"
            : "bg-teal-50 hover:bg-teal-100 border-teal-600/35 text-teal-800 hover:text-teal-950"
        }`}
        title={`Hover or tap to preview Strong's ${normalizedCode} and open in Word Study`}
      >
        <span>{normalizedCode}</span>
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            onMouseEnter={clearTimers}
            onMouseLeave={handleMouseLeave}
            onClick={handleOpenFullStudy}
            role="dialog"
            aria-label={`Strong's ${data?.strongs || normalizedCode} preview`}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: "min(368px, calc(100vw - 24px))",
              transform: coords.placeAbove ? "translateY(-100%)" : "none",
              zIndex: 99999,
            }}
            className="rounded-2xl bg-[#0A162B]/95 backdrop-blur-xl border border-teal-400/35 text-stone-100 shadow-[0_18px_45px_rgba(0,0,0,0.6)] p-4 cursor-pointer transition-opacity animate-in fade-in duration-150"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-teal-500/20 border border-teal-400/30 text-teal-300">
                  <Languages className="w-3.5 h-3.5" />
                </span>
                <span className="font-mono text-xs font-bold tracking-wider text-teal-300 uppercase">
                  Strong&apos;s {data?.strongs || normalizedCode}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/10 text-amber-300">
                  {data?.language || (normalizedCode.startsWith("G") ? "Greek" : "Hebrew")}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    clearTimers();
                    setIsOpen(false);
                  }}
                  aria-label="Close Strong's preview"
                  className="p-1 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {loading && !data ? (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-stone-300 font-mono">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
                <span>Loading lexicon entry...</span>
              </div>
            ) : data ? (
              <div className="space-y-2.5">
                {(data.lemma || data.transliteration || data.pronunciation) && (
                  <div className="flex items-baseline gap-2 flex-wrap">
                    {data.lemma && (
                      <span className="text-lg font-serif font-bold text-white leading-none">
                        {data.lemma}
                      </span>
                    )}
                    {data.transliteration && (
                      <span className="text-sm font-serif font-bold italic text-[#F3CF65]">
                        {data.transliteration}
                      </span>
                    )}
                    {data.pronunciation && data.pronunciation !== data.transliteration && (
                      <span className="text-[11px] font-mono text-stone-400">
                        ({data.pronunciation})
                      </span>
                    )}
                  </div>
                )}

                <div>
                  <span className="block text-[10px] font-mono uppercase tracking-wider text-teal-300/90 font-bold mb-0.5">
                    Main Takeaway
                  </span>
                  <p className="text-xs text-stone-100 leading-relaxed">
                    {toBriefOneSentence(data.definition)}
                  </p>
                </div>

                {data.kjvUsage && (
                  <div className="pt-1.5 border-t border-white/10">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-amber-300/90 font-bold mr-1.5">
                      KJV Translated As:
                    </span>
                    <span className="text-[11px] text-stone-200 leading-snug">
                      {data.kjvUsage.length > 140 ? `${data.kjvUsage.slice(0, 137).trim()}…` : data.kjvUsage}
                    </span>
                  </div>
                )}

                {data.derivation && (
                  <div className="text-[11px] text-stone-400 leading-snug">
                    <span className="font-mono uppercase text-[10px] tracking-wider text-stone-400 font-semibold mr-1">
                      Root:
                    </span>
                    {data.derivation.length > 110 ? `${data.derivation.slice(0, 107).trim()}…` : data.derivation}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-stone-300 leading-relaxed">
                Click to open full lexical audit for Strong&apos;s {normalizedCode} in Word Study.
              </p>
            )}

            {/* Footer CTA */}
            <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-teal-300">
              <span>Open full Word Study</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
