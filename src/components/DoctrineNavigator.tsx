import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Brain } from "lucide-react";
import { DEFAULT_DOCTRINE_TRACKS } from "../data/doctrineTracksDb";
import { useElderStephen } from "../context/ElderStephenContext";
import { DoctrineBlueprintEngine } from "./doctrine/DoctrineBlueprintEngine";
import { logRecentStudySession, addStudySessionElapsedSeconds } from "../utils/recentStudiesTracker";

export const DoctrineNavigator: React.FC = () => {
  const navigate = useNavigate();
  const [selectedTrackId, setSelectedTrackId] = useState<string>("fundamental-beliefs");

  const {
    setStudyMode,
    updateDoctrineContext,
    setCurrentPassage
  } = useElderStephen();

  const activeTrack = DEFAULT_DOCTRINE_TRACKS[selectedTrackId] || DEFAULT_DOCTRINE_TRACKS["fundamental-beliefs"];

  useEffect(() => {
    setStudyMode("Doctrine Navigator");
    const activeSection = activeTrack?.outline?.sections?.[0];
    const primaryRef = activeSection?.key_references?.[0] || activeTrack?.key_references?.[0]?.reference || "2 Timothy 3:16";
    const trackTitle = activeTrack?.title || "28 Fundamental Beliefs";
    if (activeTrack) {
      updateDoctrineContext(selectedTrackId, activeSection?.title || "");
      if (primaryRef) {
        setCurrentPassage(primaryRef);
      }
    }

    const startMs = Date.now();
    const entry = logRecentStudySession({
      modeKey: "doctrine-navigator",
      reference: primaryRef,
      topic: `${trackTitle}${activeSection?.title ? ` • ${activeSection.title}` : ""} — Doctrine Navigator`,
      tag: "Doctrine Navigator",
      durationMinutes: 1,
      targetRoute: "/doctrine",
      trackId: selectedTrackId,
      trackLabel: trackTitle
    });

    const interval = setInterval(() => {
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);
      addStudySessionElapsedSeconds(entry.id, elapsedSec, "doctrine-navigator");
    }, 30000);

    return () => {
      clearInterval(interval);
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);
      addStudySessionElapsedSeconds(entry.id, elapsedSec, "doctrine-navigator");
    };
  }, [selectedTrackId, activeTrack, setStudyMode, updateDoctrineContext, setCurrentPassage]);

  const handleLaunchBibleStudyFromBlueprint = (reference: string, topic: string) => {
    try {
      localStorage.setItem("stba_pending_search_ref", reference);
      localStorage.setItem("stba_pending_search_topic", topic);
    } catch {}
    navigate(reference ? `/stba?ref=${encodeURIComponent(reference)}` : "/stba");
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6 font-lato font-normal not-italic" id="doctrine-navigator-root">
      {/* Centered Header Banner with Gold Trim Pill & Gold Serif Title */}
      <div className="flex flex-col items-center gap-3 text-center pb-2">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-[#081e3a]/90 border border-[#DFC57B]/70 rounded-full text-[#DFC57B] text-[10px] font-mono uppercase tracking-[0.16em] shadow-[0_0_18px_rgba(212,175,55,0.18)]">
          <Brain className="w-3.5 h-3.5 text-[#DFC57B]" />
          <span>INTELLIGENT BIBLICAL REASONING ENGINE</span>
        </div>

        <h1
          id="doctrine-navigator-title"
          className="font-serif text-3xl md:text-4xl text-[#DFC57B] font-black tracking-tight drop-shadow-xs not-italic"
        >
          The Doctrine Navigator
        </h1>
      </div>

      {/* Royal Navy & Gold 3-Stage Blueprint Engine */}
      <DoctrineBlueprintEngine
        selectedTrackId={selectedTrackId}
        onSelectTrack={(tid) => setSelectedTrackId(tid)}
        onLaunchBibleStudy={handleLaunchBibleStudyFromBlueprint}
      />
    </div>
  );
};

export default DoctrineNavigator;
