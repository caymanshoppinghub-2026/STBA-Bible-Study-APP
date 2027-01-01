import { recordDevotionalLogout, clearLocalStudyTelemetryForAccountSwitch } from "../utils/devotionalCycleTracker";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { UserAccount, Track, Scripture, SubscriptionTier } from "../types";
import { saveProfileToSupabase, fetchProfileFromSupabase } from "../lib/notebookSync";
import { supabase } from "../lib/supabase";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";
import { safeLocalStorageSet } from "../utils/safeStorage";

export interface UpgradeModalState {
  isOpen: boolean;
  requiredTier: "Scholar" | "Leader";
  featureName?: string;
}

interface AppContextType {
  user: UserAccount | null;
  setUser: (u: UserAccount | null) => void;
  userTier: SubscriptionTier;
  setUserTier: (tier: SubscriptionTier, billingCycle?: "monthly" | "annual") => void;
  hasTierAccess: (requiredTier: SubscriptionTier) => boolean;
  upgradeModalState: UpgradeModalState;
  openUpgradeModal: (requiredTier?: "Scholar" | "Leader", featureName?: string) => void;
  closeUpgradeModal: () => void;
  completedVerseIds: string[];
  addCompletedVerseId: (id: string) => void;
  selectedTrackId: string;
  setSelectedTrackId: (id: string) => void;
  trackStatsAllowed: boolean;
  verifyUserEmail: (code?: string) => Promise<boolean>;
  favoriteScriptures: Scripture[];
  toggleFavoriteScriptures: (scripture: Scripture) => void;
  isFavoriteScripture: (id: string) => boolean;
  updateFavoriteScriptureNotes: (id: string, notes: string) => void;
  activeConfetti: { active: boolean; reason: 'notebook' | 'track' | 'search' | 'recall' | 'teach' | ''; message: string } | null;
  showConfetti: (reason: 'notebook' | 'track' | 'search' | 'recall' | 'teach', customMsg?: string) => void;
  closeConfetti: () => void;
  isBottomBarVisible: boolean;
  setIsBottomBarVisible: (visible: boolean) => void;
  resetBottomBarTimer: (delay?: number) => void;
  logOut: () => void;
}

const TIER_RANK: Record<SubscriptionTier, number> = {
  Beginner: 0,
  Scholar: 1,
  Leader: 2,
};

