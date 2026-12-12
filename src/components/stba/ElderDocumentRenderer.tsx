import React from "react";
import { ScriptureLinkedText } from "./ScriptureLinkedText";

interface ElderDocumentRendererProps {
  text: string;
  onNavigateRef: (reference: string) => void;
  theme?: "light" | "dark";
  fontSize?: number;
  className?: string;
}

/**
 * Renders inline bold (**...**) segments while preserving ScriptureLinkedText
 * hover pop-ups and click navigation untouched.
 */
function renderInlineText(
  raw: string,
  onNavigateRef: (reference: string) => void,
  theme: "light" | "dark"
): React.ReactNode {
  const parts = raw.split(/(\*\*[^*]+\*\*)/g);
  if (parts.length === 1) {
    return (
      <ScriptureLinkedText
        text={raw.replace(/\*\*/g, "")}
        onNavigateRef={onNavigateRef}
        theme={theme}
      />
    );
  }
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const inner = part.slice(2, -2);
      return (
        <strong
          key={idx}
          className={`font-bold ${theme === "dark" ? "text-white" : "text-stone-950"}`}
        >
          <ScriptureLinkedText text={inner} onNavigateRef={onNavigateRef} theme={theme} />
        </strong>
      );
    }
    if (!part) return null;
    return (
      <ScriptureLinkedText
        key={idx}
        text={part.replace(/\*\*/g, "")}
        onNavigateRef={onNavigateRef}
        theme={theme}
      />
    );
  });
}

/**
 * Professionally polished document renderer for Elder Stephen outputs across
 * Notebook, Doctrine Navigator, and study views—matching the bold headings,
 * bold subheadings, verse/paragraph separation, and clean bullet hierarchy
 * of Elder Stephen Commentary while leaving Scripture hover text untouched.
 */
