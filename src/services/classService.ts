/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { Session, User } from "@supabase/supabase-js";
import { supabase, refreshOversizedSessionOnce } from "../lib/supabase";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";
import PHASE1_CLASSROOM_MIGRATION_SQL from "../../supabase/migrations/20261230135000_fix_phase1_classroom_rls_and_constraints.sql?raw";

export { PHASE1_CLASSROOM_MIGRATION_SQL };

// Legacy localStorage keys (read ONCE for safe one-time migration; never touches progress/syllabus keys)
const LEGACY_CLASS_CODE_KEY = "stba_sabbath_class_code";
const LEGACY_CLASS_NAME_KEY = "stba_sabbath_class_name";
const LEGACY_CLASS_ENROLLED_KEY = "stba_sabbath_enrolled";
const MIGRATION_FLAG_PREFIX = "stba_sabbath_class_migrated_v1_";

export type ClassroomRole = "Teacher" | "Student";

export interface ClassRecord {
  id: string;
  name: string;
  owner_id: string;
  join_code: string | null;
  created_at: string;
}

export interface EnrollmentCodeRecord {
  code: string;
  class_id: string;
  expires_at: string | null;
  created_at: string;
}

export interface ClassMemberRecord {
  id: string;
  class_id: string;
  user_id: string;
  display_name: string;
  role: ClassroomRole;
  status: string;
  progress: number;
  enrolled_at: string;
  last_active_at: string;
}

export interface ValidatedJoinCodeResult {
  isValid: boolean;
  reason: string;
  code: string | null;
  classId: string | null;
  className: string | null;
  teacherName: string | null;
  ownerId: string | null;
}

export interface UserClassContext {
  classRecord: ClassRecord;
  activeCode: EnrollmentCodeRecord | null;
  codes: EnrollmentCodeRecord[];
  members: ClassMemberRecord[];
  membership: ClassMemberRecord;
}

export interface LocalClassMigrationResult {
  status:
    | "skipped"
    | "unauthenticated"
    | "already_in_supabase"
    | "migrated_teacher_class"
    | "migrated_student_enrollment"
    | "pending_teacher_class"
    | "schema_missing"
    | "error";
  message?: string;
  context?: UserClassContext | null;
  legacyCode?: string;
  legacyClassName?: string;
}

/**
 * Normalizes a classroom join code (trimmed, uppercase, safe alphanumeric + hyphen characters).
 */
export function normalizeJoinCode(raw: string): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
}

/**
 * Generates a readable classroom join code (e.g., "SDA-BEREAN-4829").
 */
export function generateEnrollmentCode(className?: string): string {
  const words = String(className || "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !["THE", "AND", "FOR", "CLASS", "SABBATH", "SCHOOL"].includes(w));
  const slug = (words[0] || "CLASS").slice(0, 8);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `SDA-${slug}-${rand}`;
}

export function normalizeClassroomRole(raw?: string | null): ClassroomRole {
  return String(raw || "").trim().toLowerCase() === "teacher" ? "Teacher" : "Student";
}

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): boolean {
  return Boolean(value && UUID_V4_REGEX.test(String(value).trim()));
}

function generateClientUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function buildDefaultCodeExpiryIso(): string {
  // 1 year ahead satisfies both nullable and NOT NULL timestamptz columns
  return new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
}

function withClassroomErrorStep(error: any, step: string, extra?: Record<string, any>): any {
  const normalized =
    error && typeof error === "object"
      ? {
          code: error.code ?? "",
          message: error.message ?? String(error),
          details: error.details ?? null,
          hint: error.hint ?? null,
          status: error.status ?? null,
          __step: step,
          ...(extra || {})
        }
      : { code: "", message: String(error || "Unknown error"), details: null, hint: null, __step: step };

  console.error(`[STBA Classroom Sync Error] step=${step}`, normalized);
  return normalized;
}

/**
 * Detects whether a Supabase/PostgREST error indicates the Phase 1 tables haven't been created yet.
 */
export function isClassroomSchemaMissingError(error: any): boolean {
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

/**
 * Detects whether a Supabase/Postgres error indicates an RLS policy or grant failure
 * that can be resolved by running the live-schema RLS repair SQL.
 */
export function isClassroomRlsOrPolicyError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42501" ||
    code === "42P17" ||
    msg.includes("row-level security") ||
    msg.includes("infinite recursion detected in policy") ||
    msg.includes("permission denied for table")
  );
}

/**
 * Translates raw Supabase/Postgres errors into clear, actionable UI messages
 * while preserving exact diagnostic details (code, step, details, hint).
 */
