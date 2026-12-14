import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { jsPDF } from "jspdf";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Lock,
  CheckCircle2,
  Bookmark,
  FileText,
  FileDown,
  Download,
  ExternalLink,
  Sparkles,
  Flame,
  Shield,
  Crown,
  Wind,
  Lamp,
  X,
  Check,
  FilePlus2
} from "lucide-react";
import { ConstellationDoctrineNode } from "../../data/doctrineBlueprintGraph";
import {
  ArchitecturalBlueprintData,
  BlueprintColumn,
  BlueprintSubCard,
  getArchitecturalBlueprintForNode
} from "../../data/doctrineArchitecturalBlueprints";

interface ArchitecturalBlueprintViewProps {
  node: ConstellationDoctrineNode;
  trackTitle: string;
  onBackToConstellation: () => void;
  onExitToOverview: () => void;
  onLaunchBibleStudy: (reference: string, topic: string) => void;
  onMasteryChange?: () => void;
}

const renderColumnIcon = (iconKey: BlueprintColumn["iconKey"]) => {
  const cls = "w-7 h-7 text-[#E5C158] drop-shadow-[0_0_8px_rgba(229,193,88,0.5)]";
  switch (iconKey) {
    case "dove":
      return <Wind className={cls} />;
    case "flame":
      return <Flame className={cls} />;
    case "lamp":
      return <Lamp className={cls} />;
    case "shield":
      return <Shield className={cls} />;
    case "crown":
      return <Crown className={cls} />;
    case "book":
    default:
      return <BookOpen className={cls} />;
  }
};

const slugify = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "") || "doctrine-blueprint";

const escapeHtml = (str: string) =>
  str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function exportBlueprintAsPdf(blueprint: ArchitecturalBlueprintData, singleCard?: { columnTitle: string; card: BlueprintSubCard }) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  const margin = 44;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxWidth = pageWidth - margin * 2;
  let y = 52;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 52;
    }
  };

  const columnsToRender: BlueprintColumn[] = singleCard
    ? [
        {
          id: "single",
          headerBanner: singleCard.columnTitle,
          iconKey: "book",
          cards: [singleCard.card]
        }
      ]
    : blueprint.columns;

  const totalPages = columnsToRender.length;

  const drawTopHeader = (colIdx: number) => {
    if (colIdx === 0) {
      // Full Royal Navy & Gold Cover Banner on Page 1
      doc.setFillColor(7, 22, 48);
      doc.rect(0, 0, pageWidth, 94, "F");
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(2);
      doc.line(0, 94, pageWidth, 94);

      doc.setTextColor(229, 193, 88);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("STUDY TO BE APPROVED  •  BIBLE DOCTRINE BINDER", margin, 28);

      doc.setTextColor(253, 240, 190);
      doc.setFont("times", "bold");
      doc.setFontSize(17);
      const titleText = singleCard ? `${blueprint.title} — ${singleCard.card.title}` : blueprint.title;
      const titleLines = doc.splitTextToSize(titleText, maxWidth);
      doc.text(titleLines, margin, 50);

      doc.setTextColor(180, 196, 224);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.text(blueprint.subtitle, margin, 78);
      y = 122;
    } else {
      // Crisp Running Header on Pages 2 & 3
      doc.setFillColor(7, 22, 48);
      doc.rect(0, 0, pageWidth, 44, "F");
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(1.5);
      doc.line(0, 44, pageWidth, 44);

      doc.setTextColor(229, 193, 88);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(`STUDY TO BE APPROVED  •  ${blueprint.title.toUpperCase()}`, margin, 26);

      doc.setTextColor(253, 240, 190);
      doc.text(`PILLAR ${colIdx + 1} OF ${totalPages}`, pageWidth - margin, 26, { align: "right" });
      y = 74;
    }
  };

  const drawPageFooter = (colIdx: number) => {
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.5);
    doc.line(margin, pageHeight - 36, pageWidth - margin, pageHeight - 36);
    doc.setTextColor(120, 130, 150);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text("StudyToBeApproved.com  •  Bible Doctrine Binder", margin, pageHeight - 22);
    doc.text(`Pillar ${colIdx + 1} of ${totalPages}`, pageWidth - margin, pageHeight - 22, { align: "right" });
  };

  for (let colIdx = 0; colIdx < columnsToRender.length; colIdx++) {
    const col = columnsToRender[colIdx];
    if (colIdx > 0) {
      doc.addPage();
    }
    drawTopHeader(colIdx);

    doc.setFillColor(18, 38, 71);
    doc.roundedRect(margin, y - 16, maxWidth, 28, 4, 4, "F");
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(1);
    doc.roundedRect(margin, y - 16, maxWidth, 28, 4, 4, "S");
    doc.setTextColor(246, 226, 155);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.text(`PILLAR ${colIdx + 1}  •  ${col.headerBanner.toUpperCase()}`, margin + 12, y + 2);
    y += 32;

    for (const card of col.cards) {
      ensureSpace(90);
      doc.setTextColor(12, 30, 62);
      doc.setFont("times", "bold");
      doc.setFontSize(13.5);
      doc.text(card.title.toUpperCase(), margin, y);
      y += 16;

      doc.setTextColor(156, 114, 24);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text(`Anchor Scriptures: ${card.verses.join("  |  ")}`, margin, y);
      y += 18;

      doc.setTextColor(40, 52, 74);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.text("MAIN POINTS:", margin, y);
      y += 14;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      for (const pt of card.mainPoints) {
        const lines = doc.splitTextToSize(`• ${pt}`, maxWidth - 10);
        ensureSpace(lines.length * 14 + 6);
        doc.text(lines, margin + 8, y);
        y += lines.length * 14 + 3;
      }

      y += 6;
      ensureSpace(32);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(156, 114, 24);
      const dkLines = doc.splitTextToSize(`DOCTRINAL KEY: ${card.doctrinalKey}`, maxWidth);
      doc.text(dkLines, margin, y);
      y += dkLines.length * 14 + 8;

      const addSection = (label: string, body: string) => {
        const lines = doc.splitTextToSize(body, maxWidth);
        ensureSpace(lines.length * 13.5 + 24);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(12, 30, 62);
        doc.text(label, margin, y);
        y += 13;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(45, 55, 72);
        doc.text(lines, margin, y);
        y += lines.length * 13.5 + 10;
      };

      addSection("PASTORAL NOTES:", card.pastoralNote);
      addSection("COMPREHENSIVE EXEGETICAL NOTES:", card.deepNotes);
      addSection("GREAT CONTROVERSY CONTEXT:", card.additionalContext);

      ensureSpace(40);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(12, 30, 62);
      doc.text("PRACTICAL APPLICATION:", margin, y);
      y += 13;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(45, 55, 72);
      for (const app of card.practicalApplication) {
        const lines = doc.splitTextToSize(`• ${app}`, maxWidth - 10);
        ensureSpace(lines.length * 13.5 + 6);
        doc.text(lines, margin + 8, y);
        y += lines.length * 13.5 + 3;
      }

      y += 8;
      const sopLines = doc.splitTextToSize(
        `“${card.spiritOfProphecy.quote}” — Ellen G. White, ${card.spiritOfProphecy.source}`,
        maxWidth - 16
      );
      ensureSpace(sopLines.length * 13.5 + 18);
      doc.setDrawColor(212, 175, 55);
      doc.setLineWidth(2.5);
      doc.line(margin, y - 8, margin, y + sopLines.length * 13.5 - 4);
      doc.setFont("times", "italic");
      doc.setFontSize(10);
      doc.setTextColor(65, 75, 95);
      doc.text(sopLines, margin + 12, y);
      y += sopLines.length * 13.5 + 20;
    }

    drawPageFooter(colIdx);
  }

  const filename = singleCard
    ? `${slugify(blueprint.title)}-${slugify(singleCard.card.title)}.pdf`
    : `${slugify(blueprint.title)}.pdf`;
  doc.save(filename);
}

