/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  PenLine,
  X,
  Check,
  BookOpen,
  Sparkles,
  Quote,
  List,
  ExternalLink,
  FileText,
  Clock,
  Tag,
  ChevronLeft,
  ChevronRight,
  Eye
} from "lucide-react";
import { loadNotes, saveNotes, loadCategories, saveCategories } from "../../data/notebookData";
import { saveNoteToSupabase, fetchCategoriesFromSupabase, getDeterministicUUID } from "../../lib/notebookSync";
import { StudyNote, NoteCategory } from "../../types/notebook";
import { useApp } from "../../context/AppContext";
import { playVaultSlideSound } from "../../utils/audioFeedback";
import { formatClipboardForStudyNote } from "../../utils/smartClipboardFormat";
import { ElderDocumentRenderer } from "../stba/ElderDocumentRenderer";

/**
 * Restricted strictly to the specified study sections:
 * STBA Study Workspace, Sabbath School, Study Tracks, Active Recall Studio,
 * Teach It Studio, and Memory Vault (explicitly excluding Doctrine Navigator).
 */
export function isStudyModeRoute(pathname: string): boolean {
  if (pathname.startsWith("/doctrine")) {
    return false;
  }
  return (
    pathname.startsWith("/stba") ||
    pathname.startsWith("/sabbath-school") ||
    pathname.startsWith("/tracks") ||
    pathname.startsWith("/recall") ||
    pathname.startsWith("/teach") ||
    pathname.startsWith("/vault")
  );
}

/**
 * Derives a human-readable title and default tags for the current study section context.
 */
function resolveCurrentContext(pathname: string): {
  contextName: string;
  category: Exclude<NoteCategory, "all">;
  suggestedTag: string;
} {
  if (pathname.startsWith("/stba")) {
    return {
      contextName: "STBA Scripture Mastery & Daily Syllabus",
      category: "theology",
      suggestedTag: "STBA-Exegesis"
    };
  }
  if (pathname.startsWith("/sabbath-school")) {
    return {
      contextName: "Sabbath School Daily Lesson",
      category: "theology",
      suggestedTag: "SabbathSchool"
    };
  }
  if (pathname.startsWith("/doctrine")) {
    return {
      contextName: "28 Fundamental Beliefs",
      category: "theology",
      suggestedTag: "FundamentalBeliefs"
    };
  }
  if (pathname.startsWith("/recall")) {
    return {
      contextName: "Active Recall Studio",
      category: "biblical-studies",
      suggestedTag: "ActiveRecall"
    };
  }
  if (pathname.startsWith("/teach")) {
    return {
      contextName: "Teach It Studio",
      category: "personal-growth",
      suggestedTag: "Discipleship-Outline"
    };
  }
  if (pathname.startsWith("/vault")) {
    return {
      contextName: "Memory Vault",
      category: "biblical-studies",
      suggestedTag: "MemoryVault"
    };
  }
  if (pathname.startsWith("/tracks")) {
    const matches = pathname.match(/\/tracks\/([^/]+)(?:\/lessons\/([^/]+))?/);
    if (matches && matches[2]) {
      return {
        contextName: `Track Lesson (Part ${matches[2]})`,
        category: "theology",
        suggestedTag: `Track-${matches[1]}`
      };
    }
    return {
      contextName: "Track Study System",
      category: "theology",
      suggestedTag: "TrackStudy"
    };
  }
  return {
    contextName: "Scripture Study Section",
    category: "theology",
    suggestedTag: "ScriptureStudy"
  };
}

const VAULT_SESSION_NOTES_KEY = "stba_vault_session_notes_v1";

/**
 * Strips the auto-prepended `# Title` and `*Context: ...*` header when reopening
 * a vaulted session note for editing so re-saving never duplicates the header.
 */
function extractEditableBodyFromVaultNote(note: StudyNote): string {
  let body = (note.content || "").replace(/\r\n?/g, "\n").trim();
  // Remove leading `# Title` line if it matches or starts with `# `
  body = body.replace(/^#\s+[^\n]+\n+/, "");
  // Remove auto-generated `*Context: ...*` metadata line
  body = body.replace(/^\*Context:[^\n]*\*\n+/, "");
  return body.trim();
}

function cleanSnippetPreview(note: StudyNote): string {
  const body = extractEditableBodyFromVaultNote(note) || note.summary || "";
  return body
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^>\s?/gm, "")
    .trim();
}

