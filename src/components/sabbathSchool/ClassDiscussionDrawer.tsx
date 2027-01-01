/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  MessageSquare,
  X,
  Send,
  ChevronLeft,
  ChevronRight,
  Lock,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Sparkles,
  RefreshCw,
  Loader2,
  GraduationCap,
  Users,
  Plus,
  Edit3,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
  Trash2
} from "lucide-react";
import { useSabbathSchoolStore } from "../../store/useSabbathSchoolStore";
import { useApp } from "../../context/AppContext";
import { supabase } from "../../lib/supabase";
import {
  fetchUserClassContext,
  getActiveSupabaseSession,
  hasActiveClassAndSession,
  isValidUuid,
  formatRelativeLastActive,
  type UserClassContext
} from "../../services/classService";
import {
  fetchDiscussionCards,
  fetchDiscussionResponses,
  createDiscussionCard,
  updateDiscussionCard,
  deleteDiscussionCard,
  submitDiscussionResponse,
  subscribeToDiscussionDeck,
  isDiscussionSchemaMissingError,
  formatDiscussionError,
  type DiscussionCardRecord,
  type DiscussionResponseRecord
} from "../../services/discussionDeckService";

export interface ClassDiscussionDrawerProps {
  accordionsWrapRef: React.RefObject<HTMLDivElement | null>;
  dailyLessonRef: React.RefObject<HTMLDivElement | null>;
  quizResultsRef: React.RefObject<HTMLDivElement | null>;
}

/**
 * Exact 5 Bible Highlighter colors from HighlightDropdownMenu.tsx (FULL_HIGHLIGHT_OPTIONS):
 * - Female members: Pink (#FBC4D8 Rose Quartz), Purple (#E2C6FF Royal Lavender)
 * - Male members:   Yellow (#FFF3A3 Sanctuary Gold), Blue (#A3D4FF Celestial Blue), Green (#C9F7C5 Edenic Mint)
 * - Teacher bubble: Dedicated rich Sanctuary Gold / Amber accent so the teacher always stands out
 */
type HighlightBubbleKey = "yellow" | "blue" | "green" | "pink" | "purple";

interface BubbleThemeStyle {
  lightBg: string;
  lightBorder: string;
  lightName: string;
  darkBg: string;
  darkBorder: string;
  darkName: string;
  avatarBg: string;
  avatarText: string;
}

const HIGHLIGHT_BUBBLE_STYLES: Record<HighlightBubbleKey, BubbleThemeStyle> = {
  yellow: {
    lightBg: "rgba(255, 243, 163, 0.72)", // Sanctuary Gold #FFF3A3
    lightBorder: "rgba(202, 163, 44, 0.45)",
    lightName: "#854D0E",
    darkBg: "rgba(255, 243, 163, 0.14)",
    darkBorder: "rgba(255, 243, 163, 0.32)",
    darkName: "#FDE68A",
    avatarBg: "#FFF3A3",
    avatarText: "#713F12"
  },
  blue: {
    lightBg: "rgba(163, 212, 255, 0.62)", // Celestial Blue #A3D4FF
    lightBorder: "rgba(59, 130, 246, 0.38)",
    lightName: "#1E40AF",
    darkBg: "rgba(163, 212, 255, 0.14)",
    darkBorder: "rgba(163, 212, 255, 0.32)",
    darkName: "#93C5FD",
    avatarBg: "#A3D4FF",
    avatarText: "#1E3A8A"
  },
  green: {
    lightBg: "rgba(201, 247, 197, 0.72)", // Edenic Mint #C9F7C5
    lightBorder: "rgba(16, 185, 129, 0.38)",
    lightName: "#065F46",
    darkBg: "rgba(201, 247, 197, 0.14)",
    darkBorder: "rgba(201, 247, 197, 0.32)",
    darkName: "#86EFAC",
    avatarBg: "#C9F7C5",
    avatarText: "#064E3B"
  },
  pink: {
    lightBg: "rgba(251, 196, 216, 0.72)", // Rose Quartz #FBC4D8
    lightBorder: "rgba(236, 72, 153, 0.38)",
    lightName: "#9D174D",
    darkBg: "rgba(251, 196, 216, 0.15)",
    darkBorder: "rgba(251, 196, 216, 0.34)",
    darkName: "#F9A8D4",
    avatarBg: "#FBC4D8",
    avatarText: "#831843"
  },
  purple: {
    lightBg: "rgba(226, 198, 255, 0.72)", // Royal Lavender #E2C6FF
    lightBorder: "rgba(168, 85, 247, 0.38)",
    lightName: "#6B21A8",
    darkBg: "rgba(226, 198, 255, 0.15)",
    darkBorder: "rgba(226, 198, 255, 0.34)",
    darkName: "#D8B4FE",
    avatarBg: "#E2C6FF",
    avatarText: "#581C87"
  }
};

const TEACHER_BUBBLE_STYLE: BubbleThemeStyle = {
  lightBg: "rgba(245, 158, 11, 0.16)",
  lightBorder: "rgba(217, 119, 6, 0.55)",
  lightName: "#92400E",
  darkBg: "rgba(245, 158, 11, 0.2)",
  darkBorder: "rgba(245, 158, 11, 0.55)",
  darkName: "#FBBF24",
  avatarBg: "#F59E0B",
  avatarText: "#0A0A0A"
};

const FEMALE_HIGHLIGHT_POOL: HighlightBubbleKey[] = ["pink", "purple"];
const MALE_HIGHLIGHT_POOL: HighlightBubbleKey[] = ["yellow", "blue", "green"];

const FEMALE_FIRST_NAMES = new Set([
  "abigail", "alicia", "amanda", "amber", "amelia", "amy", "andrea", "angela", "anna", "ashley",
  "audrey", "ava", "barbara", "beth", "brenda", "brianna", "brittany", "carol", "caroline",
  "catherine", "charlotte", "chloe", "christina", "christine", "claire", "cynthia", "danielle",
  "deborah", "denise", "diana", "donna", "dorcas", "dorothy", "eleanor", "elizabeth", "ellen",
  "emily", "emma", "esther", "evelyn", "faith", "gabrielle", "genesis", "grace", "hannah",
  "harper", "heather", "helen", "hope", "isabella", "jasmine", "jennifer", "jessica", "joan",
  "joy", "joyce", "judith", "julia", "karen", "katherine", "kathleen", "kayla", "keisha",
  "kelly", "kimberly", "latoya", "laura", "lauren", "leah", "lily", "linda", "lisa", "lois",
  "lucy", "lydia", "madison", "margaret", "maria", "marie", "martha", "mary", "megan", "melissa",
  "mia", "michelle", "miriam", "monique", "nancy", "naomi", "natalie", "natasha", "nicole",
  "olivia", "pamela", "patricia", "priscilla", "rachel", "rebecca", "ruth", "samantha", "sandra",
  "sarah", "savannah", "sharon", "shirley", "simone", "sophia", "stephanie", "susan", "tamara",
  "tanya", "teresa", "tiffany", "vanessa", "victoria", "virginia", "yolanda"
]);

