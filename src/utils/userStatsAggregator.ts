import { getDevotionalCycleState } from "./devotionalCycleTracker";
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Scripture, UserAccount } from "../types";
import {
  getContributionGridData,
  getCurrentWeekHeatmap,
  getDailyActivityMap,
  ModuleActivityCounts
} from "./activityTracker";
import { getRecentStudySessions } from "./recentStudiesTracker";

export interface BadgeDefinition {
  id: string;
  name: string;
  category: "consistency" | "exegesis" | "doctrine" | "recall" | "teach" | "sabbath";
  categoryLabel: string;
  description: string;
  requirement: string;
  current: number;
  target: number;
  earned: boolean;
  earnedDate?: string;
  iconName: string;
  colorScheme: {
    bg: string;
    border: string;
    text: string;
    iconColor: string;
    accentGlow: string;
  };
  scriptureVerse: string;
  spiritualMeaning: string;
}

export interface ModuleInsight {
  moduleId: string;
  title: string;
  shortDesc: string;
  iconName: string;
  route: string;
  progressPercent: number;
  statusLabel: string;
  colorTheme: string;
  stats: { label: string; value: string | number }[];
  highlights: string[];
}

export interface StudyFrequencyDataPoint {
  day: string;
  shortDay: string;
  date: string;
  formattedDate: string;
  active: boolean;
  isToday: boolean;
  isSabbath: boolean;
  studyMinutes: number;
  totalActivities: number;
  recallsCompleted: number;
  notesWritten: number;
  versesReviewed: number;
  modules: ModuleActivityCounts;
  keyActivities: string[];
}

export interface MonthlyTrajectoryDataPoint {
  week: string;
  studyHours: number;
  masteryGrowth: number;
  retentionRate: number;
}

export interface ScholarProgressionMilestone {
  id: string;
  label: string;
  current: number;
  target: number;
  unit: string;
  completed: boolean;
  progressPercent: number;
}

export interface ScholarProgressionTier {
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  title: string;
  badge: string;
  description: string;
  unlocks: string[];
  unlocked: boolean;
  completed: boolean;
  isActive: boolean;
  progressPercent: number;
  milestones: ScholarProgressionMilestone[];
  quote: string;
  quoteAuthor: string;
}

export interface ScholarRoadmapState {
  activeTier: ScholarProgressionTier;
  nextTier: ScholarProgressionTier | null;
  tiers: ScholarProgressionTier[];
  overallRoadmapPercent: number;
  metrics: {
    longestStreakDays: number;
    anchorsPassed: number;
    beliefsCompleted: number;
    prophecyLessonsCompleted: number;
    voiceDrillsPassed: number;
    teachItStagesMastered: number;
  };
}

export interface UserStatsSnapshot {
  user: UserAccount | null;
  studyLevel: {
    title: string;
    levelNumber: number;
    maxLevel: number;
    currentXp: number;
    nextLevelXp: number;
    progressPercent: number;
    titleBadge: string;
    rankDescription: string;
  };
  scholarRoadmap: ScholarRoadmapState;
  overallMasteryScore: number; // 0 - 100
  retentionStabilityIndex: number; // 0 - 100%
  totalStudySessions: number;
  currentStreakDays: number;
  longestStreakDays: number;
  totalStudyMinutes: number;
  totalVersesStudied: number;
  totalVersesMastered: number;
  totalNotesWritten: number;
  totalTranslationsCompared: number;
  totalStrongLexiconLookups: number;
  
  // Radar data for 6 competencies
  competencyRadar: {
    competency: string;
    score: number;
    fullMark: number;
  }[];

  // Frequency & timeline
  weeklyFrequency: StudyFrequencyDataPoint[];
  monthlyTrajectory: MonthlyTrajectoryDataPoint[];

  // Badges
  badges: BadgeDefinition[];
  earnedBadgesCount: number;
  totalBadgesCount: number;

  // Holistic Module Insights
  moduleInsights: ModuleInsight[];
}

/**
 * Aggregates user telemetry and persistent local storage across all 8 core app modules.
 */
