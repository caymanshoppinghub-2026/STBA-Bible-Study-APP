/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { supabase } from "../lib/supabase";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";
import { getAuthenticatedSupabaseUser, hasActiveClassAndSession, isValidUuid } from "./classService";
import PHASE3_DISCUSSION_DECK_SQL from "../../supabase/migrations/20261230131500_phase3_discussion_deck.sql?raw";

export { PHASE3_DISCUSSION_DECK_SQL };

export interface DiscussionCardRecord {
  id: string;
  class_id: string;
  created_by: string;
  question: string;
  probe_question: string;
  answer_guide: string;
  category: string;
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiscussionResponseRecord {
  id: string;
  card_id: string;
  class_id: string;
  user_id: string;
  author_name: string;
  author_avatar?: string;
  response_text: string;
  needs_clarification: boolean;
  submitted_at: string;
  updated_at: string;
}

export function isDiscussionSchemaMissingError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const message = String(error.message || error.details || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("could not find the table") ||
    (message.includes("relation") && message.includes("does not exist"))
  );
}

export function formatDiscussionError(error: any): string {
  if (!error) return "An unexpected discussion deck error occurred.";
  if (isDiscussionSchemaMissingError(error)) {
    return "Discussion Deck tables (discussion_cards & discussion_responses) are not initialized in Supabase yet. Run the Phase 3 migration SQL in Supabase SQL Editor and click Retry.";
  }
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").trim();
  if (code === "42501") {
    return msg || "Permission denied by Row Level Security. Confirm you are signed in and enrolled in this classroom.";
  }
  if (code === "23514") {
    return "Please enter a valid discussion question or reflection before submitting.";
  }
  return msg || "Unable to sync Discussion Deck with Supabase.";
}

export async function fetchClassMemberProfiles(
  userIds: string[]
): Promise<{ names: Record<string, string>; avatars: Record<string, string> }> {
  const uniqueIds = Array.from(new Set(userIds.map((id) => String(id || "").trim()).filter(Boolean)));
  if (uniqueIds.length === 0) return { names: {}, avatars: {} };
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) return { names: {}, avatars: {} };
    const res = await apiFetch("/api/sabbath/class-member-names", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ userIds: uniqueIds })
    });
    if (res.ok) {
      const json = await safeParseResponseJson<{
        ok?: boolean;
        names?: Record<string, string>;
        avatars?: Record<string, string>;
      }>(res);
      return {
        names: json?.names && typeof json.names === "object" ? json.names : {},
        avatars: json?.avatars && typeof json.avatars === "object" ? json.avatars : {}
      };
    }
  } catch {
    // Non-fatal fallback
  }
  return { names: {}, avatars: {} };
}

async function resolveResponseAuthorNames(
  responses: DiscussionResponseRecord[],
  currentUserId?: string | null
): Promise<DiscussionResponseRecord[]> {
  const allUserIds = Array.from(new Set(responses.map((r) => r.user_id).filter(Boolean)));
  if (allUserIds.length === 0) return responses;

  const { names: resolvedMap, avatars: avatarMap } = await fetchClassMemberProfiles(allUserIds);

  return responses.map((r, idx) => {
    const existing = String(r.author_name || "").trim();
    const lookedUp = resolvedMap[r.user_id];
    const resolvedName =
      existing || (r.user_id === currentUserId ? "You" : (lookedUp || `Classmate #${idx + 1}`));
    const resolvedAvatar = r.author_avatar || avatarMap[r.user_id] || "";
    return {
      ...r,
      author_name: resolvedName,
      author_avatar: resolvedAvatar || undefined
    };
  });
}

/**
 * Fetches discussion cards for a class_id (RLS automatically limits students to published cards
 * in their enrolled class and lets teachers see all cards for their class).
 */
export async function fetchDiscussionCards(classId?: string | null): Promise<DiscussionCardRecord[]> {
  const activeGuard = await hasActiveClassAndSession(classId);
  if (!activeGuard) {
    return [];
  }
  const { data, error } = await supabase
    .from("discussion_cards")
    .select("id, class_id, created_by, question, probe_question, answer_guide, category, is_published, created_at, updated_at")
    .eq("class_id", activeGuard.classId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data || []) as DiscussionCardRecord[];
}

/**
 * Teacher action: Publishes a new discussion card to Supabase for all enrolled students in classId.
 */
export async function createDiscussionCard(params: {
  classId: string;
  question: string;
  probeQuestion?: string;
  answerGuide: string;
  category?: string;
  isPublished?: boolean;
}): Promise<DiscussionCardRecord> {
  const activeGuard = await hasActiveClassAndSession(params.classId);
  if (!activeGuard) {
    throw new Error("An active classroom and signed-in session are required to publish discussion cards.");
  }
  const authUser = activeGuard.user;

  const question = String(params.question || "").trim();
  const answerGuide = String(params.answerGuide || "").trim();
  if (question.length < 3) {
    throw new Error("Please enter a discussion prompt or question (at least 3 characters).");
  }

  const { data, error } = await supabase
    .from("discussion_cards")
    .insert({
      class_id: params.classId,
      created_by: authUser.id,
      question,
      probe_question: String(params.probeQuestion || "").trim(),
      answer_guide: answerGuide,
      category: String(params.category || "General").trim() || "General",
      is_published: params.isPublished !== false
    })
    .select("id, class_id, created_by, question, probe_question, answer_guide, category, is_published, created_at, updated_at")
    .single();

  if (error) throw error;
  return data as DiscussionCardRecord;
}

