/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { BookOpen, CheckCircle2, Clock, Circle, Sparkles, ChevronDown, ChevronUp, CheckSquare, RefreshCw, Quote, Volume2, Pause, Play, Square } from "lucide-react";
import { CollapsibleContainer } from "./CollapsibleContainer";
import { useSabbathSchoolStore, normalizeSabbathDayStatus } from "../../store/useSabbathSchoolStore";
import { WeeklyNotebookDrawer } from "./WeeklyNotebookDrawer";
import { VerseModal } from "../VerseModal";
import { separateLessonAndEgwNotes, reformatParagraphText, getScriptureRegex, formatStandardReference, stripScriptureRefsFromLessonTitle } from "../../utils/sabbathUtils";
import { useLessonNarrator } from "../../hooks/useLessonNarrator";

export const CollapsibleDailyLessonsSection: React.FC = () => {
  const navigate = useNavigate();
  const {
    dailyLessons,
    selectedDayIndex,
    setSelectedDayIndex,
    memoryVerse,
    updateDailyLessonStatus,
    markDayInProgressIfNotStarted,
    chatWithElderStephen,
    isElderLoading,
    readingFontSize,
    readingTheme
  } = useSabbathSchoolStore();

  const narrator = useLessonNarrator();

  const isLight = readingTheme === "light";

  const getBodyFontSizeClass = (size: string) => {
    switch (size) {
      case "sm":
        return "text-[13px] sm:text-sm leading-relaxed";
      case "md":
        return "text-[15px] sm:text-base leading-relaxed";
      case "lg":
      case "xl":
        return "text-lg sm:text-xl md:text-2xl leading-relaxed sm:leading-loose";
      default:
        return "text-[13px] sm:text-sm leading-relaxed";
    }
  };

  const getHeaderFontSizeClass = (size: string) => {
    switch (size) {
      case "sm":
        return "text-sm font-bold";
      case "md":
        return "text-base sm:text-lg font-bold";
      case "lg":
      case "xl":
        return "text-xl sm:text-2xl font-bold";
      default:
        return "text-sm font-bold";
    }
  };

  const getDayTitleFontSizeClass = (size: string) => {
    switch (size) {
      case "sm":
        return "text-sm";
      case "md":
        return "text-base";
      case "lg":
      case "xl":
        return "text-lg sm:text-xl";
      default:
        return "text-sm";
    }
  };

  const getDayLabelFontSizeClass = (size: string) => {
    switch (size) {
      case "sm":
        return "text-[10px]";
      case "md":
        return "text-xs";
      case "lg":
      case "xl":
        return "text-xs sm:text-sm";
      default:
        return "text-[10px]";
    }
  };

  const getScriptureBadgeFontSizeClass = (size: string) => {
    switch (size) {
      case "sm":
        return "text-xs";
      case "md":
        return "text-xs sm:text-sm";
      case "lg":
      case "xl":
        return "text-sm sm:text-base md:text-lg";
      default:
        return "text-xs";
    }
  };

  const [openDays, setOpenDays] = useState<{ [key: number]: boolean }>(() => {
    try {
      const saved = sessionStorage.getItem("stba_sabbath_open_days");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [wasSectionOpen] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("stba_sabbath_section_open") === "true";
    } catch {
      return false;
    }
  });

  React.useEffect(() => {
    try {
      sessionStorage.setItem("stba_sabbath_open_days", JSON.stringify(openDays));
      if (Object.values(openDays).some(Boolean)) {
        sessionStorage.setItem("stba_sabbath_section_open", "true");
      }
    } catch {}
  }, [openDays]);

  const [isNotebookOpen, setIsNotebookOpen] = useState(false);
  const [selectedVerseRef, setSelectedVerseRef] = useState<string | null>(null);
  const [isVerseModalOpen, setIsVerseModalOpen] = useState<boolean>(false);

  // Pre-prepare background narration for immediate playback
  React.useEffect(() => {
    if (dailyLessons && dailyLessons.length > 0) {
      dailyLessons.forEach((day, idx) => {
        if (openDays[idx] || idx === selectedDayIndex) {
          narrator.prepareNarration(idx, day.title, day.content);
        }
      });
    }
  }, [openDays, selectedDayIndex, dailyLessons]);

  const handleOpenVerseModal = (ref: string, dayIdx?: number) => {
    if (typeof dayIdx === "number" && dayIdx >= 0 && dayIdx < 7) {
      setSelectedDayIndex(dayIdx);
    }
    const normalized = ref
      .replace(/\u00A0/g, " ")
      .replace(/[–—\u2013\u2014\u2212]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
    setSelectedVerseRef(normalized);
    setIsVerseModalOpen(true);
  };

  const handleStudyDeeperDay = (dayIdx: number) => {
    setSelectedDayIndex(dayIdx);
    markDayInProgressIfNotStarted(dayIdx);
    localStorage.setItem("stba_pending_day_index", String(dayIdx));

    const day = dailyLessons[dayIdx];
    const textToScan = `${day?.title || ""} ${Array.isArray(day?.content) ? day.content.join(" ") : (day?.content || "")} ${memoryVerse || ""}`;
    const regex = getScriptureRegex();
    const match = regex.exec(textToScan);
    const targetRef = match ? formatStandardReference(match[0]) : "2 Corinthians 2:4";

    localStorage.setItem("stba_pending_search_ref", targetRef);
    localStorage.setItem("stba_pending_search_tool", "syllabus");
    navigate(`/stba?ref=${encodeURIComponent(targetRef)}&tool=syllabus&day=${dayIdx}`);
  };

  const renderContentWithVerseTriggers = (content: any, dayIdx: number) => {
    // 1. Relocate all Ellen G. White quotes out of the daily lesson into Ellen White Notes
    const { mainParagraphs } = separateLessonAndEgwNotes(content);

    return mainParagraphs.map((block, pIdx) => {
      // Normalize non-breaking spaces
      const textToParse = block.replace(/\u00A0/g, " ").trim();
      if (!textToParse) return null;

      // Check for header tags like ### Header Title or ## Header Title
      if (textToParse.startsWith("###") || textToParse.startsWith("##")) {
        const headerTitle = textToParse.replace(/^#+\s*/, "").trim();
        return (
          <div key={`head-${pIdx}`} className={`pt-3 pb-1.5 border-b my-2 ${isLight ? "border-amber-300" : "border-amber-500/20"}`}>
            <h5 className={`font-sans tracking-wide flex items-center gap-2 ${getHeaderFontSizeClass(readingFontSize)} ${isLight ? "text-amber-900" : "text-amber-400"}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>{headerTitle}</span>
            </h5>
          </div>
        );
      }

      // Check for standalone bold header like **Section Title**
      if (/^\*\*[^*]+\*\*$/.test(textToParse)) {
        const headerTitle = textToParse.replace(/\*\*/g, "").trim();
        return (
          <div key={`head-${pIdx}`} className={`pt-3 pb-1.5 border-b my-2 ${isLight ? "border-amber-300" : "border-amber-500/20"}`}>
            <h5 className={`font-sans tracking-wide flex items-center gap-2 ${getHeaderFontSizeClass(readingFontSize)} ${isLight ? "text-amber-900" : "text-amber-400"}`}>
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
              <span>{headerTitle}</span>
            </h5>
          </div>
        );
      }

      // Check for blockquotes like > "Quote"
      if (textToParse.startsWith(">")) {
        const quoteText = textToParse.replace(/^>\s*/, "").trim();
        return (
          <div
            key={`quote-${pIdx}`}
            className={`my-3 p-4 rounded-xl font-lato font-['Lato',sans-serif] w-full ${getBodyFontSizeClass(readingFontSize)} ${
              isLight
                ? "bg-amber-50/70 border border-amber-300/80 text-amber-950 shadow-2xs"
                : "bg-neutral-900/80 border border-amber-500/30 text-amber-200 shadow-2xs"
            }`}
          >
            <p className="leading-relaxed not-italic">“{quoteText}”</p>
          </div>
        );
      }

      const parts: React.ReactNode[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;

      const regex = getScriptureRegex();
      while ((match = regex.exec(textToParse)) !== null) {
        const fullMatch = match[0];
        const matchIndex = match.index;

        if (matchIndex > lastIndex) {
          parts.push(textToParse.substring(lastIndex, matchIndex));
        }

        parts.push(
          <button
            key={`ref-${pIdx}-${matchIndex}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenVerseModal(fullMatch, dayIdx);
            }}
            className="rounded-full inline-flex items-center gap-1 font-mono font-bold text-xs px-2.5 py-0.5 bg-[#FEF9C3] text-[#78350F] border border-[#FACC15] shadow-2xs hover:bg-[#FEF08A] hover:border-[#EAB308] cursor-pointer transition-all no-underline hover:no-underline tracking-normal"
            title={`Click to read ${formatStandardReference(fullMatch)} passage`}
          >
            <span className="no-underline tracking-normal">{formatStandardReference(fullMatch)}</span>
          </button>
        );

        lastIndex = matchIndex + fullMatch.length;
      }

      if (lastIndex < textToParse.length) {
        parts.push(textToParse.substring(lastIndex));
      }

      return (
        <p key={pIdx} className={`my-2.5 font-lato font-['Lato',sans-serif] ${getBodyFontSizeClass(readingFontSize)} ${isLight ? "text-stone-800" : "text-neutral-200"} leading-relaxed text-left antialiased`}>
          {parts.length > 0 ? parts : textToParse}
        </p>
      );
    });
  };

  const normalizeStatus = (status?: string): "Not Started" | "In Progress" | "Completed" =>
    normalizeSabbathDayStatus(status);

  const getLessonDateDisplay = (day: { label?: string; date?: string }, index: number): string => {
    const sabbathDayNames = [
      "Sabbath",
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday"
    ];
    const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const dayName = sabbathDayNames[index % 7];

    const toOrdinal = (n: number): string => {
      const mod100 = n % 100;
      if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
      switch (n % 10) {
        case 1: return `${n}st`;
        case 2: return `${n}nd`;
        case 3: return `${n}rd`;
        default: return `${n}th`;
      }
    };

    const formatReadableDate = (raw: string): string => {
      const cleanedRaw = raw.replace(/^Day\s*\d+[\s:–—\-()]+/i, "").replace(/\)$/, "").trim();
      const dmyMatch = cleanedRaw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      if (dmyMatch) {
        const dayNum = parseInt(dmyMatch[1], 10);
        const monthNum = parseInt(dmyMatch[2], 10);
        if (monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
          return `${dayName}, ${toOrdinal(dayNum)} ${shortMonths[monthNum - 1]}`;
        }
      }
      // Handle strings like "Saturday, August 1" or "Monday · Dec 7, 2026"
      const monthDayMatch = cleanedRaw.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/i);
      if (monthDayMatch) {
        const mon3 = monthDayMatch[1].slice(0, 1).toUpperCase() + monthDayMatch[1].slice(1, 3).toLowerCase();
        const dayNum = parseInt(monthDayMatch[2], 10);
        return `${dayName}, ${toOrdinal(dayNum)} ${mon3}`;
      }
      return cleanedRaw ? `${dayName}, ${cleanedRaw.replace(/,?\s*\d{4}\b/, "").trim()}` : dayName;
    };

    if (day.date && typeof day.date === "string" && day.date.trim().length > 0) {
      return formatReadableDate(day.date.trim());
    }
    const label = day.label || "";
    const parenMatch = label.match(/\(([^)]+)\)/);
    if (parenMatch && parenMatch[1]) {
      return formatReadableDate(parenMatch[1].trim());
    }
    const cleaned = label.replace(/^Day\s*\d+[\s:–—\-()]+/i, "").replace(/\)$/, "").trim();
    if (cleaned && !/^Day\s*\d+$/i.test(cleaned)) {
      return formatReadableDate(cleaned);
    }
    return dayName;
  };

  const toggleDayOpen = (index: number) => {
    const isCurrentlyOpen = !!openDays[index];
    const willOpen = !isCurrentlyOpen;

    setOpenDays((prev) => ({
      ...prev,
      [index]: willOpen
    }));
    setSelectedDayIndex(index);

    // Automatically change to "In Progress" when user opens the accordion panel
    if (willOpen) {
      const currentStatus = normalizeStatus(dailyLessons[index]?.status);
      if (currentStatus === "Not Started") {
        updateDailyLessonStatus(index, "In Progress");
      }
    }
  };

  const handleStatusClick = (index: number, currentRawStatus?: string) => {
    const status = normalizeStatus(currentRawStatus);
    if (status === "Completed") {
      updateDailyLessonStatus(index, "In Progress");
    } else {
      updateDailyLessonStatus(index, "Completed");
    }
  };

  const getStatusIcon = (status: string) => {
    const normalized = normalizeStatus(status);
    switch (normalized) {
      case "Completed":
        return <CheckCircle2 size={13} className={isLight ? "text-emerald-600 shrink-0" : "text-emerald-400 shrink-0"} />;
      case "In Progress":
        return <Clock size={13} className={isLight ? "text-amber-600 shrink-0 animate-pulse" : "text-amber-400 shrink-0 animate-pulse"} />;
      default:
        return <Circle size={13} className={isLight ? "text-stone-400 shrink-0" : "text-stone-300 shrink-0"} />;
    }
  };

  const getStatusBadgeClass = (status: string) => {
    const normalized = normalizeStatus(status);
    if (isLight) {
      switch (normalized) {
        case "Completed":
          return "bg-emerald-100/90 border-emerald-400/80 text-emerald-800 hover:bg-emerald-200/90";
        case "In Progress":
          return "bg-amber-100/90 border-amber-400/80 text-amber-900 hover:bg-amber-200/90";
        default:
          return "bg-stone-100 border-stone-300 text-stone-600 hover:bg-stone-200/80 hover:text-stone-900 hover:border-[#D4A346]/60";
      }
    } else {
      switch (normalized) {
        case "Completed":
          return "bg-emerald-500/25 border-emerald-400/60 text-emerald-300 hover:bg-emerald-500/35 hover:border-emerald-300";
        case "In Progress":
          return "bg-amber-500/25 border-amber-400/60 text-amber-300 hover:bg-amber-500/35 hover:border-amber-300";
        default:
          return "bg-white/10 border-white/20 text-stone-200 hover:bg-white/20 hover:text-white hover:border-[#D4A346]/60";
      }
    }
  };

  const handleAskElderStephenAboutDay = (dayIndex: number) => {
    const day = dailyLessons[dayIndex];
    if (!day) return;
    setSelectedDayIndex(dayIndex);
    const prompt = `Could you give a simple summary or key takeaway for today's study on "${day.title}"?`;
    chatWithElderStephen(prompt, `Discussing ${day.label}: "${day.title}"`, "velocity", dayIndex);
  };

  const completedCount = dailyLessons.filter((d) => normalizeStatus(d.status) === "Completed").length;

  return (
    <>
      <CollapsibleContainer
        id="collapsible-daily-lessons-section"
        title="Daily Lesson Study (Day 1–7)"
        subtitle={`${completedCount} of 7 days completed • Tap any day to expand full study text`}
        badge={`${completedCount}/7 Complete`}
        icon={<BookOpen size={20} />}
        defaultOpen={wasSectionOpen}
        className="mb-6"
      >
        <div className="space-y-3">
          {dailyLessons.map((day, index) => {
            const isDayOpen = !!openDays[index];
            const currentStatus = normalizeStatus(day.status);
            const isCompleted = currentStatus === "Completed";
            const formattedDate = getLessonDateDisplay(day, index);
            const isCurrentlyReadingThisDay = narrator.activeDayIndex === index && (narrator.isSpeaking || narrator.isLoading || narrator.isPaused);

            return (
              <div
                key={index}
                id={`daily-lesson-accordion-${index}`}
                className={`group border rounded-2xl transition-all duration-200 overflow-hidden ${
                  isDayOpen
                    ? "border-[#D4A346] ring-1 ring-[#D4A346]/60 shadow-md"
                    : "border-[#D4A346]/70 hover:border-[#D4A346] hover:ring-1 hover:ring-[#D4A346]/50 hover:shadow-[0_0_15px_rgba(212,163,70,0.20)] shadow-2xs"
                } ${
                  isLight ? "bg-white" : "bg-[#161B22]"
                }`}
              >
                {/* Front Panel Top - Blue fill ONLY in Night Mode, original warm light styling in Day Mode; Gold trim in both */}
                <div
                  onClick={() => toggleDayOpen(index)}
                  className={`p-3.5 sm:p-4 cursor-pointer select-none transition-colors border-b border-[#D4A346]/40 ${
                    isLight
                      ? "bg-[#FAF7F2] hover:bg-[#F5EFE6] text-stone-900"
                      : "bg-gradient-to-r from-[#071124] via-[#0E1E42] to-[#071124] text-white"
                  }`}
                >
                  {/* Top Row: Left side has Day emblem + Title; Right side has Status button + Chevron */}
                  <div className="flex items-center justify-between gap-3">
                    {/* Top Left: Day emblem + Lesson Title right at top */}
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      {/* Day 1 Emblem in top left corner with thin gold trim */}
                      <span
                        className={`inline-flex items-center justify-center px-2.5 py-1 text-xs font-mono font-bold rounded-lg shrink-0 border border-[#D4A346]/70 shadow-2xs tracking-wide ${
                          isLight
                            ? "bg-amber-100/90 text-amber-900"
                            : "bg-[#D4A346]/20 text-[#F5CF78]"
                        }`}
                      >
                        Day {index + 1}
                      </span>

                      {/* Lesson Title right at top next to emblem */}
                      <h4
                        className={`${getDayTitleFontSizeClass(readingFontSize)} font-sans font-bold tracking-tight truncate sm:whitespace-normal leading-snug ${
                          isLight ? "text-stone-900" : "text-white"
                        }`}
                      >
                        {stripScriptureRefsFromLessonTitle(day.title)}
                      </h4>
                    </div>

                    {/* Right side: Status Button & Chevron */}
                    <div className="flex items-center gap-2 shrink-0">
                      {/* Status Badge Toggle */}
                      <button
                        type="button"
                        id={`btn-daily-lesson-status-${index}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStatusClick(index, day.status);
                        }}
                        title={
                          isCompleted
                            ? "Completed for this week's lesson (Synced with Daily Syllabus)"
                            : "Click to mark Complete"
                        }
                        className={`flex items-center gap-1.5 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-xs font-mono font-semibold transition-all cursor-pointer shadow-xs ${getStatusBadgeClass(
                          day.status
                        )}`}
                      >
                        {getStatusIcon(day.status)}
                        <span>{currentStatus}</span>
                      </button>

                      {/* Accordion Chevron */}
                      <div className={`p-1 rounded-md transition-colors ${
                        isLight ? "text-stone-500 group-hover:text-stone-900" : "text-stone-300 group-hover:text-white"
                      }`}>
                        {isDayOpen ? (
                          <ChevronUp size={18} className="text-[#D4A346]" />
                        ) : (
                          <ChevronDown size={18} className={isLight ? "text-stone-500" : "text-stone-300"} />
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Below the title, center the date (e.g., “Saturday, September 5th”) underneath - NO duplicate Day label */}
                  <div className="mt-2 text-center w-full">
                    <span
                      className={`inline-block text-xs sm:text-sm font-sans font-medium tracking-wide ${
                        isLight ? "text-[#8C6B28]" : "text-[#E8C77B]/95"
                      }`}
                    >
                      {formattedDate}
                    </span>
                  </div>
                </div>

                {/* Day Expanded Full Content */}
                {isDayOpen && (
                  <div
                    className={`px-4 pb-5 pt-2 border-t border-[#D4A346]/40 text-left animate-fade-in ${
                      isLight
                        ? "bg-[#FDFBF7] text-stone-900"
                        : "bg-[#0D1117] text-[#E6EDF2]"
                    }`}
                  >
                    {(() => {
                      const { mainParagraphs, egwParagraphs } = separateLessonAndEgwNotes(
                        day.content,
                        (day as any).egwNotes
                      );

                      return (
                        <div
                          style={{ overscrollBehaviorY: "auto" }}
                          className="my-3 max-w-4xl max-h-[480px] overflow-y-auto stba-scroll-chain pr-2 custom-scrollbar space-y-3 font-lato font-['Lato',sans-serif]"
                        >
                          {mainParagraphs.length > 0 ? (
                            renderContentWithVerseTriggers(mainParagraphs, index)
                          ) : (
                            <p className={isLight ? "text-stone-500 italic" : "text-neutral-450 italic"}>
                              No detailed content loaded for this day.
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Interactive Action Row */}
                    <div className={`flex flex-wrap items-center gap-2 pt-4 border-t ${isLight ? "border-stone-200" : "border-neutral-850"}`}>
                      <button
                        type="button"
                        id={`btn-study-deeper-day-${index}`}
                        onClick={() => handleStudyDeeperDay(index)}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 border rounded-lg text-xs font-bold transition cursor-pointer bg-[#C9973A] hover:bg-[#D9A74A] border-[#F3CF65] text-stone-950 shadow-xs"
                        title="Open the Bible Reader to locate today's verse alongside the Sabbath School Daily Syllabus"
                      >
                        <BookOpen size={12} className="text-stone-950" />
                        <span>Study Deeper</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAskElderStephenAboutDay(index)}
                        disabled={isElderLoading}
                        className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-semibold transition cursor-pointer ${
                          isLight
                            ? "bg-white hover:bg-stone-100 border-stone-300 text-stone-800"
                            : "bg-neutral-900 hover:bg-neutral-850 border-neutral-750 text-neutral-200 hover:text-white"
                        }`}
                      >
                        {isElderLoading ? (
                          <RefreshCw size={12} className="animate-spin text-amber-500" />
                        ) : (
                          <Sparkles size={12} className="text-amber-500" />
                        )}
                        <span>Discuss Day with Elder Stephen</span>
                      </button>

                      {/* Manual Mark as Complete Button inside expanded view */}
                      <button
                        type="button"
                        id={`btn-mark-complete-${index}`}
                        onClick={() => handleStatusClick(index, day.status)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-semibold transition cursor-pointer ${
                          isCompleted
                            ? "bg-emerald-950/40 border-emerald-600/50 text-emerald-300 hover:bg-emerald-900/60"
                            : isLight
                            ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-900"
                            : "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300"
                        }`}
                      >
                        {isCompleted ? (
                          <>
                            <CheckCircle2 size={12} className="text-emerald-400" />
                            <span>Completed</span>
                          </>
                        ) : (
                          <>
                            <CheckSquare size={12} className="text-amber-500" />
                            <span>Mark Complete</span>
                          </>
                        )}
                      </button>

                      {/* Read Lesson Aloud Button right next to Mark as Complete */}
                      <button
                        type="button"
                        id={`btn-read-lesson-aloud-${index}`}
                        onClick={() => narrator.toggleLesson(index, day.title, day.content)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-semibold transition cursor-pointer shadow-xs ${
                          isCurrentlyReadingThisDay && narrator.isSpeaking && !narrator.isPaused
                            ? "bg-amber-500 text-stone-950 border-amber-400 font-bold shadow-[0_0_12px_rgba(212,163,70,0.35)]"
                            : isCurrentlyReadingThisDay && narrator.isPaused
                            ? isLight
                              ? "bg-amber-100 border-amber-400 text-amber-900"
                              : "bg-amber-500/20 border-amber-500/50 text-amber-300"
                            : isLight
                            ? "bg-amber-50/80 hover:bg-amber-100/90 border-amber-300 text-amber-900"
                            : "bg-neutral-900 hover:bg-neutral-850 border-neutral-750 text-neutral-200 hover:text-amber-400"
                        }`}
                        title="Read lesson text aloud with Microsoft Emma's multilingual (natural) voice (Web Speech API)"
                      >
                        {isCurrentlyReadingThisDay && narrator.isLoading ? (
                          <>
                            <RefreshCw size={12} className="animate-spin text-amber-500" />
                            <span>Preparing Jenny's Narration...</span>
                          </>
                        ) : isCurrentlyReadingThisDay && narrator.isSpeaking && !narrator.isPaused ? (
                          <>
                            <Pause size={12} className="text-stone-950 fill-stone-950" />
                            <span>Pause Narration</span>
                            <span className="flex items-center gap-0.5 ml-1">
                              <span className="w-0.5 h-2 bg-stone-950 animate-pulse rounded-full"></span>
                              <span className="w-0.5 h-3 bg-stone-950 animate-pulse delay-75 rounded-full"></span>
                              <span className="w-0.5 h-1.5 bg-stone-950 animate-pulse delay-150 rounded-full"></span>
                            </span>
                          </>
                        ) : isCurrentlyReadingThisDay && narrator.isPaused ? (
                          <>
                            <Play size={12} className="text-amber-500 fill-amber-500" />
                            <span>Resume Narration</span>
                          </>
                        ) : (
                          <>
                            <Volume2 size={12} className="text-amber-500" />
                            <span>Read Lesson Aloud</span>
                          </>
                        )}
                      </button>

                      {isCurrentlyReadingThisDay && (narrator.isSpeaking || narrator.isPaused) && (
                        <button
                          type="button"
                          id={`btn-stop-narration-${index}`}
                          onClick={() => narrator.stop()}
                          className={`p-1.5 border rounded-lg text-xs transition cursor-pointer ${
                            isLight
                              ? "bg-stone-100 hover:bg-stone-200 border-stone-300 text-stone-600"
                              : "bg-neutral-850 hover:bg-neutral-800 border-neutral-750 text-neutral-400 hover:text-white"
                          }`}
                          title="Stop Narration"
                        >
                          <Square size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CollapsibleContainer>

      <WeeklyNotebookDrawer isOpen={isNotebookOpen} onClose={() => setIsNotebookOpen(false)} />

      {/* Adventech Style Bible Verse Modal */}
      <VerseModal
        isOpen={isVerseModalOpen}
        reference={selectedVerseRef}
        dayIndex={selectedDayIndex}
        theme={isLight ? "light" : "dark"}
        onClose={() => setIsVerseModalOpen(false)}
      />
    </>
  );
};