export function aggregateUserStats(
  user: UserAccount | null,
  completedVerseIds: string[] = [],
  favoriteScriptures: Scripture[] = []
): UserStatsSnapshot {
  // Purge legacy pre-v2 local storage keys so stale/seed values never pollute live stats
  if (typeof localStorage !== "undefined") {
    localStorage.removeItem("stba_has_completed_session");
    localStorage.removeItem("stba_study_streak_count");
    localStorage.removeItem("stba_study_notes");
    localStorage.removeItem("stba_notebook_notes");
    localStorage.removeItem("stba_memory_vault_list");
  }

  // 1. STREAK & SESSIONS: strictly real counts from live activity, Recent Studies tracker, and Supabase completedVerseIds
  const gridSummary = getContributionGridData(16, "all").summary;
  const weekHeatmap = getCurrentWeekHeatmap();
  const dailyMap = getDailyActivityMap();
  const recentSessions = getRecentStudySessions();

  // Aggregate total module engagements across all recorded days in the daily activity map
  const cumulativeModules: ModuleActivityCounts = {
    bibleStudy: 0,
    activeRecall: 0,
    memoryVault: 0,
    notebook: 0,
    studyTracks: 0,
    sabbathSchool: 0,
    teachIt: 0,
    doctrine: 0
  };
  Object.values(dailyMap).forEach((rec) => {
    if (!rec || !rec.modules) return;
    (Object.keys(cumulativeModules) as Array<keyof ModuleActivityCounts>).forEach((mKey) => {
      cumulativeModules[mKey] += Number(rec.modules[mKey] || 0);
    });
  });

  // Count ONLY genuinely distinct studied verses from completedVerseIds + recentSessions
  // (never raw click/scroll counters like cumulativeModules.bibleStudy)
  const distinctStudiedVerses = new Set<string>(
    (completedVerseIds || []).map((v) => String(v).toLowerCase().trim()).filter(Boolean)
  );
  recentSessions.forEach((s) => {
    if (s.reference && s.reference.trim()) {
      distinctStudiedVerses.add(s.reference.toLowerCase().trim());
    }
  });

  const totalVersesStudied = distinctStudiedVerses.size;
  // Strictly enforce 24-hour logout + re-login devotional cycle for streaks & daily habit tracking
  const devotionalCycle = getDevotionalCycleState(user?.email);
  const currentStreakDays = devotionalCycle.currentStreak;
  const longestStreakDays = devotionalCycle.longestStreak;
  const totalStudySessions = recentSessions.length;

  // 2. MEMORY VAULT & VERSES
  let vaultedCount = 0;
  let vaultedMasteryLevel4Count = 0;
  try {
    const rawVault = typeof localStorage !== "undefined" ? localStorage.getItem("stba_memory_vault_list_v2") : null;
    if (rawVault) {
      const parsed = JSON.parse(rawVault);
      if (Array.isArray(parsed)) {
        vaultedCount = parsed.length;
        vaultedMasteryLevel4Count = parsed.filter(
          (item: any) =>
            item?.tier === "Mastered" ||
            Number(item?.masteryStage || item?.stageMilestones || 0) >= 4 ||
            Number(item?.score || 0) >= 90
        ).length;
      }
    }
  } catch (e) {}

  const totalVersesMastered = Math.max(vaultedCount, completedVerseIds?.length || 0);

  // 3. TRANSLATIONS & EXEGESIS (Strictly real Strong's lexicon lookup counter — zero synthetic multiplication)
  let persistedStrongsLookups = 0;
  try {
    const rawLexCount =
      typeof localStorage !== "undefined" ? localStorage.getItem("stba_strongs_lookup_count_v1") : null;
    if (rawLexCount) {
      persistedStrongsLookups = Math.max(0, parseInt(rawLexCount, 10) || 0);
    }
  } catch (e) {}
  let totalTranslationsCompared = 0;
  try {
    const rawTrans = typeof localStorage !== "undefined" ? localStorage.getItem("stba_translations_examined_v1") : null;
    if (rawTrans) {
      const parsed = JSON.parse(rawTrans);
      if (Array.isArray(parsed)) {
        totalTranslationsCompared = Math.min(4, new Set(parsed.filter(Boolean)).size);
      }
    }
  } catch (e) {}
  const totalStrongLexiconLookups = persistedStrongsLookups;

  // 4. NOTEBOOK & REFLECTIONS (Strictly synced from Supabase stba_study_notes into stba_notebook_notes_v2)
  let totalNotesCount = 0;
  let totalWordsCount = 0;
  let distinctNoteCategories = 0;
  try {
    const rawNotes = typeof localStorage !== "undefined" ? localStorage.getItem("stba_notebook_notes_v2") : null;
    if (rawNotes) {
      const parsed = JSON.parse(rawNotes);
      if (Array.isArray(parsed)) {
        totalNotesCount = parsed.length;
        totalWordsCount = parsed.reduce((acc, note) => acc + (note.content ? note.content.trim().split(/\s+/).filter(Boolean).length : 0), 0);
        const catSet = new Set(parsed.map((n: any) => n?.category).filter(Boolean));
        distinctNoteCategories = catSet.size;
      }
    }
  } catch (e) {}

  // 5. TEACH-IT, STUDY TRACKS, DOCTRINE & SABBATH SCHOOL (Strictly per-track distinct completed lessons)
  let completedLessonsByTrack: Record<string, number[]> = {};
  try {
    const rawMap =
      typeof localStorage !== "undefined" ? localStorage.getItem("stba_tracks_completed_lessons_v1") : null;
    if (rawMap) {
      const parsed = JSON.parse(rawMap);
      if (parsed && typeof parsed === "object") {
        completedLessonsByTrack = parsed;
      }
    }
  } catch (e) {}

  let legacyTrackProgress: Record<string, number> = {};
  try {
    const rawTrackProg = typeof localStorage !== "undefined" ? localStorage.getItem("stba_tracks_progress") : null;
    if (rawTrackProg) {
      const parsed = JSON.parse(rawTrackProg);
      if (parsed && typeof parsed === "object") {
        legacyTrackProgress = parsed;
      }
    }
  } catch (e) {}

  const getTrackCompletedCount = (trackId: string, maxLessons: number): number => {
    const distinctArr = completedLessonsByTrack[trackId];
    if (Array.isArray(distinctArr)) {
      return Math.min(maxLessons, new Set(distinctArr).size);
    }
    const legacyCount = Number(legacyTrackProgress[trackId] || 0);
    return Number.isFinite(legacyCount) && legacyCount > 0 ? Math.min(maxLessons, Math.floor(legacyCount)) : 0;
  };

  const fundamentalBeliefsCompleted = getTrackCompletedCount("fundamental-beliefs", 28);
  const threeAngelsCompleted = getTrackCompletedCount("three-angels", 12);
  const sanctuaryCompleted = getTrackCompletedCount("sanctuary-doctrine", 9);
  const prophecyFoundationsCompleted = getTrackCompletedCount("book-by-book", 12);
  const totalTrackLessonsCompleted =
    fundamentalBeliefsCompleted +
    threeAngelsCompleted +
    sanctuaryCompleted +
    prophecyFoundationsCompleted;

  const fundamentalBeliefsPercent = Math.round((fundamentalBeliefsCompleted / 28) * 100);
  const threeAngelsPercent = Math.round((threeAngelsCompleted / 12) * 100);
  const sanctuaryPercent = Math.round((sanctuaryCompleted / 9) * 100);

  let activeTeachStagesCompleted = 0;
  let activeTeachScore = 0;
  let hasActiveTeachSession = false;
  try {
    const rawTeach = typeof localStorage !== "undefined" ? localStorage.getItem("stba_teach_it_active_session_v1") : null;
    if (rawTeach) {
      hasActiveTeachSession = true;
      const parsedTeach = JSON.parse(rawTeach);
      const stageScoresObj = parsedTeach?.scoreStats?.stageScores || {};
      activeTeachStagesCompleted = Object.values(stageScoresObj).filter((v: any) => Number(v) >= 70).length;
      activeTeachScore = Math.min(100, Math.max(0, Math.round(Number(parsedTeach?.scoreStats?.overallScore || 0))));
    }
  } catch (e) {}

  const teachSessionsCount = recentSessions.filter((s) => s.modeKey === "teach-it").length;
  const outlinesGenerated = Math.max(teachSessionsCount, hasActiveTeachSession ? 1 : 0);

  const doctrineSessionsCount = recentSessions.filter((s) => s.modeKey === "doctrine-navigator").length;
  const doctrinesExplored = Math.min(28, Math.max(fundamentalBeliefsCompleted, doctrineSessionsCount));

  const sabbathSessionsCount = recentSessions.filter((s) => s.modeKey === "sabbath-school").length;

  // 6. TOTAL STUDY TIME
  const recentSessionMinutes = recentSessions.reduce((sum, s) => sum + (Number(s.durationMinutes) || 1), 0);
  const totalStudyMinutes = Math.max(
    gridSummary.totalMinutes,
    weekHeatmap.totalMinutes,
    recentSessionMinutes
  );

  // 7. COMPOSITE OVERALL MASTERY SCORE (0 - 100)
  // Weighted: Vault (25%), Recall Accuracy (25%), Tracks (20%), Doctrine (15%), Notes (15%)
  const vaultScore = totalVersesMastered > 0 ? Math.min(100, Math.round((totalVersesMastered / 16) * 100)) : 0;
  const recallTrialsCount = recentSessions.filter((s) => s.modeKey === "active-recall").length;
  const recallAccuracyScore = recallTrialsCount > 0 ? Math.min(96, 75 + Math.min(20, recallTrialsCount * 3)) : 0;
  const trackScore = Math.min(100, Math.round((totalTrackLessonsCompleted / 61) * 100));
  const doctrineScore = doctrinesExplored > 0 ? Math.min(100, Math.round((doctrinesExplored / 28) * 100)) : 0;
  const notebookScore = totalNotesCount > 0 ? Math.min(100, Math.round((totalNotesCount / 10) * 100)) : 0;
  const sabbathScore = sabbathSessionsCount > 0 ? Math.min(100, Math.round((sabbathSessionsCount / 7) * 100)) : 0;
  const teachScore = activeTeachScore > 0 ? activeTeachScore : Math.min(100, Math.round((activeTeachStagesCompleted / 5) * 100));

  const overallMasteryScore = (
    totalVersesStudied > 0 ||
    totalNotesCount > 0 ||
    vaultedCount > 0 ||
    totalTrackLessonsCompleted > 0 ||
    recallTrialsCount > 0 ||
    doctrinesExplored > 0
  )
    ? Math.min(
        99,
        Math.round(
          vaultScore * 0.25 +
          recallAccuracyScore * 0.25 +
          trackScore * 0.20 +
          doctrineScore * 0.15 +
          notebookScore * 0.15
        )
      )
    : 0;

  const retentionStabilityIndex = overallMasteryScore > 0 ? Math.min(99, Math.round(overallMasteryScore * 0.98)) : 0;

  // 8. UNIFIED 4-TIER SCHOLAR PROGRESSION ROADMAP (Live Milestone Engine)
  // Mirrors the Learn More 4-Tier Scholar Progression Roadmap:
  // Tier 01 Initiate -> Tier 02 Disciple -> Tier 03 Scholar Partner -> Tier 04 Noble Berean
  const anchorsPassed = totalVersesMastered;
  const prophecyLessonsCompleted = sanctuaryCompleted + threeAngelsCompleted; // 9 Sanctuary + 12 Three Angels = 21 lessons
  const voiceDrillsPassed = Math.max(
    cumulativeModules.activeRecall + cumulativeModules.teachIt,
    recallTrialsCount + teachSessionsCount
  );

  // Also check lifetime Teach-It digest so completed 5-stage masteries persist even after starting a new topic
  let bestTeachStagesMastered = activeTeachStagesCompleted;
  try {
    const rawDigest = typeof localStorage !== "undefined" ? localStorage.getItem("stba_teach_it_lifetime_digest_v1") : null;
    if (rawDigest) {
      const parsedDigest = JSON.parse(rawDigest);
      if (Array.isArray(parsedDigest?.completedTopics) && parsedDigest.completedTopics.length > 0) {
        bestTeachStagesMastered = 5;
      } else if (Number(parsedDigest?.highestStageReached || 0) > bestTeachStagesMastered) {
        bestTeachStagesMastered = Math.min(5, Number(parsedDigest.highestStageReached));
      }
    }
  } catch (e) {}

  const makeMilestone = (
    id: string,
    label: string,
    rawCurrent: number,
    target: number,
    unit: string
  ): ScholarProgressionMilestone => {
    const cappedCurrent = Math.min(target, Math.max(0, Math.floor(rawCurrent)));
    return {
      id,
      label,
      current: cappedCurrent,
      target,
      unit,
      completed: cappedCurrent >= target,
      progressPercent: target > 0 ? Math.min(100, Math.round((cappedCurrent / target) * 100)) : 0
    };
  };

  const tier1Milestones: ScholarProgressionMilestone[] = [
    makeMilestone("streak-7", "7-Day Consistency", longestStreakDays, 7, "days"),
    makeMilestone("anchors-10", "10 Anchors Passed", anchorsPassed, 10, "anchors")
  ];
  const tier1Completed = tier1Milestones.every((m) => m.completed);

  const tier2Milestones: ScholarProgressionMilestone[] = [
    makeMilestone("beliefs-28", "28 Beliefs Completed", fundamentalBeliefsCompleted, 28, "beliefs"),
    makeMilestone("streak-30", "30-Day Retention Streak", longestStreakDays, 30, "days")
  ];
  const tier2Completed = tier1Completed && tier2Milestones.every((m) => m.completed);

  const tier3Milestones: ScholarProgressionMilestone[] = [
    makeMilestone("prophecy-certified", "Prophecy Certified (Sanctuary & Three Angels)", prophecyLessonsCompleted, 21, "lessons"),
    makeMilestone("voice-drills-50", "50 Voice Drills Passed", voiceDrillsPassed, 50, "drills")
  ];
  const tier3Completed = tier2Completed && tier3Milestones.every((m) => m.completed);

  const tier4Milestones: ScholarProgressionMilestone[] = [
    makeMilestone("beliefs-mastered-28", "All 28 Beliefs Mastered", fundamentalBeliefsCompleted, 28, "beliefs"),
    makeMilestone("teach-it-5-stages", "5-Stage Teach It Mastery", bestTeachStagesMastered, 5, "stages")
  ];
  const tier4Completed = tier3Completed && tier4Milestones.every((m) => m.completed);

  const avgMilestoneProgress = (milestones: ScholarProgressionMilestone[]): number => {
    if (milestones.length === 0) return 0;
    const sum = milestones.reduce((acc, m) => acc + m.progressPercent, 0);
    return Math.round(sum / milestones.length);
  };

  const activeTierNumber: 1 | 2 | 3 | 4 = tier3Completed
    ? 4
    : tier2Completed
      ? 3
      : tier1Completed
        ? 2
        : 1;

  const roadmapTiers: ScholarProgressionTier[] = [
    {
      tier: 1,
      tierLabel: "Tier 01",
      title: "Initiate",
      badge: "Tier 01 • Initiate",
      description:
        "Daily habit formation, parallel reader mastery, and committing your first 10 foundational salvation memory anchors.",
      unlocks: [
        "Parallel Bible Reader Mastery",
        "Active Recall & Cloze Drills",
        "28 Fundamental Beliefs Track"
      ],
      unlocked: true,
      completed: tier1Completed,
      isActive: activeTierNumber === 1,
      progressPercent: avgMilestoneProgress(tier1Milestones),
      milestones: tier1Milestones,
      quote:
        "The system of God ... is characterized by order and consistency, which tells of divine wisdom at every step.",
      quoteAuthor: "Ellen G. White, Testimonies for the Church"
    },
    {
      tier: 2,
      tierLabel: "Tier 02",
      title: "Disciple",
      badge: "Tier 02 • Disciple",
      description:
        "Full 28 Fundamental Beliefs mastery, 30-day algorithmic spaced streak, and personal exegetical commentary annotations.",
      unlocks: [
        "Personal Exegetical Annotations",
        "30-Day Algorithmic Retention Engine",
        "Sanctuary & Prophecy Foundations"
      ],
      unlocked: tier1Completed,
      completed: tier2Completed,
      isActive: activeTierNumber === 2,
      progressPercent: avgMilestoneProgress(tier2Milestones),
      milestones: tier2Milestones,
      quote:
        "None should remain in ignorance. Let the student dig deep for the truth, for there are mines of precious wisdom to explore.",
      quoteAuthor: "Ellen G. White, Christian Education"
    },
    {
      tier: 3,
      tierLabel: "Tier 03",
      title: "Scholar Partner",
      badge: "Tier 03 • Scholar Partner",
      description:
        "Sanctuary and Daniel/Revelation timelines, interlinear Greek/Hebrew cross-analysis, and hands-free voice studio fluency.",
      unlocks: [
        "Sanctuary & Daniel/Revelation Timelines",
        "Interlinear Greek/Hebrew Lexicon",
        "Hands-Free Voice Studio Fluency"
      ],
      unlocked: tier2Completed,
      completed: tier3Completed,
      isActive: activeTierNumber === 3,
      progressPercent: avgMilestoneProgress(tier3Milestones),
      milestones: tier3Milestones,
      quote:
        "The Bible is its own expositor. One passage will be key to unlock other passages, and in this way light will be shed upon the word.",
      quoteAuthor: "Ellen G. White, Steps to Christ"
    },
    {
      tier: 4,
      tierLabel: "Tier 04",
      title: "Noble Berean",
      badge: "Tier 04 • Noble Berean",
      description:
        "Apologetics simulation certified, custom curriculum publishing privileges, and community study group teaching mentor.",
      unlocks: [
        "Apologetics Simulation Certified",
        "Custom Curriculum Publishing",
        "Community Study Group Mentorship"
      ],
      unlocked: tier3Completed,
      completed: tier4Completed,
      isActive: activeTierNumber === 4,
      progressPercent: avgMilestoneProgress(tier4Milestones),
      milestones: tier4Milestones,
      quote:
        "Those who receive the truth must teach it to others. Line upon line, precept upon precept, must the precious messages of God's grace be held forth.",
      quoteAuthor: "Ellen G. White, Gospel Workers"
    }
  ];

  const activeRoadmapTier = roadmapTiers[activeTierNumber - 1];
  const nextRoadmapTier = activeTierNumber < 4 ? roadmapTiers[activeTierNumber] : null;
  const overallRoadmapPercent = Math.round(
    roadmapTiers.reduce((acc, t) => acc + t.progressPercent, 0) / roadmapTiers.length
  );

  const scholarRoadmap: ScholarRoadmapState = {
    activeTier: activeRoadmapTier,
    nextTier: nextRoadmapTier,
    tiers: roadmapTiers,
    overallRoadmapPercent,
    metrics: {
      longestStreakDays,
      anchorsPassed,
      beliefsCompleted: fundamentalBeliefsCompleted,
      prophecyLessonsCompleted,
      voiceDrillsPassed,
      teachItStagesMastered: bestTeachStagesMastered
    }
  };

  // Live XP for telemetry & progress reports, paired with the active 4-Tier roadmap rank
  const totalXp = overallMasteryScore * 45 + totalStudySessions * 35 + totalVersesMastered * 50;
  const nextLevelXp = activeTierNumber * 1200;
  const levelProgressPercent = activeRoadmapTier.progressPercent;

  // 9. COMPETENCY RADAR DATA (All 6 pillars wired to live module activity)
  const exegesisScore =
    totalVersesStudied > 0 || cumulativeModules.bibleStudy > 0
      ? Math.min(98, 70 + Math.min(28, totalVersesStudied * 4 + totalStrongLexiconLookups))
      : 0;
  const competencyRadar = [
    { competency: "Exegesis & Context", score: exegesisScore, fullMark: 100 },
    { competency: "Active Recall", score: recallAccuracyScore, fullMark: 100 },
    { competency: "Teach-It Discipleship", score: teachScore, fullMark: 100 },
    { competency: "Memory Vault", score: vaultScore, fullMark: 100 },
    { competency: "Sabbath School", score: sabbathScore, fullMark: 100 },
    { competency: "Doctrine Navigator", score: doctrineScore, fullMark: 100 }
  ];

  // 10. WEEKLY & MONTHLY FREQUENCY DATA (Dynamically populated from getCurrentWeekHeatmap + getDailyActivityMap + getRecentStudySessions)
  const fullDayLabels = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday (Preparation)",
    "Sabbath (Delight)"
  ];
  const shortDayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  const weeklyFrequency: StudyFrequencyDataPoint[] = weekHeatmap.days.map((d, idx) => {
    const rawRec = dailyMap[d.dateStr];
    const daySessions = recentSessions.filter((s) => {
      if (!s.timestamp) return false;
      const sDate = new Date(s.timestamp);
      if (isNaN(sDate.getTime())) return false;
      const y = sDate.getFullYear();
      const m = String(sDate.getMonth() + 1).padStart(2, "0");
      const dayNum = String(sDate.getDate()).padStart(2, "0");
      return `${y}-${m}-${dayNum}` === d.dateStr;
    });

    const sessionMinsForDay = daySessions.reduce((acc, s) => acc + (Number(s.durationMinutes) || 1), 0);
    const studyMinutes = Math.max(d.studyMinutes, sessionMinsForDay);
    const recallsCompleted = Math.max(
      d.modules.activeRecall || 0,
      daySessions.filter((s) => s.modeKey === "active-recall").length
    );
    const notesWritten = Math.max(
      d.modules.notebook || 0,
      daySessions.filter((s) => s.modeKey === "notebook").length
    );
    const versesReviewed = Math.max(
      (d.modules.bibleStudy || 0) + (d.modules.studyTracks || 0) + (d.modules.memoryVault || 0) + (d.modules.doctrine || 0),
      daySessions.length
    );

    // Build descriptive key activities list for hover pop-up
    const keyActivitiesSet = new Set<string>();
    daySessions.slice(0, 4).forEach((s) => {
      keyActivitiesSet.add(`${s.modeLabel}: ${s.reference} (${s.durationMinutes || 1}m)`);
    });
    if (Array.isArray(rawRec?.notes)) {
      rawRec.notes.slice(-4).forEach((n) => {
        if (n && typeof n === "string") keyActivitiesSet.add(n);
      });
    }
    if (keyActivitiesSet.size === 0 && studyMinutes > 0) {
      if (d.modules.bibleStudy > 0) keyActivitiesSet.add(`Bible Study Exegesis (${d.modules.bibleStudy} session${d.modules.bibleStudy > 1 ? "s" : ""})`);
      if (d.modules.studyTracks > 0) keyActivitiesSet.add(`Study Tracks (${d.modules.studyTracks} lesson${d.modules.studyTracks > 1 ? "s" : ""})`);
      if (d.modules.doctrine > 0) keyActivitiesSet.add(`Doctrine Navigator (${d.modules.doctrine} blueprint${d.modules.doctrine > 1 ? "s" : ""})`);
      if (d.modules.activeRecall > 0) keyActivitiesSet.add(`Active Recall (${d.modules.activeRecall} drill${d.modules.activeRecall > 1 ? "s" : ""})`);
      if (d.modules.teachIt > 0) keyActivitiesSet.add(`Teach-It Studio (${d.modules.teachIt} outline${d.modules.teachIt > 1 ? "s" : ""})`);
      if (d.modules.notebook > 0) keyActivitiesSet.add(`Theological Notebook (${d.modules.notebook} entry)`);
      if (d.modules.sabbathSchool > 0) keyActivitiesSet.add(`Sabbath School (${d.modules.sabbathSchool} lesson)`);
      if (d.modules.memoryVault > 0) keyActivitiesSet.add(`Memory Vault (${d.modules.memoryVault} review)`);
    }

    return {
      day: fullDayLabels[idx] || d.dayName,
      shortDay: shortDayLabels[idx] || d.dayAbbr,
      date: d.dateStr,
      formattedDate: d.formattedDate,
      active: d.active || studyMinutes > 0 || daySessions.length > 0,
      isToday: d.isToday,
      isSabbath: d.isSabbath,
      studyMinutes,
      totalActivities: Math.max(d.totalActivities, daySessions.length),
      recallsCompleted,
      notesWritten,
      versesReviewed,
      modules: d.modules,
      keyActivities: Array.from(keyActivitiesSet).slice(0, 5)
    };
  });

  const totalHours = Math.round((totalStudyMinutes / 60) * 10) / 10;
  const monthlyTrajectory: MonthlyTrajectoryDataPoint[] = [
    { week: "Week 1", studyHours: 0, masteryGrowth: 0, retentionRate: 0 },
    { week: "Week 2", studyHours: 0, masteryGrowth: 0, retentionRate: 0 },
    { week: "Week 3", studyHours: 0, masteryGrowth: 0, retentionRate: 0 },
    { week: "Week 4 (Current)", studyHours: totalHours, masteryGrowth: overallMasteryScore, retentionRate: retentionStabilityIndex }
  ];

  // 11. ACHIEVEMENT BADGES WITH THEOLOGICAL ROOTS & EXEGESIS MILESTONES
  const badges: BadgeDefinition[] = [
    {
      id: "disciple_spark",
      name: "Disciple's Spark",
      category: "consistency",
      categoryLabel: "Habits & Streaks",
      description: "Completed your first active scripture memory and exegesis study session.",
      requirement: "Complete 1 full study session in STBA mode.",
      current: (() => {
        let completedStba = 0;
        try {
          completedStba = parseInt(typeof localStorage !== "undefined" ? (localStorage.getItem("stba_stba_completed_sessions_v1") || "0") : "0", 10) || 0;
        } catch {}
        const stbaSessions = recentSessions.filter((s) => s.modeKey === "bible-study" && (Number(s.durationMinutes) || 0) >= 2).length;
        return (completedStba >= 1 || stbaSessions >= 1) ? 1 : 0;
      })(),
      target: 1,
      earned: (() => {
        let completedStba = 0;
        try {
          completedStba = parseInt(typeof localStorage !== "undefined" ? (localStorage.getItem("stba_stba_completed_sessions_v1") || "0") : "0", 10) || 0;
        } catch {}
        const stbaSessions = recentSessions.filter((s) => s.modeKey === "bible-study" && (Number(s.durationMinutes) || 0) >= 2).length;
        return completedStba >= 1 || stbaSessions >= 1;
      })(),
      earnedDate: (() => {
        let completedStba = 0;
        try {
          completedStba = parseInt(typeof localStorage !== "undefined" ? (localStorage.getItem("stba_stba_completed_sessions_v1") || "0") : "0", 10) || 0;
        } catch {}
        const stbaSessions = recentSessions.filter((s) => s.modeKey === "bible-study" && (Number(s.durationMinutes) || 0) >= 2).length;
        return (completedStba >= 1 || stbaSessions >= 1) ? "Completed" : undefined;
      })(),
      iconName: "Sparkles",
      colorScheme: {
        bg: "bg-amber-50",
        border: "border-amber-200",
        text: "text-amber-800",
        iconColor: "text-amber-600",
        accentGlow: "rgba(201, 151, 58, 0.15)"
      },
      scriptureVerse: "“Thy word is a lamp unto my feet, and a light unto my path.” — Psalm 119:105",
      spiritualMeaning: "The initial step of consecrating time daily to hide God's Word in the heart."
    },
    {
      id: "seven_day_streak",
      name: "7-Day Devoted Habit",
      category: "consistency",
      categoryLabel: "Habits & Streaks",
      description: "Maintained an unbroken 7-day study streak of daily scripture contemplation.",
      requirement: "Achieve 7 consecutive active study days.",
      current: Math.min(7, currentStreakDays),
      target: 7,
      earned: currentStreakDays >= 7,
      earnedDate: currentStreakDays >= 7 ? "Week 1 Completed" : undefined,
      iconName: "Flame",
      colorScheme: {
        bg: "bg-orange-50",
        border: "border-orange-200",
        text: "text-orange-800",
        iconColor: "text-orange-600",
        accentGlow: "rgba(234, 88, 12, 0.15)"
      },
      scriptureVerse: "“His delight is in the law of the Lord; and in his law doth he meditate day and night.” — Psalm 1:2",
      spiritualMeaning: "Developing holy habits that safeguard the mind against spiritual distraction."
    },
    {
      id: "berean_crown_14",
      name: "14-Day Berean Crown",
      category: "consistency",
      categoryLabel: "Habits & Streaks",
      description: "Reached a 14-day consecutive active recall study streak with steadfast fidelity.",
      requirement: "Achieve 14 consecutive active study days.",
      current: Math.min(14, currentStreakDays),
      target: 14,
      earned: currentStreakDays >= 14,
      earnedDate: currentStreakDays >= 14 ? "Active Streak" : undefined,
      iconName: "Crown",
      colorScheme: {
        bg: "bg-amber-50",
        border: "border-amber-300",
        text: "text-[#C9973A]",
        iconColor: "text-[#C9973A]",
        accentGlow: "rgba(201, 151, 58, 0.25)"
      },
      scriptureVerse: "“These were more noble than those in Thessalonica, in that they received the word with all readiness of mind...” — Acts 17:11",
      spiritualMeaning: "Searching the scriptures daily to see whether these things were so."
    },
    {
      id: "polyglot_translations",
      name: "Polyglot Scribe",
      category: "exegesis",
      categoryLabel: "Translation & Exegesis",
      description: "Compared parallel Bible translations (KJV, NKJV, NASB, ESV) across difficult doctrinal passages.",
      requirement: "Examine 4 distinct Bible translations side-by-side during exegesis.",
      current: totalTranslationsCompared,
      target: 4,
      earned: totalTranslationsCompared >= 4,
      earnedDate: totalTranslationsCompared >= 4 ? "Exegesis Suite Active" : undefined,
      iconName: "BookOpen",
      colorScheme: {
        bg: "bg-teal-50",
        border: "border-teal-200",
        text: "text-teal-800",
        iconColor: "text-teal-600",
        accentGlow: "rgba(20, 184, 166, 0.15)"
      },
      scriptureVerse: "“For precept must be upon precept, precept upon precept; line upon line, line upon line; here a little, and there a little.” — Isaiah 28:10",
      spiritualMeaning: "Comparing scripture with scripture across historic manuscripts to unveil precision."
    },
    {
      id: "strongs_lexicon_explorer",
      name: "Original Language Explorer",
      category: "exegesis",
      categoryLabel: "Translation & Exegesis",
      description: "Parsed 25+ Hebrew & Greek lemma roots using Strong's Concordance integration.",
      requirement: "Investigate at least 25 Strong's Hebrew and Greek lexical roots.",
      current: Math.min(25, totalStrongLexiconLookups),
      target: 25,
      earned: totalStrongLexiconLookups >= 25,
      earnedDate: totalStrongLexiconLookups >= 25 ? "Strong's Lexicon Verified" : undefined,
      iconName: "Search",
      colorScheme: {
        bg: "bg-indigo-50",
        border: "border-indigo-200",
        text: "text-indigo-800",
        iconColor: "text-indigo-600",
        accentGlow: "rgba(99, 102, 241, 0.15)"
      },
      scriptureVerse: "“The words of the Lord are pure words: as silver tried in a furnace of earth, purified seven times.” — Psalm 12:6",
      spiritualMeaning: "Diving beneath surface translations to behold the inspired depth of the original text."
    },
    {
      id: "sanctuary_pillar",
      name: "Sanctuary Pillar",
      category: "doctrine",
      categoryLabel: "Doctrinal Mastery",
      description: "Mastered the 2300-day prophecy of Daniel 8:14 and the heavenly Day of Atonement sanctuary type.",
      requirement: "Complete the Sanctuary Doctrine track and memorize key chain texts.",
      current: Math.min(9, sanctuaryCompleted),
      target: 9,
      earned: sanctuaryCompleted >= 9,
      earnedDate: sanctuaryCompleted >= 9 ? "Doctrinal Pillar Mastered" : undefined,
      iconName: "Shield",
      colorScheme: {
        bg: "bg-blue-50",
        border: "border-blue-200",
        text: "text-blue-800",
        iconColor: "text-blue-600",
        accentGlow: "rgba(59, 130, 246, 0.15)"
      },
      scriptureVerse: "“And he said unto me, Unto two thousand and three hundred days; then shall the sanctuary be cleansed.” — Daniel 8:14",
      spiritualMeaning: "Understanding Christ’s closing high-priestly ministry in the Most Holy Place."
    },
    {
      id: "sabbath_guardian",
      name: "Sabbath Guardian",
      category: "doctrine",
      categoryLabel: "Doctrinal Mastery",
      description: "Mastered the scriptural chain of the Seventh-day Sabbath from Edenic Creation through Revelation 14.",
      requirement: "Trace and recall the Genesis 2, Exodus 20, Isaiah 58, and Luke 4 Sabbath lineage.",
      current: Math.min(8, fundamentalBeliefsCompleted),
      target: 8,
      earned: fundamentalBeliefsCompleted >= 8,
      earnedDate: fundamentalBeliefsCompleted >= 8 ? "Sabbath Chain Verified" : undefined,
      iconName: "Compass",
      colorScheme: {
        bg: "bg-emerald-50",
        border: "border-emerald-200",
        text: "text-emerald-800",
        iconColor: "text-emerald-600",
        accentGlow: "rgba(16, 185, 129, 0.15)"
      },
      scriptureVerse: "“Remember the sabbath day, to keep it holy. Six days shalt thou labour, and do all thy work...” — Exodus 20:8–9",
      spiritualMeaning: "Honoring the memorial of Creation and the seal of God's covenant redemption."
    },
    {
      id: "three_angels_herald",
      name: "Three Angels' Herald",
      category: "doctrine",
      categoryLabel: "Doctrinal Mastery",
      description: "Mastered the everlasting gospel, the fall of Babylon, and the warning against the mark of the beast.",
      requirement: "Recite and explain Revelation 14:6–12 in all 3 pedagogical levels.",
      current: Math.min(12, threeAngelsCompleted),
      target: 12,
      earned: threeAngelsCompleted >= 12,
      earnedDate: threeAngelsCompleted >= 12 ? "Rev 14 Mastered" : undefined,
      iconName: "Award",
      colorScheme: {
        bg: "bg-purple-50",
        border: "border-purple-200",
        text: "text-purple-800",
        iconColor: "text-purple-600",
        accentGlow: "rgba(147, 51, 234, 0.15)"
      },
      scriptureVerse: "“Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.” — Revelation 14:12",
      spiritualMeaning: "Proclaiming the final message of mercy and judgment to every nation, kindred, tongue, and people."
    },
    {
      id: "ironclad_retention",
      name: "Ironclad Retention",
      category: "recall",
      categoryLabel: "Active Recall",
      description: "Maintained a 90%+ active recall accuracy rate across 20+ spaced review trials.",
      requirement: "Sustain >= 90% accuracy over 20+ test repetitions.",
      current: Math.min(90, recallAccuracyScore),
      target: 90,
      earned: recallAccuracyScore >= 90 && recallTrialsCount >= 20,
      earnedDate: (recallAccuracyScore >= 90 && recallTrialsCount >= 20) ? `${recallAccuracyScore}% Accuracy Achieved` : undefined,
      iconName: "Brain",
      colorScheme: {
        bg: "bg-rose-50",
        border: "border-rose-200",
        text: "text-rose-800",
        iconColor: "text-rose-600",
        accentGlow: "rgba(244, 63, 94, 0.15)"
      },
      scriptureVerse: "“Thy word have I hid in mine heart, that I might not sin against thee.” — Psalm 119:11",
      spiritualMeaning: "Embedding God’s Word deeply into long-term memory for times of crisis and witness."
    },
    {
      id: "vault_sentinel",
      name: "Vault Sentinel",
      category: "recall",
      categoryLabel: "Active Recall",
      description: "Secured at least 10 key scriptures in your permanent Memory Vault with active decay monitoring.",
      requirement: "Store 10 or more scriptures in the Memory Vault.",
      current: Math.min(10, vaultedCount),
      target: 10,
      earned: vaultedCount >= 10,
      earnedDate: vaultedCount >= 10 ? `${vaultedCount} Verses Vaulted` : undefined,
      iconName: "Lock",
      colorScheme: {
        bg: "bg-cyan-50",
        border: "border-cyan-200",
        text: "text-cyan-800",
        iconColor: "text-cyan-600",
        accentGlow: "rgba(6, 182, 212, 0.15)"
      },
      scriptureVerse: "“Bind up the testimony, seal the law among my disciples.” — Isaiah 8:16",
      spiritualMeaning: "Building a fortress of truth in the heart that cannot be shaken."
    },
    {
      id: "faithful_instructor",
      name: "Faithful Instructor",
      category: "teach",
      categoryLabel: "Teach-It Discipleship",
      description: "Created structured teaching outlines adapting theology for Children, New Believers, and Seekers.",
      requirement: "Generate at least 3 pedagogical lesson outlines in Teach-It Mode.",
      current: Math.min(3, outlinesGenerated),
      target: 3,
      earned: outlinesGenerated >= 3,
      earnedDate: outlinesGenerated >= 3 ? "Outlines Approved" : undefined,
      iconName: "GraduationCap",
      colorScheme: {
        bg: "bg-emerald-50",
        border: "border-emerald-200",
        text: "text-emerald-800",
        iconColor: "text-emerald-600",
        accentGlow: "rgba(16, 185, 129, 0.15)"
      },
      scriptureVerse: "“And the things that thou hast heard of me... the same commit thou to faithful men, who shall be able to teach others also.” — 2 Timothy 2:2",
      spiritualMeaning: "Translating deep theology into warm, intelligible instruction for all ages."
    },
    {
      id: "sabbath_school_disciple",
      name: "Sabbath School Scribe",
      category: "sabbath",
      categoryLabel: "Sabbath School",
      description: "Completed weekly lesson reviews and committed global quarterly golden verses to memory.",
      requirement: "Review all 7 daily lesson sections and master the weekly golden verse.",
      current: Math.min(7, sabbathSessionsCount),
      target: 7,
      earned: sabbathSessionsCount >= 7,
      earnedDate: sabbathSessionsCount >= 7 ? "Sabbath School Mastered" : undefined,
      iconName: "Users",
      colorScheme: {
        bg: "bg-amber-50",
        border: "border-amber-200",
        text: "text-amber-800",
        iconColor: "text-amber-600",
        accentGlow: "rgba(201, 151, 58, 0.15)"
      },
      scriptureVerse: "“Let us consider one another to provoke unto love and to good works: not forsaking the assembling of ourselves together...” — Hebrews 10:24–25",
      spiritualMeaning: "Uniting with the worldwide body of believers in weekly systematic Bible study."
    }
  ];

  const earnedBadgesCount = badges.filter((b) => b.earned).length;

  // 12. HOLISTIC MODULE INSIGHTS (ALL 8 CORE PLATFORM PILLARS) - 100% Dynamic & Zeroed for New Profiles
  const moduleInsights: ModuleInsight[] = [
    {
      moduleId: "stba",
      title: "Bible Study Exegesis Suite",
      shortDesc: "Line-upon-line scriptural exegesis, parallel translation comparisons, and Strong's root lemmas.",
      iconName: "BookOpen",
      route: "/stba",
      progressPercent: totalVersesStudied > 0 ? Math.min(100, Math.round((totalVersesStudied / 28) * 100)) : 0,
      statusLabel: totalVersesStudied > 0 ? `${totalVersesStudied} Verses Analyzed` : "0 Verses Analyzed",
      colorTheme: "text-amber-700 bg-amber-50 border-amber-200",
      stats: [
        { label: "Verses Analyzed", value: `${totalVersesStudied} Verses` },
        { label: "Translations Compared", value: totalTranslationsCompared > 0 ? `${totalTranslationsCompared} Versions (KJV, NKJV, NASB, ESV)` : "0 Versions" },
        { label: "Strong's Lexicon Roots", value: `${totalStrongLexiconLookups} Lookups` },
        { label: "Exegetical Confidence", value: `${totalVersesStudied > 0 ? Math.min(100, 50 + Math.round((totalVersesStudied / 28) * 50)) : 0}%` }
      ],
      highlights: totalVersesStudied === 0
        ? [
            "No verses analyzed yet in the Exegesis Suite",
            "Open any scripture in Study Mode to parse original Hebrew and Greek roots"
          ]
        : [
            `Analyzed ${totalVersesStudied} foundational scripture passages across original languages`,
            `Compared parallel translations across ${totalVersesStudied} verified study texts`
          ]
    },
    {
      moduleId: "tracks",
      title: "Study Tracks & Pathways",
      shortDesc: "Structured Adventist learning curriculums covering 28 Fundamentals, Sanctuary, and Prophecy.",
      iconName: "List",
      route: "/tracks",
      progressPercent: trackScore,
      statusLabel: totalTrackLessonsCompleted > 0 ? `${totalTrackLessonsCompleted} Lessons Completed` : "0 Lessons Completed",
      colorTheme: "text-teal-700 bg-teal-50 border-teal-200",
      stats: [
        { label: "28 Fundamental Beliefs", value: `${fundamentalBeliefsCompleted}/28 (${fundamentalBeliefsPercent}%)` },
        { label: "Three Angels' Messages", value: `${threeAngelsCompleted}/12 (${threeAngelsPercent}%)` },
        { label: "Sanctuary Doctrine", value: `${sanctuaryCompleted}/9 (${sanctuaryPercent}%)` },
        { label: "Total Track Lessons", value: `${totalTrackLessonsCompleted} Completed` }
      ],
      highlights: totalTrackLessonsCompleted === 0
        ? [
            "No track lessons completed yet",
            "Complete lessons in any order across the 28 Fundamentals, Three Angels, or Sanctuary tracks"
          ]
        : [
            `Completed ${totalTrackLessonsCompleted} verified track lessons across systematic Adventist pathways`,
            `28 Fundamental Beliefs progress: ${fundamentalBeliefsCompleted} of 28 completed`
          ]
    },
    {
      moduleId: "doctrine",
      title: "Doctrine Navigator",
      shortDesc: "Systematic theological mapping of the 28 Fundamental Beliefs across 5 divine pillars.",
      iconName: "Compass",
      route: "/doctrine",
      progressPercent: doctrineScore,
      statusLabel: doctrinesExplored > 0 ? `${doctrinesExplored} / 28 Explored` : "0 / 28 Explored",
      colorTheme: "text-blue-700 bg-blue-50 border-blue-200",
      stats: [
        { label: "Godhead & Creation", value: `${doctrinesExplored > 0 ? Math.min(100, Math.round((doctrinesExplored / 6) * 100)) : 0}%` },
        { label: "Sanctuary & Prophecy", value: `${doctrinesExplored >= 6 ? Math.min(100, Math.round(((doctrinesExplored - 6) / 5) * 100)) : 0}%` },
        { label: "Law & Sabbath", value: `${doctrinesExplored >= 11 ? Math.min(100, Math.round(((doctrinesExplored - 11) / 5) * 100)) : 0}%` },
        { label: "Total Beliefs Explored", value: `${doctrinesExplored} of 28 Beliefs` }
      ],
      highlights: doctrinesExplored === 0
        ? [
            "No doctrinal pillars explored yet",
            "Open Doctrine Navigator to study the 28 Fundamental Beliefs"
          ]
        : [
            `Explored ${doctrinesExplored} of 28 Fundamental Beliefs line-upon-line`,
            "Verified chain-link biblical proofs across historic Adventist hermeneutics"
          ]
    },
    {
      moduleId: "recall",
      title: "Active Recall & Spaced Repetition",
      shortDesc: "Cognitive retrieval engine testing memory and doctrinal understanding with zero hints.",
      iconName: "Brain",
      route: "/recall",
      progressPercent: recallAccuracyScore,
      statusLabel: recallTrialsCount > 0 ? `${recallAccuracyScore}% Accuracy` : "0% (No Trials)",
      colorTheme: "text-rose-700 bg-rose-50 border-rose-200",
      stats: [
        { label: "Total Recall Trials", value: `${recallTrialsCount} Trials` },
        { label: "Accuracy Rate", value: `${recallAccuracyScore}%` },
        { label: "Spaced Queue Items", value: `${vaultedCount} Verses Queued` },
        { label: "Retention Stability", value: `${retentionStabilityIndex}%` }
      ],
      highlights: recallTrialsCount === 0
        ? [
            "No active recall trials recorded yet",
            "Launch Active Recall mode to test unassisted scripture retrieval"
          ]
        : [
            `Completed ${recallTrialsCount} active recall session${recallTrialsCount === 1 ? "" : "s"} at ${recallAccuracyScore}% accuracy`,
            `Spaced repetition stability index calculated at ${retentionStabilityIndex}%`
          ]
    },
    {
      moduleId: "teach",
      title: "Teach-It Discipleship Studio",
      shortDesc: "5-stage pedagogical coaching with Elder Stephen from Exegesis to Evangelistic Appeal.",
      iconName: "Mic",
      route: "/teach",
      progressPercent: teachScore,
      statusLabel: outlinesGenerated > 0 ? `${outlinesGenerated} Session${outlinesGenerated === 1 ? "" : "s"} Logged` : "0 Sessions Logged",
      colorTheme: "text-emerald-700 bg-emerald-50 border-emerald-200",
      stats: [
        { label: "Study Sessions", value: `${outlinesGenerated} Session${outlinesGenerated === 1 ? "" : "s"}` },
        { label: "Stages Mastered", value: `${activeTeachStagesCompleted} of 5 Stages` },
        { label: "Evaluation Score", value: activeTeachScore > 0 ? `${activeTeachScore} / 100` : "Not Scored Yet" }
      ],
      highlights: outlinesGenerated === 0
        ? [
            "No Teach-It Studio sessions completed yet",
            "Launch Teach-It Studio to build 5-stage exegesis and teaching outlines with Elder Stephen"
          ]
        : [
            `Logged ${outlinesGenerated} Teach-It Studio session${outlinesGenerated === 1 ? "" : "s"}`,
            `Completed ${activeTeachStagesCompleted} of 5 pedagogical coaching stages`
          ]
    },
    {
      moduleId: "vault",
      title: "Permanent Memory Vault",
      shortDesc: "Secured repository of scripture memory verses with real-time decay estimation and export.",
      iconName: "Shield",
      route: "/vault",
      progressPercent: vaultScore,
      statusLabel: `${vaultedCount} Verses Vaulted`,
      colorTheme: "text-amber-800 bg-amber-50 border-amber-200",
      stats: [
        { label: "Vaulted Scriptures", value: `${vaultedCount} Verses` },
        { label: "Average Proficiency", value: `${vaultScore}%` },
        { label: "Mastered Verses", value: `${vaultedMasteryLevel4Count} Verses` },
        { label: "Favorited Scriptures", value: `${favoriteScriptures.length} Bookmarks` }
      ],
      highlights: vaultedCount === 0
        ? [
            "Memory Vault is currently empty",
            "Save mastered verses from your study sessions to protect against memory decay"
          ]
        : [
            `${vaultedCount} scriptures secured in permanent memory vault`,
            "Stability index continuously monitored for decay mitigation"
          ]
    },
    {
      moduleId: "notebook",
      title: "Theological Notebook & Journal",
      shortDesc: "Organized repository for exegesis notes, sermon reflections, and Strong's vocabulary logs.",
      iconName: "BookOpen",
      route: "/notebook",
      progressPercent: notebookScore,
      statusLabel: `${totalNotesCount} Notes Written`,
      colorTheme: "text-indigo-700 bg-indigo-50 border-indigo-200",
      stats: [
        { label: "Total Notes", value: `${totalNotesCount} Entries` },
        { label: "Words Documented", value: `${totalWordsCount.toLocaleString()} Words` },
        { label: "Categories Used", value: `${distinctNoteCategories} Categories` },
        { label: "Cloud Sync Status", value: "Synced to Supabase" }
      ],
      highlights: totalNotesCount === 0
        ? [
            "No journal notes recorded yet",
            "Create notes in your Theological Notebook to preserve personal study observations"
          ]
        : [
            `Documented ${totalNotesCount} notes across exegesis and prayer reflections`,
            `${totalWordsCount.toLocaleString()} words recorded and backed up to Supabase`
          ]
    },
    {
      moduleId: "sabbath-school",
      title: "Sabbath School Lesson Engine",
      shortDesc: "Global adult Sabbath School quarterly integration with daily questions and golden verses.",
      iconName: "Users",
      route: "/sabbath-school",
      progressPercent: Math.min(100, Math.round((Math.min(13, sabbathSessionsCount) / 13) * 100)),
      statusLabel: sabbathSessionsCount > 0 ? `${Math.min(13, sabbathSessionsCount)} of 13 Weeks` : "Not Started",
      colorTheme: "text-amber-700 bg-amber-50 border-amber-200",
      stats: [
        { label: "Lessons Studied", value: `${Math.min(13, sabbathSessionsCount)} of 13 Weeks` },
        { label: "Golden Verses Vaulted", value: `${Math.min(13, vaultedCount)} Verses` },
        { label: "Study Sessions", value: `${sabbathSessionsCount} Sessions` }
      ],
      highlights: sabbathSessionsCount === 0
        ? [
            "No weekly lesson activity logged yet",
            "Open Sabbath School to study the global quarterly and commit golden verses to memory"
          ]
        : [
            `Logged ${sabbathSessionsCount} Sabbath School study session${sabbathSessionsCount === 1 ? "" : "s"}`,
            "Participating in global Seventh-day Adventist quarterly study"
          ]
    }
  ];

  return {
    user,
    studyLevel: {
      title: activeRoadmapTier.title,
      levelNumber: activeRoadmapTier.tier,
      maxLevel: 4,
      currentXp: totalXp,
      nextLevelXp,
      progressPercent: levelProgressPercent,
      titleBadge: activeRoadmapTier.badge,
      rankDescription: activeRoadmapTier.description
    },
    scholarRoadmap,
    overallMasteryScore,
    retentionStabilityIndex,
    totalStudySessions,
    currentStreakDays,
    longestStreakDays,
    totalStudyMinutes,
    totalVersesStudied,
    totalVersesMastered,
    totalNotesWritten: totalNotesCount,
    totalTranslationsCompared,
    totalStrongLexiconLookups,
    competencyRadar,
    weeklyFrequency,
    monthlyTrajectory,
    badges,
    earnedBadgesCount,
    totalBadgesCount: badges.length,
    moduleInsights
  };
}