function exportBlueprintAsDoc(blueprint: ArchitecturalBlueprintData, singleCard?: { columnTitle: string; card: BlueprintSubCard }) {
  const columnsToRender: BlueprintColumn[] = singleCard
    ? [
        {
          id: "single",
          headerBanner: singleCard.columnTitle,
          iconKey: "book",
          cards: [singleCard.card]
        }
      ]
    : blueprint.columns;

  const totalPages = columnsToRender.length;

  const bodyHtml = columnsToRender
    .map((col, colIdx) => {
      const pageBreakHtml =
        colIdx > 0
          ? `<br clear="all" style="page-break-before:always;mso-break-type:page-break;" />
             <div style="padding:8pt 14pt;background:#071630;color:#E5C158;border-bottom:2pt solid #D4AF37;font-family:Calibri,Arial,sans-serif;font-size:9pt;font-weight:bold;letter-spacing:1px;">
               STUDY TO BE APPROVED &bull; ${escapeHtml(blueprint.title.toUpperCase())} &mdash; PILLAR ${colIdx + 1} OF ${totalPages}
             </div>
             <p style="margin:0;line-height:10pt;">&nbsp;</p>`
          : `<p style="margin:0;line-height:12pt;">&nbsp;</p>`;

      return `
      <div style="${colIdx > 0 ? "page-break-before:always;break-before:page;" : ""}">
        ${pageBreakHtml}
        <div style="padding:10pt 14pt;background:#102344;color:#F6E29B;border-left:4pt solid #D4AF37;border-top:1pt solid #D4AF37;border-right:1pt solid #D4AF37;border-bottom:1pt solid #D4AF37;font-family:Georgia,serif;font-size:13pt;font-weight:bold;letter-spacing:0.8px;">
          PILLAR ${colIdx + 1} &bull; ${escapeHtml(col.headerBanner.toUpperCase())}
        </div>
        <p style="margin:0;line-height:8pt;">&nbsp;</p>
        ${col.cards
          .map(
            (card) => `
          <div style="margin:0 0 16pt 0;padding:16pt 18pt;border:1pt solid #D4AF37;background:#FAF8F2;page-break-inside:avoid;break-inside:avoid;">
            <h3 style="margin:0 0 6pt 0;font-family:Georgia,serif;color:#071630;font-size:13.5pt;">${escapeHtml(card.title.toUpperCase())}</h3>
            <p style="margin:0 0 12pt 0;font-family:Calibri,Arial,sans-serif;color:#9A7118;font-weight:bold;font-size:10.5pt;">
              Anchor Scriptures: ${escapeHtml(card.verses.join("  |  "))}
            </p>
            <p style="margin:8pt 0 4pt 0;font-weight:bold;font-size:10pt;color:#0B2042;letter-spacing:0.5px;">MAIN POINTS:</p>
            <ul style="margin:0 0 12pt 18pt;padding:0;font-size:10.5pt;color:#1F2937;line-height:1.55;">
              ${card.mainPoints.map((pt) => `<li style="margin-bottom:4pt;">${escapeHtml(pt)}</li>`).join("")}
            </ul>
            <p style="margin:10pt 0;padding:6pt 10pt;background:#F3EFE4;border-left:3pt solid #D4AF37;font-size:10.5pt;font-weight:bold;color:#8A6312;">
              DOCTRINAL KEY: ${escapeHtml(card.doctrinalKey)}
            </p>
            <p style="margin:10pt 0;font-size:10.5pt;color:#1F2937;line-height:1.55;">
              <strong>Elder Stephen Notes:</strong> ${escapeHtml(card.pastoralNote)}
            </p>
            <p style="margin:10pt 0;font-size:10.5pt;color:#1F2937;line-height:1.55;">
              <strong>Comprehensive Exegetical Notes:</strong> ${escapeHtml(card.deepNotes)}
            </p>
            <p style="margin:10pt 0;font-size:10.5pt;color:#1F2937;line-height:1.55;">
              <strong>Great Controversy Context:</strong> ${escapeHtml(card.additionalContext)}
            </p>
            <p style="margin:10pt 0 4pt 0;font-weight:bold;font-size:10pt;color:#0B2042;letter-spacing:0.5px;">PRACTICAL APPLICATION:</p>
            <ul style="margin:0 0 12pt 18pt;padding:0;font-size:10.5pt;color:#1F2937;line-height:1.55;">
              ${card.practicalApplication.map((app) => `<li style="margin-bottom:4pt;">${escapeHtml(app)}</li>`).join("")}
            </ul>
            <blockquote style="margin:12pt 0 0 0;padding:10pt 14pt;border-left:3pt solid #D4AF37;background:#F3EFE4;font-style:italic;font-size:10.5pt;color:#273449;line-height:1.55;">
              &ldquo;${escapeHtml(card.spiritOfProphecy.quote)}&rdquo;<br/>
              <span style="font-style:normal;font-weight:bold;color:#8A6312;">&mdash; Ellen G. White, ${escapeHtml(card.spiritOfProphecy.source)}</span>
            </blockquote>
          </div>`
          )
          .join("")}
      </div>
    `;
    })
    .join("");

  const fullHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:w="urn:schemas-microsoft-com:office:word"
          xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(blueprint.title)}</title>
        <style>
          @page { size: 8.5in 11in; margin: 0.65in 0.7in; }
          body { font-family: Calibri, Arial, sans-serif; color: #111827; line-height: 1.55; margin: 0; }
        </style>
      </head>
      <body>
        <div style="padding:16pt 20pt;background:#071630;color:#FDF0BE;border-bottom:4pt solid #D4AF37;">
          <div style="font-size:9pt;letter-spacing:2px;color:#E5C158;text-transform:uppercase;font-weight:bold;">Study To Be Approved &bull; Bible Doctrine Binder</div>
          <h1 style="margin:6pt 0 4pt 0;font-family:Georgia,serif;font-size:20pt;color:#FDF0BE;">${escapeHtml(blueprint.title)}</h1>
          <div style="font-size:10pt;color:#CFD9EC;">${escapeHtml(blueprint.subtitle)}</div>
        </div>
        ${bodyHtml}
      </body>
    </html>
  `;

  const blob = new Blob(["\ufeff", fullHtml], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = singleCard
    ? `${slugify(blueprint.title)}-${slugify(singleCard.card.title)}.doc`
    : `${slugify(blueprint.title)}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ArchitecturalBlueprintView: React.FC<ArchitecturalBlueprintViewProps> = ({
  node,
  trackTitle,
  onBackToConstellation,
  onExitToOverview,
  onLaunchBibleStudy,
  onMasteryChange
}) => {
  const blueprint = getArchitecturalBlueprintForNode(node, trackTitle);

  const [readMoreOpenIds, setReadMoreOpenIds] = useState<Record<string, boolean>>({});
  const [collapsedCardIds, setCollapsedCardIds] = useState<Record<string, boolean>>({});
  const [masteredIds, setMasteredIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("stba_blueprint_mastered_cards");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [savedToastId, setSavedToastId] = useState<string | null>(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [cardDownloadMenuId, setCardDownloadMenuId] = useState<string | null>(null);
  const [versePopup, setVersePopup] = useState<{ reference: string; text: string; loading?: boolean } | null>(null);
  const [activePillarIdx, setActivePillarIdx] = useState<number>(0);

  const headerDownloadRef = useRef<HTMLDivElement | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);

  const isPillarCompleted = (colIdx: number): boolean => {
    const col = blueprint.columns[colIdx];
    if (!col || col.cards.length === 0) return false;
    return col.cards.every((c) => !!masteredIds[c.id]);
  };

  const allThreePillarsCompleted =
    isPillarCompleted(0) && isPillarCompleted(1) && isPillarCompleted(2);

  const highestUnlockedPillarIdx = allThreePillarsCompleted
    ? 2
    : isPillarCompleted(1)
      ? 2
      : isPillarCompleted(0)
        ? 1
        : 0;

  const scrollBlueprintToTop = () => {
    requestAnimationFrame(() => {
      mainScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  };

  const handleCompletePillarAndAdvance = (colIdx: number) => {
    const col = blueprint.columns[colIdx];
    if (col) {
      const next = { ...masteredIds };
      col.cards.forEach((c) => {
        next[c.id] = true;
      });
      setMasteredIds(next);
      try {
        localStorage.setItem("stba_blueprint_mastered_cards", JSON.stringify(next));
      } catch {}
      onMasteryChange?.();
    }
    if (colIdx < blueprint.columns.length - 1) {
      setActivePillarIdx(colIdx + 1);
      scrollBlueprintToTop();
    }
  };

  // Reset per-doctrine UI state on node switch
  useEffect(() => {
    setReadMoreOpenIds({});
    setCollapsedCardIds({});
    setVersePopup(null);
    setDownloadMenuOpen(false);
    setCardDownloadMenuId(null);
    setActivePillarIdx(0);
    scrollBlueprintToTop();
  }, [node.id]);

  // Close dropdown menus when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (headerDownloadRef.current && !headerDownloadRef.current.contains(e.target as Node)) {
        setDownloadMenuOpen(false);
      }
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-card-download-menu='true']")) {
        setCardDownloadMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // ESC key support: close popups/menus first, then return to Constellation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (versePopup) {
        setVersePopup(null);
      } else if (downloadMenuOpen || cardDownloadMenuId) {
        setDownloadMenuOpen(false);
        setCardDownloadMenuId(null);
      } else {
        onBackToConstellation();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [versePopup, downloadMenuOpen, cardDownloadMenuId, onBackToConstellation]);

  const persistBoolFlag = (storageKey: string, itemKey: string) => {
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      const next = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
      if (!next[itemKey]) {
        next[itemKey] = true;
        localStorage.setItem(storageKey, JSON.stringify(next));
      }
    } catch {}
  };

  const toggleMastered = (cardId: string) => {
    const next = { ...masteredIds, [cardId]: !masteredIds[cardId] };
    setMasteredIds(next);
    try {
      localStorage.setItem("stba_blueprint_mastered_cards", JSON.stringify(next));
    } catch {}
    onMasteryChange?.();
  };

  const handleOpenVersePopup = async (refStr: string) => {
    persistBoolFlag("stba_blueprint_clicked_verses", `${node.id}:${refStr.toLowerCase()}`);
    onMasteryChange?.();
    setVersePopup({ reference: refStr, text: `Loading ${refStr} (KJV)…`, loading: true });
    try {
      const resp = await fetch("/api/study/quick-verse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ references: [refStr] })
      });
      if (resp.ok) {
        const data = await resp.json();
        const hit = (data?.results?.[refStr] || (data?.results ? Object.values(data.results)[0] : null)) as any;
        if (hit?.combinedText) {
          setVersePopup({ reference: refStr, text: String(hit.combinedText).trim(), loading: false });
          return;
        }
      }
    } catch {}
    setVersePopup({
      reference: refStr,
      text: `Open ${refStr} in the Split Bible Reader to study its complete KJV/NKJV parallel text and Hebrew/Greek roots.`,
      loading: false
    });
  };

  const handleSaveCardToNotebook = (card: BlueprintSubCard) => {
    try {
      const existingRaw = localStorage.getItem("stba_quick_blueprint_notes");
      const list = existingRaw ? JSON.parse(existingRaw) : [];
      list.unshift({
        id: `bp-${card.id}-${Date.now()}`,
        title: `[Blueprint] ${node.label} — ${card.title}`,
        verses: card.verses,
        doctrinalKey: card.doctrinalKey,
        notes: card.deepNotes,
        savedAt: new Date().toISOString()
      });
      localStorage.setItem("stba_quick_blueprint_notes", JSON.stringify(list.slice(0, 50)));
      setSavedToastId(card.id);
      setTimeout(() => setSavedToastId((cur) => (cur === card.id ? null : cur)), 1800);
    } catch {}
  };

  const allCardIds = blueprint.columns.flatMap((c) => c.cards.map((card) => card.id));
  const masteredCount = allCardIds.filter((id) => masteredIds[id]).length;

  return (
    <div
      key={`arch-blueprint-fullscreen-${node.id}`}
      className="fixed inset-0 z-[9999] flex flex-col text-[#F4EFE4] overflow-hidden"
      style={{
        width: "100vw",
        height: "100vh",
        backgroundColor: "#051228",
        backgroundImage:
          "radial-gradient(circle at 50% 0%, rgba(212,175,55,0.14) 0%, transparent 45%), linear-gradient(to right, rgba(96, 165, 250, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(96, 165, 250, 0.08) 1px, transparent 1px)",
        backgroundSize: "100% 100%, 28px 28px, 28px 28px"
      }}
    >
      {/* Fixed Full-Screen Top Control Bar */}
      <header className="shrink-0 z-30 border-b border-[#D4AF37]/35 bg-[#061329]/95 backdrop-blur-md px-4 sm:px-8 py-3.5 shadow-xl">
        <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Navigation & Master Title */}
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBackToConstellation}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0B1E3D] border border-[#D4AF37]/40 text-xs font-semibold text-[#FDF0BE] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4 text-[#E5C158]" />
              <span>Constellation</span>
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#E5C158]">
                  Bible Doctrine Binder
                </span>
                <span className="text-[#D4AF37]/40">•</span>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#E5C158]/50 text-[#FDF0BE]">
                  {masteredCount}/{allCardIds.length} Pillars Mastered
                </span>
              </div>
              <h1
                className="font-serif text-lg sm:text-xl md:text-2xl font-bold uppercase tracking-wider truncate"
                style={{
                  background: "linear-gradient(180deg, #FDF0BE 0%, #E2BE5B 60%, #B88B2B 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent"
                }}
              >
                {blueprint.title}
              </h1>
            </div>
          </div>

          {/* Right: Download Dropdown (PDF / DOC) + Split Reader + Exit */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Document Download Dropdown (PDF / DOC) */}
            <div ref={headerDownloadRef} className="relative">
              <button
                type="button"
                onClick={() => setDownloadMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0B1E3D] border border-[#D4AF37]/50 text-[#F6E29B] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#E5C158]" />
                <span>Download Blueprint</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${downloadMenuOpen ? "rotate-180" : ""}`} />
              </button>

              <AnimatePresence>
                {downloadMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-56 rounded-xl bg-[#071630] border border-[#E5C158]/60 shadow-[0_16px_40px_rgba(0,0,0,0.65)] overflow-hidden z-50"
                  >
                    <div className="px-3 py-2 border-b border-[#D4AF37]/25 bg-[#0C2042]">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C158]">
                        Export Format
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        exportBlueprintAsPdf(blueprint);
                        setDownloadMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs text-[#F4EFE4] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-[#E5C158] shrink-0" />
                      <div>
                        <div className="font-semibold text-[#FDF0BE]">Download as PDF (.pdf)</div>
                        <div className="text-[10px] text-[#9FB0CD]">Formatted printable blueprint</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        exportBlueprintAsDoc(blueprint);
                        setDownloadMenuOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-xs text-[#F4EFE4] hover:bg-[#D4AF37]/20 transition-colors border-t border-[#D4AF37]/15 cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-[#E5C158] shrink-0" />
                      <div>
                        <div className="font-semibold text-[#FDF0BE]">Download as Word (.doc)</div>
                        <div className="text-[10px] text-[#9FB0CD]">Editable study & sermon notes</div>
                      </div>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => onLaunchBibleStudy(node.anchorRefs[0] || "2 Timothy 3:16", node.label)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold uppercase tracking-wider text-[#081326] shadow-[0_6px_20px_rgba(212,175,55,0.35)] hover:brightness-110 transition-all cursor-pointer"
              style={{ background: "linear-gradient(180deg, #F1D37A 0%, #D4AF37 100%)" }}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Study in Split Reader</span>
            </button>

            <button
              type="button"
              onClick={onExitToOverview}
              title="Exit Full-Screen Blueprint (ESC)"
              className="p-2 rounded-xl bg-[#0B1E3D] border border-[#D4AF37]/35 text-[#CFD9EC] hover:text-[#FDF0BE] hover:bg-white/5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Scrollable Sequential Single-Pillar Reading Canvas */}
      <main ref={mainScrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-4xl mx-auto space-y-6 pb-20">
          {/* Sequential 3-Pillar Progress Stepper */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#071630]/85 border border-[#D4AF37]/30 text-[11px] font-mono uppercase tracking-[0.14em] text-[#9FB0CD]">
              <span>{blueprint.subtitle}</span>
              <span className="text-[#E5C158] font-bold">
                {allThreePillarsCompleted
                  ? "All 3 Pillars Completed • Free Navigation Unlocked"
                  : `Pillar ${activePillarIdx + 1} of ${blueprint.columns.length} • Click any verse for KJV`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {blueprint.columns.map((pillarCol, idx) => {
                const completed = isPillarCompleted(idx);
                const isActive = activePillarIdx === idx;
                const isUnlocked = allThreePillarsCompleted || idx <= highestUnlockedPillarIdx;

                return (
                  <button
                    key={pillarCol.id}
                    type="button"
                    disabled={!isUnlocked}
                    onClick={() => {
                      if (!isUnlocked) return;
                      setActivePillarIdx(idx);
                      scrollBlueprintToTop();
                    }}
                    className={`flex items-center gap-2.5 px-3.5 py-3 rounded-xl border text-left transition-all ${
                      isActive
                        ? "bg-[#12284E] border-[#E5C158] shadow-[0_0_20px_rgba(229,193,88,0.22)] cursor-pointer"
                        : completed
                          ? "bg-[#0A2238]/90 border-emerald-400/50 hover:border-emerald-300 cursor-pointer"
                          : isUnlocked
                            ? "bg-[#071630]/85 border-[#D4AF37]/35 hover:border-[#E5C158]/75 cursor-pointer"
                            : "bg-[#061124]/70 border-white/10 opacity-55 cursor-not-allowed"
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border text-xs font-mono font-bold ${
                        completed
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                          : isActive
                            ? "bg-[#E5C158] border-[#FDF0BE] text-[#071630]"
                            : isUnlocked
                              ? "bg-[#0B1E3D] border-[#D4AF37]/45 text-[#F6E29B]"
                              : "bg-white/5 border-white/15 text-stone-400"
                      }`}
                    >
                      {completed ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : !isUnlocked ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        idx + 1
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#9FB0CD]">
                        Pillar {idx + 1} {completed ? "• Completed" : isActive ? "• Active" : !isUnlocked ? "• Locked" : ""}
                      </span>
                      <span
                        className={`block font-serif text-xs font-bold tracking-wide truncate uppercase ${
                          isActive ? "text-[#FDF0BE]" : completed ? "text-emerald-200" : "text-[#CFD9EC]"
                        }`}
                      >
                        {pillarCol.headerBanner}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Unfolding Full-Width Active Pillar View */}
          {(() => {
            const colIdx = Math.min(activePillarIdx, blueprint.columns.length - 1);
            const col = blueprint.columns[colIdx];
            const nextCol = blueprint.columns[colIdx + 1];
            const currentPillarDone = isPillarCompleted(colIdx);

            return (
              <AnimatePresence mode="wait">
                <motion.section
                  key={col.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.24, ease: "easeOut" }}
                  className="space-y-5"
                >
                  {/* Full-Width Outer Gold-Framed Pillar Container */}
                  <div className="rounded-2xl border border-[#D4AF37]/60 bg-[#071630]/92 p-5 sm:p-8 space-y-6 shadow-[0_18px_48px_rgba(0,0,0,0.55)]">
                    {/* Pillar Banner with Icon */}
                    <div
                      className="px-5 py-4 rounded-xl border border-[#E5C158]/65 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-inner"
                      style={{
                        background: "linear-gradient(180deg, rgba(212,175,55,0.24) 0%, rgba(16,35,68,0.95) 100%)"
                      }}
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="p-2 rounded-xl bg-[#071630]/70 border border-[#D4AF37]/45 shrink-0">
                          {renderColumnIcon(col.iconKey)}
                        </div>
                        <div className="text-center sm:text-left">
                          <span className="block text-[11px] font-mono uppercase tracking-[0.18em] text-[#E5C158] font-bold">
                            Pillar {colIdx + 1} of {blueprint.columns.length}
                          </span>
                          <h2 className="font-serif text-lg sm:text-2xl font-bold tracking-[0.08em] text-[#FDF0BE] uppercase">
                            {col.headerBanner}
                          </h2>
                        </div>
                      </div>

                      {currentPillarDone && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 text-xs font-mono font-bold uppercase tracking-wider shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </span>
                      )}
                    </div>

                    {/* Full-Width Sub-Cards inside Active Pillar (18px Body Text across Mobile & Desktop) */}
                    <div className="space-y-5">
                      {col.cards.map((card, cardIdx) => {
                        const isCollapsed = !!collapsedCardIds[card.id];
                        const isReadMoreOpen = !!readMoreOpenIds[card.id];
                        const isMastered = !!masteredIds[card.id];
                        const isCardMenuOpen = cardDownloadMenuId === card.id;

                        return (
                          <React.Fragment key={card.id}>
                            {cardIdx > 0 && (
                              <div className="flex justify-center -my-2">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                                  <line x1="12" y1="0" x2="12" y2="17" stroke="#D4AF37" strokeWidth="1.8" strokeOpacity="0.85" />
                                  <polygon points="7,15 17,15 12,23" fill="#E5C158" />
                                </svg>
                              </div>
                            )}

                            <div
                              className={`rounded-2xl border transition-all ${
                                isMastered
                                  ? "border-emerald-400/70 bg-[#0A2238]/95 shadow-[0_0_24px_rgba(16,185,129,0.22)]"
                                  : "border-[#D4AF37]/45 bg-[#081936]/95"
                              }`}
                            >
                              {/* Card Title Bar + Clickable Gold Verses */}
                              <div className="p-5 sm:p-6 border-b border-[#D4AF37]/25 bg-[#0C2144]/85 rounded-t-2xl">
                                <div className="flex items-start justify-between gap-3">
                                  <h3 className="font-serif text-lg sm:text-xl font-bold tracking-wide text-[#F6E29B] uppercase">
                                    {card.title}
                                  </h3>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => toggleMastered(card.id)}
                                      title={isMastered ? "Completed" : "Mark Pillar as Completed"}
                                      className={`p-1.5 rounded-full border transition-all cursor-pointer ${
                                        isMastered
                                          ? "text-emerald-300 bg-emerald-500/25 border-emerald-400/75 shadow-[0_0_12px_rgba(16,185,129,0.5)]"
                                          : "text-[#7A8FB3] border-transparent hover:text-emerald-300 hover:bg-emerald-500/15"
                                      }`}
                                    >
                                      <CheckCircle2 className="w-5 h-5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedCardIds((prev) => ({ ...prev, [card.id]: !prev[card.id] }))
                                      }
                                      title={isCollapsed ? "Expand Card" : "Collapse Card"}
                                      className="p-1.5 rounded-md text-[#9FB0CD] hover:text-[#FDF0BE] cursor-pointer"
                                    >
                                      {isCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
                                    </button>
                                  </div>
                                </div>

                                {/* Clickable Gold Anchor Verses Strip */}
                                <div className="flex flex-wrap items-center gap-2 mt-3">
                                  {card.verses.map((v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() => handleOpenVersePopup(v)}
                                      className="text-sm font-mono font-semibold text-[#F6E29B] hover:text-[#081326] bg-[#061329]/90 hover:bg-[#E5C158] border border-[#D4AF37]/50 hover:border-[#FDF0BE] px-3 py-1 rounded-lg transition-colors cursor-pointer"
                                    >
                                      {v}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* Card Body — Crisp 18px Body Text on Mobile & Desktop */}
                              {!isCollapsed && (
                                <div className="p-5 sm:p-6 space-y-5 text-left">
                                  {/* MAIN POINTS */}
                                  <div className="space-y-2">
                                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#9FB0CD] block">
                                      Main Points
                                    </span>
                                    <ul className="space-y-2.5 text-[18px] text-[#E8EEF8] leading-[1.68] list-disc pl-6">
                                      {card.mainPoints.map((pt, i) => (
                                        <li key={i}>{pt}</li>
                                      ))}
                                    </ul>
                                  </div>

                                  {/* DOCTRINAL KEY */}
                                  <div className="pt-4 border-t border-[#D4AF37]/20">
                                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#9FB0CD] block">
                                      Doctrinal Key
                                    </span>
                                    <p className="text-[18px] font-serif font-bold tracking-wide text-[#F3D77D] mt-1 leading-snug">
                                      {card.doctrinalKey}
                                    </p>
                                  </div>

                                  {/* NOTES */}
                                  <div className="pt-4 border-t border-[#D4AF37]/20">
                                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#9FB0CD] block">
                                      Elder Stephen Notes
                                    </span>
                                    <p className="text-[18px] text-[#DCE4F2] leading-[1.68] mt-1.5">
                                      {card.pastoralNote}
                                    </p>
                                  </div>

                                  {/* EXPANDED DEEP CONTENT WHEN "READ MORE" IS CLICKED */}
                                  <AnimatePresence>
                                    {isReadMoreOpen && (
                                      <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: "auto" }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="overflow-hidden"
                                      >
                                        <div className="mt-3 pt-5 border-t border-[#D4AF37]/35 space-y-5">
                                          {/* Comprehensive Exegetical Notes */}
                                          <div className="p-4 sm:p-5 rounded-xl bg-[#051024]/90 border border-[#D4AF37]/30 space-y-2">
                                            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#E5C158] flex items-center gap-1.5">
                                              <Sparkles className="w-3.5 h-3.5" />
                                              Comprehensive Exegetical Notes
                                            </span>
                                            <p className="text-[18px] text-[#E6ECF7] leading-[1.7]">{card.deepNotes}</p>
                                          </div>

                                          {/* Additional Context */}
                                          <div className="space-y-2">
                                            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#E5C158] block">
                                              Additional Context (Great Controversy Lens)
                                            </span>
                                            <p className="text-[18px] text-[#DCE4F2] leading-[1.7]">{card.additionalContext}</p>
                                          </div>

                                          {/* Practical Application Breakdown */}
                                          <div className="space-y-2">
                                            <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#F3D77D] block">
                                              Practical Application
                                            </span>
                                            <ul className="space-y-2 text-[18px] text-[#E6ECF7] list-disc pl-6 leading-[1.7]">
                                              {card.practicalApplication.map((app, i) => (
                                                <li key={i}>{app}</li>
                                              ))}
                                            </ul>
                                          </div>

                                          {/* Spirit of Prophecy Quote */}
                                          <div className="p-4 sm:p-5 rounded-xl bg-[#0B223C]/85 border-l-4 border-[#E5C158] space-y-2">
                                            <p className="italic text-[18px] text-[#F3EFE6] leading-[1.7]">
                                              “{card.spiritOfProphecy.quote}”
                                            </p>
                                            <span className="text-xs font-mono text-[#E5C158] block">
                                              — Ellen G. White, {card.spiritOfProphecy.source}
                                            </span>
                                          </div>
                                        </div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>

                                  {/* Card Footer: READ MORE + Quick Notebook Save + Per-Card Document Download + Open Reader */}
                                  <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#D4AF37]/20">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const opening = !readMoreOpenIds[card.id];
                                        setReadMoreOpenIds((prev) => ({ ...prev, [card.id]: opening }));
                                        if (opening) {
                                          persistBoolFlag("stba_blueprint_read_more_cards", card.id);
                                          onMasteryChange?.();
                                        }
                                      }}
                                      className={`px-4 py-2 rounded-lg text-xs font-mono font-bold uppercase tracking-wider border transition-all cursor-pointer ${
                                        isReadMoreOpen
                                          ? "bg-[#E5C158] text-[#081326] border-[#FDF0BE]"
                                          : "bg-[#1A2D4F]/75 text-[#F3D77D] border-[#D4AF37]/55 hover:bg-[#D4AF37]/25"
                                      }`}
                                    >
                                      {isReadMoreOpen ? "Show Less" : "Read More Deep Notes"}
                                    </button>

                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleSaveCardToNotebook(card)}
                                        title="Save Pillar Notes to Notebook"
                                        className="p-2 rounded-lg text-[#9FB0CD] hover:text-[#F3D77D] hover:bg-white/5 transition-colors cursor-pointer"
                                      >
                                        {savedToastId === card.id ? (
                                          <Check className="w-4 h-4 text-[#F6E29B]" />
                                        ) : (
                                          <FilePlus2 className="w-4 h-4" />
                                        )}
                                      </button>

                                      <div className="relative" data-card-download-menu="true">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCardDownloadMenuId((cur) => (cur === card.id ? null : card.id))
                                          }
                                          title="Download Pillar Card (PDF or DOC)"
                                          className="p-2 rounded-lg text-[#9FB0CD] hover:text-[#F3D77D] hover:bg-white/5 transition-colors cursor-pointer"
                                        >
                                          <FileText className="w-4 h-4" />
                                        </button>

                                        <AnimatePresence>
                                          {isCardMenuOpen && (
                                            <motion.div
                                              initial={{ opacity: 0, y: 4, scale: 0.96 }}
                                              animate={{ opacity: 1, y: 0, scale: 1 }}
                                              exit={{ opacity: 0, y: 4, scale: 0.96 }}
                                              transition={{ duration: 0.12 }}
                                              className="absolute right-0 bottom-full mb-1.5 w-44 rounded-lg bg-[#071630] border border-[#E5C158]/60 shadow-2xl overflow-hidden z-40"
                                            >
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  exportBlueprintAsPdf(blueprint, {
                                                    columnTitle: col.headerBanner,
                                                    card
                                                  });
                                                  setCardDownloadMenuId(null);
                                                }}
                                                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[#FDF0BE] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
                                              >
                                                <FileDown className="w-3.5 h-3.5 text-[#E5C158]" />
                                                <span>Download PDF</span>
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  exportBlueprintAsDoc(blueprint, {
                                                    columnTitle: col.headerBanner,
                                                    card
                                                  });
                                                  setCardDownloadMenuId(null);
                                                }}
                                                className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-[#FDF0BE] hover:bg-[#D4AF37]/20 transition-colors border-t border-[#D4AF37]/15 cursor-pointer"
                                              >
                                                <FileText className="w-3.5 h-3.5 text-[#E5C158]" />
                                                <span>Download DOC</span>
                                              </button>
                                            </motion.div>
                                          )}
                                        </AnimatePresence>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => onLaunchBibleStudy(card.verses[0] || node.anchorRefs[0], card.title)}
                                        title={`Study ${card.verses[0]} in Split Bible Reader`}
                                        className="p-2 rounded-lg text-[#9FB0CD] hover:text-[#F3D77D] hover:bg-white/5 transition-colors cursor-pointer"
                                      >
                                        <ExternalLink className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Sequential Unfolding Navigation Footer */}
                    <div className="pt-4 border-t border-[#D4AF37]/30 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                      {colIdx > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePillarIdx(colIdx - 1);
                            scrollBlueprintToTop();
                          }}
                          className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0B1E3D] hover:bg-[#132E5B] border border-[#D4AF37]/40 text-xs font-bold uppercase tracking-wider text-[#F6E29B] transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                          <span>Previous Pillar</span>
                        </button>
                      ) : (
                        <div className="hidden sm:block" />
                      )}

                      {nextCol ? (
                        <button
                          type="button"
                          onClick={() => handleCompletePillarAndAdvance(colIdx)}
                          className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl text-xs sm:text-sm font-extrabold uppercase tracking-wider text-[#081326] shadow-[0_8px_24px_rgba(212,175,55,0.35)] hover:brightness-110 transition-all cursor-pointer"
                          style={{ background: "linear-gradient(180deg, #F1D37A 0%, #D4AF37 100%)" }}
                        >
                          <span>
                            {currentPillarDone
                              ? `Continue to ${nextCol.headerBanner}`
                              : `Complete Pillar ${colIdx + 1} & Unfold ${nextCol.headerBanner}`}
                          </span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>
                      ) : (
                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          {!currentPillarDone ? (
                            <button
                              type="button"
                              onClick={() => handleCompletePillarAndAdvance(colIdx)}
                              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#04140E] text-xs sm:text-sm font-extrabold uppercase tracking-wider shadow-[0_8px_24px_rgba(16,185,129,0.35)] transition-all cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Complete Pillar 3 &amp; Unlock All Pillars</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setActivePillarIdx(0);
                                  scrollBlueprintToTop();
                                }}
                                className="inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl bg-[#0B1E3D] hover:bg-[#132E5B] border border-[#D4AF37]/40 text-xs font-bold uppercase tracking-wider text-[#F6E29B] transition-colors cursor-pointer"
                              >
                                <span>Review Pillar 1</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onLaunchBibleStudy(node.anchorRefs[0] || "2 Timothy 3:16", node.label)}
                                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-[#081326] shadow-lg hover:brightness-110 transition-all cursor-pointer"
                                style={{ background: "linear-gradient(180deg, #F1D37A 0%, #D4AF37 100%)" }}
                              >
                                <BookOpen className="w-4 h-4" />
                                <span>Study in Split Reader</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </motion.section>
              </AnimatePresence>
            );
          })()}
        </div>
      </main>

      {/* Inline Live KJV Verse Pop-up inside Full-Screen Blueprint */}
      <AnimatePresence>
        {versePopup && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-6 right-6 left-6 sm:left-auto sm:w-[440px] p-4 rounded-2xl bg-[#07152E]/98 border border-[#E5C158]/70 shadow-2xl backdrop-blur-md z-50"
          >
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#F3D77D]">
                <Bookmark className="w-3.5 h-3.5" />
                {versePopup.reference} (KJV)
              </span>
              <button
                type="button"
                onClick={() => setVersePopup(null)}
                className="text-[#8FA2C2] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#EFE9DC] leading-relaxed italic border-l-2 border-[#D4AF37] pl-3 my-2">
              “{versePopup.text}”
            </p>
            <button
              type="button"
              onClick={() => onLaunchBibleStudy(versePopup.reference, node.label)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#081326] bg-[#E5C158] hover:bg-[#F3D77D] px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in Split Bible Study</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
