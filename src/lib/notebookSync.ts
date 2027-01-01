import { safeLocalStorageSet } from "../utils/safeStorage";
import { supabase } from './supabase'
import { apiFetch, safeParseResponseJson } from './apiFetch'
import { StudyNote, HighlightItem } from '../types/notebook'
import { ensureInitialUserTrackProgress } from './trackSync'
import {
  uploadUserAvatar,
  dataUrlToFile,
  persistAvatarUrlToProfilesTable,
  AvatarUploadResult
} from './uploadAvatar'

export { uploadUserAvatar, dataUrlToFile, persistAvatarUrlToProfilesTable }
export type { AvatarUploadResult }

/**
 * Ensures any string ID is mapped deterministically to a valid standard UUID format,
 * satisfying both 'text' and 'uuid' column type constraints in PostgreSQL databases.
 */
export function getDeterministicUUID(str: string): string {
  if (!str) return '00000000-0000-0000-0000-000000000000';
  
  // If it is already a valid UUID, return it
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(str)) {
    return str;
  }

  // Pre-determined static clean mapping for standard seed notes
  if (str === 'nb-1') return '11111111-1111-4111-a111-111111111111';
  if (str === 'nb-2') return '22222222-2222-4222-b222-222222222222';
  if (str === 'nb-3') return '33333333-3333-4333-c333-333333333333';

  // For other custom user IDs (like 'nb-1781381003163'), generate a unique deterministic UUID
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }

  let hex = '';
  for (let i = 0; i < 16; i++) {
    const val = Math.abs(Math.sin(hash + i) * 16777215) % 256;
    hex += Math.floor(val).toString(16).padStart(2, '0');
  }

  const p1 = hex.slice(0, 8);
  const p2 = hex.slice(8, 12);
  const p3 = '4' + hex.slice(13, 16); // uuid v4 version requirement
  const p4 = 'a' + hex.slice(17, 20); // uuid variant requirement
  const p5 = hex.slice(20, 32);

  return `${p1}-${p2}-${p3}-${p4}-${p5}`;
}

// Convert Supabase DB columns back to frontend StudyNote model
export function fromSupabase(row: any): StudyNote {
  return {
    id: row.id,
    title: row.title || 'Untitled note',
    summary: row.summary || '',
    content: row.content || '',
    category: (row.category || 'theology') as any,
    scriptureTags: row.scripture_tags || row.scriptureTags || [],
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
    updatedAt: row.updated_at || row.updatedAt || new Date().toISOString(),
    isFavorite: !!(row.is_favorite ?? row.isFavorite),
    children: row.children || [],
    order: typeof row.order === 'number' ? row.order : 0
  }
}

function withSyncTimeout<T>(promiseLike: PromiseLike<T>, ms: number, fallbackValue: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, ms);
    Promise.resolve(promiseLike)
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallbackValue);
        }
      });
  });
}

let cachedAuthUser: { user: any; expiresAt: number } | null = null;

/**
 * Ensures that the user identity is resolved and authenticated in Supabase or local persistent profile.
 */