export function formatClassroomError(error: any): string {
  if (!error) return "An unexpected classroom error occurred.";
  if (isClassroomSchemaMissingError(error)) {
    return "Classroom tables are not initialized in Supabase yet. Run the Classroom SQL in your Supabase SQL Editor and click Retry.";
  }
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || "").trim();
  const details = String(error.details || "").trim();
  const hint = String(error.hint || "").trim();
  const step = String(error.__step || "").trim();
  const stepTag = step ? ` [${step}]` : "";

  if (code === "23505") {
    return "That classroom code is already taken. Choose a different code or click Generate.";
  }
  if (code === "42P17") {
    return `Supabase RLS policy recursion detected${stepTag}. Run the Classroom RLS Repair SQL in Supabase SQL Editor and click Retry.`;
  }
  if (code === "42501") {
    return `Permission denied by Supabase Row Level Security${stepTag}: ${msg || "policy blocked the request"}. Run the Classroom RLS Repair SQL in Supabase SQL Editor and click Retry.`;
  }
  if (code === "23502") {
    return `Missing required database field${stepTag}: ${msg || details || "NOT NULL constraint violated"}.`;
  }
  if (code === "23503") {
    const detailLower = `${msg} ${details}`.toLowerCase();
    if (detailLower.includes("owner_id") || detailLower.includes("user_id") || detailLower.includes("profile")) {
      return `Foreign key constraint failed on user account reference${stepTag}: ${details || msg}`;
    }
    return `Referenced classroom constraint failed${stepTag}: ${details || msg || "Please verify the classroom code with your teacher."}`;
  }
  if (code === "23514") {
    return `Database check constraint rejected the value${stepTag}: ${details || msg}.`;
  }
  if (code === "22P02") {
    return `Invalid field format${stepTag}: ${msg || details}.`;
  }
  if (code === "PGRST204") {
    return `Supabase schema cache mismatch${stepTag}: ${msg}. Run NOTIFY pgrst, 'reload schema'; in Supabase SQL Editor.`;
  }

  // Never leave an opaque bare "Bad Request" without Postgres code/details/step context
  if (!msg || msg.toLowerCase() === "bad request") {
    const parts = [
      msg || "Bad Request",
      step ? `step=${step}` : "",
      code ? `code=${code}` : "",
      details ? `details=${details}` : "",
      hint ? `hint=${hint}` : ""
    ].filter(Boolean);
    return parts.join(" • ");
  }

  const extra = [code ? `(${code})` : "", details && !msg.includes(details) ? details : "", hint ? `Hint: ${hint}` : ""]
    .filter(Boolean)
    .join(" — ");
  return extra ? `${msg}${stepTag} ${extra}` : `${msg}${stepTag}`;
}

/**
 * Formats an ISO timestamp into a compact relative label for roster display.
 */
export function formatRelativeLastActive(isoDate?: string | null): string {
  if (!isoDate) return "Just now";
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

/**
 * Resolves the currently signed-in Supabase Auth user (returns null if unauthenticated).
 */
/**
 * Verifies that an active Supabase Auth session (access_token + valid UUID user.id) exists.
 * Never triggers unauthenticated PostgREST calls when signed out.
 */
export async function getActiveSupabaseSession(): Promise<Session | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    let session = sessionData?.session || null;
    if (!session || !session.access_token || !isValidUuid(session.user?.id)) {
      return null;
    }

    const expiresAtSec = Number(session.expires_at || 0);
    const nowSec = Math.floor(Date.now() / 1000);
    if (session.access_token.length > 4096) {
      const refreshed = await refreshOversizedSessionOnce();
      if (refreshed?.access_token && isValidUuid(refreshed.user?.id)) {
        session = refreshed;
      }
      // If token is STILL oversized after one refresh attempt, bypass PostgREST instead of spamming 400s
      if (session.access_token.length > 8192) {
        return null;
      }
    } else if (expiresAtSec > 0 && expiresAtSec - nowSec < 60) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.access_token && isValidUuid(refreshed.session.user?.id)) {
        session = refreshed.session;
      } else if (expiresAtSec <= nowSec) {
        return null;
      }
    }
    // Final sanity check: verify supabase client still has an active session so it never falls back to anon
    const { data: latestCheck } = await supabase.auth.getSession();
    if (!latestCheck?.session?.access_token) {
      return null;
    }
    return latestCheck.session;
  } catch {
    return null;
  }
}

/**
 * Resolves the currently signed-in Supabase Auth user only when an active session exists.
 */
export async function getAuthenticatedSupabaseUser(): Promise<User | null> {
  const session = await getActiveSupabaseSession();
  return session?.user || null;
}

/**
 * Guard helper: confirms both an active classId (valid UUID) and an active authenticated session exist.
 */
