/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Bookmark,
  CheckCircle2,
  Lock,
  Send,
  Users,
  BookOpen,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Edit3,
  Loader2,
  AlertCircle,
  RefreshCw,
  Sparkles
} from "lucide-react";
import { CollapsibleContainer } from "./CollapsibleContainer";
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
  submitDiscussionResponse,
  subscribeToDiscussionDeck,
  isDiscussionSchemaMissingError,
  formatDiscussionError,
  type DiscussionCardRecord,
  type DiscussionResponseRecord
} from "../../services/discussionDeckService";

export const StudentDiscussionDeckSection: React.FC = () => {
  const { userRole, readingFontSize, readingTheme } = useSabbathSchoolStore();
  const { user } = useApp();
  const isLight = readingTheme === "light";

  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [activeClassContext, setActiveClassContext] = useState<UserClassContext | null>(null);
  const [cards, setCards] = useState<DiscussionCardRecord[]>([]);
  const [responses, setResponses] = useState<DiscussionResponseRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSchemaMissing, setIsSchemaMissing] = useState<boolean>(false);

  // Per-card local interaction state
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [clarificationFlags, setClarificationFlags] = useState<Record<string, boolean>>({});
  const [submittingCardId, setSubmittingCardId] = useState<string | null>(null);
  const [editingCardIds, setEditingCardIds] = useState<Record<string, boolean>>({});
  const [revealedGuideIds, setRevealedGuideIds] = useState<Record<string, boolean>>({});
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState<string>("");

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3000);
  };

  const getCardQuestionSizeClass = (size: string) => {
    switch (size) {
      case "sm": return "text-sm";
      case "md": return "text-base";
      case "lg":
      case "xl": return "text-lg sm:text-xl";
      default: return "text-sm";
    }
  };

  const getCardBodySizeClass = (size: string) => {
    switch (size) {
      case "sm": return "text-xs";
      case "md": return "text-sm";
      case "lg":
      case "xl": return "text-base";
      default: return "text-xs";
    }
  };

  const refreshDeckData = useCallback(async (classId: string) => {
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
      // Only show published cards in Student Mode
      setCards(fetchedCards.filter((c) => c.is_published !== false));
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
  }, []);

  const loadStudentClassDeck = useCallback(async () => {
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
        setErrorMsg(null);
        return;
      }
      setAuthUserId(authUser.id);
      const ctx = await fetchUserClassContext();
      setActiveClassContext(ctx);
      if (isValidUuid(ctx?.classRecord?.id)) {
        await refreshDeckData(ctx!.classRecord.id);
      } else {
        setCards([]);
        setResponses([]);
      }
    } catch (err: any) {
      if (isDiscussionSchemaMissingError(err)) {
        setIsSchemaMissing(true);
      } else {
        setErrorMsg(formatDiscussionError(err));
      }
    } finally {
      setIsLoading(false);
    }
  }, [refreshDeckData]);

  // Initial load + stay synced across auth state transitions
  useEffect(() => {
    if (userRole !== "Student") return;
    void loadStudentClassDeck();

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") && session?.access_token && isValidUuid(session.user?.id)) {
        void loadStudentClassDeck();
      } else if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !session)) {
        setAuthUserId(null);
        setActiveClassContext(null);
        setCards([]);
        setResponses([]);
      }
    });

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, [userRole, loadStudentClassDeck]);

  // Live Supabase Realtime subscription for both discussion_cards and discussion_responses
  useEffect(() => {
    if (userRole !== "Student") return;
    const classId = activeClassContext?.classRecord?.id;
    if (!authUserId || !isValidUuid(classId) || isSchemaMissing) return;

    return subscribeToDiscussionDeck(classId, {
      onCardsChange: () => {
        void refreshDeckData(classId);
      },
      onResponsesChange: () => {
        void fetchDiscussionResponses(classId)
          .then((fresh) => setResponses(fresh))
          .catch(() => {});
      }
    });
  }, [userRole, activeClassContext?.classRecord?.id, isSchemaMissing, refreshDeckData]);

  // Group responses by card_id
  const responsesByCardId = useMemo(() => {
    const grouped: Record<string, DiscussionResponseRecord[]> = {};
    for (const r of responses) {
      if (!grouped[r.card_id]) grouped[r.card_id] = [];
      grouped[r.card_id].push(r);
    }
    return grouped;
  }, [responses]);

  const answeredCount = useMemo(() => {
    if (!authUserId) return 0;
    return cards.filter((c) =>
      (responsesByCardId[c.id] || []).some((r) => r.user_id === authUserId)
    ).length;
  }, [cards, responsesByCardId, authUserId]);

  const handleSubmitReflection = async (card: DiscussionCardRecord) => {
    const classId = activeClassContext?.classRecord?.id;
    if (!classId) return;

    const text = String(draftAnswers[card.id] || "").trim();
    if (!text) {
      setCardErrors((prev) => ({
        ...prev,
        [card.id]: "Please write your answer or reflection before submitting."
      }));
      return;
    }

    setSubmittingCardId(card.id);
    setCardErrors((prev) => ({ ...prev, [card.id]: "" }));
    try {
      const displayName =
        String(user?.name || "").trim() ||
        activeClassContext?.membership?.display_name?.replace(/\s*\(You\)\s*$/i, "") ||
        "Student";

      await submitDiscussionResponse({
        cardId: card.id,
        classId,
        responseText: text,
        authorName: displayName,
        needsClarification: Boolean(clarificationFlags[card.id])
      });

      // Immediately re-fetch responses now that Postgres RLS has unlocked classmates' responses for this card
      const unlockedResponses = await fetchDiscussionResponses(classId);
      setResponses(unlockedResponses);

      setEditingCardIds((prev) => ({ ...prev, [card.id]: false }));
      setRevealedGuideIds((prev) => ({ ...prev, [card.id]: true }));
      showToast("Reflection submitted! Biblical Answer Guide & Class Thread unlocked.");
    } catch (err: any) {
      setCardErrors((prev) => ({
        ...prev,
        [card.id]: formatDiscussionError(err)
      }));
    } finally {
      setSubmittingCardId(null);
    }
  };

  // Strictly render in Student Mode ONLY when enrolled in a class AND published cards exist
  // (Component stays mounted & subscribed to Realtime in the background while cards.length === 0
  //  so newly published teacher cards appear live immediately without refreshing.)
  if (userRole !== "Student") return null;
  if (isLoading || isSchemaMissing) return null;
  if (!activeClassContext?.classRecord?.id) return null;
  if (cards.length === 0 && !errorMsg) return null;

  return (
    <CollapsibleContainer
      id="student-discussion-deck-section"
      title={`Class Discussion Deck — ${activeClassContext.classRecord.name}`}
      subtitle="Submit your biblical reflection to unlock the Teacher's Answer Guide and live classmate thread"
      badge={`${answeredCount}/${cards.length} Answered • Live`}
      icon={<Bookmark size={18} />}
      defaultOpen={true}
      className="mb-6 border-[#D4A346]/50"
      headerAction={
        <button
          type="button"
          onClick={() => void refreshDeckData(activeClassContext.classRecord.id)}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
            isLight
              ? "bg-white hover:bg-stone-100 border-stone-300 text-stone-700"
              : "bg-neutral-900 hover:bg-neutral-800 border-neutral-700 text-neutral-300 hover:text-amber-300"
          }`}
          title="Refresh class discussion cards"
        >
          <RefreshCw size={12} />
          <span>Sync</span>
        </button>
      }
    >
      <div className="space-y-4 text-left">
        {toastMsg && (
          <div
            className={`p-2.5 border text-xs rounded-xl font-medium flex items-center gap-2 ${
              isLight
                ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                : "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
            }`}
          >
            <CheckCircle2 size={14} className="shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            className={`p-3 border text-xs rounded-xl flex items-center justify-between gap-2 ${
              isLight
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : "bg-rose-950/40 border-rose-500/30 text-rose-200"
            }`}
          >
            <span className="flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0 text-rose-500" />
              <span>{errorMsg}</span>
            </span>
            <button
              type="button"
              onClick={() => void refreshDeckData(activeClassContext.classRecord.id)}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="space-y-4">
          {cards.map((card, idx) => {
            const cardResponses = responsesByCardId[card.id] || [];
            const myResponse = authUserId
              ? cardResponses.find((r) => r.user_id === authUserId) || null
              : null;
            const hasSubmitted = Boolean(myResponse);
            const isEditing = Boolean(editingCardIds[card.id]);
            const isSubmitting = submittingCardId === card.id;
            const isGuideOpen = Boolean(revealedGuideIds[card.id]);
            const cardErr = cardErrors[card.id];

            const currentDraft =
              draftAnswers[card.id] !== undefined
                ? draftAnswers[card.id]
                : myResponse?.response_text || "";

            return (
              <div
                key={card.id}
                id={`student-discussion-card-${card.id}`}
                className={`p-4 sm:p-5 rounded-2xl border transition-all space-y-3.5 ${
                  hasSubmitted
                    ? isLight
                      ? "bg-white border-emerald-300/80 shadow-xs"
                      : "bg-[#111824] border-emerald-500/35 shadow-sm"
                    : isLight
                    ? "bg-white border-[#D4A346]/60 shadow-xs"
                    : "bg-[#111824] border-[#D4A346]/45 shadow-sm"
                }`}
              >
                {/* Header row: Card index + Category + Status */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold border ${
                        isLight
                          ? "bg-amber-100/90 text-amber-950 border-amber-300"
                          : "bg-[#D4A346]/15 text-[#F5CF78] border-[#D4A346]/40"
                      }`}
                    >
                      Card {idx + 1} • {card.category || "General"}
                    </span>
                    <span
                      className={`text-[10px] font-mono ${
                        isLight ? "text-stone-500" : "text-neutral-400"
                      }`}
                    >
                      {formatRelativeLastActive(card.created_at)}
                    </span>
                  </div>

                  {hasSubmitted ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        isLight
                          ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                          : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      }`}
                    >
                      <CheckCircle2 size={12} />
                      <span>Submitted • Thread Unlocked</span>
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        isLight
                          ? "bg-stone-100 text-stone-600 border-stone-300"
                          : "bg-white/5 text-neutral-300 border-white/15"
                      }`}
                    >
                      <Lock size={11} className="text-[#D4A346]" />
                      <span>Answer to Unlock Guide & Thread</span>
                    </span>
                  )}
                </div>

                {/* Teacher's Discussion Prompt & Optional Follow-up Probe */}
                <div className="space-y-2">
                  <h4
                    className={`${getCardQuestionSizeClass(readingFontSize)} font-sans font-bold leading-snug ${
                      isLight ? "text-stone-900" : "text-white"
                    }`}
                  >
                    {card.question}
                  </h4>

                  {card.probe_question && card.probe_question.trim().length > 0 && (
                    <div
                      className={`p-3 rounded-xl border ${getCardBodySizeClass(readingFontSize)} leading-relaxed flex items-start gap-2 ${
                        isLight
                          ? "bg-amber-50/70 border-amber-200 text-amber-950"
                          : "bg-amber-500/10 border-amber-500/25 text-amber-200"
                      }`}
                    >
                      <Sparkles size={14} className="text-[#D4A346] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold mr-1">Probe Question:</span>
                        <span>{card.probe_question}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* BEFORE SUBMISSION (OR EDITING): Student Reflection Input Box */}
                {(!hasSubmitted || isEditing) && (
                  <div className="space-y-2.5 pt-1">
                    <textarea
                      rows={3}
                      value={currentDraft}
                      onChange={(e) => {
                        setDraftAnswers((prev) => ({ ...prev, [card.id]: e.target.value }));
                        if (cardErrors[card.id]) {
                          setCardErrors((prev) => ({ ...prev, [card.id]: "" }));
                        }
                      }}
                      disabled={isSubmitting}
                      placeholder="Write your own biblical reflection or answer first to unlock the Teacher's Answer Guide and classmates' responses..."
                      className={`w-full rounded-xl border px-3.5 py-2.5 ${getCardBodySizeClass(readingFontSize)} leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#D4A346]/60 resize-y ${
                        isLight
                          ? "bg-[#FAF7F2] border-stone-300 text-stone-900 placeholder-stone-400"
                          : "bg-[#0B1018] border-neutral-700 text-neutral-100 placeholder-neutral-500"
                      }`}
                    />

                    {cardErr && (
                      <p className="text-xs text-rose-500 font-medium flex items-center gap-1.5">
                        <AlertCircle size={13} />
                        <span>{cardErr}</span>
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label
                        className={`inline-flex items-center gap-2 text-xs cursor-pointer select-none ${
                          isLight ? "text-stone-600" : "text-neutral-300"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={
                            clarificationFlags[card.id] !== undefined
                              ? clarificationFlags[card.id]
                              : Boolean(myResponse?.needs_clarification)
                          }
                          onChange={(e) =>
                            setClarificationFlags((prev) => ({
                              ...prev,
                              [card.id]: e.target.checked
                            }))
                          }
                          className="rounded border-stone-400 text-[#C9973A] focus:ring-[#C9973A]"
                        />
                        <HelpCircle size={13} className="text-amber-500 shrink-0" />
                        <span>I&apos;d like the teacher to clarify this topic in class</span>
                      </label>

                      <div className="flex items-center gap-2">
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingCardIds((prev) => ({ ...prev, [card.id]: false }))
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                              isLight
                                ? "bg-stone-100 border-stone-300 text-stone-700"
                                : "bg-neutral-800 border-neutral-700 text-neutral-300"
                            }`}
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSubmitReflection(card)}
                          disabled={isSubmitting || !currentDraft.trim()}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C9973A] hover:bg-[#D9A74A] disabled:opacity-55 text-stone-950 font-bold text-xs transition cursor-pointer shadow-xs"
                        >
                          {isSubmitting ? (
                            <Loader2 size={13} className="animate-spin" />
                          ) : (
                            <Send size={13} />
                          )}
                          <span>{isEditing ? "Update Reflection" : "Submit Reflection"}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* AFTER SUBMISSION: Own Answer + Teacher Answer Guide Reveal + Live Shared Class Thread */}
                {hasSubmitted && !isEditing && myResponse && (
                  <div className="space-y-3 pt-1">
                    {/* Student's Own Submitted Reflection */}
                    <div
                      className={`p-3.5 rounded-xl border space-y-1.5 ${
                        isLight
                          ? "bg-emerald-50/60 border-emerald-200 text-stone-800"
                          : "bg-emerald-950/25 border-emerald-500/30 text-neutral-100"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                            isLight ? "text-emerald-800" : "text-emerald-300"
                          }`}
                        >
                          <CheckCircle2 size={12} />
                          <span>Your Submitted Reflection</span>
                          {myResponse.needs_clarification && (
                            <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[10px] normal-case">
                              Flagged for Class Q&amp;A
                            </span>
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDraftAnswers((prev) => ({
                              ...prev,
                              [card.id]: myResponse.response_text
                            }));
                            setClarificationFlags((prev) => ({
                              ...prev,
                              [card.id]: myResponse.needs_clarification
                            }));
                            setEditingCardIds((prev) => ({ ...prev, [card.id]: true }));
                          }}
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer ${
                            isLight
                              ? "text-stone-600 hover:text-stone-900"
                              : "text-neutral-400 hover:text-white"
                          }`}
                        >
                          <Edit3 size={11} />
                          <span>Edit</span>
                        </button>
                      </div>
                      <p className={`${getCardBodySizeClass(readingFontSize)} leading-relaxed whitespace-pre-wrap`}>
                        {myResponse.response_text}
                      </p>
                    </div>

                    {/* Guided Reveal: Teacher's Biblical Answer Guide */}
                    {card.answer_guide && card.answer_guide.trim().length > 0 && (
                      <div
                        className={`rounded-xl border overflow-hidden ${
                          isLight
                            ? "bg-amber-50/70 border-[#D4A346]/60"
                            : "bg-[#192132] border-[#D4A346]/45"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedGuideIds((prev) => ({
                              ...prev,
                              [card.id]: !prev[card.id]
                            }))
                          }
                          className={`w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold cursor-pointer ${
                            isLight ? "text-amber-950" : "text-[#F5CF78]"
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <BookOpen size={13} className="text-[#C9973A]" />
                            <span>Teacher&apos;s Biblical Answer Guide</span>
                          </span>
                          {isGuideOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </button>
                        {isGuideOpen && (
                          <div
                            className={`px-3.5 pb-3.5 pt-1 border-t ${getCardBodySizeClass(readingFontSize)} leading-relaxed ${
                              isLight
                                ? "border-amber-200/80 text-stone-800"
                                : "border-[#D4A346]/25 text-neutral-200"
                            }`}
                          >
                            {card.answer_guide}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Collaborative Shared Class Thread (Synced Live via Supabase Realtime) */}
                    <div
                      className={`p-3.5 rounded-xl border space-y-2.5 ${
                        isLight
                          ? "bg-[#FAF7F2] border-stone-200"
                          : "bg-[#0B1018] border-neutral-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                            isLight ? "text-stone-700" : "text-amber-300"
                          }`}
                        >
                          <Users size={13} className="text-[#C9973A]" />
                          <span>
                            Class Discussion Thread ({cardResponses.length}{" "}
                            {cardResponses.length === 1 ? "Response" : "Responses"})
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-emerald-500 font-semibold">
                          Live Thread
                        </span>
                      </div>

                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {cardResponses.map((resp) => {
                          const isMine = resp.user_id === authUserId;
                          return (
                            <div
                              key={resp.id}
                              className={`p-2.5 rounded-xl border space-y-1 ${
                                isMine
                                  ? isLight
                                    ? "bg-amber-50/70 border-amber-300/70"
                                    : "bg-[#172033] border-[#D4A346]/40"
                                  : isLight
                                  ? "bg-white border-stone-200"
                                  : "bg-[#131A26] border-neutral-800"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`text-xs font-bold ${
                                    isLight ? "text-stone-900" : "text-white"
                                  }`}
                                >
                                  {resp.author_name || "Classmate"}
                                  {isMine ? " (You)" : ""}
                                </span>
                                <span
                                  className={`text-[10px] font-mono ${
                                    isLight ? "text-stone-500" : "text-neutral-400"
                                  }`}
                                >
                                  {formatRelativeLastActive(resp.submitted_at)}
                                </span>
                              </div>
                              <p
                                className={`${getCardBodySizeClass(readingFontSize)} leading-relaxed whitespace-pre-wrap ${
                                  isLight ? "text-stone-700" : "text-neutral-300"
                                }`}
                              >
                                {resp.response_text}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </CollapsibleContainer>
  );
};