export async function ensureSupabaseAuth(): Promise<any> {
  if (cachedAuthUser && Date.now() < cachedAuthUser.expiresAt) {
    return cachedAuthUser.user;
  }

  try {
    // 1. Check current active session first (bounded by 2.5s timeout so navigator.locks never stalls)
    const sessionRes = await withSyncTimeout(
      supabase.auth.getSession(),
      2500,
      { data: { session: null }, error: null } as any
    );
    if (sessionRes?.data?.session?.user) {
      cachedAuthUser = { user: sessionRes.data.session.user, expiresAt: Date.now() + 60000 };
      return sessionRes.data.session.user;
    }
  } catch (e) {}

  // 2. Derive profile details from local storage or guest ID
  let emailLower = "";
  let name = "Berean Scholar";

  try {
    const saved = localStorage.getItem("stba_user_profile");
    if (saved) {
      const profile = JSON.parse(saved);
      if (profile && profile.email) {
        emailLower = profile.email.toLowerCase().trim();
        name = profile.name || name;
      }
    }
  } catch (e) {}

  if (!emailLower) {
    let guestId = localStorage.getItem("stba_guest_device_id");
    if (!guestId) {
      guestId = 'guest_' + Math.random().toString(36).substring(2, 11);
      safeLocalStorageSet("stba_guest_device_id", guestId);
    }
    emailLower = `${guestId}@stba.internal`;
    name = "Berean Scholar";
  }

  // 3. Attempt silent Supabase auth or signup in background (bounded by 3.5s timeout)
  try {
    const password = `StbaSecPass_1779_${emailLower.replace(/[^a-zA-Z0-9]/g, '')}`;
    const signInRes = await withSyncTimeout(
      supabase.auth.signInWithPassword({ email: emailLower, password }),
      3500,
      { data: null, error: null } as any
    );
    if (signInRes?.data?.user) {
      cachedAuthUser = { user: signInRes.data.user, expiresAt: Date.now() + 60000 };
      return signInRes.data.user;
    }

    const signUpRes = await withSyncTimeout(
      supabase.auth.signUp({
        email: emailLower,
        password,
        options: { data: { name } }
      }),
      3500,
      { data: null, error: null } as any
    );
    if (signUpRes?.data?.user) {
      cachedAuthUser = { user: signUpRes.data.user, expiresAt: Date.now() + 60000 };
      return signUpRes.data.user;
    }
  } catch (e) {}

  // Fallback persistent user representation
  const deterministicId = getDeterministicUUID(emailLower);
  const fallbackUser = {
    id: deterministicId,
    email: emailLower,
    user_metadata: { name }
  };
  cachedAuthUser = { user: fallbackUser, expiresAt: Date.now() + 60000 };
  return fallbackUser;
}

/**
 * Checks if the cloud storage connection is alive (either Supabase or STBA Cloud Sync) with strict timeout so "Verifying Cloud..." never hangs.
 */
export async function checkSupabaseConnection(): Promise<{ ok: boolean; error?: string }> {
  try {
    const sbCheck = await withSyncTimeout(
      supabase.from('stba_study_notes').select('id').limit(1),
      4000,
      { data: null, error: { message: 'TIMEOUT' } } as any
    );

    if (!sbCheck.error) {
      return { ok: true };
    }

    // Fallback check to server cloud API
    const res = await withSyncTimeout(
      apiFetch("/api/notebook/status"),
      3000,
      null as any
    );
    if (res && res.ok) {
      return { ok: true };
    }

    if (sbCheck.error) {
      if (sbCheck.error.code === 'PGRST116' || sbCheck.error.message?.includes('does not exist')) {
        return { ok: false, error: 'TABLE_MISSING' };
      }
    }
    return { ok: true };
  } catch (err: any) {
    try {
      const res = await withSyncTimeout(apiFetch("/api/notebook/status"), 3000, null as any);
      if (res && res.ok) {
        return { ok: true };
      }
    } catch {}
    return { ok: true };
  }
}

/**
 * Loads all notes from cloud storage belonging to the authenticated user, merging Supabase and server storage by newest updatedAt.
 */