/**
 * Teacher action: Updates or toggles published visibility of an existing discussion card.
 */
export async function updateDiscussionCard(
  cardId: string,
  patch: Partial<{
    question: string;
    probe_question: string;
    answer_guide: string;
    category: string;
    is_published: boolean;
  }>
): Promise<DiscussionCardRecord> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser || !isValidUuid(cardId)) {
    throw new Error("An active session and valid card ID are required to update a discussion card.");
  }
  const { data, error } = await supabase
    .from("discussion_cards")
    .update(patch)
    .eq("id", cardId)
    .select("id, class_id, created_by, question, probe_question, answer_guide, category, is_published, created_at, updated_at")
    .single();

  if (error) throw error;
  return data as DiscussionCardRecord;
}

/**
 * Teacher action: Deletes a discussion card (cascades responses & syncs live via Realtime).
 */
export async function deleteDiscussionCard(cardId: string): Promise<void> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser || !isValidUuid(cardId)) {
    return;
  }
  const { error } = await supabase
    .from("discussion_cards")
    .delete()
    .eq("id", cardId);

  if (error) throw error;
}

/**
 * Fetches all discussion responses visible under RLS for classId:
 * - Teachers see all responses for their class
 * - Students see their own responses + classmates' responses ONLY for cards they have submitted
 */
export async function fetchDiscussionResponses(classId?: string | null): Promise<DiscussionResponseRecord[]> {
  const activeGuard = await hasActiveClassAndSession(classId);
  if (!activeGuard) {
    return [];
  }
  const { data, error } = await supabase
    .from("discussion_responses")
    .select("id, card_id, class_id, user_id, author_name, response_text, needs_clarification, submitted_at, updated_at")
    .eq("class_id", activeGuard.classId)
    .order("submitted_at", { ascending: true });

  if (error) throw error;
  const rows = (data || []) as DiscussionResponseRecord[];
  return resolveResponseAuthorNames(rows, activeGuard.user.id);
}

/**
 * Student (or Teacher) action: Submits or updates their reflection on a discussion card.
 * Submitting unlocks Postgres RLS visibility for classmates' responses on that card.
 */
export async function submitDiscussionResponse(params: {
  cardId: string;
  classId: string;
  responseText: string;
  authorName: string;
  needsClarification?: boolean;
}): Promise<DiscussionResponseRecord> {
  const activeGuard = await hasActiveClassAndSession(params.classId);
  if (!activeGuard || !isValidUuid(params.cardId)) {
    throw new Error("An active classroom enrollment and signed-in session are required to submit your reflection.");
  }
  const authUser = activeGuard.user;

  const trimmed = String(params.responseText || "").trim();
  if (!trimmed) {
    throw new Error("Please write your reflection before submitting.");
  }

  const displayName =
    String(params.authorName || "").trim() ||
    String(authUser.user_metadata?.name || authUser.user_metadata?.full_name || authUser.email?.split("@")[0] || "Student");

  const { data, error } = await supabase
    .from("discussion_responses")
    .upsert(
      {
        card_id: params.cardId,
        class_id: params.classId,
        user_id: authUser.id,
        author_name: displayName,
        response_text: trimmed,
        needs_clarification: Boolean(params.needsClarification),
        submitted_at: new Date().toISOString()
      },
      { onConflict: "card_id,user_id" }
    )
    .select("id, card_id, class_id, user_id, author_name, response_text, needs_clarification, submitted_at, updated_at")
    .single();

  if (error) throw error;
  return data as DiscussionResponseRecord;
}

/**
 * Subscribes to live Realtime INSERT / UPDATE / DELETE changes on both
 * public.discussion_cards and public.discussion_responses for classId.
 */
let discussionDeckChannelSeq = 0;

export function subscribeToDiscussionDeck(
  classId: string | null | undefined,
  callbacks: {
    onCardsChange: () => void;
    onResponsesChange: () => void;
  }
): () => void {
  if (!isValidUuid(classId)) {
    return () => {};
  }
  const safeClassId = String(classId).trim();
  const channelName = `stba-discussion-deck-${safeClassId}-${++discussionDeckChannelSeq}`;
  const channel = supabase
    .channel(channelName)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "discussion_cards",
        filter: `class_id=eq.${safeClassId}`
      },
      () => {
        callbacks.onCardsChange();
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "discussion_responses",
        filter: `class_id=eq.${safeClassId}`
      },
      () => {
        callbacks.onResponsesChange();
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