const MALE_FIRST_NAMES = new Set([
  "aaron", "abraham", "adam", "adrian", "alan", "albert", "alexander", "andrew", "anthony",
  "arthur", "benjamin", "brandon", "brian", "bruce", "caleb", "carl", "carlos", "charles",
  "christian", "christopher", "daniel", "david", "dennis", "donald", "douglas", "edward",
  "elijah", "eric", "ethan", "eugene", "ezra", "frank", "gabriel", "gary", "george", "gerald",
  "gregory", "harold", "henry", "isaac", "isaiah", "jack", "jacob", "james", "jason", "jeffrey",
  "jeremiah", "jeremy", "jerry", "jesse", "john", "jonathan", "jose", "joseph", "joshua",
  "juan", "justin", "keith", "kenneth", "kevin", "kyle", "larry", "lawrence", "luke", "marcus",
  "mark", "matthew", "michael", "moses", "nathan", "nathaniel", "nehemiah", "nicholas", "noah",
  "patrick", "paul", "peter", "philip", "ralph", "raymond", "richard", "robert", "roger",
  "ronald", "roy", "russell", "ryan", "samuel", "scott", "sean", "solomon", "stephen", "steven",
  "terry", "thomas", "timothy", "tyler", "victor", "vincent", "walter", "wayne", "william", "zachary"
]);

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function resolveMemberHighlightKey(userId: string, authorName: string): HighlightBubbleKey {
  const cleanName = String(authorName || "").trim().toLowerCase();
  const tokens = cleanName.split(/\s+/).filter(Boolean);
  const firstToken = tokens[0] || "";
  const secondToken = tokens[1] || "";
  const hash = hashString(userId || cleanName || "member");

  if (
    firstToken === "sister" ||
    firstToken === "sis" ||
    firstToken === "sis." ||
    firstToken === "mrs." ||
    firstToken === "mrs" ||
    firstToken === "ms." ||
    firstToken === "ms" ||
    firstToken === "miss" ||
    FEMALE_FIRST_NAMES.has(firstToken) ||
    FEMALE_FIRST_NAMES.has(secondToken)
  ) {
    return FEMALE_HIGHLIGHT_POOL[hash % FEMALE_HIGHLIGHT_POOL.length];
  }

  if (
    firstToken === "brother" ||
    firstToken === "bro" ||
    firstToken === "bro." ||
    firstToken === "elder" ||
    firstToken === "pastor" ||
    firstToken === "mr." ||
    firstToken === "mr" ||
    MALE_FIRST_NAMES.has(firstToken) ||
    MALE_FIRST_NAMES.has(secondToken)
  ) {
    return MALE_HIGHLIGHT_POOL[hash % MALE_HIGHLIGHT_POOL.length];
  }

  // Fallback uses the Male highlight pool (Yellow / Blue / Green) or Female pool (Pink / Purple)
  // strictly within the 5 app Bible highlighter colors
  const allFive: HighlightBubbleKey[] = ["yellow", "blue", "green", "pink", "purple"];
  return allFive[hash % allFive.length];
}