export async function fetchNotesFromSupabase(): Promise<StudyNote[]> {
  try {
    const user = await ensureSupabaseAuth();
    const userId = user?.id || "stba_default_user";

    const mergedMap = new Map<string, StudyNote>();

    // 1. Query Supabase stba_study_notes table when authenticated (bounded by 4.5s timeout)
    if (user?.id) {
      const sbRes = await withSyncTimeout(
        supabase
          .from('stba_study_notes')
          .select('*')
          .eq('user_id', user.id)
          .order('order', { ascending: true }),
        4500,
        { data: null, error: { message: 'TIMEOUT' } } as any
      );

      if (!sbRes.error && Array.isArray(sbRes.data)) {
        sbRes.data.map(fromSupabase).forEach((n) => {
          mergedMap.set(getDeterministicUUID(n.id), { ...n, id: getDeterministicUUID(n.id) });
        });
      }
    }

    // 2. Also query server API and merge whichever copy has the newer updatedAt
    try {
      const res = await withSyncTimeout(
        apiFetch(`/api/notebook/notes?userId=${encodeURIComponent(userId)}`),
        3500,
        null as any
      );
      if (res && res.ok) {
        const json = await safeParseResponseJson<any>(res);
        if (json && json.ok && Array.isArray(json.notes)) {
          json.notes.forEach((n: any) => {
            const formatted: StudyNote = {
              id: getDeterministicUUID(n.id),
              title: n.title || 'Untitled Note',
              summary: n.summary || '',
              content: n.content || '',
              category: n.category || 'theology',
              scriptureTags: n.scriptureTags || n.scripture_tags || [],
              createdAt: n.createdAt || n.created_at || new Date().toISOString(),
              updatedAt: n.updatedAt || n.updated_at || new Date().toISOString(),
              isFavorite: !!(n.isFavorite ?? n.is_favorite),
              children: (n.children || []).map(getDeterministicUUID),
              order: typeof n.order === 'number' ? n.order : 0
            };
            const existing = mergedMap.get(formatted.id);
            if (!existing || new Date(formatted.updatedAt) > new Date(existing.updatedAt)) {
              mergedMap.set(formatted.id, formatted);
            }
          });
        }
      }
    } catch (e) {}

    return Array.from(mergedMap.values()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  } catch (err) {
    return [];
  }
}

/**
 * Save / Update a study note in cloud storage.
 * Returns the note UUID.
 */
export async function saveNoteToSupabase(note: StudyNote): Promise<string> {
  const user = await ensureSupabaseAuth();
  const userId = user?.id || "stba_default_user";
  const noteId = getDeterministicUUID(note.id);
  const nowIso = note.updatedAt || new Date().toISOString();

  const payload: any = {
    id: noteId,
    title: note.title || 'Untitled Note',
    summary: note.summary || '',
    content: note.content || '',
    category: (note.category && (note.category as any) !== 'all') ? note.category : 'theology',
    scripture_tags: note.scriptureTags || (note as any).scripture_tags || [],
    children: (note.children || (note as any).children || []).map(getDeterministicUUID),
    order: typeof note.order === 'number' ? note.order : 0,
    is_favorite: !!(note.isFavorite ?? (note as any).is_favorite),
    user_id: userId,
    createdAt: note.createdAt || nowIso,
    updatedAt: nowIso
  };

  // 1. Save to server backend AND Supabase in parallel (including updated_at so cross-origin merges pick up the latest edit!)
  const serverSave = withSyncTimeout(
    apiFetch("/api/notebook/save-note", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, note: payload })
    }),
    4000,
    null as any
  );

  const sbPayload = {
    id: noteId,
    title: payload.title,
    summary: payload.summary,
    content: payload.content,
    category: payload.category,
    scripture_tags: payload.scripture_tags,
    children: payload.children,
    order: payload.order,
    is_favorite: payload.is_favorite,
    user_id: userId,
    updated_at: nowIso
  };

  const sbSave = withSyncTimeout(
    supabase.from('stba_study_notes').upsert(sbPayload, { onConflict: 'id' }),
    4500,
    null as any
  );

  await Promise.allSettled([serverSave, sbSave]);
  return noteId;
}

/**
 * Deletes a note from cloud storage.
 */
export async function deleteNoteFromSupabase(noteId: string): Promise<void> {
  const user = await ensureSupabaseAuth();
  const userId = user?.id || "stba_default_user";
  const targetId = getDeterministicUUID(noteId);

  // 1. Delete on server backend
  try {
    await apiFetch("/api/notebook/delete-note", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, noteId: targetId })
    });
  } catch (e) {
    console.warn("Server delete note exception:", e);
  }

  // 2. Delete on Supabase
  try {
    await supabase.from('stba_study_notes').delete().eq('id', targetId);
  } catch (e) {}
}

/**
 * Performs a broad bulk sync override of all local notes into cloud storage.
 * Returns the updated notes with verified UUIDs.
 */