export async function hasActiveClassAndSession(classId?: string | null): Promise<{
  session: Session;
  user: User;
  classId: string;
} | null> {
  const trimmedClassId = String(classId || "").trim();
  if (!isValidUuid(trimmedClassId)) {
    return null;
  }
  const session = await getActiveSupabaseSession();
  if (!session || !session.user) {
    return null;
  }
  return {
    session,
    user: session.user,
    classId: trimmedClassId
  };
}

function getAuthUserDisplayName(authUser: User | null): string {
  if (!authUser) return "Disciple";
  const meta = authUser.user_metadata || {};
  const fromMeta = String(meta.name || meta.full_name || meta.display_name || "").trim();
  if (fromMeta) return fromMeta;
  const email = String(authUser.email || "").trim();
  if (email && email.includes("@")) return email.split("@")[0];
  return "Disciple";
}

function isEnrollmentCodeActive(codeRow: EnrollmentCodeRecord | null | undefined): boolean {
  if (!codeRow || !codeRow.code) return false;
  if (!codeRow.expires_at) return true;
  const expTs = new Date(codeRow.expires_at).getTime();
  return Number.isNaN(expTs) || expTs > Date.now();
}

/**
 * Resolves friendly display names for classmate user IDs via the STBA backend when available.
 */
async function resolveMemberDisplayNames(
  userIds: string[],
  authUser: User | null
): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (authUser) {
    map[authUser.id] = getAuthUserDisplayName(authUser);
  }
  const missingIds = Array.from(new Set(userIds.filter((id) => id && !map[id])));
  if (missingIds.length === 0) return map;

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (!accessToken) return map;

    const res = await apiFetch("/api/sabbath/class-member-names", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`
      },
      body: JSON.stringify({ userIds: missingIds })
    });
    if (res.ok) {
      const data = await safeParseResponseJson<{ ok?: boolean; names?: Record<string, string> }>(res);
      if (data?.names && typeof data.names === "object") {
        Object.entries(data.names).forEach(([uid, name]) => {
          if (uid && name) map[uid] = String(name);
        });
      }
    }
  } catch {
    // Graceful fallback to role-based label
  }
  return map;
}

/**
 * Inserts a membership row into public.class_members, handling both lowercase ('teacher'/'student')
 * and Title Case ('Teacher'/'Student') check constraints cleanly.
 */
async function insertClassMemberRow(params: {
  classId: string;
  userId: string;
  role: ClassroomRole;
}): Promise<{ id: string; class_id: string; user_id: string; role: string; enrolled_at: string }> {
  const activeGuard = await hasActiveClassAndSession(params.classId);
  if (!activeGuard || !isValidUuid(params.userId)) {
    throw withClassroomErrorStep(
      { code: "22P02", message: "Active session and valid classroom ID are required before enrolling members." },
      "class_members.guard"
    );
  }

  // First check if membership already exists to prevent unique constraint errors
  const { data: existing } = await supabase
    .from("class_members")
    .select("id, class_id, user_id, role, enrolled_at")
    .eq("class_id", params.classId)
    .eq("user_id", params.userId)
    .maybeSingle();

  if (existing) {
    return existing as any;
  }

  const rowId = generateClientUuid();
  const enrolledAt = new Date().toISOString();
  const roleCandidates = Array.from(
    new Set([params.role.toLowerCase(), params.role, params.role.toUpperCase()])
  );

  let lastError: any = null;
  for (const roleCandidate of roleCandidates) {
    // Insert with return=minimal (no .select().single()) so SELECT RLS policies cannot abort RETURNING
    const { error } = await supabase
      .from("class_members")
      .insert({
        id: rowId,
        class_id: params.classId,
        user_id: params.userId,
        role: roleCandidate,
        enrolled_at: enrolledAt
      });

    if (!error) {
      return {
        id: rowId,
        class_id: params.classId,
        user_id: params.userId,
        role: roleCandidate,
        enrolled_at: enrolledAt
      };
    }

    lastError = error;

    // Handle race where row was inserted concurrently
    if (String(error.code || "") === "23505") {
      const { data: afterRace } = await supabase
        .from("class_members")
        .select("id, class_id, user_id, role, enrolled_at")
        .eq("class_id", params.classId)
        .eq("user_id", params.userId)
        .maybeSingle();
      return (
        (afterRace as any) || {
          id: rowId,
          class_id: params.classId,
          user_id: params.userId,
          role: roleCandidate,
          enrolled_at: enrolledAt
        }
      );
    }

    // Only retry alternate role casing on CHECK constraint violation (23514)
    if (String(error.code || "") !== "23514") {
      break;
    }
  }

  throw withClassroomErrorStep(lastError, "class_members.insert");
}

/**
 * Fetches full class metadata and enrollment codes for a given class ID.
 */
export async function fetchClassDetails(classId?: string | null): Promise<{
  classRecord: ClassRecord;
  activeCode: EnrollmentCodeRecord | null;
  codes: EnrollmentCodeRecord[];
} | null> {
  const activeGuard = await hasActiveClassAndSession(classId);
  if (!activeGuard) {
    return null;
  }
  const safeClassId = activeGuard.classId;
  const { data: classData, error: classError } = await supabase
    .from("classes")
    .select("id, name, owner_id, join_code, created_at")
    .eq("id", safeClassId)
    .maybeSingle();

  if (classError) throw withClassroomErrorStep(classError, "classes.select");
  if (!classData) return null;

  const { data: codesData, error: codesError } = await supabase
    .from("enrollment_codes")
    .select("code, class_id, expires_at, created_at")
    .eq("class_id", safeClassId)
    .order("created_at", { ascending: false });

  if (codesError) throw withClassroomErrorStep(codesError, "enrollment_codes.select");

  const classRecord = classData as ClassRecord;
  const codes = (codesData || []) as EnrollmentCodeRecord[];
  const activeCode =
    codes.find((c) => isEnrollmentCodeActive(c)) ||
    (classRecord.join_code
      ? {
          code: classRecord.join_code,
          class_id: classRecord.id,
          expires_at: null,
          created_at: classRecord.created_at
        }
      : null);

  return {
    classRecord,
    activeCode,
    codes
  };
}

/**
 * Lists all enrolled members for a class (Teachers first, then students by enrollment timestamp).
 */
export async function listClassMembers(classId?: string | null): Promise<ClassMemberRecord[]> {
  const activeGuard = await hasActiveClassAndSession(classId);
  if (!activeGuard) {
    return [];
  }
  const authUser = activeGuard.user;
  const { data, error } = await supabase
    .from("class_members")
    .select("id, class_id, user_id, role, enrolled_at")
    .eq("class_id", activeGuard.classId)
    .order("enrolled_at", { ascending: true });

  if (error) throw withClassroomErrorStep(error, "class_members.select_roster");

  const rawRows = (data || []) as Array<{
    id: string;
    class_id: string;
    user_id: string;
    role: string;
    enrolled_at: string;
  }>;

  const nameMap = await resolveMemberDisplayNames(
    rawRows.map((r) => r.user_id),
    authUser
  );

  let studentCounter = 0;
  const members: ClassMemberRecord[] = rawRows.map((row) => {
    const normalizedRole = normalizeClassroomRole(row.role);
    const isSelf = Boolean(authUser && row.user_id === authUser.id);
    let displayName = nameMap[row.user_id];
    if (!displayName) {
      if (normalizedRole === "Teacher") {
        displayName = "Sabbath School Teacher";
      } else {
        studentCounter += 1;
        displayName = `Student #${studentCounter}`;
      }
    }
    const label = isSelf && !displayName.endsWith("(You)") ? `${displayName} (You)` : displayName;
    return {
      id: row.id,
      class_id: row.class_id,
      user_id: row.user_id,
      display_name: label,
      role: normalizedRole,
      status: isSelf ? "Active Now" : "Enrolled",
      progress: normalizedRole === "Teacher" ? 100 : 0,
      enrolled_at: row.enrolled_at || new Date().toISOString(),
      last_active_at: row.enrolled_at || new Date().toISOString()
    };
  });

  return members.sort((a, b) => {
    if (a.role === "Teacher" && b.role !== "Teacher") return -1;
    if (a.role !== "Teacher" && b.role === "Teacher") return 1;
    return new Date(a.enrolled_at).getTime() - new Date(b.enrolled_at).getTime();
  });
}