function normalizeTier(raw?: string | null): SubscriptionTier {
  if (!raw) return "Beginner";
  const lower = raw.toLowerCase();
  if (lower.includes("leader")) return "Leader";
  if (lower.includes("scholar")) return "Scholar";
  return "Beginner";
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // User state: strictly initialized from Supabase live session, never stale mock data
  const [user, setUserState] = useState<UserAccount | null>(null);

  // Strict subscription tier resolution: defaults to "Beginner" unless live Supabase metadata specifies otherwise
  const [userTier, setUserTierState] = useState<SubscriptionTier>("Beginner");

  const [upgradeModalState, setUpgradeModalState] = useState<UpgradeModalState>({
    isOpen: false,
    requiredTier: "Scholar",
    featureName: undefined,
  });

  const setUserTier = useCallback((tier: SubscriptionTier, billingCycle: "monthly" | "annual" = "monthly") => {
    const normalized = normalizeTier(tier);
    setUserTierState(normalized);
    safeLocalStorageSet("stba_user_tier", normalized.toLowerCase());

    const entitlement = {
      tier: normalized,
      verified: normalized !== "Beginner",
      billingCycle,
      updatedAt: new Date().toISOString(),
    };
    safeLocalStorageSet("stba_tier_entitlement_v1", JSON.stringify(entitlement));

    setUserState((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, tier: normalized };
      safeLocalStorageSet("stba_user_profile", JSON.stringify(updated));
      if (!updated.isGuest) {
        if (typeof navigator !== "undefined" && navigator.onLine) {
          saveProfileToSupabase(updated);
        } else {
          safeLocalStorageSet("stba_pending_tier_sync", JSON.stringify(entitlement));
        }
      }
      return updated;
    });

    window.dispatchEvent(new CustomEvent("stba-tier-updated", { detail: { tier: normalized } }));
  }, []);

  const hasTierAccess = useCallback(
    (requiredTier: SubscriptionTier): boolean => {
      return TIER_RANK[userTier] >= TIER_RANK[requiredTier];
    },
    [userTier]
  );

  const openUpgradeModal = useCallback((requiredTier: "Scholar" | "Leader" = "Scholar", featureName?: string) => {
    setUpgradeModalState({
      isOpen: true,
      requiredTier,
      featureName,
    });
  }, []);

  const closeUpgradeModal = useCallback(() => {
    setUpgradeModalState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  // Listen globally for 'open-stba-upgrade-modal' custom events & offline-to-online tier sync
  useEffect(() => {
    const handleOpenUpgradeEvent = (evt: Event) => {
      const customEvt = evt as CustomEvent<{ requiredTier?: "Scholar" | "Leader"; featureName?: string }>;
      const reqTier = customEvt.detail?.requiredTier || "Scholar";
      const feat = customEvt.detail?.featureName;
      openUpgradeModal(reqTier, feat);
    };

    const handleOnlineSync = () => {
      try {
        const pendingSync = localStorage.getItem("stba_pending_tier_sync");
        const savedProfile = localStorage.getItem("stba_user_profile");
        if (pendingSync && savedProfile) {
          const parsedProfile = JSON.parse(savedProfile);
          if (parsedProfile && !parsedProfile.isGuest) {
            saveProfileToSupabase(parsedProfile);
            localStorage.removeItem("stba_pending_tier_sync");
          }
        }
      } catch (e) {}
    };

    window.addEventListener("open-stba-upgrade-modal", handleOpenUpgradeEvent);
    window.addEventListener("online", handleOnlineSync);
    return () => {
      window.removeEventListener("open-stba-upgrade-modal", handleOpenUpgradeEvent);
      window.removeEventListener("online", handleOnlineSync);
    };
  }, [openUpgradeModal]);

  // Live completed verses: strictly loaded from Supabase track_progress and active_recall_mastery
  const [completedVerseIds, setCompletedVerseIds] = useState<string[]>([]);

  const [selectedTrackId, setSelectedTrackId] = useState<string>(() => {
    return localStorage.getItem("stba_selected_track") || "fundamental-beliefs";
  });

  const [favoriteScriptures, setFavoriteScriptures] = useState<Scripture[]>(() => {
    const saved = localStorage.getItem("stba_favorite_scriptures");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return [];
      }
    }
    return [];
  });

  const toggleFavoriteScriptures = (scripture: Scripture) => {
    setFavoriteScriptures((prev) => {
      const exists = prev.some((s) => s.id === scripture.id);
      let next;
      if (exists) {
        next = prev.filter((s) => s.id !== scripture.id);
      } else {
        next = [...prev, scripture];
      }
      safeLocalStorageSet("stba_favorite_scriptures", JSON.stringify(next));
      return next;
    });
  };

  const isFavoriteScripture = (id: string) => {
    return favoriteScriptures.some((s) => s.id === id);
  };

  const updateFavoriteScriptureNotes = (id: string, notes: string) => {
    setFavoriteScriptures((prev) => {
      const next = prev.map((s) => s.id === id ? { ...s, notes } : s);
      safeLocalStorageSet("stba_favorite_scriptures", JSON.stringify(next));
      return next;
    });
  };

  const setUser = (u: UserAccount | null) => {
    const prevEmail = user?.email?.toLowerCase().trim() || "";
    const nextEmail = u?.email?.toLowerCase().trim() || "";
    if (u && prevEmail && nextEmail && prevEmail !== nextEmail) {
      setCompletedVerseIds([]);
      setFavoriteScriptures([]);
      localStorage.removeItem("stba_elder_welcomed_login_session_v1");
    }
    setUserState(u);
    if (u) {
      if (u.tier) {
        const normalized = normalizeTier(u.tier);
        setUserTierState(normalized);
        safeLocalStorageSet("stba_user_tier", normalized.toLowerCase());
      }
      safeLocalStorageSet("stba_user_profile", JSON.stringify(u));
      if (!u.isGuest) {
        saveProfileToSupabase(u);
      }
    } else {
      localStorage.removeItem("stba_user_profile");
      localStorage.removeItem("stba_completed_verses");
      localStorage.removeItem("stba_tracks_progress");
      localStorage.removeItem("stba_reflections");
      localStorage.removeItem("stba_reflections_detailed");
      localStorage.removeItem("stba_ss_is_imported");
      localStorage.removeItem("stba_ss_daily_lessons");
      localStorage.removeItem("stba_ss_deck_cards");
      localStorage.removeItem("stba_memory_vault_list");
      localStorage.removeItem("stba_tier_entitlement_v1");
      localStorage.removeItem("stba_elder_welcomed_login_session_v1");
      safeLocalStorageSet("stba_user_tier", "beginner");
      setUserTierState("Beginner");
      try {
        if (typeof sessionStorage !== "undefined") {
          sessionStorage.removeItem("stba_ss_welcomed");
          Object.keys(sessionStorage).forEach((k) => {
            if (k.startsWith("stba_ss_welcomed")) {
              sessionStorage.removeItem(k);
            }
          });
        }
      } catch (e) {}
      setCompletedVerseIds([]);
      setFavoriteScriptures([]);
    }
  };

  // Strictly initialize user state, tier, and studied verses directly from Supabase upon login & app initialization
  useEffect(() => {
    let isMounted = true;

    const initializeFromSupabase = async (sessionUser?: any) => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const authUser = sessionUser || session?.user;

        if (!authUser) {
          // Preserve a newly verified sign-up user profile if Supabase session confirmation is still pending
          try {
            const savedProfileRaw = localStorage.getItem("stba_user_profile");
            if (savedProfileRaw) {
              const savedProfile = JSON.parse(savedProfileRaw);
              if (savedProfile?.email && savedProfile?.emailVerified && !savedProfile?.isGuest) {
                if (isMounted) {
                  setUserState(savedProfile);
                  setUserTierState(normalizeTier(savedProfile.tier));
                }
                return;
              }
            }
          } catch {}

          if (isMounted) {
            setUserState(null);
            setUserTierState("Beginner");
            setCompletedVerseIds([]);
          }
          return;
        }

        // Fetch live profile directly from Supabase
        const remoteProfile = await fetchProfileFromSupabase();
        const meta = authUser.user_metadata || {};
        const registrationTimestamp =
          meta.createdAt ||
          meta.created_at ||
          meta.signupDate ||
          authUser.created_at ||
          remoteProfile?.createdAt ||
          undefined;

        const liveUser: UserAccount = remoteProfile
          ? {
              ...remoteProfile,
              createdAt: registrationTimestamp
            }
          : {
              name: meta.name || authUser.email?.split("@")[0] || "Scholar",
              email: authUser.email || "",
              isSda: meta.isSda !== false,
              firstTrack: meta.firstTrack || "fundamental-beliefs",
              role: meta.role || "STBAScholar",
              tier: normalizeTier(meta.stba_user_tier || meta.tier || "Beginner"),
              isGuest: false,
              emailVerified: !!authUser.email_confirmed_at || meta.emailVerified !== false,
              profilePic: meta.profilePic || "",
              createdAt: registrationTimestamp
            };

        if (isMounted) {
          setUserState(liveUser);
          const resolvedTier = normalizeTier(liveUser.tier);
          setUserTierState(resolvedTier);
          safeLocalStorageSet("stba_user_tier", resolvedTier.toLowerCase());
          safeLocalStorageSet("stba_user_profile", JSON.stringify(liveUser));
        }

        // Strictly fetch live studied/completed texts directly from Supabase track_progress & active_recall_mastery
        const { data: trackData } = await supabase
          .from("track_progress")
          .select("studied_texts")
          .eq("user_id", authUser.id);

        const { data: recallData } = await supabase
          .from("active_recall_mastery")
          .select("verse_reference, mastery_level, attempts")
          .eq("user_id", authUser.id);

        const liveCompletedSet = new Set<string>();
        if (trackData && Array.isArray(trackData)) {
          trackData.forEach((row: any) => {
            if (Array.isArray(row.studied_texts)) {
              row.studied_texts.forEach((txt: string) => liveCompletedSet.add(txt));
            }
          });
        }
        if (recallData && Array.isArray(recallData)) {
          recallData.forEach((row: any) => {
            if (row.verse_reference && (row.mastery_level >= 2 || (row.attempts && row.attempts > 0))) {
              liveCompletedSet.add(row.verse_reference);
            }
          });
        }

        // Strictly fetch live study notes directly from Supabase stba_study_notes
        const { data: notesData } = await supabase
          .from("stba_study_notes")
          .select("*")
          .eq("user_id", authUser.id)
          .order("order", { ascending: true });

        localStorage.removeItem("stba_notebook_notes");
        localStorage.removeItem("stba_study_notes");
        localStorage.removeItem("stba_has_completed_session");
        localStorage.removeItem("stba_study_streak_count");

        if (notesData && Array.isArray(notesData) && notesData.length > 0) {
          const syncedNotes = notesData.map((row: any, idx: number) => ({
            id: row.id,
            title: row.title || "Untitled Note",
            summary: row.summary || "",
            content: row.content || "",
            category: row.category || "theology",
            scriptureTags: row.scripture_tags || [],
            createdAt: row.created_at || new Date().toISOString(),
            updatedAt: row.updated_at || new Date().toISOString(),
            isFavorite: !!row.is_favorite,
            children: Array.isArray(row.children) ? row.children : [],
            order: typeof row.order === "number" ? row.order : idx,
            expanded: false
          }));
          safeLocalStorageSet("stba_notebook_notes_v2", JSON.stringify(syncedNotes));
        } else {
          safeLocalStorageSet("stba_notebook_notes_v2", JSON.stringify([]));
        }

        if (isMounted) {
          setCompletedVerseIds(Array.from(liveCompletedSet));
          window.dispatchEvent(new Event("stba-activity-recorded"));
        }
      } catch (err) {
        console.warn("Error strictly initializing user state from Supabase:", err);
        if (isMounted) {
          setUserState(null);
          setCompletedVerseIds([]);
        }
      }
    };

    let hasInitializedMount = false;
    initializeFromSupabase().finally(() => {
      hasInitializedMount = true;
    });

    // Listen for live Supabase Auth state transitions
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "INITIAL_SESSION") return;
      if (event === "SIGNED_IN" && !hasInitializedMount) return;
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        await initializeFromSupabase(session?.user);
      } else if (event === "SIGNED_OUT") {
        if (isMounted) {
          setUserState(null);
          setUserTierState("Beginner");
          setCompletedVerseIds([]);
          localStorage.removeItem("stba_user_profile");
          localStorage.removeItem("stba_completed_verses");
        }
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const addCompletedVerseId = (id: string) => {
    if (!user || !user.emailVerified) {
      console.warn("STBA Guardian: Stats tracking blocked. Email verification is required.");
      return;
    }
    setCompletedVerseIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      safeLocalStorageSet("stba_completed_verses", JSON.stringify(next));
      return next;
    });
  };

  const verifyUserEmail = async (code?: string): Promise<boolean> => {
    if (!user) return false;
    try {
      const response = await apiFetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, code })
      });
      if (response.ok) {
        const data = await safeParseResponseJson<any>(response);
        if (!data || data.success === false) {
          return false;
        }
        const updatedUser = { ...user, emailVerified: true };
        setUser(updatedUser);
        
        const saved = localStorage.getItem("stba_completed_verses");
        if (saved) {
          try {
            setCompletedVerseIds(JSON.parse(saved));
          } catch (err) {}
        }
        return true;
      } else {
        const errData = (await safeParseResponseJson<any>(response)) || {};
        console.warn("[STBA AUTH] Verification failed:", errData.error || "Invalid response");
        return false;
      }
    } catch (e) {
      console.error("[STBA AUTH MODULE] Email verification dispatch failed:", e);
      return false;
    }
  };

  const [activeConfetti, setActiveConfetti] = useState<{ active: boolean; reason: 'notebook' | 'track' | 'search' | 'recall' | 'teach' | ''; message: string } | null>(null);

  const showConfetti = (reason: 'notebook' | 'track' | 'search' | 'recall' | 'teach', customMsg?: string) => {
    const storageKey = `stba_first_${reason}_celebrated`;
    const alreadyCelebrated = localStorage.getItem(storageKey);
    if (alreadyCelebrated === "true") {
      return;
    }

    safeLocalStorageSet(storageKey, "true");

    let message = customMsg || "";
    if (!message) {
      switch (reason) {
        case 'notebook':
          message = "Praise God! You have established your very first Scripture Notebook! This holy journal will serve as a sanctuary for your exegetical observations, deep-dives into biblical covenants, and reflections on the character of God.";
          break;
        case 'track':
          message = "Congratulations! You have completed your first discipleship Study Track! By systematically mastering these lessons, you are arming your mind with defensive truths to stand firm and share God's everlasting gospel with a searching world.";
          break;
        case 'search':
          message = "Amen! You have completed your first active Scripture Search in the STBA Word engine! Navigating line-upon-line, here a little and there a little, is how we allow God's word to unfold and guide our paths.";
          break;
        case 'recall':
          message = "Incredible work! You have completed your first Verbatim Active Recall session! Committing the precise Word of God to the storage of your memory is the ultimate defensive armor in times of distress and trial.";
          break;
        case 'teach':
          message = "Hallelujah! You have finished your first Teach It training session! Guiding others, preparing outlines, and explaining the sanctuary, Sabbath, or salvation in clear ways is how we fulfill the commission to 'teach others who will teach others'.";
          break;
      }
    }

    setActiveConfetti({
      active: true,
      reason,
      message
    });
  };

  const [isBottomBarVisible, setIsBottomBarVisible] = useState(true);
  const bottomBarTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  const resetBottomBarTimer = (delay = 4000) => {
    if (bottomBarTimerRef.current) clearTimeout(bottomBarTimerRef.current);
    bottomBarTimerRef.current = setTimeout(() => {
      setIsBottomBarVisible(false);
    }, delay);
  };

  const closeConfetti = () => {
    setActiveConfetti(null);
  };

  useEffect(() => {
    safeLocalStorageSet("stba_selected_track", selectedTrackId);
  }, [selectedTrackId]);

  const trackStatsAllowed = !!(user && user.emailVerified);

  const logOut = () => {
    recordDevotionalLogout(user?.email);
    clearLocalStudyTelemetryForAccountSwitch();
    setUser(null);
    setUserTierState("Beginner");
    setCompletedVerseIds([]);
    localStorage.removeItem("stba_user_profile");
    localStorage.removeItem("stba_completed_verses");
    localStorage.removeItem("stba_tier_entitlement_v1");
    localStorage.removeItem("stba_vault_session_notes_v1");
    localStorage.removeItem("stba_elder_welcomed_login_session_v1");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("stba-vault-session-cleared"));
    }
    try {
      supabase.auth.signOut().catch(() => {});
    } catch (e) {}
  };

  return (
    <AppContext.Provider
      value={{
        user,
        setUser,
        userTier,
        setUserTier,
        hasTierAccess,
        upgradeModalState,
        openUpgradeModal,
        closeUpgradeModal,
        completedVerseIds,
        addCompletedVerseId,
        selectedTrackId,
        setSelectedTrackId,
        trackStatsAllowed,
        verifyUserEmail,
        favoriteScriptures,
        toggleFavoriteScriptures,
        isFavoriteScripture,
        updateFavoriteScriptureNotes,
        activeConfetti,
        showConfetti,
        closeConfetti,
        isBottomBarVisible,
        setIsBottomBarVisible,
        resetBottomBarTimer,
        logOut
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used within an AppProvider");
  }
  return context;
};