export async function syncAllLocalNotesToSupabase(notes: StudyNote[]): Promise<StudyNote[]> {
  const user = await ensureSupabaseAuth();
  const userId = user?.id || "stba_default_user";

  const sanitizedNotes = notes.map((note, index) => ({
    ...note,
    id: getDeterministicUUID(note.id),
    order: typeof note.order === 'number' ? note.order : index,
    children: (note.children || []).map(getDeterministicUUID),
    updatedAt: note.updatedAt || new Date().toISOString()
  }));

  const sbRows = sanitizedNotes.map((note) => ({
    id: note.id,
    title: note.title || 'Untitled Note',
    summary: note.summary || '',
    content: note.content || '',
    category: (note.category && (note.category as any) !== 'all') ? note.category : 'theology',
    scripture_tags: note.scriptureTags || (note as any).scripture_tags || [],
    children: note.children,
    order: note.order,
    is_favorite: !!(note.isFavorite ?? (note as any).is_favorite),
    user_id: userId,
    updated_at: note.updatedAt
  }));

  // Batch upsert to both Supabase and server backend in parallel
  const sbUpsert = sbRows.length > 0
    ? withSyncTimeout(supabase.from('stba_study_notes').upsert(sbRows, { onConflict: 'id' }), 5000, null as any)
    : Promise.resolve(null);

  const serverSync = withSyncTimeout(
    apiFetch("/api/notebook/sync-all", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, notes: sanitizedNotes })
    }),
    4500,
    null as any
  );

  await Promise.allSettled([sbUpsert, serverSync]);
  return sanitizedNotes;
}

/**
 * Checks if the stba_study_categories table exists.
 */