/**
 * Validates a join code against public.enrollment_codes (with public.classes.join_code fallback).
 */
export async function validateJoinCode(rawCode: string): Promise<ValidatedJoinCodeResult> {
  const normalized = normalizeJoinCode(rawCode);
  if (normalized.length < 4) {
    return {
      isValid: false,
      reason: "Classroom code must be at least 4 characters.",
      code: null,
      classId: null,
      className: null,
      teacherName: null,
      ownerId: null
    };
  }

  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    throw new Error("Please sign in to validate a classroom code.");
  }

  // 1. Primary lookup via public.enrollment_codes joined with public.classes
  const { data: codeRow, error: codeErr } = await supabase
    .from("enrollment_codes")
    .select("code, class_id, expires_at, created_at, classes(id, name, owner_id, join_code)")
    .ilike("code", normalized)
    .maybeSingle();

  if (codeErr) throw withClassroomErrorStep(codeErr, "enrollment_codes.validate");

  if (codeRow) {
    if (codeRow.expires_at && new Date(codeRow.expires_at).getTime() <= Date.now()) {
      return {
        isValid: false,
        reason: "This classroom code has expired.",
        code: codeRow.code,
        classId: codeRow.class_id,
        className: (codeRow as any).classes?.name || null,
        teacherName: null,
        ownerId: (codeRow as any).classes?.owner_id || null
      };
    }

    const joinedClass = Array.isArray((codeRow as any).classes)
      ? (codeRow as any).classes[0]
      : (codeRow as any).classes;

    const ownerId = joinedClass?.owner_id || null;
    const ownerNames = ownerId ? await resolveMemberDisplayNames([ownerId], authUser) : {};

    return {
      isValid: true,
      reason: "Valid classroom code.",
      code: codeRow.code,
      classId: codeRow.class_id,
      className: joinedClass?.name || "Sabbath School Classroom",
      teacherName: (ownerId && ownerNames[ownerId]) || null,
      ownerId
    };
  }

  // 2. Fallback lookup directly against public.classes.join_code
  const { data: classRow, error: classErr } = await supabase
    .from("classes")
    .select("id, name, owner_id, join_code")
    .ilike("join_code", normalized)
    .maybeSingle();

  if (classErr) throw withClassroomErrorStep(classErr, "classes.validate_code");

  if (classRow) {
    const ownerNames = classRow.owner_id
      ? await resolveMemberDisplayNames([classRow.owner_id], authUser)
      : {};
    return {
      isValid: true,
      reason: "Valid classroom code.",
      code: classRow.join_code || normalized,
      classId: classRow.id,
      className: classRow.name,
      teacherName: (classRow.owner_id && ownerNames[classRow.owner_id]) || null,
      ownerId: classRow.owner_id || null
    };
  }

  return {
    isValid: false,
    reason: "No active classroom found matching that code.",
    code: null,
    classId: null,
    className: null,
    teacherName: null,
    ownerId: null
  };
}

