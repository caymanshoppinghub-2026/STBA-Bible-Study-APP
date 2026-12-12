import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Languages, ArrowUpRight, Loader2 } from "lucide-react";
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

function toBriefOneSentence(raw: string): string {
  const clean = String(raw || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const firstClause = clean.split(/(?<=[.!?])\s+|;\s+/)[0] || clean;
  const trimmed = firstClause.length > 120 ? `${firstClause.slice(0, 117).trimEnd()}…` : firstClause;
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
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
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = () => {
    if (openTimerRef.current) clearTimeout(openTimerRef.current);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  };

  useEffect(() => () => clearTimers(), []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cardWidth = 320;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const placeAbove = rect.bottom + 240 > viewportH && rect.top > 240;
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
    clearTimers();
    openTimerRef.current = setTimeout(() => {
      updatePosition();
      setIsOpen(true);
      fetchPreview();
    }, 150);
  };

  const handleMouseLeave = () => {
    clearTimers();
    closeTimerRef.current = setTimeout(() => {
      setIsOpen(false);
    }, 180);
  };

  const handleClick = (e: React.MouseEvent) => {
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
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md border font-mono text-[0.78em] font-bold tracking-wide align-baseline transition-all cursor-pointer active:scale-95 ${
          isDark
            ? "bg-teal-500/15 hover:bg-teal-500/30 border-teal-400/40 text-teal-300 hover:text-white"
            : "bg-teal-50 hover:bg-teal-100 border-teal-600/35 text-teal-800 hover:text-teal-950"
        }`}
        title={`Hover to preview or click to open Strong's ${normalizedCode} in Word Study`}
      >
        <span>{normalizedCode}</span>
      </button>

      {isOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onMouseEnter={clearTimers}
            onMouseLeave={handleMouseLeave}
            onClick={handleClick}
            role="tooltip"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: "320px",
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
              <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 rounded-full bg-white/10 text-amber-300">
                {data?.language || (normalizedCode.startsWith("G") ? "Greek" : "Hebrew")}
              </span>
            </div>

            {loading && !data ? (
              <div className="py-4 flex items-center justify-center gap-2 text-xs text-stone-300 font-mono">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-400" />
                <span>Loading lexicon entry...</span>
              </div>
            ) : data ? (
              <div className="space-y-2">
                <div className="flex items-baseline gap-2 flex-wrap">
                  {data.lemma && (
                    <span className="text-xl font-serif font-bold text-[#F3CF65]">
                      {data.lemma}
                    </span>
                  )}
                  {data.transliteration && (
                    <span className="text-sm italic text-teal-200 font-medium">
                      {data.transliteration}
                    </span>
                  )}
                  {data.pronunciation && data.pronunciation !== data.transliteration && (
                    <span className="text-xs font-mono text-stone-400">
                      ({data.pronunciation})
                    </span>
                  )}
                </div>

                <p className="text-xs text-stone-200 leading-relaxed line-clamp-2">
                  {toBriefOneSentence(data.definition)}
                </p>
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