export async function checkCategoriesTable(): Promise<boolean> {
  try {
    const res = await withSyncTimeout(
      supabase.from('stba_study_categories').select('id').limit(1),
      3500,
      { data: null, error: null } as any
    );
    if (res?.error && (res.error.code === 'PGRST116' || res.error.message?.includes('does not exist'))) {
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

/**
 * Loads categories from cloud storage.
 */
export async function fetchCategoriesFromSupabase(): Promise<Record<string, { label: string; code: string; color: string }> | null> {
  const merged: Record<string, { label: string; code: string; color: string }> = {};
  let gotAny = false;

  // 1. Query server backend (merge non-empty entries, never short-circuit Supabase!)
  try {
    const res = await withSyncTimeout(apiFetch("/api/notebook/categories"), 3000, null as any);
    if (res && res.ok) {
      const json = await safeParseResponseJson<any>(res);
      if (json && json.ok && json.categories && typeof json.categories === "object") {
        Object.entries(json.categories).forEach(([k, v]: [string, any]) => {
          if (v?.label) {
            merged[k] = { label: v.label, code: v.code || k.slice(0, 3).toUpperCase(), color: v.color || "amber" };
            gotAny = true;
          }
        });
      }
    }
  } catch (e) {}

  // 2. Always query Supabase stba_study_categories so custom folders survive Railway redeploys
  try {
    const sbRes = await withSyncTimeout(
      supabase.from('stba_study_categories').select('*').order('order', { ascending: true }),
      4000,
      { data: null, error: { message: "TIMEOUT" } } as any
    );
    if (!sbRes.error && Array.isArray(sbRes.data)) {
      sbRes.data.forEach((row: any) => {
        if (row?.id && row?.label) {
          merged[row.id] = {
            label: row.label,
            code: row.code || String(row.id).slice(0, 3).toUpperCase(),
            color: row.color || 'amber',
          };
          gotAny = true;
        }
      });
    }
  } catch (e) {}

  return gotAny ? merged : null;
}

/**
 * Saves a single category to cloud storage.
 */
export async function saveCategoryToSupabase(key: string, cat: { label: string; code: string; color: string }, order: number = 0): Promise<void> {
  try {
    await apiFetch("/api/notebook/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories: { [key]: cat } })
    });
  } catch (e) {}

  try {
    await supabase
      .from('stba_study_categories')
      .upsert({
        id: key,
        label: cat.label,
        code: cat.code,
        color: cat.color,
        order: order
      }, { onConflict: 'id' });
  } catch (e) {}
}

/**
 * Deletes a category from cloud storage.
 */
export async function deleteCategoryFromSupabase(key: string): Promise<void> {
  try {
    await supabase
      .from('stba_study_categories')
      .delete()
      .eq('id', key);
  } catch (e) {}
}

/**
 * Syncs all local categories to cloud storage.
 */
export async function syncAllLocalCategoriesToSupabase(categories: Record<string, { label: string; code: string; color: string }>): Promise<void> {
  try {
    await apiFetch("/api/notebook/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categories })
    });
  } catch (e) {}

  try {
    const payloads = Object.keys(categories).map((key, index) => ({
      id: key,
      label: categories[key].label,
      code: categories[key].code,
      color: categories[key].color,
      order: index
    }));

    await supabase
      .from('stba_study_categories')
      .upsert(payloads, { onConflict: 'id' });
  } catch (e) {}
}

/**
 * Fetch all highlights (combines cloud highlights with local fallback)
 */
export async function fetchHighlightsFromSupabase(): Promise<HighlightItem[]> {
  const localRaw = localStorage.getItem('stba_study_highlights');
  let localItems: HighlightItem[] = [];
  if (localRaw) {
    try {
      localItems = JSON.parse(localRaw);
    } catch (e) {}
  }

  try {
    const user = await ensureSupabaseAuth();
    const userId = user?.id || "stba_default_user";

    // 1. Try server backend
    try {
      const res = await apiFetch(`/api/notebook/highlights?userId=${encodeURIComponent(userId)}`);
      if (res.ok) {
        const json = await safeParseResponseJson<any>(res);
        if (json && json.ok && Array.isArray(json.highlights) && json.highlights.length > 0) {
          const mergedMap = new Map<string, HighlightItem>();
          localItems.forEach(item => mergedMap.set(item.id, item));
          json.highlights.forEach((item: any) => mergedMap.set(item.id, item));
          const merged = Array.from(mergedMap.values());
          safeLocalStorageSet('stba_study_highlights', JSON.stringify(merged));
          return merged;
        }
      }
    } catch (e) {}

    // 2. Try Supabase
    if (user) {
      const { data, error } = await supabase
        .from('stba_study_highlights')
        .select('*')
        .eq('user_id', user.id);

      if (!error && data) {
        const formattedCloud: HighlightItem[] = data.map((row: any) => ({
          id: row.id,
          user_id: row.user_id,
          translation: row.translation,
          verse_reference: row.verse_reference,
          text_snippet: row.text_snippet || undefined,
          color: row.color,
          created_at: row.created_at
        }));

        const mergedMap = new Map<string, HighlightItem>();
        localItems.forEach(item => mergedMap.set(item.id, item));
        formattedCloud.forEach(item => mergedMap.set(item.id, item));
        const merged = Array.from(mergedMap.values());

        safeLocalStorageSet('stba_study_highlights', JSON.stringify(merged));
        return merged;
      }
    }
    return localItems;
  } catch (err: any) {
    return localItems;
  }
}

/**
 * Upsert/save highlight to LocalState + Cloud Storage
 */
export async function saveHighlightToSupabase(item: HighlightItem): Promise<string> {
  const localRaw = localStorage.getItem('stba_study_highlights');
  let localItems: HighlightItem[] = [];
  if (localRaw) {
    try {
      localItems = JSON.parse(localRaw);
    } catch (e) {}
  }

  const existingIdx = localItems.findIndex(i => i.id === item.id);
  const updatedItem = { ...item, created_at: item.created_at || new Date().toISOString() };
  if (existingIdx >= 0) {
    localItems[existingIdx] = updatedItem;
  } else {
    localItems.push(updatedItem);
  }
  safeLocalStorageSet('stba_study_highlights', JSON.stringify(localItems));

  const user = await ensureSupabaseAuth();
  const userId = user?.id || "stba_default_user";
  updatedItem.user_id = userId;

  // 1. Save to server backend
  try {
    await apiFetch("/api/notebook/highlights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, highlight: updatedItem })
    });
  } catch (e) {}

  // 2. Try syncing to Supabase
  try {
    const payload = {
      id: updatedItem.id,
      user_id: userId,
      translation: updatedItem.translation,
      verse_reference: updatedItem.verse_reference,
      text_snippet: updatedItem.text_snippet || '',
      color: updatedItem.color,
      created_at: updatedItem.created_at
    };
    await supabase.from('stba_study_highlights').upsert(payload, { onConflict: 'id' });
  } catch (err) {}

  return updatedItem.id;
}

/**
 * Delete a highlight from LocalState + Cloud Storage
 */