/**
 * Loads the authenticated user's active classroom membership, class details, active code, and roster.
 */
export async function fetchUserClassContext(): Promise<UserClassContext | null> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) return null;

  const { data: memberships, error: memError } = await supabase
    .from("class_members")
    .select("id, class_id, user_id, role, enrolled_at")
    .eq("user_id", authUser.id)
    .order("enrolled_at", { ascending: false })
    .limit(5);

  if (memError) throw withClassroomErrorStep(memError, "class_members.select_self");

  const activeRow = ((memberships || []) as Array<{
    id: string;
    class_id: string;
    user_id: string;
    role: string;
    enrolled_at: string;
  }>)[0];

  if (!activeRow || !isValidUuid(activeRow.class_id)) {
    return null;
  }

  const [details, members] = await Promise.all([
    fetchClassDetails(activeRow.class_id),
    listClassMembers(activeRow.class_id)
  ]);

  if (!details) return null;

  const resolvedMembership =
    members.find((m) => m.user_id === authUser.id) || {
      id: activeRow.id,
      class_id: activeRow.class_id,
      user_id: activeRow.user_id,
      display_name: `${getAuthUserDisplayName(authUser)} (You)`,
      role: normalizeClassroomRole(activeRow.role),
      status: "Active Now",
      progress: normalizeClassroomRole(activeRow.role) === "Teacher" ? 100 : 0,
      enrolled_at: activeRow.enrolled_at || new Date().toISOString(),
      last_active_at: activeRow.enrolled_at || new Date().toISOString()
    };

  return {
    classRecord: details.classRecord,
    activeCode: details.activeCode,
    codes: details.codes,
    members,
    membership: resolvedMembership
  };
}

/**
 * Creates a new Sabbath School classroom, issues an enrollment code, and enrolls the creator as Teacher.
 */