export const FloatingQuickNote: React.FC = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { showConfetti, user } = useApp();
  const activeOwnerKey = (user?.email || (user as any)?.id || "active-session").toLowerCase();

  const isStudy = isStudyModeRoute(pathname);
  const [isRecallHubHidden, setIsRecallHubHidden] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return pathname.toLowerCase().startsWith("/recall") && document.body.dataset.recallStudioHub !== "false";
  });

  useEffect(() => {
    const syncHub = (evt?: Event) => {
      const custom = evt as CustomEvent<{ isHub?: boolean }> | undefined;
      if (!pathname.toLowerCase().startsWith("/recall")) {
        setIsRecallHubHidden(false);
        return;
      }
      if (typeof custom?.detail?.isHub === "boolean") {
        setIsRecallHubHidden(custom.detail.isHub);
      } else if (typeof document !== "undefined") {
        setIsRecallHubHidden(document.body.dataset.recallStudioHub !== "false");
      }
    };
    syncHub();
    window.addEventListener("stba-recall-hub-visibility", syncHub);
    return () => window.removeEventListener("stba-recall-hub-visibility", syncHub);
  }, [pathname]);

  // Slide-Out Discipleship Vault Side Panel States
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isDraggingState, setIsDraggingState] = useState(false);
  const [activeTab, setActiveTab] = useState<"write" | "recent">("write");

  // Form Fields
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<Exclude<NoteCategory, "all">>("theology");
  const [scriptureTags, setScriptureTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [editingVaultNoteId, setEditingVaultNoteId] = useState<string | null>(null);
  const [lastSaveWasUpdate, setLastSaveWasUpdate] = useState(false);

  // Dynamic Categories synced live with the main Study Notebook
  const [availableCategories, setAvailableCategories] = useState<
    Record<string, { label: string; code: string; color: string }>
  >(() => loadCategories());
  const categoryScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollCatsLeft, setCanScrollCatsLeft] = useState(false);
  const [canScrollCatsRight, setCanScrollCatsRight] = useState(false);

  const updateCategoryScrollState = () => {
    const el = categoryScrollRef.current;
    if (!el) return;
    setCanScrollCatsLeft(el.scrollLeft > 4);
    setCanScrollCatsRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    const syncLocalCategories = (evt?: Event) => {
      const custom = evt as CustomEvent<Record<string, { label: string; code: string; color: string }>> | undefined;
      if (custom?.detail && typeof custom.detail === "object") {
        setAvailableCategories({ ...loadCategories(), ...custom.detail });
      } else {
        setAvailableCategories(loadCategories());
      }
    };
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || e.key === "stba_notebook_categories") {
        setAvailableCategories(loadCategories());
      }
    };

    window.addEventListener("stba-categories-updated", syncLocalCategories);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("stba-categories-updated", syncLocalCategories);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setAvailableCategories(loadCategories());
    fetchCategoriesFromSupabase()
      .then((cloudCats) => {
        if (cancelled || !cloudCats) return;
        const merged = { ...loadCategories(), ...cloudCats };
        setAvailableCategories(merged);
        try {
          localStorage.setItem("stba_notebook_categories", JSON.stringify(merged));
        } catch {}
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const orderedCategoryButtons = React.useMemo(() => {
    const coreOrder = ["theology", "biblical-studies", "personal-growth", "history"];
    const allKeys = Object.keys(availableCategories).filter((k) => k !== "all");
    const orderedKeys = [
      ...coreOrder.filter((k) => allKeys.includes(k)),
      ...allKeys.filter((k) => !coreOrder.includes(k))
    ];

    return orderedKeys.map((id) => {
      const meta = availableCategories[id] || { label: id, code: id.slice(0, 2).toUpperCase(), color: "#C9973A" };
      let displayLabel = meta.label;
      if (id === "theology" && meta.label === "Theology") {
        displayLabel = "Theology & Doctrine";
      } else if (id === "history" && meta.label === "History") {
        displayLabel = "Prophetic History";
      }
      return { id, label: displayLabel, color: meta.color };
    });
  }, [availableCategories]);

  useEffect(() => {
    if (
      orderedCategoryButtons.length > 0 &&
      !orderedCategoryButtons.some((c) => c.id === selectedCategory)
    ) {
      setSelectedCategory(orderedCategoryButtons[0].id);
    }
    const t = setTimeout(updateCategoryScrollState, 60);
    return () => clearTimeout(t);
  }, [orderedCategoryButtons, selectedCategory, isOpen, activeTab]);

  // Feedback & Status — Vault Session Notes persist in the pop-out across navigation/refreshes until sign-out
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [recentSessionNotes, setRecentSessionNotes] = useState<StudyNote[]>(() => {
    try {
      const raw = localStorage.getItem(VAULT_SESSION_NOTES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.notes)) {
          return parsed.notes;
        }
      }
    } catch {}
    return [];
  });
  const [selectedQuoteText, setSelectedQuoteText] = useState("");
  const hadLoggedInUserRef = useRef<boolean>(Boolean(user));

  // Clear pop-out Vault Session Notes ONLY when user logs out (permanent Study Notes remain safely in Notebook)
  useEffect(() => {
    const clearSessionPopupNotes = () => {
      setRecentSessionNotes([]);
      try {
        localStorage.removeItem(VAULT_SESSION_NOTES_KEY);
      } catch {}
    };

    window.addEventListener("stba-vault-session-cleared", clearSessionPopupNotes);
    return () => window.removeEventListener("stba-vault-session-cleared", clearSessionPopupNotes);
  }, []);

  useEffect(() => {
    if (user) {
      hadLoggedInUserRef.current = true;
      try {
        const raw = localStorage.getItem(VAULT_SESSION_NOTES_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (
            parsed?.ownerKey &&
            parsed.ownerKey !== "active-session" &&
            parsed.ownerKey !== activeOwnerKey
          ) {
            setRecentSessionNotes([]);
            localStorage.removeItem(VAULT_SESSION_NOTES_KEY);
          }
        }
      } catch {}
    } else if (hadLoggedInUserRef.current) {
      hadLoggedInUserRef.current = false;
      setRecentSessionNotes([]);
      try {
        localStorage.removeItem(VAULT_SESSION_NOTES_KEY);
      } catch {}
    }
  }, [user, activeOwnerKey]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const context = resolveCurrentContext(pathname);

  const openVaultWithSound = () => {
    playVaultSlideSound("open");
    setIsOpen(true);
    setIsHovered(false);
  };

  const closeVaultWithSound = () => {
    playVaultSlideSound("close");
    setIsOpen(false);
    setIsHovered(false);
  };

  // Close vault if navigating onto an excluded route such as Doctrine Navigator
  useEffect(() => {
    if (!isStudy && isOpen) {
      setIsOpen(false);
    }
  }, [isStudy, isOpen]);

  // Listen for global 'open-discipleship-vault' custom events from Daily Syllabus & Study sections
  useEffect(() => {
    const handleOpenVaultEvent = (e: Event) => {
      if (window.location.pathname.startsWith("/doctrine")) return;
      const detail = (e as CustomEvent)?.detail;
      playVaultSlideSound("open");
      setIsOpen(true);
      setIsHovered(false);
      setActiveTab("write");
      if (detail?.title) {
        setNoteTitle(detail.title);
      }
      if (detail?.category) {
        setSelectedCategory(detail.category);
      }
      if (Array.isArray(detail?.tags) && detail.tags.length > 0) {
        setScriptureTags(detail.tags);
      }
      if (detail?.content) {
        setNoteContent((prev) => (prev ? `${prev}\n\n${detail.content}` : detail.content));
      }
    };

    window.addEventListener("open-discipleship-vault", handleOpenVaultEvent);
    return () => window.removeEventListener("open-discipleship-vault", handleOpenVaultEvent);
  }, []);

  // Sync category and tag default when switching paths or opening
  useEffect(() => {
    if (isOpen) {
      if (!selectedCategory) {
        setSelectedCategory(context.category);
      }
      if (scriptureTags.length === 0 && context.suggestedTag) {
        setScriptureTags([context.suggestedTag]);
      }
      try {
        const sel = window.getSelection()?.toString().trim();
        if (sel && sel.length > 3 && sel.length < 300) {
          setSelectedQuoteText(sel);
        } else {
          setSelectedQuoteText("");
        }
      } catch {
        setSelectedQuoteText("");
      }
    }
  }, [isOpen, pathname]);

  // Global Keyboard Shortcut: Alt + N toggles the slide-out Discipleship Vault side panel
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isStudy) return;

      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        setIsOpen((prev) => {
          const next = !prev;
          playVaultSlideSound(next ? "open" : "close");
          return next;
        });
      } else if (e.key === "Escape" && isOpen) {
        closeVaultWithSound();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isStudy, isOpen]);

  // Focus textarea when opened
  useEffect(() => {
    if (isOpen && activeTab === "write") {
      const t = setTimeout(() => {
        textareaRef.current?.focus();
      }, 150);
      return () => clearTimeout(t);
    }
  }, [isOpen, activeTab]);

  const handleAddTag = () => {
    const trimmed = tagInput.trim().replace(/^#/, "");
    if (trimmed && !scriptureTags.includes(trimmed)) {
      setScriptureTags([...scriptureTags, trimmed]);
      setTagInput("");
    }
  };

  const handleRemoveTag = (tag: string) => {
    setScriptureTags(scriptureTags.filter((t) => t !== tag));
  };

  const handleInsertQuote = () => {
    if (!selectedQuoteText) return;
    const formatted = `\n> "${selectedQuoteText}"\n\n`;
    setNoteContent((prev) => prev + formatted);
    setSelectedQuoteText("");
    textareaRef.current?.focus();
  };

  const handleInsertSnippet = (type: "bullet" | "quote" | "scripture") => {
    let snippet = "";
    if (type === "bullet") snippet = "\n- ";
    if (type === "quote") snippet = '\n> "..."\n';
    if (type === "scripture") snippet = `\n**Scripture (${context.contextName}):** `;

    setNoteContent((prev) => prev + snippet);
    textareaRef.current?.focus();
  };

  const scrollCategoriesBy = (direction: "left" | "right") => {
    const el = categoryScrollRef.current;
    if (!el) return;
    const step = Math.max(120, el.clientWidth * 0.55);
    el.scrollBy({ left: direction === "left" ? -step : step, behavior: "smooth" });
    setTimeout(updateCategoryScrollState, 240);
  };

  const handleQuickNotePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const formatted = formatClipboardForStudyNote(e.clipboardData);
    if (!formatted) return;

    e.preventDefault();
    const ta = textareaRef.current;
    const start = ta?.selectionStart ?? noteContent.length;
    const end = ta?.selectionEnd ?? start;
    const before = noteContent.slice(0, start);
    const after = noteContent.slice(end);

    const needsLeadingBreak = before.length > 0 && !/\s$/.test(before) && /^#{1,6}\s|^[-*]\s|^\d+\.\s|^>\s/.test(formatted);
    const prefix = needsLeadingBreak ? "\n\n" : "";
    const inserted = `${prefix}${formatted}`;
    const nextValue = `${before}${inserted}${after}`;

    setNoteContent(nextValue);
    const nextPos = start + inserted.length;
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  const handleReopenSessionNoteForEdit = (note: StudyNote) => {
    setEditingVaultNoteId(note.id);
    setNoteTitle(note.title || "");
    setNoteContent(extractEditableBodyFromVaultNote(note));
    setSelectedCategory(note.category || context.category);
    setScriptureTags(
      Array.isArray(note.scriptureTags) && note.scriptureTags.length > 0
        ? note.scriptureTags
        : [context.suggestedTag]
    );
    setIsPreviewMode(false);
    setActiveTab("write");
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 120);
  };

  const handleCancelEditVaultNote = () => {
    setEditingVaultNoteId(null);
    setNoteTitle("");
    setNoteContent("");
    setSelectedCategory(context.category);
    setScriptureTags([context.suggestedTag]);
    setIsPreviewMode(false);
  };

  const handleSaveNote = async () => {
    if (!noteContent.trim() && !noteTitle.trim()) return;

    setIsSaving(true);
    try {
      const existingNotes = loadNotes();
      const targetEditNote = editingVaultNoteId
        ? recentSessionNotes.find((n) => n.id === editingVaultNoteId) ||
          existingNotes.find(
            (n) => getDeterministicUUID(n.id) === getDeterministicUUID(editingVaultNoteId)
          )
        : null;

      const isUpdatingExisting = Boolean(editingVaultNoteId);
      const noteId =
        editingVaultNoteId ||
        (typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
              const r = (Math.random() * 16) | 0;
              return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
            }));

      const title =
        noteTitle.trim() ||
        `Discipleship Vault: ${context.contextName} (${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`;

      const cleanBody = noteContent.trim();
      let fullContent = `# ${title}\n\n`;
      fullContent += `*Context: ${context.contextName} • Recorded on ${new Date(
        targetEditNote?.createdAt || Date.now()
      ).toLocaleDateString()}*\n\n`;
      fullContent += cleanBody;

      const cleanSummarySource = cleanBody
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/^>\s?/gm, "")
        .trim();

      const savedNote: StudyNote = {
        id: noteId,
        title,
        summary: cleanSummarySource.substring(0, 160) || `Insight recorded in ${context.contextName}`,
        content: fullContent,
        category: selectedCategory,
        scriptureTags: scriptureTags.length > 0 ? scriptureTags : [context.suggestedTag],
        createdAt: targetEditNote?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        isFavorite: targetEditNote?.isFavorite ?? false,
        children: targetEditNote?.children ?? [],
        order: targetEditNote?.order ?? -1
      };

      const targetUuid = getDeterministicUUID(noteId);
      const alreadyInStore = existingNotes.some(
        (n) => n.id === noteId || getDeterministicUUID(n.id) === targetUuid
      );
      const updatedNotes = isUpdatingExisting && alreadyInStore
        ? existingNotes.map((n) =>
            n.id === noteId || getDeterministicUUID(n.id) === targetUuid ? savedNote : n
          )
        : [savedNote, ...existingNotes];

      saveNotes(updatedNotes);

      saveNoteToSupabase(savedNote).catch((e) => {
        console.warn("Background cloud note sync warning:", e);
      });

      window.dispatchEvent(
        new CustomEvent(isUpdatingExisting ? "stba-note-updated" : "stba-note-created", {
          detail: savedNote
        })
      );
      window.dispatchEvent(new CustomEvent("stba-notes-updated", { detail: updatedNotes }));

      setRecentSessionNotes((prev) => {
        const existsInSession = prev.some(
          (n) => n.id === noteId || getDeterministicUUID(n.id) === targetUuid
        );
        const nextList =
          isUpdatingExisting && existsInSession
            ? prev.map((n) =>
                n.id === noteId || getDeterministicUUID(n.id) === targetUuid ? savedNote : n
              )
            : [savedNote, ...prev];
        try {
          localStorage.setItem(
            VAULT_SESSION_NOTES_KEY,
            JSON.stringify({ ownerKey: activeOwnerKey, notes: nextList })
          );
        } catch {}
        return nextList;
      });

      setLastSaveWasUpdate(isUpdatingExisting);
      setSaveSuccess(true);
      setIsPreviewMode(false);
      if (!isUpdatingExisting) {
        showConfetti("notebook");
      }

      setTimeout(() => {
        setSaveSuccess(false);
        setLastSaveWasUpdate(false);
        setEditingVaultNoteId(null);
        setNoteTitle("");
        setNoteContent("");
        setScriptureTags([context.suggestedTag]);
      }, 1500);
    } catch (err) {
      console.error("Failed to save Discipleship Vault note:", err);
    } finally {
      setIsSaving(false);
    }
  };

  // Vertical sliding state for the Discipleship Vault trigger tab
  const [triggerTopPct, setTriggerTopPct] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("stba_quick_note_top_pct");
      if (saved !== null) {
        const parsed = parseFloat(saved);
        if (!Number.isNaN(parsed) && parsed >= 10 && parsed <= 90) {
          return parsed;
        }
      }
    } catch {}
    return 50;
  });

  const dragStateRef = useRef<{
    isDragging: boolean;
    startY: number;
    startTopPct: number;
    moved: boolean;
  }>({
    isDragging: false,
    startY: 0,
    startTopPct: 50,
    moved: false
  });

  const handlePointerDownTrigger = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingState(true);
    dragStateRef.current = {
      isDragging: true,
      startY: e.clientY,
      startTopPct: triggerTopPct,
      moved: false
    };
  };

  const handlePointerMoveTrigger = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current.isDragging) return;
    const dy = e.clientY - dragStateRef.current.startY;
    if (Math.abs(dy) > 5) {
      dragStateRef.current.moved = true;
    }
    if (dragStateRef.current.moved && typeof window !== "undefined") {
      const vh = Math.max(window.innerHeight, 300);
      const deltaPct = (dy / vh) * 100;
      const clampedPct = Math.min(90, Math.max(10, dragStateRef.current.startTopPct + deltaPct));
      setTriggerTopPct(clampedPct);
    }
  };

  const handlePointerUpTrigger = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragStateRef.current.isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const wasMoved = dragStateRef.current.moved;
    dragStateRef.current.isDragging = false;
    setIsDraggingState(false);
    if (wasMoved) {
      try {
        localStorage.setItem("stba_quick_note_top_pct", String(triggerTopPct));
      } catch {}
    } else {
      openVaultWithSound();
    }
  };

  // Restricted strictly to the specified study sections (excluding Doctrine Navigator & initial Active Learning Studio hub)
  if (!isStudy || isRecallHubHidden) return null;

  return (
    <>
      {/* RIGHT-EDGE COLLAPSED DRAGGABLE PEN ICON WITH NUDGING ANIMATION & HOVER EXPANSION */}
      {!isOpen && (
        <div
          id="floating-quick-note-trigger-wrapper"
          style={{ top: `${triggerTopPct}%`, fontFamily: "'Lato', sans-serif" }}
          className="fixed -translate-y-1/2 right-0 z-40 select-none touch-none font-['Lato',sans-serif] not-italic"
          onMouseEnter={() => {
            if (!isHovered) {
              setIsHovered(true);
              playVaultSlideSound("hover");
            }
          }}
          onMouseLeave={() => setIsHovered(false)}
        >
          <motion.div
            animate={
              !isHovered && !isDraggingState
                ? { x: [0, -10, 0] }
                : { x: 0 }
            }
            transition={
              !isHovered && !isDraggingState
                ? {
                    duration: 2.2,
                    repeat: Infinity,
                    repeatDelay: 7.8,
                    ease: "easeInOut"
                  }
                : { duration: 0.2, ease: "easeOut" }
            }
          >
            <button
              id="floating-quick-note-trigger"
              type="button"
              onPointerDown={handlePointerDownTrigger}
              onPointerMove={handlePointerMoveTrigger}
              onPointerUp={handlePointerUpTrigger}
              onFocus={() => setIsHovered(true)}
              onBlur={() => setIsHovered(false)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openVaultWithSound();
                }
              }}
              style={{ fontFamily: "'Lato', sans-serif" }}
              className="flex items-center pl-4 pr-8 -mr-5 py-2.5 rounded-l-full rounded-r-none bg-gradient-to-b from-[#E1B654] to-[#B78628] hover:from-[#EAC162] hover:to-[#C49230] text-[#0F141F] font-['Lato',sans-serif] font-extrabold not-italic text-sm shadow-[0_8px_24px_rgba(0,0,0,0.35)] border border-r-0 border-[#F4D685] cursor-grab active:cursor-grabbing whitespace-nowrap touch-none transition-all overflow-hidden"
              title="Hover to expand • Click to slide out Discipleship Vault • Drag vertically to reposition (Alt+N)"
              aria-label="Open Discipleship Vault side panel"
            >
              <div className="w-5 h-5 flex items-center justify-center shrink-0 relative">
                <PenLine className="w-4 h-4 text-[#0F141F] stroke-[2.3]" />
                {recentSessionNotes.length > 0 && (
                  <span className="absolute -top-2 -left-2 w-4 h-4 rounded-full bg-[#0F141F] text-[#F3CF65] text-[9px] font-bold flex items-center justify-center">
                    {recentSessionNotes.length}
                  </span>
                )}
              </div>

              <AnimatePresence initial={false}>
                {isHovered && (
                  <motion.span
                    key="vault-hover-label"
                    initial={{ width: 0, opacity: 0, marginLeft: 0 }}
                    animate={{ width: "auto", opacity: 1, marginLeft: 8 }}
                    exit={{ width: 0, opacity: 0, marginLeft: 0 }}
                    transition={{ type: "spring", stiffness: 320, damping: 26 }}
                    className="inline-flex items-center gap-2 overflow-hidden text-sm font-extrabold tracking-tight text-[#0F141F] whitespace-nowrap"
                  >
                    <span>Quick Note</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#996E1D]/45 text-[#1A1407] font-mono text-[11px] font-bold tracking-normal">
                      Alt+N
                    </span>
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </motion.div>
        </div>
      )}

      {/* SLIDE-OUT DARK-THEMED 'DISCIPLESHIP VAULT' SIDE PANEL */}
      <AnimatePresence>
        {isOpen && (
          <div
            id="discipleship-vault-side-panel-overlay"
            style={{ fontFamily: "'Lato', sans-serif" }}
            className="fixed inset-0 z-50 overflow-hidden flex justify-end font-['Lato',sans-serif] not-italic"
          >
            {/* Dark Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.6 }}
              exit={{ opacity: 0 }}
              onClick={closeVaultWithSound}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />

            {/* Slide-Out Dark Side Panel */}
            <motion.aside
              id="discipleship-vault-side-panel"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 230 }}
              style={{ fontFamily: "'Lato', sans-serif" }}
              className="relative w-full max-w-xl h-full bg-[#0B111E] border-l border-[#C9973A]/40 shadow-2xl flex flex-col justify-between text-stone-100 font-['Lato',sans-serif] not-italic z-10"
              onClick={(e) => e.stopPropagation()}
            >
              {/* PANEL HEADER */}
              <div
                style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.15rem)" }}
                className="px-5 pb-4 bg-[#0F172A] border-b border-[#C9973A]/30 flex items-center justify-between gap-3 shrink-0"
              >
                <div className="flex items-center gap-3 min-w-0 text-left">
                  <div className="p-2.5 rounded-xl bg-[#C9973A]/15 text-[#F3CF65] border border-[#C9973A]/40 shrink-0">
                    <PenLine className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      style={{ fontFamily: "'Lato', sans-serif" }}
                      className="text-base font-bold text-white not-italic tracking-wide truncate"
                    >
                      Discipleship Vault • Sacred Outline Mapper
                    </h3>
                    <p
                      style={{ fontFamily: "'Lato', sans-serif" }}
                      className="text-xs text-[#C9973A] not-italic truncate flex items-center gap-1.5 mt-0.5"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Active Section: {context.contextName}</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* TAB SELECTOR: WRITE VS RECENT + CLOSE (X) POSITIONED LOWER FOR EASY MOBILE REACH */}
              <div className="flex items-center border-b border-stone-800 bg-[#0D1526] px-4 sm:px-5 pt-2 shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("write")}
                  style={{ fontFamily: "'Lato', sans-serif" }}
                  className={`pb-2.5 px-2.5 sm:px-3.5 text-xs font-bold not-italic border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === "write"
                      ? "border-[#C9973A] text-[#F3CF65]"
                      : "border-transparent text-stone-400 hover:text-stone-200"
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0" />
                  <span>Record Study Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("recent")}
                  style={{ fontFamily: "'Lato', sans-serif" }}
                  className={`pb-2.5 px-2.5 sm:px-3.5 text-xs font-bold not-italic border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    activeTab === "recent"
                      ? "border-[#C9973A] text-[#F3CF65]"
                      : "border-transparent text-stone-400 hover:text-stone-200"
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  <span>Vault Session Notes ({recentSessionNotes.length})</span>
                </button>

                <button
                  type="button"
                  onClick={closeVaultWithSound}
                  className="ml-auto mb-1.5 p-2 rounded-xl text-stone-300 hover:text-white hover:bg-white/10 border border-stone-700/80 transition-colors cursor-pointer shrink-0"
                  title="Close Discipleship Vault (Esc)"
                  aria-label="Close Discipleship Vault"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* TAB 1: WRITE / EDIT VAULT NOTE */}
              {activeTab === "write" && (
                <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0 text-left">
                  {/* Editing Vaulted Session Note Banner */}
                  {editingVaultNoteId && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-[#C9973A]/15 border border-[#C9973A]/45 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PenLine className="w-3.5 h-3.5 text-[#F3CF65] shrink-0" />
                        <span className="text-xs font-bold text-[#F3CF65] truncate not-italic">
                          Editing Vaulted Session Note
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelEditVaultNote}
                        className="px-2.5 py-1 rounded-lg bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-[11px] font-bold text-stone-200 hover:text-white transition-colors cursor-pointer shrink-0 not-italic"
                      >
                        Cancel Edit
                      </button>
                    </div>
                  )}

                  {/* Note Title */}
                  <div>
                    <label
                      style={{ fontFamily: "'Lato', sans-serif" }}
                      className="block text-xs font-bold uppercase tracking-wider text-stone-300 not-italic mb-1.5"
                    >
                      Note Title & Sacred Pillar
                    </label>
                    <input
                      type="text"
                      value={noteTitle}
                      onChange={(e) => setNoteTitle(e.target.value)}
                      placeholder={`e.g., Insight on ${context.contextName}`}
                      style={{ fontFamily: "'Lato', sans-serif" }}
                      className="w-full bg-[#141E33] border border-[#2E3E5C] focus:border-[#C9973A] text-white text-sm px-3.5 py-2.5 rounded-xl outline-none placeholder:text-stone-500 not-italic"
                    />
                  </div>

                  {/* Category Pills — Dynamic Synced List (4 visible at once, horizontally scrollable when > 4) */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        style={{ fontFamily: "'Lato', sans-serif" }}
                        className="block text-xs font-bold uppercase tracking-wider text-stone-300 not-italic"
                      >
                        Theological Category
                      </label>
                      {orderedCategoryButtons.length > 4 && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => scrollCategoriesBy("left")}
                            disabled={!canScrollCatsLeft}
                            className="p-1 rounded-md bg-[#141E33] border border-[#2E3E5C] text-stone-300 hover:text-[#F3CF65] hover:border-[#C9973A]/50 disabled:opacity-30 disabled:cursor-default cursor-pointer transition-colors"
                            title="Scroll categories left"
                            aria-label="Scroll categories left"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => scrollCategoriesBy("right")}
                            disabled={!canScrollCatsRight}
                            className="p-1 rounded-md bg-[#141E33] border border-[#2E3E5C] text-stone-300 hover:text-[#F3CF65] hover:border-[#C9973A]/50 disabled:opacity-30 disabled:cursor-default cursor-pointer transition-colors"
                            title="Scroll categories right"
                            aria-label="Scroll categories right"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <div
                      ref={categoryScrollRef}
                      onScroll={updateCategoryScrollState}
                      onWheel={(e) => {
                        if (
                          orderedCategoryButtons.length > 4 &&
                          categoryScrollRef.current &&
                          Math.abs(e.deltaY) > Math.abs(e.deltaX)
                        ) {
                          categoryScrollRef.current.scrollLeft += e.deltaY;
                          updateCategoryScrollState();
                        }
                      }}
                      className="flex flex-nowrap items-stretch gap-2 overflow-x-auto pb-1 scroll-smooth snap-x snap-mandatory [scrollbar-width:thin]"
                    >
                      {orderedCategoryButtons.map((cat) => {
                        const isSelected = selectedCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setSelectedCategory(cat.id)}
                            style={{
                              fontFamily: "'Lato', sans-serif",
                              flex: "0 0 calc((100% - 1.5rem) / 4)"
                            }}
                            title={cat.label}
                            className={`snap-start shrink-0 min-w-0 text-[11px] sm:text-xs px-2 py-2 rounded-lg not-italic transition-all cursor-pointer flex items-center justify-center text-center leading-tight ${
                              isSelected
                                ? "bg-[#C9973A] text-stone-950 font-bold shadow"
                                : "bg-[#141E33] text-stone-300 border border-[#2E3E5C] hover:border-[#C9973A]/50"
                            }`}
                          >
                            <span className="line-clamp-2 break-words">{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selected Quote Banner Helper */}
                  {selectedQuoteText && (
                    <div className="p-3 rounded-xl bg-[#C9973A]/10 border border-[#C9973A]/35 text-stone-200 text-xs flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[11px] uppercase font-bold text-[#F3CF65] block not-italic">
                          Selected Scripture / Lesson Text Detected:
                        </span>
                        <p className="text-xs text-stone-300 line-clamp-2 not-italic mt-1">
                          &ldquo;{selectedQuoteText}&rdquo;
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleInsertQuote}
                        className="px-2.5 py-1.5 bg-[#C9973A] hover:bg-[#d8a544] text-stone-950 text-xs font-bold rounded-lg shrink-0 transition-colors cursor-pointer"
                      >
                        + Insert Quote
                      </button>
                    </div>
                  )}

                  {/* Content Textarea + Formatted Preview */}
                  <div className="relative flex-1 flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                      <label
                        style={{ fontFamily: "'Lato', sans-serif" }}
                        className="text-xs font-bold uppercase tracking-wider text-stone-300 not-italic"
                      >
                        Scripture Insight / Exegesis Outline
                      </label>
                      <div className="flex items-center gap-1.5">
                        {!isPreviewMode && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleInsertSnippet("bullet")}
                              className="px-2 py-1 rounded-lg bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-stone-200 text-xs flex items-center gap-1 cursor-pointer"
                              title="Add bullet item"
                            >
                              <List className="w-3 h-3 text-[#C9973A]" /> List
                            </button>
                            <button
                              type="button"
                              onClick={() => handleInsertSnippet("quote")}
                              className="px-2 py-1 rounded-lg bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-stone-200 text-xs flex items-center gap-1 cursor-pointer"
                              title="Add quotation block"
                            >
                              <Quote className="w-3 h-3 text-[#C9973A]" /> Quote
                            </button>
                            <button
                              type="button"
                              onClick={() => handleInsertSnippet("scripture")}
                              className="px-2 py-1 rounded-lg bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-stone-200 text-xs flex items-center gap-1 cursor-pointer"
                              title="Add scripture note marker"
                            >
                              <BookOpen className="w-3 h-3 text-[#C9973A]" /> Scripture
                            </button>
                          </>
                        )}
                        {noteContent.trim().length > 0 && (
                          <button
                            type="button"
                            onClick={() => setIsPreviewMode((p) => !p)}
                            className={`px-2.5 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                              isPreviewMode
                                ? "bg-[#C9973A]/20 border-[#C9973A]/60 text-[#F3CF65]"
                                : "bg-[#141E33] hover:bg-[#1C2A46] border-[#2E3E5C] text-stone-200"
                            }`}
                            title={isPreviewMode ? "Return to editing text" : "Preview formatted layout"}
                          >
                            {isPreviewMode ? (
                              <>
                                <PenLine className="w-3 h-3 text-[#F3CF65]" /> Edit
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3 text-[#C9973A]" /> Preview
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {isPreviewMode ? (
                      <div className="w-full min-h-[240px] max-h-[360px] overflow-y-auto bg-[#141E33] border border-[#C9973A]/45 text-stone-100 text-sm p-4 rounded-xl leading-relaxed">
                        <ElderDocumentRenderer
                          text={noteContent}
                          theme="dark"
                          onNavigateRef={(ref) => {
                            setIsOpen(false);
                            navigate(`/stba?ref=${encodeURIComponent(ref)}`);
                          }}
                        />
                      </div>
                    ) : (
                      <textarea
                        ref={textareaRef}
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                        onPaste={handleQuickNotePaste}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                            e.preventDefault();
                            handleSaveNote();
                          }
                        }}
                        placeholder="Record your biblical insights, cross-references, doctrinal ties, and personal applications in the Discipleship Vault..."
                        style={{ fontFamily: "'Lato', sans-serif" }}
                        className="w-full min-h-[240px] bg-[#141E33] border border-[#2E3E5C] focus:border-[#C9973A] text-white text-sm p-4 rounded-xl outline-none placeholder:text-stone-500 not-italic leading-relaxed resize-none"
                      />
                    )}
                    <div className="text-[11px] text-stone-400 text-right mt-1 not-italic">
                      Press <kbd className="px-1.5 py-0.5 bg-stone-800 rounded text-stone-200">Ctrl+Enter</kbd> to{" "}
                      {editingVaultNoteId ? "update note" : "save to Vault"}
                    </div>
                  </div>

                  {/* Tags & Scripture References */}
                  <div>
                    <label
                      style={{ fontFamily: "'Lato', sans-serif" }}
                      className="block text-xs font-bold uppercase tracking-wider text-stone-300 not-italic mb-1.5"
                    >
                      Scriptural Foundation Tags
                    </label>
                    <div className="flex items-center gap-2 mb-2">
                      <input
                        type="text"
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleAddTag();
                          }
                        }}
                        placeholder="Add tag (e.g. Dan 8:14, Sanctuary) + Enter"
                        style={{ fontFamily: "'Lato', sans-serif" }}
                        className="flex-1 bg-[#141E33] border border-[#2E3E5C] focus:border-[#C9973A] text-white text-xs px-3 py-2 rounded-xl outline-none placeholder:text-stone-500 not-italic"
                      />
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="px-3 py-2 bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-stone-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                      >
                        + Add Tag
                      </button>
                    </div>

                    {scriptureTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {scriptureTags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#C9973A]/15 border border-[#C9973A]/35 text-[#F3CF65] text-xs font-bold not-italic"
                          >
                            <Tag className="w-3 h-3" />
                            <span>{tag}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveTag(tag)}
                              className="hover:text-red-400 focus:outline-none ml-0.5 cursor-pointer"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: RECENT SESSION NOTES */}
              {activeTab === "recent" && (
                <div className="flex-1 overflow-y-auto p-5 space-y-3 min-h-0 text-left">
                  {recentSessionNotes.length === 0 ? (
                    <div className="py-12 text-center text-stone-400 space-y-2">
                      <FileText className="w-10 h-10 mx-auto text-stone-600 opacity-60" />
                      <p className="text-sm not-italic">No notes recorded yet during this study session.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab("write")}
                        className="text-xs text-[#F3CF65] hover:underline font-bold cursor-pointer"
                      >
                        Record your first Discipleship Vault note →
                      </button>
                    </div>
                  ) : (
                    recentSessionNotes.map((note) => {
                      const catLabel =
                        orderedCategoryButtons.find((c) => c.id === note.category)?.label ||
                        availableCategories[note.category]?.label ||
                        note.category;
                      const isCurrentlyEditing = editingVaultNoteId === note.id;
                      return (
                        <div
                          key={note.id}
                          className={`p-4 rounded-xl bg-[#141E33] border transition-colors space-y-2 ${
                            isCurrentlyEditing
                              ? "border-[#C9973A] ring-1 ring-[#C9973A]/40"
                              : "border-[#2E3E5C] hover:border-[#C9973A]/50"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h4 className="text-sm font-bold text-white leading-snug truncate not-italic">
                                {note.title}
                              </h4>
                              {catLabel && (
                                <span className="inline-block mt-0.5 text-[10px] font-bold uppercase tracking-wider text-[#C9973A] not-italic">
                                  {catLabel}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs text-stone-400 not-italic">
                                {new Date(note.updatedAt || note.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit"
                                })}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleReopenSessionNoteForEdit(note)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C9973A]/15 hover:bg-[#C9973A]/30 border border-[#C9973A]/45 text-[#F3CF65] text-xs font-bold transition-colors cursor-pointer not-italic"
                                title="Reopen and edit this vaulted note"
                              >
                                <PenLine className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            </div>
                          </div>
                          <p className="text-xs text-stone-300 line-clamp-3 leading-relaxed whitespace-pre-wrap not-italic">
                            {cleanSnippetPreview(note)}
                          </p>
                          {note.scriptureTags.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {note.scriptureTags.map((t) => (
                                <span
                                  key={t}
                                  className="text-[11px] font-bold text-[#F3CF65] bg-[#C9973A]/15 px-2 py-0.5 rounded not-italic"
                                >
                                  #{t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* FOOTER ACTIONS */}
              <div className="p-4 bg-[#0F172A] border-t border-[#C9973A]/30 flex items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    navigate("/notebook");
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#141E33] hover:bg-[#1C2A46] border border-[#2E3E5C] text-xs font-bold text-stone-200 hover:text-[#F3CF65] flex items-center gap-1.5 transition-colors cursor-pointer not-italic"
                  title="Open Full Discipleship Vault"
                >
                  <span>Open Full Vault</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-2">
                  {saveSuccess ? (
                    <div className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold animate-in fade-in not-italic">
                      <Check className="w-4 h-4" />
                      <span>{lastSaveWasUpdate ? "Vault Note Updated!" : "Saved to Discipleship Vault!"}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={isSaving || (!noteContent.trim() && !noteTitle.trim())}
                      onClick={handleSaveNote}
                      className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#C9973A] hover:bg-[#D9A74A] text-stone-950 font-bold text-xs shadow-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer not-italic"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>
                        {isSaving
                          ? "Synchronizing to Vault..."
                          : editingVaultNoteId
                            ? "Update Vault Note"
                            : "Save to Discipleship Vault"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