function getInitials(name: string): string {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const ClassDiscussionDrawer: React.FC<ClassDiscussionDrawerProps> = ({
  accordionsWrapRef,
  dailyLessonRef,
  quizResultsRef
}) => {
  const { userRole, readingTheme } = useSabbathSchoolStore();
  const { user } = useApp();
  const isLight = readingTheme === "light";
  const isTeacher = userRole === "Teacher";

  const [isOpen, setIsOpen] = useState(false);
  const [isTabHovered, setIsTabHovered] = useState(false);
  const [tabGeometry, setTabGeometry] = useState<{ top: number; height: number }>({
    top: 38,
    height: 196
  });

  // Live Supabase classroom & discussion deck state (strictly guarded)
  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [activeClassContext, setActiveClassContext] = useState<UserClassContext | null>(null);
  const [cards, setCards] = useState<DiscussionCardRecord[]>([]);
  const [responses, setResponses] = useState<DiscussionResponseRecord[]>([]);
  const [activeCardIndex, setActiveCardIndex] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSchemaMissing, setIsSchemaMissing] = useState<boolean>(false);
  const [isGuideExpanded, setIsGuideExpanded] = useState<boolean>(false);
  const [lastSeenMs, setLastSeenMs] = useState<number>(0);

  // Composer state
  const [draftText, setDraftText] = useState<string>("");
  const [needsClarification, setNeedsClarification] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [isEditingOwn, setIsEditingOwn] = useState<boolean>(false);

  // Teacher question creation / edit / delete state inside drawer
  const [isAddingQuestion, setIsAddingQuestion] = useState<boolean>(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);
  const [isDeletingCard, setIsDeletingCard] = useState<boolean>(false);
  const [newQuestion, setNewQuestion] = useState<string>("");
  const [newProbe, setNewProbe] = useState<string>("");
  const [newAnswerGuide, setNewAnswerGuide] = useState<string>("");
  const [newCategory, setNewCategory] = useState<string>("General");
  const [isPublishingCard, setIsPublishingCard] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>("");

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const loadInFlightRef = useRef<boolean>(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3000);
  };

  // Measure left-edge tab start/height relative to full scrollable content wrapper:
  // Starts at vertical center of Daily Lesson -> ends at center of Quiz Results, then sticks below top bar on scroll.
  const measureTabBounds = useCallback(() => {
    const wrap = accordionsWrapRef.current;
    const first = dailyLessonRef.current;
    const last = quizResultsRef.current;
    if (!wrap || !first || !last) return;

    const wrapRect = wrap.getBoundingClientRect();
    const firstRect = first.getBoundingClientRect();
    const lastRect = last.getBoundingClientRect();
    const firstCenter = (firstRect.top - wrapRect.top) + Math.min(firstRect.height / 2, 46);
    const lastCenter = (lastRect.top - wrapRect.top) + Math.min(lastRect.height / 2, 46);
    const rawSpan = Math.max(150, lastCenter - firstCenter);
    // Keep exact center-to-center span when collapsed (~200px), and clamp gracefully if expanded tall
    const clampedHeight = Math.min(rawSpan, 270);

    setTabGeometry((prev) =>
      Math.abs(prev.top - firstCenter) < 2 && Math.abs(prev.height - clampedHeight) < 2
        ? prev
        : { top: Math.max(0, firstCenter), height: clampedHeight }
    );
  }, [accordionsWrapRef, dailyLessonRef, quizResultsRef]);

  useEffect(() => {
    measureTabBounds();
    const wrap = accordionsWrapRef.current;
    const first = dailyLessonRef.current;
    const last = quizResultsRef.current;
    if (typeof ResizeObserver === "undefined" || !wrap) {
      window.addEventListener("resize", measureTabBounds);
      return () => window.removeEventListener("resize", measureTabBounds);
    }
    const ro = new ResizeObserver(() => measureTabBounds());
    ro.observe(wrap);
    if (first) ro.observe(first);
    if (last) ro.observe(last);
    window.addEventListener("resize", measureTabBounds);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measureTabBounds);
    };
  }, [measureTabBounds, accordionsWrapRef, dailyLessonRef, quizResultsRef]);

  // Escape key closes drawer cleanly & lock page horizontal/vertical scroll while drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevHtmlOverflowX = document.documentElement.style.overflowX;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflowX = "hidden";
    document.body.style.overflow = "hidden";

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.documentElement.style.overflowX = prevHtmlOverflowX;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener("keydown", handleKey);
    };
  }, [isOpen]);

  const refreshDeckData = useCallback(
    async (classId: string) => {
      const activeGuard = await hasActiveClassAndSession(classId);
      if (!activeGuard) {
        setCards([]);
        setResponses([]);
        setErrorMsg(null);
        return;
      }
      try {
        const [fetchedCards, fetchedResponses] = await Promise.all([
          fetchDiscussionCards(activeGuard.classId),
          fetchDiscussionResponses(activeGuard.classId)
        ]);
        const visibleCards = isTeacher
          ? fetchedCards
          : fetchedCards.filter((c) => c.is_published !== false);
        setCards(visibleCards);
        setResponses(fetchedResponses);
        setIsSchemaMissing(false);
        setErrorMsg(null);
      } catch (err: any) {
        if (isDiscussionSchemaMissingError(err)) {
          setIsSchemaMissing(true);
          setCards([]);
          setResponses([]);
          return;
        }
        setErrorMsg(formatDiscussionError(err));
      }
    },
    [isTeacher]
  );

  const loadClassroomAndDeck = useCallback(async () => {
    if (loadInFlightRef.current) return;
    loadInFlightRef.current = true;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const activeSession = await getActiveSupabaseSession();
      const authUser = activeSession?.user || null;
      if (!activeSession || !authUser) {
        setAuthUserId(null);
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
        return;
      }
      setAuthUserId(authUser.id);
      const ctx = await fetchUserClassContext();
      if (!ctx || !isValidUuid(ctx.classRecord?.id)) {
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
        return;
      }
      setActiveClassContext(ctx);
      await refreshDeckData(ctx.classRecord.id);
    } catch (err: any) {
      if (isDiscussionSchemaMissingError(err)) {
        setIsSchemaMissing(true);
      } else {
        setErrorMsg(formatDiscussionError(err));
      }
    } finally {
      loadInFlightRef.current = false;
      setIsLoading(false);
    }
  }, [refreshDeckData]);

  // Initial guarded load + auth state listener
  useEffect(() => {
    void loadClassroomAndDeck();
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session?.access_token && isValidUuid(session.user?.id)) {
        void loadClassroomAndDeck();
      } else if (event === "SIGNED_OUT") {
        setAuthUserId(null);
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
        setErrorMsg(null);
      }
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, [loadClassroomAndDeck]);

  // Refresh when drawer opens
  useEffect(() => {
    if (isOpen) {
      void loadClassroomAndDeck();
    }
  }, [isOpen, loadClassroomAndDeck]);

  // Realtime subscription strictly guarded on active session + valid classId
  useEffect(() => {
    const classId = activeClassContext?.classRecord?.id;
    if (!authUserId || !isValidUuid(classId) || isSchemaMissing) return;
    const unsubscribe = subscribeToDiscussionDeck(classId, {
      onCardsChange: () => {
        void refreshDeckData(classId);
      },
      onResponsesChange: () => {
        void refreshDeckData(classId);
      }
    });
    return unsubscribe;
  }, [authUserId, activeClassContext?.classRecord?.id, isSchemaMissing, refreshDeckData]);

  // Clamp activeCardIndex when cards list changes
  useEffect(() => {
    if (cards.length === 0) {
      setActiveCardIndex(0);
    } else if (activeCardIndex >= cards.length) {
      setActiveCardIndex(0);
    }
  }, [cards.length, activeCardIndex]);

  const activeCard = cards[activeCardIndex] || null;

  const teacherUserIds = useMemo(() => {
    const set = new Set<string>();
    if (activeClassContext?.classRecord?.owner_id) {
      set.add(activeClassContext.classRecord.owner_id);
    }
    if (activeCard?.created_by) {
      set.add(activeCard.created_by);
    }
    for (const m of activeClassContext?.members || []) {
      if (m.role === "Teacher" && m.user_id) {
        set.add(m.user_id);
      }
    }
    return set;
  }, [activeClassContext, activeCard?.created_by]);

  const activeCardResponses = useMemo(() => {
    if (!activeCard) return [];
    return responses
      .filter((r) => r.card_id === activeCard.id)
      .sort((a, b) => new Date(a.submitted_at).getTime() - new Date(b.submitted_at).getTime());
  }, [responses, activeCard]);

  const myOwnResponse = useMemo(() => {
    if (!authUserId) return null;
    return activeCardResponses.find((r) => r.user_id === authUserId) || null;
  }, [activeCardResponses, authUserId]);

  const isTeacherOwnerOfClass =
    isTeacher &&
    Boolean(
      activeClassContext &&
        (activeClassContext.membership?.role === "Teacher" ||
          activeClassContext.classRecord?.owner_id === authUserId)
    );

  // Independent participation gate: students MUST submit their own answer to this specific
  // Class Question before seeing classmates' responses, teacher thread replies, or the Answer Guide.
  const isFeedUnlocked = isTeacherOwnerOfClass || Boolean(myOwnResponse);

  const visibleCardResponses = useMemo(
    () => (isFeedUnlocked ? activeCardResponses : []),
    [isFeedUnlocked, activeCardResponses]
  );

  const hasAnswerGuide = Boolean(activeCard?.answer_guide && activeCard.answer_guide.trim().length > 0);
  const visibleAnswerGuide = isFeedUnlocked ? String(activeCard?.answer_guide || "") : "";

  // Scroll feed smoothly when new responses arrive while drawer is open
  useEffect(() => {
    if (isOpen && isFeedUnlocked && feedEndRef.current) {
      feedEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [isOpen, isFeedUnlocked, visibleCardResponses.length, activeCard?.id]);

  // Reset per-card composer flags when switching cards
  useEffect(() => {
    setIsEditingOwn(false);
    setIsGuideExpanded(false);
    setDraftText("");
    setNeedsClarification(false);
    setConfirmDeleteCardId(null);
  }, [activeCard?.id]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCard || !activeClassContext?.classRecord?.id) return;
    const text = draftText.trim();
    if (!text) return;

    const authorName =
      String(user?.name || "").trim() ||
      String(activeClassContext.membership?.display_name || "").trim() ||
      (isTeacher ? "Teacher" : "Student");

    const hadAlreadySubmitted = Boolean(myOwnResponse);
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await submitDiscussionResponse({
        cardId: activeCard.id,
        classId: activeClassContext.classRecord.id,
        responseText: text,
        authorName,
        needsClarification
      });
      setDraftText("");
      setIsEditingOwn(false);
      setNeedsClarification(false);
      await refreshDeckData(activeClassContext.classRecord.id);
      showToast(
        hadAlreadySubmitted
          ? "Response updated!"
          : isTeacherOwnerOfClass
          ? "Teacher reply posted to Class Discussion!"
          : "Answer posted! Classmates' & teacher's responses unlocked."
      );
    } catch (err: any) {
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetQuestionForm = () => {
    setNewQuestion("");
    setNewProbe("");
    setNewAnswerGuide("");
    setNewCategory("General");
    setEditingCardId(null);
    setIsAddingQuestion(false);
  };

  const handleOpenEditCard = (card: DiscussionCardRecord) => {
    setEditingCardId(card.id);
    setNewQuestion(card.question || "");
    setNewProbe(card.probe_question || "");
    setNewAnswerGuide(card.answer_guide || "");
    setNewCategory(card.category || "General");
    setConfirmDeleteCardId(null);
    setIsAddingQuestion(true);
  };

  const handlePublishNewQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeClassContext?.classRecord?.id) return;
    if (newQuestion.trim().length < 3) {
      setErrorMsg("Please enter a class question (at least 3 characters).");
      return;
    }
    setIsPublishingCard(true);
    setErrorMsg(null);
    try {
      if (editingCardId) {
        await updateDiscussionCard(editingCardId, {
          question: newQuestion.trim(),
          probe_question: newProbe.trim(),
          answer_guide: newAnswerGuide.trim(),
          category: newCategory
        });
        resetQuestionForm();
        await refreshDeckData(activeClassContext.classRecord.id);
        showToast("Class Question updated!");
      } else {
        await createDiscussionCard({
          classId: activeClassContext.classRecord.id,
          question: newQuestion.trim(),
          probeQuestion: newProbe.trim(),
          answerGuide: newAnswerGuide.trim(),
          category: newCategory,
          isPublished: true
        });
        resetQuestionForm();
        setActiveCardIndex(0);
        await refreshDeckData(activeClassContext.classRecord.id);
        showToast("Class Question published live!");
      }
    } catch (err: any) {
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setIsPublishingCard(false);
    }
  };

  const handleDeleteActiveCard = async (cardId: string) => {
    if (!activeClassContext?.classRecord?.id) return;
    setIsDeletingCard(true);
    setErrorMsg(null);
    try {
      await deleteDiscussionCard(cardId);
      setConfirmDeleteCardId(null);
      if (editingCardId === cardId) resetQuestionForm();
      await refreshDeckData(activeClassContext.classRecord.id);
      showToast("Class Question deleted.");
    } catch (err: any) {
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setIsDeletingCard(false);
    }
  };

  const totalMembersCount = activeClassContext?.members?.length || 0;

  // Per-user, per-class unread notification tracking synced with live chat history
  const seenStorageKey = useMemo(() => {
    const classId = activeClassContext?.classRecord?.id;
    if (!authUserId || !isValidUuid(classId)) return null;
    return `stba_class_discussion_last_seen_${authUserId}_${classId}`;
  }, [authUserId, activeClassContext?.classRecord?.id]);

  // Restore saved last-viewed timestamp whenever user/class context loads
  useEffect(() => {
    if (!seenStorageKey) {
      setLastSeenMs(0);
      return;
    }
    try {
      const saved = Number(localStorage.getItem(seenStorageKey) || "0");
      setLastSeenMs(Number.isFinite(saved) && saved > 0 ? saved : 0);
    } catch {
      setLastSeenMs(0);
    }
  }, [seenStorageKey]);

  const toTimestampMs = useCallback((iso?: string | null): number => {
    if (!iso) return 0;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }, []);

  // Mark all current questions and chat history as viewed when the drawer is open
  useEffect(() => {
    if (!isOpen || !seenStorageKey) return;
    let latestServerMs = 0;
    for (const c of cards) {
      latestServerMs = Math.max(latestServerMs, toTimestampMs(c.created_at), toTimestampMs(c.updated_at));
    }
    for (const r of responses) {
      latestServerMs = Math.max(latestServerMs, toTimestampMs(r.submitted_at), toTimestampMs(r.updated_at));
    }
    const nextSeen = Math.max(Date.now(), latestServerMs);
    setLastSeenMs((prev) => {
      const resolved = Math.max(prev, nextSeen);
      try {
        localStorage.setItem(seenStorageKey, String(resolved));
      } catch {}
      return resolved;
    });
  }, [isOpen, seenStorageKey, cards, responses, toTimestampMs]);

  const unreadActivityCount = useMemo(() => {
    if (isOpen || !authUserId || !activeClassContext?.classRecord?.id) return 0;

    // Track which cards this user has unlocked (Teacher unlocks all; Students unlock per-card after submitting)
    const unlockedCardIds = new Set<string>();
    if (isTeacherOwnerOfClass) {
      for (const c of cards) unlockedCardIds.add(c.id);
    } else {
      for (const r of responses) {
        if (r.user_id === authUserId) unlockedCardIds.add(r.card_id);
      }
    }

    let count = 0;
    // 1. Unread new Class Questions posted by someone else (e.g. Teacher -> Students)
    for (const c of cards) {
      if (c.created_by !== authUserId && toTimestampMs(c.created_at) > lastSeenMs) {
        count += 1;
      }
    }
    // 2. Unread chat comments/replies posted by someone else in unlocked threads
    for (const r of responses) {
      if (!unlockedCardIds.has(r.card_id)) continue;
      if (r.user_id === authUserId) continue;
      const activityMs = Math.max(toTimestampMs(r.submitted_at), toTimestampMs(r.updated_at));
      if (activityMs > lastSeenMs) {
        count += 1;
      }
    }
    return count;
  }, [isOpen, authUserId, activeClassContext?.classRecord?.id, isTeacherOwnerOfClass, cards, responses, lastSeenMs, toTimestampMs]);

  return (
    <>
      {/* LEFT-EDGE STICKY "CLASS DISCUSSION" TAB TRACK
          Starts at center of Daily Lesson -> center of Quiz Results, then anchors smoothly right below top/expand bar all the way down */}
      <div
        id="sabbath-class-discussion-tab-track"
        style={{
          top: `${tabGeometry.top}px`,
          bottom: 0
        }}
        className="absolute -left-9 md:-left-11 z-30 pointer-events-none select-none"
      >
        <div
          id="sabbath-class-discussion-tab-anchor"
          style={{
            top: "12px",
            height: `${tabGeometry.height}px`
          }}
          className="sticky flex items-center pointer-events-none"
        >
        <motion.button
          id="sabbath-class-discussion-tab"
          type="button"
          onClick={() => setIsOpen(true)}
          onMouseEnter={() => setIsTabHovered(true)}
          onMouseLeave={() => setIsTabHovered(false)}
          onFocus={() => setIsTabHovered(true)}
          onBlur={() => setIsTabHovered(false)}
          animate={{ x: isTabHovered ? 6 : 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 24 }}
          className="pointer-events-auto relative h-full w-[28px] md:w-[30px] -ml-1.5 pl-1.5 rounded-r-xl rounded-l-none bg-amber-500 hover:bg-amber-400 text-neutral-950 font-sans font-extrabold shadow-[4px_6px_18px_rgba(245,158,11,0.35)] border border-l-0 border-amber-300/80 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
          title="Hover to peek • Click to open Class Discussion Board"
          aria-label="Open Class Discussion Board"
        >
          {unreadActivityCount > 0 && (
            <span
              id="sabbath-class-discussion-unread-badge"
              className="min-w-[16px] h-4 px-1 rounded-full bg-neutral-950 text-amber-400 text-[9px] font-mono font-bold flex items-center justify-center shrink-0"
              title={`${unreadActivityCount} unread class discussion ${unreadActivityCount === 1 ? "update" : "updates"}`}
            >
              {unreadActivityCount > 99 ? "99+" : unreadActivityCount}
            </span>
          )}
          <span
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
            className="text-[11px] font-extrabold tracking-wider uppercase text-neutral-950 whitespace-nowrap leading-none select-none"
          >
            Class Discussion
          </span>
          <MessageSquare className="w-3.5 h-3.5 text-neutral-950 stroke-[2.4] shrink-0" />
        </motion.button>
        </div>
      </div>

      {/* LEFT SLIDE-OUT "CLASS DISCUSSION BOARD" DRAWER (Styled like Quick Note, Left-Anchored) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {isOpen && (
              <div
                id="class-discussion-drawer-overlay"
                className="fixed inset-0 z-50 w-full max-w-[100dvw] h-[100dvh] overflow-hidden overscroll-x-none flex justify-start font-sans"
              >
                {/* Backdrop */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.6 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsOpen(false)}
                  className="absolute inset-0 bg-black/75 backdrop-blur-xs touch-none"
                />

                {/* Slide-Out Panel (Exact Quick Note Dimensions: Full Screen on Phone, max-w-xl on Desktop) */}
                <motion.aside
                  id="class-discussion-board-drawer"
                  initial={{ x: "-100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "-100%" }}
                  transition={{ type: "spring", damping: 26, stiffness: 230 }}
                  onClick={(e) => e.stopPropagation()}
                  className={`relative w-full max-w-xl h-full border-r shadow-2xl flex flex-col min-w-0 overflow-x-hidden overscroll-x-none z-10 transition-colors ${
                    isLight
                      ? "bg-[#FAF8F4] border-[#E5DFD5] text-stone-900"
                      : "bg-[#0B111E] border-[#C9973A]/40 text-stone-100"
                  }`}
                >
                  {/* 1. DRAWER HEADER: Class Discussion Board */}
                  <div
                    style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.15rem)" }}
                    className={`px-4 sm:px-5 pb-3.5 sm:pb-4 border-b flex items-center justify-between gap-2 sm:gap-3 shrink-0 min-w-0 ${
                      isLight
                        ? "bg-white border-[#E5DFD5]"
                        : "bg-[#0F172A] border-[#C9973A]/30"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <div className="p-2 rounded-xl bg-amber-500 text-neutral-950 shadow-xs shrink-0">
                        <MessageSquare className="w-4 h-4 stroke-[2.3]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3
                          className={`text-[15px] sm:text-base font-extrabold tracking-tight truncate ${
                            isLight ? "text-stone-900" : "text-white"
                          }`}
                        >
                          Class Discussion Board
                        </h3>
                        <p
                          className={`text-[11px] font-mono min-w-0 flex items-center gap-1.5 mt-0.5 ${
                            isLight ? "text-stone-500" : "text-amber-300/90"
                          }`}
                        >
                          <Users className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {activeClassContext
                              ? `${activeClassContext.classRecord.name} • ${totalMembersCount} ${
                                  totalMembersCount === 1 ? "member" : "members"
                                }`
                              : isTeacher
                              ? "Teacher Role • Classroom Sync"
                              : "Student Role • Classroom Sync"}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isTeacherOwnerOfClass && (
                        <button
                          id="btn-drawer-ask-question"
                          type="button"
                          onClick={() => {
                            if (isAddingQuestion && !editingCardId) {
                              resetQuestionForm();
                            } else {
                              setEditingCardId(null);
                              setNewQuestion("");
                              setNewProbe("");
                              setNewAnswerGuide("");
                              setNewCategory("General");
                              setIsAddingQuestion(true);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-[11px] font-extrabold transition cursor-pointer inline-flex items-center gap-1"
                          title="Publish a new Class Question"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Ask</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void loadClassroomAndDeck()}
                        disabled={isLoading}
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          isLight
                            ? "bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700"
                            : "bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-stone-300"
                        }`}
                        title="Refresh Discussion Feed"
                        aria-label="Refresh Discussion Feed"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsOpen(false)}
                        className={`p-1.5 rounded-lg border transition cursor-pointer ${
                          isLight
                            ? "bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700"
                            : "bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-stone-300"
                        }`}
                        title="Close Class Discussion Board"
                        aria-label="Close Class Discussion Board"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Error / Toast Banners */}
                  {errorMsg && (
                    <div
                      className={`mx-4 mt-3 p-2.5 rounded-xl border text-xs flex items-start gap-2 shrink-0 ${
                        isLight
                          ? "bg-rose-50 border-rose-200 text-rose-800"
                          : "bg-rose-950/50 border-rose-800/60 text-rose-200"
                      }`}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span className="leading-relaxed">{errorMsg}</span>
                    </div>
                  )}

                  {toastMsg && (
                    <div
                      className={`mx-4 mt-3 px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 shrink-0 ${
                        isLight
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-emerald-950/50 border-emerald-700/60 text-emerald-200"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{toastMsg}</span>
                    </div>
                  )}

                  {/* TEACHER QUICK-PUBLISH FORM (Optional Expandable inside Drawer) */}
                  {isTeacherOwnerOfClass && isAddingQuestion && (
                    <form
                      onSubmit={handlePublishNewQuestion}
                      className={`mx-3 sm:mx-4 mt-3 p-3.5 rounded-2xl border space-y-2.5 shrink-0 min-w-0 ${
                        isLight
                          ? "bg-amber-50/80 border-amber-200"
                          : "bg-slate-900/90 border-amber-500/35"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                          {editingCardId ? "Edit Class Question" : "New Class Question"}
                        </span>
                        <select
                          value={newCategory}
                          onChange={(e) => setNewCategory(e.target.value)}
                          className={`text-base sm:text-xs font-semibold px-2 py-1 rounded-lg border focus:outline-none ${
                            isLight
                              ? "bg-white border-stone-300 text-stone-800"
                              : "bg-slate-950 border-slate-700 text-stone-200"
                          }`}
                        >
                          <option value="General">General</option>
                          <option value="Prophecy">Prophecy</option>
                          <option value="Sanctuary">Sanctuary</option>
                          <option value="Sabbath">Sabbath</option>
                          <option value="Application">Application</option>
                        </select>
                      </div>
                      <textarea
                        rows={2}
                        value={newQuestion}
                        onChange={(e) => setNewQuestion(e.target.value)}
                        placeholder="Write the Class Question for your students..."
                        className={`w-full min-w-0 px-3 py-2 rounded-xl border text-base sm:text-sm resize-none focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                          isLight
                            ? "bg-white border-stone-300 text-stone-900"
                            : "bg-slate-950 border-slate-700 text-stone-100"
                        }`}
                      />
                      <input
                        type="text"
                        value={newProbe}
                        onChange={(e) => setNewProbe(e.target.value)}
                        placeholder="Optional follow-up probe question..."
                        className={`w-full min-w-0 px-3 py-1.5 rounded-xl border text-base sm:text-sm focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                          isLight
                            ? "bg-white border-stone-300 text-stone-900"
                            : "bg-slate-950 border-slate-700 text-stone-100"
                        }`}
                      />
                      <textarea
                        rows={2}
                        value={newAnswerGuide}
                        onChange={(e) => setNewAnswerGuide(e.target.value)}
                        placeholder="Biblical Answer Guide (revealed after students respond)..."
                        className={`w-full min-w-0 px-3 py-2 rounded-xl border text-base sm:text-sm resize-none focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                          isLight
                            ? "bg-white border-stone-300 text-stone-900"
                            : "bg-slate-950 border-slate-700 text-stone-100"
                        }`}
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={resetQuestionForm}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                            isLight ? "text-stone-600 hover:bg-stone-200" : "text-stone-300 hover:bg-slate-800"
                          }`}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isPublishingCard}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {isPublishingCard && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{editingCardId ? "Save Changes" : "Publish Question"}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* 2. TOP PINNED SECTION: "CLASS QUESTION" CARD */}
                  {activeCard && (
                    <div
                      id="pinned-class-question-card"
                      className={`mx-3 sm:mx-4 mt-3 p-3.5 sm:p-4 rounded-2xl border shadow-sm shrink-0 space-y-2.5 min-w-0 overflow-hidden ${
                        isLight
                          ? "bg-white border-amber-300/80"
                          : "bg-[#111A2E] border-amber-500/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950 text-[10px] font-mono font-extrabold uppercase tracking-wider shrink-0">
                            <Sparkles className="w-3 h-3" />
                            <span>Class Question</span>
                          </span>
                          {activeCard.category && (
                            <span
                              className={`text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border truncate ${
                                isLight
                                  ? "bg-stone-100 border-stone-200 text-stone-600"
                                  : "bg-slate-800/90 border-slate-700 text-stone-300"
                              }`}
                            >
                              {activeCard.category}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {isTeacherOwnerOfClass && (
                            confirmDeleteCardId === activeCard.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeletingCard}
                                  onClick={() => void handleDeleteActiveCard(activeCard.id)}
                                  className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-60"
                                >
                                  {isDeletingCard ? "..." : "Delete"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCardId(null)}
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                    isLight ? "bg-stone-200 text-stone-700" : "bg-slate-800 text-stone-300"
                                  }`}
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditCard(activeCard)}
                                  className={`p-1 rounded-lg border cursor-pointer transition ${
                                    isLight
                                      ? "bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700"
                                      : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-stone-300"
                                  }`}
                                  title="Edit Class Question"
                                  aria-label="Edit Class Question"
                                >
                                  <Edit3 className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCardId(activeCard.id)}
                                  className={`p-1 rounded-lg border cursor-pointer transition ${
                                    isLight
                                      ? "bg-stone-100 hover:bg-rose-100 border-stone-200 text-stone-600 hover:text-rose-700"
                                      : "bg-slate-800 hover:bg-rose-950/70 border-slate-700 text-stone-300 hover:text-rose-300"
                                  }`}
                                  title="Delete Class Question"
                                  aria-label="Delete Class Question"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )
                          )}
                          {cards.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveCardIndex((prev) => (prev - 1 + cards.length) % cards.length)
                                }
                                className={`p-1 rounded-lg border cursor-pointer transition ${
                                  isLight
                                    ? "bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700"
                                    : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-stone-200"
                                }`}
                                aria-label="Previous Class Question"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <span
                                className={`text-[10px] font-mono font-bold px-1 ${
                                  isLight ? "text-stone-600" : "text-stone-300"
                                }`}
                              >
                                {activeCardIndex + 1}/{cards.length}
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveCardIndex((prev) => (prev + 1) % cards.length)}
                                className={`p-1 rounded-lg border cursor-pointer transition ${
                                  isLight
                                    ? "bg-stone-100 hover:bg-stone-200 border-stone-200 text-stone-700"
                                    : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-stone-200"
                                }`}
                                aria-label="Next Class Question"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <p
                        className={`text-[15px] sm:text-base font-bold leading-snug break-words [overflow-wrap:anywhere] ${
                          isLight ? "text-stone-900" : "text-white"
                        }`}
                      >
                        {activeCard.question}
                      </p>

                      {activeCard.probe_question && (
                        <p
                          className={`text-[13.5px] leading-relaxed pl-2.5 border-l-2 break-words [overflow-wrap:anywhere] ${
                            isLight
                              ? "border-amber-400 text-stone-600"
                              : "border-amber-500/60 text-stone-300"
                          }`}
                        >
                          <span className="font-semibold">Follow-up:</span> {activeCard.probe_question}
                        </p>
                      )}

                      {/* Teacher's Biblical Answer Guide (Strictly locked until student submits their own answer) */}
                      {hasAnswerGuide && (
                        <div className="pt-1">
                          {isFeedUnlocked && visibleAnswerGuide ? (
                            <div>
                              <button
                                id="btn-toggle-teacher-answer-guide"
                                type="button"
                                onClick={() => setIsGuideExpanded((v) => !v)}
                                className={`inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer ${
                                  isLight
                                    ? "text-amber-700 hover:text-amber-800"
                                    : "text-amber-300 hover:text-amber-200"
                                }`}
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>
                                  {isGuideExpanded ? "Hide Teacher's Answer Guide" : "View Teacher's Answer Guide"}
                                </span>
                                {isGuideExpanded ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                              {isGuideExpanded && (
                                <div
                                  id="teacher-answer-guide-content"
                                  className={`mt-2 p-2.5 rounded-xl border text-sm leading-relaxed break-words [overflow-wrap:anywhere] ${
                                    isLight
                                      ? "bg-amber-50/70 border-amber-200 text-stone-800"
                                      : "bg-amber-500/10 border-amber-500/25 text-amber-100"
                                  }`}
                                >
                                  {visibleAnswerGuide}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              id="teacher-answer-guide-locked"
                              className={`flex items-center gap-1.5 text-xs ${
                                isLight ? "text-stone-500" : "text-stone-400"
                              }`}
                            >
                              <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              <span>Answer below to unlock the Teacher&apos;s Answer Guide &amp; class thread.</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 3. SCROLLABLE WHATSAPP-STYLE LIVE DISCUSSION FEED */}
                  <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-x-none touch-pan-y px-3.5 sm:px-4 py-3.5 sm:py-4 space-y-3 custom-scroll-pane min-h-0">
                    {isLoading && cards.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center gap-2.5 py-10 text-xs opacity-75">
                        <Loader2 className="w-5 h-5 text-amber-500 animate-spin" />
                        <span>Syncing Class Discussion Board...</span>
                      </div>
                    ) : !authUserId || !activeClassContext ? (
                      <div
                        className={`p-5 rounded-2xl border text-center space-y-2.5 my-4 ${
                          isLight
                            ? "bg-white border-stone-200 text-stone-700"
                            : "bg-slate-900/70 border-slate-800 text-stone-300"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                          <Users className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold">
                          {isTeacher ? "Create Your Sabbath School Class" : "Join a Sabbath School Class"}
                        </p>
                        <p className="text-xs leading-relaxed opacity-80">
                          {isTeacher
                            ? "Open Disciple Profile to create your classroom and invite students. Published Class Questions and live discussion bubbles will appear right here."
                            : "Open Disciple Profile and enter your teacher's classroom join code to participate in live Class Discussions."}
                        </p>
                      </div>
                    ) : cards.length === 0 ? (
                      <div
                        className={`p-5 rounded-2xl border text-center space-y-2.5 my-4 ${
                          isLight
                            ? "bg-white border-stone-200 text-stone-700"
                            : "bg-slate-900/70 border-slate-800 text-stone-300"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                          <MessageSquare className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold">No Class Questions Posted Yet</p>
                        <p className="text-xs leading-relaxed opacity-80">
                          {isTeacherOwnerOfClass
                            ? "Click Ask above to pin your first Class Question. Your students' responses will appear live in color-coded bubbles below."
                            : "Your teacher hasn't pinned a Class Question yet. New questions will appear here live automatically."}
                        </p>
                      </div>
                    ) : !isFeedUnlocked ? (
                      <div
                        id="class-discussion-locked-gate"
                        className={`p-5 rounded-2xl border text-center space-y-2.5 my-4 ${
                          isLight
                            ? "bg-amber-50/70 border-amber-200 text-amber-950"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-100"
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-amber-500/15 text-amber-500 flex items-center justify-center mx-auto">
                          <Lock className="w-5 h-5" />
                        </div>
                        <p className="text-sm font-bold">Answer First to Unlock This Thread</p>
                        <p className="text-[13.5px] leading-relaxed opacity-90">
                          Classmates&apos; answers and the teacher&apos;s replies stay hidden until you post your own response below. Once you submit, the full class conversation and Answer Guide unlock immediately.
                        </p>
                      </div>
                    ) : visibleCardResponses.length === 0 ? (
                      <div
                        className={`p-5 rounded-2xl border text-center space-y-1.5 my-4 ${
                          isLight
                            ? "bg-white border-stone-200 text-stone-600"
                            : "bg-slate-900/60 border-slate-800 text-stone-400"
                        }`}
                      >
                        <p className="text-sm font-semibold">No responses yet for this Class Question.</p>
                        <p className="text-xs opacity-80">Be the first to start the conversation below!</p>
                      </div>
                    ) : (
                      visibleCardResponses.map((resp) => {
                        const isOwn = resp.user_id === authUserId;
                        const isMsgTeacher = teacherUserIds.has(resp.user_id);
                        const bubbleStyle = isMsgTeacher
                          ? TEACHER_BUBBLE_STYLE
                          : HIGHLIGHT_BUBBLE_STYLES[
                              resolveMemberHighlightKey(resp.user_id, resp.author_name)
                            ];

                        const avatarSrc =
                          resp.author_avatar || (isOwn && user?.profilePic ? user.profilePic : "");
                        const displayName =
                          resp.author_name || (isOwn ? user?.name || "You" : "Classmate");

                        return (
                          <div
                            key={resp.id}
                            className={`flex items-end gap-2 sm:gap-2.5 min-w-0 w-full ${isOwn ? "flex-row-reverse" : "flex-row"}`}
                          >
                            {/* Round User Avatar */}
                            <div
                              style={{
                                backgroundColor: bubbleStyle.avatarBg,
                                color: bubbleStyle.avatarText
                              }}
                              className="w-8 h-8 rounded-full shrink-0 overflow-hidden flex items-center justify-center text-[11px] font-extrabold border border-black/15 shadow-2xs"
                              title={displayName}
                            >
                              {avatarSrc ? (
                                <img
                                  src={avatarSrc}
                                  alt={displayName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <span>{getInitials(displayName)}</span>
                              )}
                            </div>

                            {/* Color-Coded WhatsApp-Style Chat Bubble */}
                            <div
                              style={{
                                backgroundColor: isLight ? bubbleStyle.lightBg : bubbleStyle.darkBg,
                                borderColor: isLight ? bubbleStyle.lightBorder : bubbleStyle.darkBorder
                              }}
                              className={`min-w-0 max-w-[84%] rounded-2xl px-3.5 py-2.5 border shadow-2xs space-y-1 overflow-hidden ${
                                isOwn ? "rounded-br-sm" : "rounded-bl-sm"
                              } ${isMsgTeacher ? "border-l-4 border-l-amber-500" : ""}`}
                            >
                              <div className="flex items-center justify-between gap-2 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    style={{
                                      color: isLight ? bubbleStyle.lightName : bubbleStyle.darkName
                                    }}
                                    className="text-xs font-extrabold truncate"
                                  >
                                    {displayName}
                                  </span>
                                  {isMsgTeacher && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500 text-neutral-950 text-[9px] font-mono font-extrabold uppercase leading-none shrink-0">
                                      <GraduationCap className="w-2.5 h-2.5" />
                                      <span>Teacher</span>
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[10px] font-mono ${
                                      isLight ? "text-stone-600" : "text-stone-400"
                                    }`}
                                  >
                                    {formatRelativeLastActive(resp.submitted_at)}
                                  </span>
                                  {isOwn && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIsEditingOwn(true);
                                        setDraftText(resp.response_text);
                                        setNeedsClarification(Boolean(resp.needs_clarification));
                                      }}
                                      className={`p-0.5 rounded hover:bg-black/10 cursor-pointer ${
                                        isLight ? "text-stone-700" : "text-stone-300"
                                      }`}
                                      title="Edit your response"
                                      aria-label="Edit your response"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <p
                                className={`text-[15px] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                                  isLight ? "text-stone-900" : "text-stone-100"
                                }`}
                              >
                                {resp.response_text}
                              </p>

                              {resp.needs_clarification && (
                                <div className="pt-0.5">
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                      isLight
                                        ? "bg-white/75 text-amber-900 border border-amber-300"
                                        : "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                                    }`}
                                  >
                                    <HelpCircle className="w-3 h-3" />
                                    <span>Needs clarification</span>
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={feedEndRef} />
                  </div>

                  {/* 4. BOTTOM COMPOSER BAR (WhatsApp-Style Input) */}
                  {activeCard && authUserId && activeClassContext && (
                    <form
                      onSubmit={handleSendMessage}
                      style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.85rem)" }}
                      className={`px-4 pt-3 border-t shrink-0 space-y-2 min-w-0 ${
                        isLight
                          ? "bg-white border-[#E5DFD5]"
                          : "bg-[#0F172A] border-[#C9973A]/30"
                      }`}
                    >
                      {isEditingOwn && (
                        <div className="flex items-center justify-between text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                          <span>Editing your posted response</span>
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingOwn(false);
                              setDraftText("");
                              setNeedsClarification(false);
                            }}
                            className="underline cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      <div className="flex items-end gap-2 min-w-0">
                        <textarea
                          rows={2}
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              void handleSendMessage();
                            }
                          }}
                          placeholder={
                            myOwnResponse && !isEditingOwn
                              ? "Update your response to this Class Question..."
                              : isTeacher
                              ? "Reply to your class as Teacher..."
                              : "Write your answer to join the class feed..."
                          }
                          className={`flex-1 min-w-0 px-3.5 py-2 rounded-2xl border text-base sm:text-sm leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-amber-500/60 ${
                            isLight
                              ? "bg-stone-50 border-stone-300 text-stone-900 placeholder:text-stone-400"
                              : "bg-[#0B111E] border-slate-700 text-stone-100 placeholder:text-stone-500"
                          }`}
                        />
                        <button
                          type="submit"
                          disabled={isSubmitting || !draftText.trim()}
                          className="p-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                          title="Send message"
                          aria-label="Send message"
                        >
                          {isSubmitting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Send className="w-4 h-4 stroke-[2.3]" />
                          )}
                        </button>
                      </div>

                      {!isTeacher && (
                        <label
                          className={`flex items-center gap-2 text-[11px] cursor-pointer select-none ${
                            isLight ? "text-stone-600" : "text-stone-400"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={needsClarification}
                            onChange={(e) => setNeedsClarification(e.target.checked)}
                            className="rounded border-stone-400 accent-amber-500 cursor-pointer"
                          />
                          <span>Flag for teacher clarification during Sabbath School</span>
                        </label>
                      )}
                    </form>
                  )}
                </motion.aside>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};

export default ClassDiscussionDrawer;