export async function createClassWithCode(params: {
  className: string;
  customCode?: string;
  description?: string;
  teacherDisplayName: string;
  teacherEmail?: string;
}): Promise<UserClassContext> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    throw new Error("Please sign in to create a Sabbath School classroom.");
  }

  const trimmedName = String(params.className || "").trim();
  if (trimmedName.length < 2) {
    throw new Error("Please enter a classroom name (at least 2 characters).");
  }

  const normalizedCode = params.customCode?.trim()
    ? normalizeJoinCode(params.customCode)
    : generateEnrollmentCode(trimmedName);

  if (normalizedCode.length < 4) {
    throw new Error("Classroom code must be at least 4 characters (letters, numbers, or hyphens).");
  }

  if (!isValidUuid(authUser.id)) {
    throw withClassroomErrorStep(
      { code: "22P02", message: "Authenticated user ID is not a valid UUID. Please sign out and sign back in." },
      "classes.validate_owner"
    );
  }

  const newClassId = generateClientUuid();
  const nowIso = new Date().toISOString();
  const defaultExpiresAt = buildDefaultCodeExpiryIso();

  const createdClass: ClassRecord = {
    id: newClassId,
    name: trimmedName,
    owner_id: authUser.id,
    join_code: normalizedCode,
    created_at: nowIso
  };

  // 1. Insert into public.classes without .select().single() (return=minimal prevents SELECT-RLS failures before membership row exists)
  const { error: classErr } = await supabase
    .from("classes")
    .insert({
      id: createdClass.id,
      name: createdClass.name,
      owner_id: createdClass.owner_id,
      join_code: createdClass.join_code,
      created_at: createdClass.created_at
    });

  if (classErr) {
    throw withClassroomErrorStep(classErr, "classes.insert", {
      payloadKeys: ["id", "name", "owner_id", "join_code", "created_at"]
    });
  }

  // 2. Enroll creator as Teacher in public.class_members FIRST so teacher-membership RLS policies on enrollment_codes pass
  try {
    await insertClassMemberRow({
      classId: createdClass.id,
      userId: authUser.id,
      role: "Teacher"
    });
  } catch (memberErr) {
    await supabase.from("classes").delete().eq("id", createdClass.id);
    throw memberErr;
  }

  // 3. Insert unique join code into public.enrollment_codes with explicit expires_at & created_at (rollback class + membership on error)
  const createdCode: EnrollmentCodeRecord = {
    code: normalizedCode,
    class_id: createdClass.id,
    expires_at: defaultExpiresAt,
    created_at: nowIso
  };

  const { error: codeErr } = await supabase
    .from("enrollment_codes")
    .insert({
      code: createdCode.code,
      class_id: createdCode.class_id,
      expires_at: createdCode.expires_at,
      created_at: createdCode.created_at
    });

  if (codeErr) {
    await supabase
      .from("class_members")
      .delete()
      .eq("class_id", createdClass.id)
      .eq("user_id", authUser.id);
    await supabase.from("classes").delete().eq("id", createdClass.id);
    throw withClassroomErrorStep(codeErr, "enrollment_codes.insert", {
      payloadKeys: ["code", "class_id", "expires_at", "created_at"]
    });
  }

  // 4. Hydrate member roster safely (non-fatal fallback to self teacher record if immediate read is delayed)
  let members: ClassMemberRecord[] = [];
  try {
    members = await listClassMembers(createdClass.id);
  } catch (rosterErr) {
    console.warn("[STBA Classroom] Post-create roster read fell back to local teacher membership:", rosterErr);
  }
  const membership =
    members.find((m) => m.user_id === authUser.id) || {
      id: `self-${authUser.id}`,
      class_id: createdClass.id,
      user_id: authUser.id,
      display_name: `${params.teacherDisplayName || getAuthUserDisplayName(authUser)} (You)`,
      role: "Teacher" as ClassroomRole,
      status: "Active Now",
      progress: 100,
      enrolled_at: new Date().toISOString(),
      last_active_at: new Date().toISOString()
    };

  return {
    classRecord: createdClass,
    activeCode: createdCode,
    codes: [createdCode],
    members: members.length > 0 ? members : [membership],
    membership
  };
}

/**
 * Updates an existing teacher-owned classroom's name and/or rotates its active enrollment code.
 */