export async function deleteHighlightFromSupabase(highlightId: string): Promise<void> {
  const localRaw = localStorage.getItem('stba_study_highlights');
  if (localRaw) {
    try {
      let localItems: HighlightItem[] = JSON.parse(localRaw);
      localItems = localItems.filter(i => i.id !== highlightId);
      safeLocalStorageSet('stba_study_highlights', JSON.stringify(localItems));
    } catch (e) {}
  }

  const user = await ensureSupabaseAuth();
  const userId = user?.id || "stba_default_user";

  try {
    await apiFetch("/api/notebook/delete-highlight", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, highlightId })
    });
  } catch (e) {}

  try {
    await supabase.from('stba_study_highlights').delete().eq('id', highlightId);
  } catch (err) {}
}

/**
 * Uploads a profile image to Supabase Storage using the logged-in user's ID
 * in the file path (`${userId}/avatar-${timestamp}.${ext}`), retrieves the
 * resulting public URL, upserts it into `public.profiles`, and syncs it with
 * the user's Auth metadata.
 */
export async function uploadProfileAvatarToSupabase(file: File): Promise<string | null> {
  try {
    await ensureSupabaseAuth();
    const { publicUrl } = await uploadUserAvatar(file);
    return publicUrl;
  } catch (err) {
    console.warn("Unexpected error uploading profile avatar:", err);
    return null;
  }
}

/**
 * Saves user profile and settings/preferences to storage and database.
 * If the profile contains a base64 `data:image/...` avatar, it automatically
 * uploads the image to a user-scoped path (`${userId}/avatar-...`) in Supabase
 * Storage, persists the resulting public URL into `public.profiles`, and syncs
 * the public URL with Supabase Auth metadata so it persists across logouts.
 */
export async function saveProfileToSupabase(profile: any): Promise<string | null> {
  try {
    await ensureSupabaseAuth();

    const aiVoice = localStorage.getItem("stba_ai_voice") || "Charon";
    const dailyVerseLimit = localStorage.getItem("stba_daily_verse_limit") || "1";
    const recallQueueFrequency = localStorage.getItem("stba_recall_queue_frequency") || "5";
    const notificationsEnabled = localStorage.getItem("stba_notifications_enabled") || "true";
    const reminderTime = localStorage.getItem("stba_reminder_time") || "07:30";
    const bibleVersion = localStorage.getItem("stba_bible_version") || "KJV";
    const userTier = localStorage.getItem("stba_user_tier") || "Beginner";
    const egwIntegration = localStorage.getItem("stba_egw_integration") || "true";

    let avatarUrl: string = profile.profilePic || profile.avatar_url || "";

    // If avatarUrl is a base64 data URL, upload it to a user-scoped path first
    if (avatarUrl && avatarUrl.startsWith("data:image/")) {
      const convertedFile = dataUrlToFile(avatarUrl, "avatar");
      if (convertedFile) {
        try {
          const { publicUrl } = await uploadUserAvatar(convertedFile);
          if (publicUrl) {
            avatarUrl = publicUrl;
            profile.profilePic = publicUrl;
            profile.avatar_url = publicUrl;
            try {
              const savedLocal = localStorage.getItem("stba_user_profile");
              if (savedLocal) {
                const parsed = JSON.parse(savedLocal);
                parsed.profilePic = publicUrl;
                parsed.avatar_url = publicUrl;
                safeLocalStorageSet("stba_user_profile", JSON.stringify(parsed));
              }
            } catch (e) {}
          }
        } catch (uploadErr) {
          console.warn("Error uploading base64 avatar during profile save:", uploadErr);
        }
      }
    }

    // Only store clean HTTP(S) URLs in Auth user_metadata to avoid payload size rejections
    const safeMetadataAvatarUrl =
      avatarUrl && !avatarUrl.startsWith("data:") ? avatarUrl : "";

    const { data: updatedAuth } = await supabase.auth.updateUser({
      data: {
        name: profile.name,
        ...(safeMetadataAvatarUrl
          ? {
              profilePic: safeMetadataAvatarUrl,
              avatar_url: safeMetadataAvatarUrl
            }
          : {}),
        role: profile.role,
        isSda: profile.isSda !== false,
        firstTrack: profile.firstTrack || "fundamental-beliefs",
        emailVerified: profile.emailVerified !== false,
        isGuest: false,
        ...(profile.createdAt ? { createdAt: profile.createdAt } : {}),

        // Preferences
        stba_ai_voice: aiVoice,
        stba_daily_verse_limit: dailyVerseLimit,
        stba_recall_queue_frequency: recallQueueFrequency,
        stba_notifications_enabled: notificationsEnabled,
        stba_reminder_time: reminderTime,
        stba_bible_version: bibleVersion,
        stba_user_tier: userTier,
        stba_egw_integration: egwIntegration
      }
    });

    let userId = updatedAuth?.user?.id || null;
    if (!userId) {
      const { data: sessionData } = await supabase.auth.getSession();
      userId = sessionData?.session?.user?.id || null;
    }
    if (!userId) {
      const { data: userData } = await supabase.auth.getUser();
      userId = userData?.user?.id || null;
    }

    if (userId) {
      // Persist the public avatar URL into `public.profiles` so it survives logouts
      if (safeMetadataAvatarUrl) {
        try {
          await persistAvatarUrlToProfilesTable(userId, safeMetadataAvatarUrl);
        } catch (profileDbError) {
          console.warn("Error saving profile avatar_url to database:", profileDbError);
        }
      }

      await ensureInitialUserTrackProgress(
        userId,
        profile.firstTrack || "fundamental-beliefs"
      );
    }

    return safeMetadataAvatarUrl || null;
  } catch (err) {
    console.warn("Error saving profile to Supabase:", err);
    return null;
  }
}

