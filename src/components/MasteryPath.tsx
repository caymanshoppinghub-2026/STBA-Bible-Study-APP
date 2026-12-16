/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from "react";
import { callElderStephen } from "../lib/callElderStephen";
import {
  Lock,
  Unlock,
  CheckCircle2,
  X,
  Compass,
  ArrowRight,
  Sparkles
} from "lucide-react";
import { useApp } from "../context/AppContext";
import {
  aggregateUserStats,
  ScholarRoadmapState
} from "../utils/userStatsAggregator";

interface MasteryPathProps {
  onClose?: () => void;
  embedded?: boolean;
  roadmap?: ScholarRoadmapState;
}

export const MasteryPath: React.FC<MasteryPathProps> = ({
  onClose,
  embedded = false,
  roadmap: propRoadmap
}) => {
  const { user, completedVerseIds = [], favoriteScriptures = [] } = useApp();

  const roadmap = useMemo<ScholarRoadmapState>(() => {
    if (propRoadmap) return propRoadmap;
    return aggregateUserStats(user, completedVerseIds, favoriteScriptures).scholarRoadmap;
  }, [propRoadmap, user, completedVerseIds, favoriteScriptures]);

  const { activeTier, nextTier, tiers, overallRoadmapPercent, metrics } = roadmap;
  const [hudFeedback, setHudFeedback] = useState("");

  useEffect(() => {
    let cancelled = false;
    const syncMasteryHUD = async () => {
      try {
        const masteryState = {
          completedVersesCount: metrics.anchorsPassed,
          totalVersesCount: 28,
          completionRate: overallRoadmapPercent,
          lastActiveDate: new Date().toISOString().split("T")[0],
          favoriteScriptures: favoriteScriptures.slice(0, 3).map((s) => s.reference)
        };

        const historyLog = [
          {
            role: "user" as const,
            text: `Active Scholar Roadmap Rank: ${activeTier.badge} (${activeTier.progressPercent}% progress). Longest streak: ${metrics.longestStreakDays} days. Anchors passed: ${metrics.anchorsPassed}. Fundamental Beliefs completed: ${metrics.beliefsCompleted}/28. Prophecy lessons: ${metrics.prophecyLessonsCompleted}/21. Voice drills: ${metrics.voiceDrillsPassed}/50. Teach-It stages mastered: ${metrics.teachItStagesMastered}/5.`
          }
        ];

        const res = await callElderStephen({
          currentMode: "STBA",
          masteryState,
          historyLog,
          userAction: "mastery_hud_update"
        });

        if (!cancelled && res && res.text) {
          setHudFeedback(res.text);
        }
      } catch (err) {
        console.error("Failed to sync Mastery HUD update with Elder Stephen:", err);
      }
    };

    const timer = setTimeout(() => {
      syncMasteryHUD();
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    activeTier.badge,
    activeTier.progressPercent,
    metrics.anchorsPassed,
    metrics.beliefsCompleted,
    metrics.longestStreakDays,
    metrics.prophecyLessonsCompleted,
    metrics.teachItStagesMastered,
    metrics.voiceDrillsPassed,
    overallRoadmapPercent,
    favoriteScriptures
  ]);

  return (
    <div
      id="mastery-path-container"
      className={`w-full ${
        embedded ? "p-0" : "min-h-screen bg-[#FAF9F5] py-6 px-4 md:px-8 max-w-4xl mx-auto"
      }`}
    >
      {/* HEADER SECTION */}
      <div
        className="flex justify-between items-start border-b border-[#E8E4DA] pb-5 mb-6"
        id="mastery-path-header"
      >
        <div className="text-left">
          <span className="text-xs uppercase font-mono tracking-widest text-[#C9973A] font-bold block mb-1">
            4-Tier Scholar Progression Roadmap
          </span>
          <h1
            className="font-serif font-extrabold text-2xl md:text-3xl text-[#1C2333]"
            id="mastery-path-title"
          >
            Your Spiritual Ascent
          </h1>
          <p className="text-xs md:text-sm text-stone-500 mt-1 max-w-xl leading-relaxed">
            A clear, measured progression from foundational habit construction to master-level theological defense — driven live by your actual study progress.
          </p>
        </div>

        {!embedded && onClose && (
          <button
            onClick={onClose}
            className="p-2.5 rounded-full border border-stone-200 hover:bg-stone-50 text-stone-600 transition-colors"
            aria-label="Close Mastery Path Layout"
            id="close-mastery-btn"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* LIVE PROGRESS SUMMARY TRAY */}
      <div
        className="bg-[#FDFAF5] border border-[#E8E4DA] rounded-2xl p-5 mb-8 text-left"
        id="mastery-live-summary"
      >
        <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
          <div className="flex items-center space-x-2 text-[#C9973A]">
            <Sparkles className="w-4 h-4" />
            <h3 className="font-serif font-bold text-[#1C2333]">
              Live Academic Rank Telemetry
            </h3>
          </div>
          <span className="font-mono text-xs font-bold text-[#1C2333] bg-white border border-[#E8E2D1] px-2.5 py-1 rounded-full">
            Overall Roadmap: {overallRoadmapPercent}%
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-mono">
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">Best Streak</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.longestStreakDays}d</span>
          </div>
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">Anchors</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.anchorsPassed}</span>
          </div>
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">28 Beliefs</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.beliefsCompleted}/28</span>
          </div>
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">Prophecy</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.prophecyLessonsCompleted}/21</span>
          </div>
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">Voice Drills</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.voiceDrillsPassed}/50</span>
          </div>
          <div className="bg-white border border-stone-200/80 rounded-xl p-2.5">
            <span className="block text-[10px] text-stone-400 uppercase">Teach It</span>
            <span className="text-sm font-bold text-[#1C2333]">{metrics.teachItStagesMastered}/5</span>
          </div>
        </div>

        {/* CURRENT MILESTONE TRAY */}
        <div className="flex items-center gap-3 mt-4 pt-3 border-t border-[#E8E4DA]/60 justify-between flex-wrap text-xs">
          <div className="flex items-center space-x-2">
            <span className="text-stone-500 font-sans">Active Academic Rank:</span>
            <span className="font-bold text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200 uppercase tracking-wider text-[10px]">
              {activeTier.badge}
            </span>
          </div>

          {nextTier ? (
            <div className="flex items-center space-x-1.5 text-stone-600">
              <span className="text-stone-500">Next Rank:</span>
              <span className="font-bold text-[#C9973A]">{nextTier.badge}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#C9973A]" />
            </div>
          ) : (
            <span className="font-bold text-[#C9973A] text-[11px] uppercase tracking-wider">
              Highest Scholar Tier Reached
            </span>
          )}
        </div>
      </div>

      {hudFeedback && (
        <div
          className="bg-teal-50/70 border border-teal-200 rounded-2xl p-5 mb-8 text-left animate-fade-in elder-stephen-output font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] antialiased"
          id="elder-stephen-coaching-box"
        >
          <div className="flex items-center space-x-2 text-teal-800 mb-2 font-['SF_Pro_Display',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] font-bold text-sm tracking-[0.65px]">
            <Compass className="w-5 h-5 text-teal-600 animate-spin-slow" />
            <span>Elder Stephen's Progress Counseling</span>
          </div>
          <p className="text-xs text-stone-700 font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] leading-relaxed whitespace-pre-wrap select-text">
            {hudFeedback}
          </p>
        </div>
      )}

      {/* CORE 4-TIER PATH MAP LAYOUT */}
      <div className="relative py-8 px-2 max-w-2xl mx-auto" id="mastery-vertical-ladder">
        {/* Connection line background container */}
        <div className="absolute top-0 bottom-0 left-[24px] sm:left-1/2 -ml-px w-0.5 bg-stone-200 z-0">
          <div
            className="h-full w-full bg-gradient-to-b from-[#C9973A] to-stone-200 transition-all duration-1000"
            style={{
              height: `${(activeTier.tier / 4) * 100}%`
            }}
          />
        </div>

        {/* TIER NODES */}
        <div className="space-y-12 relative z-10" id="nodes-scroller">
          {tiers.map((tierItem) => {
            const isUnlocked = tierItem.unlocked;
            const isCompleted = tierItem.completed;
            const isCurrent = tierItem.isActive;

            return (
              <div
                key={tierItem.tier}
                className="flex flex-col sm:flex-row items-start sm:items-center justify-start group"
                id={`tier-node-${tierItem.tier}`}
              >
                {/* NODE INDICATOR SPHERE */}
                <div className="flex items-center justify-center shrink-0 mb-4 sm:mb-0 sm:absolute sm:left-1/2 sm:-translate-x-1/2">
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center border-4 font-serif text-lg font-bold shadow-md transition-all duration-500 ${
                      isCompleted
                        ? "bg-[#2A9D8F] border-teal-100 text-white"
                        : isCurrent
                          ? "bg-white border-[#C9973A] text-[#C9973A] scale-110 ring-4 ring-[#C9973A]/10"
                          : isUnlocked
                            ? "bg-stone-50 border-stone-300 text-stone-600"
                            : "bg-stone-100 border-stone-200 text-stone-400"
                    }`}
                  >
                    {isCompleted ? (
                      <CheckCircle2 className="w-6 h-6 stroke-[3px]" />
                    ) : !isUnlocked ? (
                      <Lock className="w-5 h-5 text-stone-400" />
                    ) : (
                      tierItem.tier
                    )}
                  </div>
                </div>

                {/* CONTENT DETAIL PANEL */}
                <div
                  className={`w-full sm:w-[calc(50%-32px)] sm:group-odd:mr-auto sm:group-even:ml-auto group-odd:text-left sm:group-even:text-left ${
                    tierItem.tier % 2 === 1 ? "sm:text-right" : "sm:text-left"
                  }`}
                >
                  <div
                    className={`p-6 bg-white border rounded-2xl shadow-sm transition-all duration-300 ${
                      isCurrent
                        ? "border-[#C9973A] ring-1 ring-[#C9973A]/20"
                        : "border-stone-200/60"
                    } ${!isUnlocked ? "brightness-95 opacity-80" : ""}`}
                  >
                    {/* TIER LABEL BADGE */}
                    <header className="flex flex-wrap items-center justify-between gap-2.5 mb-3">
                      <span className="text-[10px] uppercase font-mono tracking-widest text-stone-400 font-extrabold">
                        {tierItem.tierLabel} OF 04
                      </span>

                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[9.5px] font-bold ${
                          isCompleted
                            ? "bg-teal-50 text-[#21756A] border-teal-200"
                            : isCurrent
                              ? "bg-amber-50 text-[#C9973A] border-[#C9973A]/40"
                              : isUnlocked
                                ? "bg-stone-50 text-stone-600 border-stone-200"
                                : "bg-stone-100 text-stone-400 border-transparent"
                        }`}
                      >
                        {isCompleted
                          ? "COMPLETED"
                          : isCurrent
                            ? "ACTIVE RANK"
                            : isUnlocked
                              ? "UNLOCKED"
                              : "LOCKED"}
                      </span>
                    </header>

                    {/* TITLE */}
                    <h2 className="font-serif font-extrabold text-2xl text-[#1C2333]">
                      {tierItem.title}
                    </h2>

                    <p className="text-xs text-stone-500 mt-1 mb-4 leading-relaxed">
                      {tierItem.description}
                    </p>

                    {/* UNLOCKED CAPABILITIES */}
                    <div className="bg-[#FAF9F5] rounded-xl border border-stone-200/50 p-3 mb-4 text-left">
                      <span className="text-[9px] uppercase font-mono text-[#C9973A] font-bold tracking-wider block mb-1.5">
                        {isUnlocked ? "Unlocked Capabilities" : "Unlocks Upon Advancement"}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {tierItem.unlocks.map((unl) => (
                          <span
                            key={`unl-${unl}`}
                            className="text-[10.5px] font-sans font-medium text-[#1C2333] bg-white border border-stone-200/70 px-2 py-0.5 rounded shadow-sm flex items-center gap-1"
                          >
                            {isUnlocked ? (
                              <Unlock className="w-3 h-3 text-[#2A9D8F]" />
                            ) : (
                              <Lock className="w-3 h-3 text-stone-400" />
                            )}
                            <span>{unl}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* MILESTONES REQUIRED CHECKLIST */}
                    <div className="space-y-2 mb-5 text-left border-t border-stone-100 pt-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[9.5px] uppercase font-mono text-stone-400 font-extrabold">
                          Milestones Required
                        </span>
                        <span className="text-[10px] font-mono font-bold text-[#C9973A]">
                          {tierItem.progressPercent}%
                        </span>
                      </div>

                      <div className="space-y-2">
                        {tierItem.milestones.map((ms) => (
                          <div key={ms.id} className="space-y-1">
                            <div className="flex justify-between items-center text-xs font-sans text-stone-700">
                              <span className="flex items-center space-x-1.5 max-w-[75%] leading-tight text-[11.5px]">
                                <span
                                  className={
                                    ms.completed ? "text-emerald-500 font-bold" : "text-stone-300"
                                  }
                                >
                                  {ms.completed ? "✓" : "○"}
                                </span>
                                <span
                                  className={
                                    ms.completed
                                      ? "text-stone-700 font-medium"
                                      : "text-stone-500"
                                  }
                                >
                                  {ms.label}
                                </span>
                              </span>
                              <span className="font-mono text-[10px] bg-stone-100 font-bold px-1.5 py-0.5 rounded shrink-0">
                                {ms.current} / {ms.target}
                              </span>
                            </div>
                            <div className="w-full h-1 bg-stone-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all duration-700 ${
                                  ms.completed ? "bg-[#2A9D8F]" : "bg-[#C9973A]"
                                }`}
                                style={{ width: `${ms.progressPercent}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* EGW QUOTE ACCENT */}
                    <div className="p-3.5 bg-[#FAF7F0] border-l-2 border-[#C9973A] rounded-r-xl text-left">
                      <p className="font-serif italic text-[11px] leading-relaxed text-[#2C2314] opacity-85">
                        "{tierItem.quote}"
                      </p>
                      <span className="text-[9px] font-sans font-medium text-stone-500 block mt-1.5 pr-2 uppercase tracking-wide">
                        — {tierItem.quoteAuthor}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default MasteryPath;