export async function updateClassAndCode(params: {
  classId: string;
  className: string;
  customCode?: string;
  description?: string;
}): Promise<UserClassContext> {
  const activeGuard = await hasActiveClassAndSession(params.classId);
  if (!activeGuard) {
    throw new Error("An active classroom and signed-in session are required to update classroom settings.");
  }
  const authUser = activeGuard.user;

  const trimmedName = String(params.className || "").trim();
  if (trimmedName.length < 2) {
    throw new Error("Classroom name must be at least 2 characters.");
  }

  const nextCode = params.customCode?.trim() ? normalizeJoinCode(params.customCode) : "";
  if (params.customCode?.trim() && nextCode.length < 4) {
    throw new Error("Classroom code must be at least 4 characters.");
  }

  const currentDetails = await fetchClassDetails(params.classId);
  const currentActiveCode = currentDetails?.activeCode?.code || currentDetails?.classRecord?.join_code || "";

  // Rotate enrollment_codes first so existing code remains intact if new code collides (23505)
  if (nextCode && normalizeJoinCode(currentActiveCode) !== nextCode) {
    const { error: insertCodeErr } = await supabase
      .from("enrollment_codes")
      .insert({
        code: nextCode,
        class_id: params.classId,
        expires_at: buildDefaultCodeExpiryIso(),
        created_at: new Date().toISOString()
      });

    if (insertCodeErr) throw withClassroomErrorStep(insertCodeErr, "enrollment_codes.rotate");

    if (currentActiveCode) {
      await supabase
        .from("enrollment_codes")
        .delete()
        .eq("class_id", params.classId)
        .eq("code", currentActiveCode);
    }
  }

  const updatePayload: Record<string, any> = { name: trimmedName };
  if (nextCode) {
    updatePayload.join_code = nextCode;
  }

  const { error: updateErr } = await supabase
    .from("classes")
    .update(updatePayload)
    .eq("id", params.classId)
    .eq("owner_id", authUser.id);

  if (updateErr) throw withClassroomErrorStep(updateErr, "classes.update");

  const refreshed = await fetchUserClassContext();
  if (!refreshed) {
    throw new Error("Class updated, but could not reload classroom details.");
  }
  return refreshed;
}

/**
 * Validates the join code and enrolls the authenticated user into public.class_members.
 */
export async function joinClassByCode(params: {
  code: string;
  displayName: string;
  email?: string;
}): Promise<UserClassContext> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    throw new Error("Please sign in to join a Sabbath School classroom.");
  }

  const normalized = normalizeJoinCode(params.code);
  const validation = await validateJoinCode(normalized);
  if (!validation.isValid || !validation.classId) {
    throw new Error(validation.reason || "Invalid classroom code. Please verify the code with your teacher.");
  }

  const assignedRole: ClassroomRole =
    validation.ownerId && validation.ownerId === authUser.id ? "Teacher" : "Student";

  await insertClassMemberRow({
    classId: validation.classId,
    userId: authUser.id,
    role: assignedRole
  });

  const refreshed = await fetchUserClassContext();
  if (!refreshed) {
    throw new Error("Joined classroom, but could not load member roster.");
  }
  return refreshed;
}

/**
 * Removes the authenticated user's membership from the specified classroom.
 * When the Teacher owner leaves, also removes active enrollment codes so the old code fails verification
 * and the teacher does not auto-re-enroll on reload.
 */
export async function leaveClass(classId?: string | null): Promise<void> {
  const activeGuard = await hasActiveClassAndSession(classId);
  if (!activeGuard) {
    return;
  }
  const authUser = activeGuard.user;
  const safeClassId = activeGuard.classId;

  const { data: classRow } = await supabase
    .from("classes")
    .select("id, owner_id")
    .eq("id", safeClassId)
    .maybeSingle();

  const isOwner = Boolean(classRow && classRow.owner_id === authUser.id);

  if (isOwner) {
    // Expire / remove enrollment codes so students can no longer join with the closed code
    await supabase
      .from("enrollment_codes")
      .delete()
      .eq("class_id", safeClassId);
  }

  const { error: memberErr } = await supabase
    .from("class_members")
    .delete()
    .eq("class_id", safeClassId)
    .eq("user_id", authUser.id);

  if (memberErr) throw withClassroomErrorStep(memberErr, "class_members.delete");

  if (isOwner) {
    // Cleanly remove the closed class row if owner DELETE policy permits it (non-fatal if restricted)
    await supabase
      .from("classes")
      .delete()
      .eq("id", safeClassId)
      .eq("owner_id", authUser.id);
  }
}

/**
 * Reads any legacy classroom localStorage values without mutating anything else.
 */
function readLegacyLocalClassState(): {
  className: string;
  classCode: string;
  wasEnrolled: boolean;
} {
  try {
    if (typeof localStorage === "undefined") {
      return { className: "", classCode: "", wasEnrolled: false };
    }
    return {
      className: (localStorage.getItem(LEGACY_CLASS_NAME_KEY) || "").trim(),
      classCode: normalizeJoinCode(localStorage.getItem(LEGACY_CLASS_CODE_KEY) || ""),
      wasEnrolled: localStorage.getItem(LEGACY_CLASS_ENROLLED_KEY) === "true"
    };
  } catch {
    return { className: "", classCode: "", wasEnrolled: false };
  }
}

/**
 * Clears ONLY the 3 legacy classroom enrollment keys (strictly preserving Sabbath School
 * daily completion ledgers, Daily Syllabus caches, and all other study state).
 */