export const ElderDocumentRenderer: React.FC<ElderDocumentRendererProps> = ({
  text,
  onNavigateRef,
  theme = "dark",
  fontSize = 15,
  className = "",
}) => {
  const normalized = (text || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const headingSize = Math.round(fontSize * 1.14);
  const subheadingSize = Math.round(fontSize * 1.04);

  return (
    <div
      className={`elder-stephen-output select-text space-y-3.5 font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.35px] antialiased ${className}`}
      style={{ fontSize: `${fontSize}px`, lineHeight: 1.68 }}
    >
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);

        return (
          <div key={blockIdx} className="space-y-2">
            {lines.map((line, lineIdx) => {
              // Horizontal divider (--- or ***)
              if (/^(?:---+|\*\*\*+)$/.test(line)) {
                return (
                  <hr
                    key={lineIdx}
                    className={`my-2 border-t ${
                      theme === "dark" ? "border-[#D4AF37]/25" : "border-stone-300"
                    }`}
                  />
                );
              }

              // Main Heading: #, ##, ###
              const h3Match = line.match(/^#{1,3}\s+(.+)$/);
              if (h3Match) {
                const headingText = h3Match[1].replace(/\*\*/g, "").trim();
                return (
                  <h4
                    key={lineIdx}
                    className={`font-bold tracking-tight pt-2.5 first:pt-0 pb-1 border-b ${
                      theme === "dark"
                        ? "text-[#F3CF65] border-[#D4AF37]/20"
                        : "text-[#8A5A0A] border-amber-700/20"
                    }`}
                    style={{ fontSize: `${headingSize}px`, lineHeight: 1.35 }}
                  >
                    <ScriptureLinkedText
                      text={headingText}
                      onNavigateRef={onNavigateRef}
                      theme={theme}
                    />
                  </h4>
                );
              }

              // Subheading: ####..###### or standalone **Bold Heading** / **Bold Heading:**
              const h4Match = line.match(/^#{4,6}\s+(.+)$/);
              const boldSubMatch = !h4Match && line.match(/^\*\*([^*]+)\*\*:?$/);
              if (h4Match || boldSubMatch) {
                const subText = (h4Match ? h4Match[1] : boldSubMatch![1])
                  .replace(/\*\*/g, "")
                  .trim();
                return (
                  <h5
                    key={lineIdx}
                    className={`font-bold pt-1.5 ${
                      theme === "dark" ? "text-stone-100" : "text-stone-900"
                    }`}
                    style={{ fontSize: `${subheadingSize}px`, lineHeight: 1.4 }}
                  >
                    <ScriptureLinkedText
                      text={subText}
                      onNavigateRef={onNavigateRef}
                      theme={theme}
                    />
                  </h5>
                );
              }

              // Blockquote / Scripture or EGW quote (> ...)
              const quoteMatch = line.match(/^>\s*(.+)$/);
              if (quoteMatch) {
                return (
                  <blockquote
                    key={lineIdx}
                    className={`border-l-2 pl-3 py-1 my-1 italic ${
                      theme === "dark"
                        ? "border-[#D4AF37]/65 text-amber-100/90 bg-[#D4AF37]/[0.06] rounded-r-md"
                        : "border-amber-600/60 text-stone-700 bg-amber-50/70 rounded-r-md"
                    }`}
                  >
                    {renderInlineText(quoteMatch[1], onNavigateRef, theme)}
                  </blockquote>
                );
              }

              // Numbered list item (e.g. "1. **Heading:** body" or "1. Body")
              const numMatch = line.match(/^(\d+)\.\s+(.+)$/);
              if (numMatch) {
                const numLabel = numMatch[1];
                const itemBody = numMatch[2];
                const leadBold = itemBody.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
                return (
                  <div key={lineIdx} className="flex items-start gap-2.5 pl-0.5">
                    <span
                      className={`font-mono font-bold text-xs mt-1 shrink-0 ${
                        theme === "dark" ? "text-[#F3CF65]" : "text-[#8A5A0A]"
                      }`}
                    >
                      {numLabel}.
                    </span>
                    <p className="flex-1 leading-[1.68]">
                      {leadBold ? (
                        <>
                          <strong
                            className={`font-bold ${
                              theme === "dark" ? "text-white" : "text-stone-950"
                            }`}
                          >
                            {leadBold[1]}
                            {leadBold[2] ? ": " : ""}
                          </strong>
                          {leadBold[2] && renderInlineText(leadBold[2], onNavigateRef, theme)}
                        </>
                      ) : (
                        renderInlineText(itemBody, onNavigateRef, theme)
                      )}
                    </p>
                  </div>
                );
              }

              // Bullet point (-, •, *)
              const bulletMatch = line.match(/^(?:[-•*])\s+(.+)$/);
              if (bulletMatch) {
                const bulletBody = bulletMatch[1];
                const leadBold = bulletBody.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
                return (
                  <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-amber-500/85 shrink-0" />
                    <p className="flex-1 leading-[1.68]">
                      {leadBold ? (
                        <>
                          <strong
                            className={`font-bold ${
                              theme === "dark" ? "text-white" : "text-stone-950"
                            }`}
                          >
                            {leadBold[1]}
                            {leadBold[2] ? ": " : ""}
                          </strong>
                          {leadBold[2] && renderInlineText(leadBold[2], onNavigateRef, theme)}
                        </>
                      ) : (
                        renderInlineText(bulletBody, onNavigateRef, theme)
                      )}
                    </p>
                  </div>
                );
              }

              // Inline bold lead-in (**Label:** text)
              const inlineLeadBold = line.match(/^\*\*([^*]+)\*\*:\s*(.+)$/);
              if (inlineLeadBold) {
                return (
                  <p key={lineIdx} className="leading-[1.68]">
                    <strong
                      className={`font-bold ${
                        theme === "dark" ? "text-white" : "text-stone-950"
                      }`}
                    >
                      {inlineLeadBold[1]}:{" "}
                    </strong>
                    {renderInlineText(inlineLeadBold[2], onNavigateRef, theme)}
                  </p>
                );
              }

              // Standard paragraph
              return (
                <p key={lineIdx} className="leading-[1.68]">
                  {renderInlineText(line, onNavigateRef, theme)}
                </p>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
