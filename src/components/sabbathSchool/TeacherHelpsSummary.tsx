/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Trash2,
  BarChart2,
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Users,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  Database,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  HelpCircle,
  Sparkles,
  Eye,
  EyeOff
} from "lucide-react";
import { useSabbathSchoolStore } from "../../store/useSabbathSchoolStore";
import { CollapsibleContainer } from "./CollapsibleContainer";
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
  subscribeToDiscussionDeck,
  isDiscussionSchemaMissingError,
  formatDiscussionError,
  PHASE3_DISCUSSION_DECK_SQL,
  type DiscussionCardRecord,
  type DiscussionResponseRecord
} from "../../services/discussionDeckService";

export const DiscussionDeckSection: React.FC = () => {
  const navigate = useNavigate();
  const {
    userRole,
    readingFontSize,
    readingTheme,
    setClassroomStatsFromMembers
  } = useSabbathSchoolStore();

  const isLight = readingTheme === "light";

  const getCardQuestionSizeClass = (size: string) => {
    switch (size) {
      case "sm": return "text-xs sm:text-sm";
      case "md": return "text-sm sm:text-base";
      case "lg":
      case "xl": return "text-base sm:text-lg";
      default: return "text-xs sm:text-sm";
    }
  };

  const getCardAnswerSizeClass = (size: string) => {
    switch (size) {
      case "sm": return "text-[11px] sm:text-xs";
      case "md": return "text-xs sm:text-[13px]";
      case "lg":
      case "xl": return "text-sm sm:text-base";
      default: return "text-[11px] sm:text-xs";
    }
  };

  // Stabilize store setter ref so loadTeacherClassroom never loops on render
  const setClassroomStatsRef = useRef(setClassroomStatsFromMembers);
  setClassroomStatsRef.current = setClassroomStatsFromMembers;

  // Supabase class & live discussion deck state
  const [activeClassContext, setActiveClassContext] = useState<UserClassContext | null>(null);
  const [cards, setCards] = useState<DiscussionCardRecord[]>([]);
  const [responses, setResponses] = useState<DiscussionResponseRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [deletingCardId, setDeletingCardId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSchemaMissing, setIsSchemaMissing] = useState<boolean>(false);
  const [showSqlPreview, setShowSqlPreview] = useState<boolean>(false);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);

  // Add card form fields
  const [question, setQuestion] = useState("");
  const [probeQuestion, setProbeQuestion] = useState("");
  const [answerGuide, setAnswerGuide] = useState("");
  const [category, setCategory] = useState("General");
  const [showAddForm, setShowAddForm] = useState(false);
  const [expandedResponseCardIds, setExpandedResponseCardIds] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState("");

  const showNotification = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3000);
  };

  const refreshClassDeck = useCallback(async (classId: string) => {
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
      setCards(fetchedCards);
      setResponses(fetchedResponses);
      setIsSchemaMissing(false);
      setErrorMsg(null);
    } catch (err: any) {
      if (isDiscussionSchemaMissingError(err)) {
        setIsSchemaMissing(true);
      }
      setErrorMsg(formatDiscussionError(err));
    }
  }, []);

  const loadTeacherClassroom = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    setIsSchemaMissing(false);
    try {
      const activeSession = await getActiveSupabaseSession();
      if (!activeSession) {
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
        setErrorMsg(null);
        return;
      }
      const ctx = await fetchUserClassContext();
      setActiveClassContext(ctx);
      if (isValidUuid(ctx?.classRecord?.id)) {
        const studentCount = (ctx!.members || []).filter((m) => m.role === "Student").length;
        setClassroomStatsRef.current(studentCount);
        await refreshClassDeck(ctx!.classRecord.id);
      } else {
        setCards([]);
        setResponses([]);
      }
    } catch (err: any) {
      if (isDiscussionSchemaMissingError(err)) {
        setIsSchemaMissing(true);
      }
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setIsLoading(false);
    }
  }, [refreshClassDeck]);

  useEffect(() => {
    if (userRole !== "Teacher") return;
    void loadTeacherClassroom();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") && session?.access_token && isValidUuid(session.user?.id)) {
        void loadTeacherClassroom();
      } else if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !session)) {
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
        setErrorMsg(null);
      }
    });
    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, [userRole, loadTeacherClassroom]);

  // Realtime subscription: live cards + student responses (guarded by valid classId)
  useEffect(() => {
    if (userRole !== "Teacher") return;
    const classId = activeClassContext?.classRecord?.id;
    if (!isValidUuid(classId) || isSchemaMissing) return;

    return subscribeToDiscussionDeck(classId, {
      onCardsChange: () => {
        void refreshClassDeck(classId);
      },
      onResponsesChange: () => {
        void fetchDiscussionResponses(classId)
          .then((fresh) => setResponses(fresh))
          .catch(() => {});
      }
    });
  }, [userRole, activeClassContext?.classRecord?.id, isSchemaMissing, refreshClassDeck]);

  const responsesByCardId = useMemo(() => {
    const grouped: Record<string, DiscussionResponseRecord[]> = {};
    for (const r of responses) {
      if (!grouped[r.card_id]) grouped[r.card_id] = [];
      grouped[r.card_id].push(r);
    }
    return grouped;
  }, [responses]);

  if (userRole !== "Teacher") return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const classId = activeClassContext?.classRecord?.id;
    if (!classId) {
      setErrorMsg("Create or join a classroom in Disciple Profile first to publish cards to your students.");
      return;
    }
    if (!question.trim() || !answerGuide.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await createDiscussionCard({
        classId,
        question: question.trim(),
        probeQuestion: probeQuestion.trim(),
        answerGuide: answerGuide.trim(),
        category: category.trim() || "General",
        isPublished: true
      });
      setCards((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
      setQuestion("");
      setProbeQuestion("");
      setAnswerGuide("");
      setCategory("General");
      setShowAddForm(false);
      showNotification("Card published live to all enrolled students!");
    } catch (err: any) {
      if (isDiscussionSchemaMissingError(err)) setIsSchemaMissing(true);
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteCard = async (cardId: string) => {
    setDeletingCardId(cardId);
    setErrorMsg(null);
    try {
      await deleteDiscussionCard(cardId);
      setCards((prev) => prev.filter((c) => c.id !== cardId));
      setResponses((prev) => prev.filter((r) => r.card_id !== cardId));
      showNotification("Discussion card removed from classroom.");
    } catch (err: any) {
      setErrorMsg(formatDiscussionError(err));
    } finally {
      setDeletingCardId(null);
    }
  };

  const handleTogglePublished = async (card: DiscussionCardRecord) => {
    try {
      const updated = await updateDiscussionCard(card.id, { is_published: !card.is_published });
      setCards((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      showNotification(
        updated.is_published
          ? "Card published live to students."
          : "Card hidden from students (draft)."
      );
    } catch (err: any) {
      setErrorMsg(formatDiscussionError(err));
    }
  };

  const handleCopySql = () => {
    navigator.clipboard.writeText(PHASE3_DISCUSSION_DECK_SQL).catch(() => {});
    setCopiedSql(true);
    showNotification("Phase 3 Discussion Deck SQL copied to clipboard!");
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const activeClassId = activeClassContext?.classRecord?.id || null;

  return (
    <CollapsibleContainer
      id="discussion-deck-top-section"
      title="Discussion Deck Cards"
      subtitle={
        activeClassContext
          ? `Live Supabase deck for "${activeClassContext.classRecord.name}" • Publish prompts & review student answers in real time`
          : "Primary interactive tool for teachers • Create a class in Disciple Profile to publish live cards"
      }
      badge={
        activeClassContext
          ? `${cards.length} ${cards.length === 1 ? "Card" : "Cards"} • ${responses.length} ${responses.length === 1 ? "Response" : "Responses"}`
          : "Class Setup Needed"
      }
      icon={<Bookmark size={18} />}
      defaultOpen={true}
      className="mb-6 border-amber-500/30"
      headerAction={
        activeClassId && !isSchemaMissing ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void refreshClassDeck(activeClassId)}
              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                isLight
                  ? "bg-white hover:bg-stone-100 border-stone-300 text-stone-700"
                  : "bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-300"
              }`}
              title="Refresh cards & student responses"
            >
              <RefreshCw size={13} />
            </button>
            <button
              type="button"
              id="btn-toggle-add-card"
              onClick={() => setShowAddForm(!showAddForm)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold text-xs transition cursor-pointer"
            >
              <Plus size={14} />
              <span>{showAddForm ? "Cancel" : "Publish Card"}</span>
            </button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-4 text-left">
        {toastMsg && (
          <div
            className={`p-2.5 border text-xs rounded-lg font-mono flex items-center gap-2 ${
              isLight
                ? "bg-emerald-50 border-emerald-300 text-emerald-900 font-bold"
                : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
            }`}
          >
            <CheckCircle2 size={14} />
            <span>{toastMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            className={`p-3 border text-xs rounded-xl space-y-2 ${
              isLight
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : "bg-rose-950/35 border-rose-500/35 text-rose-200"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertCircle size={15} className="text-rose-500 shrink-0 mt-0.5" />
                <span className="leading-relaxed font-medium">{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadTeacherClassroom()}
                className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 border border-rose-400/30 text-xs font-bold cursor-pointer shrink-0"
              >
                Retry
              </button>
            </div>

            {isSchemaMissing && (
              <div className="pt-2 border-t border-rose-400/25 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold flex items-center gap-1.5">
                    <Database size={13} className="text-amber-500" />
                    <span>Run Phase 3 SQL in Supabase Dashboard → SQL Editor</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C9973A] hover:bg-[#B3832F] text-stone-950 font-bold text-[11px] cursor-pointer"
                    >
                      {copiedSql ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedSql ? "Copied SQL" : "Copy Phase 3 SQL"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowSqlPreview((v) => !v)}
                      className="px-2 py-1 rounded-lg border border-rose-400/30 text-[11px] font-semibold cursor-pointer"
                    >
                      {showSqlPreview ? "Hide SQL" : "Preview SQL"}
                    </button>
                  </div>
                </div>
                {showSqlPreview && (
                  <pre className="w-full max-h-48 overflow-auto p-2.5 rounded-lg bg-stone-950 text-stone-100 text-[10px] font-mono leading-relaxed border border-stone-700">
                    {PHASE3_DISCUSSION_DECK_SQL}
                  </pre>
                )}
              </div>
            )}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-neutral-400">
            <Loader2 size={16} className="animate-spin text-amber-500" />
            <span>Syncing live classroom discussion deck from Supabase...</span>
          </div>
        ) : !activeClassContext ? (
          <div
            className={`p-4 rounded-xl border text-xs space-y-2.5 ${
              isLight
                ? "bg-amber-50/70 border-amber-200 text-stone-800"
                : "bg-neutral-950 border-amber-500/25 text-neutral-300"
            }`}
          >
            <p className="leading-relaxed">
              Create your Sabbath School classroom in <strong>Disciple Profile → Sabbath School Role &amp; Enrollment</strong> so cards you publish appear live for your enrolled students.
            </p>
            <button
              type="button"
              onClick={() => navigate("/profile")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C9973A] hover:bg-[#D9A74A] text-stone-950 font-bold text-xs cursor-pointer"
            >
              <Users size={13} />
              <span>Open Disciple Profile Class Setup</span>
            </button>
          </div>
        ) : (
          <>
            {/* Add Card Form (Publishes Live to Supabase) */}
            {showAddForm && (
              <form
                onSubmit={handleSubmit}
                className={`p-4 border rounded-xl space-y-3 animate-fade-in ${
                  isLight
                    ? "bg-stone-50 border-amber-400 text-stone-900"
                    : "bg-neutral-950 border-amber-500/30 text-neutral-100"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h4 className={`text-xs font-mono uppercase font-bold ${isLight ? "text-amber-900" : "text-amber-400"}`}>
                    + Publish Live Discussion Card to {activeClassContext.classRecord.name}
                  </h4>
                  <span className="text-[10px] font-mono text-emerald-500 font-semibold">
                    Answer Guide Hidden Until Student Submits
                  </span>
                </div>

                <div>
                  <label className={`block text-[10px] font-mono uppercase mb-1 ${isLight ? "text-stone-600" : "text-neutral-400"}`}>
                    Discussion Prompt / Main Question *
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="e.g. How does Daniel 2:27-28 contrast human wisdom with God's sovereign revelation?"
                    className={`w-full rounded-lg border px-3 py-2 text-xs transition focus:outline-none focus:border-amber-500 ${
                      isLight
                        ? "bg-white border-stone-300 text-stone-900 placeholder-stone-400"
                        : "bg-neutral-900 border-neutral-800 text-neutral-200 placeholder-neutral-600"
                    }`}
                  />
                </div>

                <div>
                  <label className={`block text-[10px] font-mono uppercase mb-1 ${isLight ? "text-stone-600" : "text-neutral-400"}`}>
                    Follow-Up Probe Question (Optional)
                  </label>
                  <input
                    type="text"
                    value={probeQuestion}
                    onChange={(e) => setProbeQuestion(e.target.value)}
                    placeholder="e.g. What practical difference does linear prophetic history make in your daily walk?"
                    className={`w-full rounded-lg border px-3 py-2 text-xs transition focus:outline-none focus:border-amber-500 ${
                      isLight
                        ? "bg-white border-stone-300 text-stone-900 placeholder-stone-400"
                        : "bg-neutral-900 border-neutral-800 text-neutral-200 placeholder-neutral-600"
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className={`block text-[10px] font-mono uppercase mb-1 ${isLight ? "text-stone-600" : "text-neutral-400"}`}>
                      Biblical Answer Guide (Unlocked After Student Submits) *
                    </label>
                    <textarea
                      rows={2}
                      required
                      value={answerGuide}
                      onChange={(e) => setAnswerGuide(e.target.value)}
                      placeholder="e.g. Only the God of heaven reveals prophetic mysteries; human speculation fails while Scripture interprets Scripture..."
                      className={`w-full rounded-lg border px-3 py-2 text-xs transition focus:outline-none focus:border-amber-500 ${
                        isLight
                          ? "bg-white border-stone-300 text-stone-900 placeholder-stone-400"
                          : "bg-neutral-900 border-neutral-800 text-neutral-200 placeholder-neutral-600"
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[10px] font-mono uppercase mb-1 ${isLight ? "text-stone-600" : "text-neutral-400"}`}>
                      Category Tag
                    </label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="Prophecy, Daniel, Sabbath..."
                      className={`w-full rounded-lg border px-3 py-2 text-xs transition focus:outline-none focus:border-amber-500 ${
                        isLight
                          ? "bg-white border-stone-300 text-stone-900 placeholder-stone-400"
                          : "bg-neutral-900 border-neutral-800 text-neutral-200 placeholder-neutral-600"
                      }`}
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-neutral-950 font-bold text-xs rounded-lg transition cursor-pointer"
                  >
                    {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                    <span>{isSubmitting ? "Publishing..." : "Publish Card Live"}</span>
                  </button>
                </div>
              </form>
            )}

            {/* Published Cards List + Live Student Submissions */}
            {cards.length === 0 ? (
              <div
                className={`p-5 rounded-xl border text-center text-xs space-y-2 ${
                  isLight
                    ? "bg-stone-50 border-stone-200 text-stone-600"
                    : "bg-neutral-950/60 border-neutral-800 text-neutral-400"
                }`}
              >
                <p>
                  No discussion cards published for <strong>{activeClassContext.classRecord.name}</strong> yet.
                </p>
                <p className="text-[11px] opacity-80">
                  Click <strong>Publish Card</strong> above—your card will stream live to every enrolled student in real time.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {cards.map((card, idx) => {
                  const cardResps = responsesByCardId[card.id] || [];
                  const clarificationCount = cardResps.filter((r) => r.needs_clarification).length;
                  const isThreadOpen =
                    expandedResponseCardIds[card.id] !== undefined
                      ? expandedResponseCardIds[card.id]
                      : cardResps.length > 0;

                  return (
                    <div
                      key={card.id}
                      className={`p-4 border rounded-xl space-y-3 transition ${
                        isLight
                          ? "bg-white border-stone-250 hover:border-amber-400 text-stone-900 shadow-xs"
                          : "bg-neutral-950 border-neutral-850 hover:border-amber-500/40 text-neutral-100"
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium ${
                                isLight ? "bg-amber-100 text-amber-900 font-bold" : "bg-amber-500/10 text-amber-400"
                              }`}
                            >
                              Card {idx + 1} • {card.category || "General"}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                card.is_published
                                  ? "bg-emerald-500/15 text-emerald-500"
                                  : "bg-stone-500/20 text-stone-400"
                              }`}
                            >
                              {card.is_published ? "Live to Students" : "Draft (Hidden)"}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleTogglePublished(card)}
                              className="text-neutral-400 hover:text-amber-500 transition cursor-pointer"
                              title={card.is_published ? "Hide from students" : "Publish live to students"}
                            >
                              {card.is_published ? <Eye size={14} /> : <EyeOff size={14} />}
                            </button>
                            <button
                              type="button"
                              disabled={deletingCardId === card.id}
                              onClick={() => void handleDeleteCard(card.id)}
                              className="text-neutral-400 hover:text-red-500 opacity-80 hover:opacity-100 transition cursor-pointer disabled:opacity-40"
                              title="Delete card"
                            >
                              {deletingCardId === card.id ? (
                                <Loader2 size={13} className="animate-spin" />
                              ) : (
                                <Trash2 size={13} />
                              )}
                            </button>
                          </div>
                        </div>

                        <h5 className={`${getCardQuestionSizeClass(readingFontSize)} font-bold mb-1.5 leading-snug ${isLight ? "text-stone-900" : "text-white"}`}>
                          Q: {card.question}
                        </h5>

                        {card.probe_question && (
                          <p className={`text-xs mb-2 ${isLight ? "text-amber-900" : "text-amber-300/90"}`}>
                            <strong>Probe:</strong> {card.probe_question}
                          </p>
                        )}

                        <p
                          className={`${getCardAnswerSizeClass(readingFontSize)} leading-relaxed p-2.5 rounded-lg border ${
                            isLight
                              ? "bg-stone-50 border-stone-200 text-stone-800"
                              : "bg-neutral-900/60 border-neutral-850 text-neutral-300"
                          }`}
                        >
                          <strong className="text-amber-500">Answer Guide:</strong> {card.answer_guide}
                        </p>
                      </div>

                      {/* Live Student Responses Drawer */}
                      <div
                        className={`pt-2.5 border-t space-y-2 ${
                          isLight ? "border-stone-200" : "border-neutral-850/80"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedResponseCardIds((prev) => ({
                              ...prev,
                              [card.id]: !isThreadOpen
                            }))
                          }
                          className="w-full flex items-center justify-between text-xs font-semibold cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-2">
                            <MessageSquare size={13} className="text-amber-500" />
                            <span>
                              Student Submissions ({cardResps.length})
                            </span>
                            {clarificationCount > 0 && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-bold">
                                <HelpCircle size={10} />
                                {clarificationCount} Need Clarification
                              </span>
                            )}
                          </span>
                          {isThreadOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </button>

                        {isThreadOpen && (
                          <div className="space-y-2 pt-1">
                            {cardResps.length === 0 ? (
                              <p className="text-[11px] italic text-neutral-500">
                                Awaiting student reflections—responses will stream in live here.
                              </p>
                            ) : (
                              cardResps.map((resp) => (
                                <div
                                  key={resp.id}
                                  className={`p-2.5 rounded-lg border text-xs space-y-1 ${
                                    isLight
                                      ? "bg-stone-50 border-stone-200 text-stone-800"
                                      : "bg-neutral-900 border-neutral-800 text-neutral-200"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold flex items-center gap-1.5">
                                      <span>{resp.author_name || "Student"}</span>
                                      {resp.needs_clarification && (
                                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[9px] font-mono font-bold">
                                          Needs Clarification
                                        </span>
                                      )}
                                    </span>
                                    <span className="text-[10px] font-mono text-neutral-500">
                                      {formatRelativeLastActive(resp.submitted_at)}
                                    </span>
                                  </div>
                                  <p className="leading-relaxed whitespace-pre-wrap">{resp.response_text}</p>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </CollapsibleContainer>
  );
};

export const ClassroomMetricsSection: React.FC = () => {
  const { classroomStats, userRole, readingTheme, setClassroomStatsFromMembers } = useSabbathSchoolStore();
  const isLight = readingTheme === "light";

  const setMetricsStatsRef = useRef(setClassroomStatsFromMembers);
  setMetricsStatsRef.current = setClassroomStatsFromMembers;

  const [liveStudentCount, setLiveStudentCount] = useState<number | null>(null);
  const [liveResponseCount, setLiveResponseCount] = useState<number>(0);
  const [liveGaps, setLiveGaps] = useState<Array<{ topic: string; gapPercentage: number; count: number }>>([]);

  const refreshLiveMetrics = useCallback(async () => {
    try {
      const activeSession = await getActiveSupabaseSession();
      if (!activeSession) {
        setLiveStudentCount(null);
        setLiveResponseCount(0);
        setLiveGaps([]);
        return;
      }
      const ctx = await fetchUserClassContext();
      if (!isValidUuid(ctx?.classRecord?.id)) {
        setLiveStudentCount(null);
        setLiveResponseCount(0);
        setLiveGaps([]);
        return;
      }
      const students = (ctx.members || []).filter((m) => m.role === "Student").length;
      setLiveStudentCount(students);
      setMetricsStatsRef.current(students);

      const [cards, responses] = await Promise.all([
        fetchDiscussionCards(ctx.classRecord.id),
        fetchDiscussionResponses(ctx.classRecord.id)
      ]);
      setLiveResponseCount(responses.length);

      // Compute real struggling topics from student "Needs Clarification" flags
      const cardMap = new Map(cards.map((c) => [c.id, c]));
      const gapBuckets = new Map<string, { flagged: number; total: number }>();
      for (const r of responses) {
        const card = cardMap.get(r.card_id);
        const topic = card ? `${card.category || "General"}: ${card.question.slice(0, 68)}` : "Class Discussion";
        const cur = gapBuckets.get(topic) || { flagged: 0, total: 0 };
        cur.total += 1;
        if (r.needs_clarification) cur.flagged += 1;
        gapBuckets.set(topic, cur);
      }

      const computedGaps: Array<{ topic: string; gapPercentage: number; count: number }> = [];
      gapBuckets.forEach((stats, topic) => {
        if (stats.flagged > 0) {
          computedGaps.push({
            topic,
            gapPercentage: Math.min(100, Math.round((stats.flagged / Math.max(1, stats.total)) * 100)),
            count: stats.flagged
          });
        }
      });
      computedGaps.sort((a, b) => b.gapPercentage - a.gapPercentage || b.count - a.count);
      setLiveGaps(computedGaps);
    } catch {
      // Non-fatal if Phase 3 tables not yet migrated
    }
  }, []);

  useEffect(() => {
    if (userRole !== "Teacher") return;
    void refreshLiveMetrics();
  }, [userRole, refreshLiveMetrics]);

  if (userRole !== "Teacher") return null;

  const displayedStudents = liveStudentCount !== null ? liveStudentCount : classroomStats.totalStudents;
  const displayedDiscussions = Math.max(liveResponseCount, classroomStats.activeDiscussions);
  const displayedGaps = liveGaps.length > 0 ? liveGaps : classroomStats.gapsList;

  return (
    <CollapsibleContainer
      id="classroom-metrics-section"
      title="Classroom Metrics & Intelligence"
      subtitle="Dynamic real-time analytics synced with student daily activity & discussion submissions"
      badge={displayedStudents > 0 || classroomStats.complianceRate > 0 ? `${classroomStats.complianceRate}% Recall` : "Awaiting Activity"}
      icon={<BarChart2 size={18} />}
      defaultOpen={false}
      className="mb-6"
    >
      <div className="space-y-6 text-left">
        {/* Core numbers */}
        <div className="grid grid-cols-3 gap-3">
          <div className={`p-3.5 rounded-xl border text-center ${
            isLight ? "bg-white border-stone-250 text-stone-900 shadow-xs" : "bg-neutral-950 border-neutral-850 text-white"
          }`}>
            <span className={`block text-2xl font-bold ${isLight ? "text-stone-900" : "text-white"}`}>{displayedStudents}</span>
            <span className={`text-[9px] font-mono uppercase ${isLight ? "text-stone-500" : "text-neutral-400"}`}>Enrolled Students</span>
          </div>
          <div className={`p-3.5 rounded-xl border text-center ${
            isLight ? "bg-white border-stone-250 text-stone-900 shadow-xs" : "bg-neutral-950 border-neutral-850 text-white"
          }`}>
            <span className="block text-emerald-600 dark:text-emerald-400 text-2xl font-bold">{classroomStats.complianceRate}%</span>
            <span className={`text-[9px] font-mono uppercase ${isLight ? "text-stone-500" : "text-neutral-400"}`}>Student Activity</span>
          </div>
          <div className={`p-3.5 rounded-xl border text-center ${
            isLight ? "bg-white border-stone-250 text-stone-900 shadow-xs" : "bg-neutral-950 border-neutral-850 text-white"
          }`}>
            <span className="block text-amber-600 dark:text-amber-400 text-2xl font-bold">{displayedDiscussions}</span>
            <span className={`text-[9px] font-mono uppercase ${isLight ? "text-stone-500" : "text-neutral-400"}`}>Responses</span>
          </div>
        </div>

        {/* Topic gaps and struggles */}
        <div>
          <h4 className={`text-xs font-mono uppercase tracking-widest mb-3 flex items-center gap-1.5 ${
            isLight ? "text-stone-700 font-bold" : "text-neutral-400"
          }`}>
            <AlertCircle size={13} className="text-red-500" />
            <span>Struggling Topics (Top Classroom Gaps)</span>
          </h4>

          <div className="space-y-3">
            {displayedGaps && displayedGaps.length > 0 ? (
              displayedGaps.map((gap, i) => (
                <div key={i} className={`p-3.5 rounded-xl border ${
                  isLight ? "bg-white border-stone-250 text-stone-900 shadow-xs" : "bg-neutral-950 border-neutral-850"
                }`}>
                  <div className="flex justify-between items-start mb-1.5">
                    <span className={`text-xs font-medium leading-tight ${isLight ? "text-stone-900 font-bold" : "text-neutral-200"}`}>
                      {gap.topic}
                    </span>
                    <span className="text-[10px] font-bold text-red-500 font-mono">
                      {gap.gapPercentage}% Flagged
                    </span>
                  </div>
                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isLight ? "bg-stone-200" : "bg-neutral-900"}`}>
                    <div
                      className="bg-red-500 h-full rounded-full transition-all duration-500"
                      style={{ width: `${gap.gapPercentage}%` }}
                    ></div>
                  </div>
                  <span className={`block text-[10px] font-mono mt-1.5 ${isLight ? "text-stone-500" : "text-neutral-450"}`}>
                    Flagged by {gap.count} {gap.count === 1 ? "student" : "students"} for class clarification
                  </span>
                </div>
              ))
            ) : (
              <div className={`p-4 rounded-xl border text-center ${
                isLight ? "bg-stone-50 border-stone-200 text-stone-600" : "bg-neutral-900/60 border-neutral-800 text-neutral-400"
              }`}>
                <p className="text-xs font-sans leading-relaxed">
                  No classroom gaps or struggling topics detected yet. Insights populate automatically as enrolled students submit reflections or flag discussion cards for clarification.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </CollapsibleContainer>
  );
};

export const TeacherHelpsSummary: React.FC = () => {
  return (
    <div id="teacher-helps-summary" className="space-y-6">
      <DiscussionDeckSection />
      <ClassroomMetricsSection />
    </div>
  );
};