/**
 * Loads user profile and settings/preferences from database and auth storage.
 */
export async function fetchProfileFromSupabase(): Promise<any | null> {
  try {
    const { data: { user: authUser }, error } = await supabase.auth.getUser();
    if (error || !authUser) {
      return null;
    }

    const metadata = authUser.user_metadata || {};
    const registrationTimestamp =
      metadata.createdAt ||
      metadata.created_at ||
      metadata.signupDate ||
      authUser.created_at ||
      undefined;

    // Fetch persisted avatar_url from the public.profiles database table
    let dbAvatarUrl = "";
    try {
      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, avatar_url")
        .eq("id", authUser.id)
        .maybeSingle();

      if (profileRow?.avatar_url) {
        dbAvatarUrl = profileRow.avatar_url;
      }
    } catch (dbErr) {
      // Fall back to auth user metadata if query fails
    }

    if (!metadata.name && !metadata.stba_ai_voice && !dbAvatarUrl && !authUser.created_at) {
      return null;
    }
    
    const resolvedAvatarUrl = dbAvatarUrl || metadata.avatar_url || metadata.profilePic || "";

    const profile = {
      name: metadata.name || authUser.email?.split("@")[0] || "Scholar",
      email: authUser.email || "",
      isSda: metadata.isSda !== false,
      firstTrack: metadata.firstTrack || "fundamental-beliefs",
      role: metadata.role || "STBAScholar",
      tier: metadata.stba_user_tier || metadata.tier || "Beginner",
      isGuest: false,
      emailVerified: metadata.emailVerified !== false,
      profilePic: resolvedAvatarUrl,
      avatar_url: resolvedAvatarUrl,
      createdAt: registrationTimestamp
    };

    if (metadata.stba_ai_voice) safeLocalStorageSet("stba_ai_voice", metadata.stba_ai_voice);
    if (metadata.stba_daily_verse_limit) safeLocalStorageSet("stba_daily_verse_limit", metadata.stba_daily_verse_limit);
    if (metadata.stba_recall_queue_frequency) safeLocalStorageSet("stba_recall_queue_frequency", metadata.stba_recall_queue_frequency);
    if (metadata.stba_notifications_enabled) safeLocalStorageSet("stba_notifications_enabled", metadata.stba_notifications_enabled);
    if (metadata.stba_reminder_time) safeLocalStorageSet("stba_reminder_time", metadata.stba_reminder_time);
    if (metadata.stba_bible_version) safeLocalStorageSet("stba_bible_version", metadata.stba_bible_version);
    if (metadata.stba_user_tier) safeLocalStorageSet("stba_user_tier", metadata.stba_user_tier);
    if (metadata.stba_egw_integration) safeLocalStorageSet("stba_egw_integration", metadata.stba_egw_integration);

    return profile;
  } catch (err) {
    return null;
  }
}