function clearLegacyLocalClassKeysOnly(userId: string) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(`${MIGRATION_FLAG_PREFIX}${userId}`, "true");
    localStorage.removeItem(LEGACY_CLASS_CODE_KEY);
    localStorage.removeItem(LEGACY_CLASS_NAME_KEY);
    localStorage.removeItem(LEGACY_CLASS_ENROLLED_KEY);
  } catch {}
}

/**
 * One-time safe migration from legacy localStorage classroom state to Supabase shared persistence.
 * Never touches Daily Syllabus Scripture Breakdown cache or Sabbath School day completion sync.
 */
export async function migrateLocalClassStateToSupabase(params: {
  activeName: string;
  activeEmail?: string;
  userRole: ClassroomRole;
}): Promise<LocalClassMigrationResult> {
  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    return { status: "unauthenticated" };
  }

  const migrationFlagKey = `${MIGRATION_FLAG_PREFIX}${authUser.id}`;
  try {
    if (typeof localStorage !== "undefined" && localStorage.getItem(migrationFlagKey) === "true") {
      return { status: "skipped" };
    }
  } catch {}

  const legacy = readLegacyLocalClassState();
  const hasLegacyData = Boolean(legacy.wasEnrolled || legacy.classCode || legacy.className);
  if (!hasLegacyData) {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(migrationFlagKey, "true");
      }
    } catch {}
    return { status: "skipped" };
  }

  try {
    // 1. Check if user is already synced in Supabase — Supabase always wins as source of truth
    const existingContext = await fetchUserClassContext();
    if (existingContext) {
      clearLegacyLocalClassKeysOnly(authUser.id);
      return {
        status: "already_in_supabase",
        context: existingContext
      };
    }

    if (!legacy.wasEnrolled) {
      clearLegacyLocalClassKeysOnly(authUser.id);
      return {
        status: "skipped",
        legacyClassName: legacy.className,
        legacyCode: legacy.classCode
      };
    }

    // 2. Teacher migration: create class + code in Supabase
    if (params.userRole === "Teacher") {
      const targetName = legacy.className || `${params.activeName}'s Sabbath School Class`;
      const preferredCode = legacy.classCode.length >= 4 ? legacy.classCode : generateEnrollmentCode(targetName);

      try {
        const created = await createClassWithCode({
          className: targetName,
          customCode: preferredCode,
          teacherDisplayName: params.activeName,
          teacherEmail: params.activeEmail
        });
        clearLegacyLocalClassKeysOnly(authUser.id);
        return {
          status: "migrated_teacher_class",
          context: created,
          message: `Migrated your classroom "${created.classRecord.name}" (${created.activeCode?.code || preferredCode}) to Supabase shared persistence.`
        };
      } catch (createErr: any) {
        if (String(createErr?.code || "") === "23505") {
          const fallbackCode = generateEnrollmentCode(targetName);
          const created = await createClassWithCode({
            className: targetName,
            customCode: fallbackCode,
            teacherDisplayName: params.activeName,
            teacherEmail: params.activeEmail
          });
          clearLegacyLocalClassKeysOnly(authUser.id);
          return {
            status: "migrated_teacher_class",
            context: created,
            message: `Migrated "${created.classRecord.name}" to Supabase with unique code ${created.activeCode?.code || fallbackCode} (previous code was already registered).`
          };
        }
        throw createErr;
      }
    }

    // 3. Student migration: validate legacy code and enroll if teacher has created the class
    if (legacy.classCode.length >= 4) {
      const validation = await validateJoinCode(legacy.classCode);
      if (validation.isValid) {
        const joined = await joinClassByCode({
          code: legacy.classCode,
          displayName: params.activeName,
          email: params.activeEmail
        });
        clearLegacyLocalClassKeysOnly(authUser.id);
        return {
          status: "migrated_student_enrollment",
          context: joined,
          message: `Migrated your enrollment in "${joined.classRecord.name}" (${legacy.classCode}) to Supabase.`
        };
      }

      clearLegacyLocalClassKeysOnly(authUser.id);
      return {
        status: "pending_teacher_class",
        legacyCode: legacy.classCode,
        legacyClassName: legacy.className,
        message: `Your previous local class code (${legacy.classCode}) hasn't been registered in Supabase yet. Ask your teacher to create the class in Teacher Mode, then click Join Class.`
      };
    }

    clearLegacyLocalClassKeysOnly(authUser.id);
    return { status: "skipped" };
  } catch (err: any) {
    if (isClassroomSchemaMissingError(err)) {
      return {
        status: "schema_missing",
        legacyCode: legacy.classCode,
        legacyClassName: legacy.className,
        message: formatClassroomError(err)
      };
    }
    return {
      status: "error",
      legacyCode: legacy.classCode,
      legacyClassName: legacy.className,
      message: formatClassroomError(err)
    };
  }
}
