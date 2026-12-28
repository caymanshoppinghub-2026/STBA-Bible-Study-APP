import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import {
  Compass,
  Network,
  Layers,
  BookOpen,
  Sparkles,
  Flame,
  Shield,
  Crown,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  ExternalLink,
  X,
  CheckCircle2,
  Bookmark,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Maximize2,
  Minimize2,
  Lock,
  MessageSquare
} from "lucide-react";
import {
  TRACK_BLUEPRINTS,
  TRACK_BLUEPRINT_ORDER,
  BlueprintPillarChip,
  ConstellationDoctrineNode,
  ConstellationScriptureNode,
  ConstellationPortalNode,
  SdaInterconnectedConcept,
  getSdaConceptsForNode
} from "../../data/doctrineBlueprintGraph";
import { DEFAULT_DOCTRINE_TRACKS } from "../../data/doctrineTracksDb";
import { getArchitecturalBlueprintForNode } from "../../data/doctrineArchitecturalBlueprints";
import { ArchitecturalBlueprintView } from "./ArchitecturalBlueprintView";
import { DoctrineElderStephenDrawer } from "./DoctrineElderStephenDrawer";
import { useElderStephen } from "../../context/ElderStephenContext";
import { useApp } from "../../context/AppContext";
import { recordDoctrineNavigatorProgress } from "../../lib/journeyProgress";
import featuredBibleCovenantImg from "../../assets/images/featured_bible_covenant_1788201887091.jpg";
import threeAngelsCardImg from "../../assets/images/three_angels_messages_card.jpg";
import heavenlySanctuaryCardImg from "../../assets/images/heavenly_sanctuary_card.jpg";
import covenantGraceCardImg from "../../assets/images/covenant_of_grace_card.jpg";
import zoomStudiesCardImg from "../../assets/images/zoom_bible_studies_card.jpg";

const TRACK_CARD_IMAGES: Record<string, string> = {
  "fundamental-beliefs": featuredBibleCovenantImg,
  "three-angels": threeAngelsCardImg,
  "sanctuary-doctrine": heavenlySanctuaryCardImg,
  "book-by-book": "/assets/recall_bible_sunbeam.jpg",
  "priority-doctrines": covenantGraceCardImg,
  "zoom-studies": zoomStudiesCardImg
};

export type BlueprintStage = "overview" | "constellation" | "blueprint";

interface DoctrineBlueprintEngineProps {
  selectedTrackId: string;
  onSelectTrack: (trackId: string) => void;
  onLaunchBibleStudy: (reference: string, topic: string) => void;
}

const renderChipIcon = (iconKey: BlueprintPillarChip["iconKey"]) => {
  switch (iconKey) {
    case "flame":
      return <Flame className="w-4 h-4 text-[#E5C158]" />;
    case "shield":
      return <Shield className="w-4 h-4 text-[#E5C158]" />;
    case "book":
      return <BookOpen className="w-4 h-4 text-[#E5C158]" />;
    case "compass":
      return <Compass className="w-4 h-4 text-[#E5C158]" />;
    case "crown":
      return <Crown className="w-4 h-4 text-[#E5C158]" />;
    case "sparkles":
    default:
      return <Sparkles className="w-4 h-4 text-[#E5C158]" />;
  }
};

/** Sacred Hexagonal Gold Crest with Seventh-day Adventist Emblem rendered in luminous gold */
const SacredGeometricEmblem: React.FC = () => (
  <div className="relative w-28 h-28 md:w-32 md:h-32 mx-auto flex items-center justify-center select-none">
    <div
      className="absolute inset-0 rounded-full blur-2xl opacity-45 pointer-events-none"
      style={{
        background: "radial-gradient(circle, rgba(229,193,88,0.55) 0%, rgba(201,151,58,0.12) 55%, transparent 75%)"
      }}
    />
    <svg viewBox="0 0 120 120" className="w-full h-full relative z-10 drop-shadow-[0_0_18px_rgba(212,175,55,0.45)]">
      <defs>
        <linearGradient id="stbaGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FDF0BE" />
          <stop offset="48%" stopColor="#E5C158" />
          <stop offset="100%" stopColor="#B58624" />
        </linearGradient>
        <linearGradient id="stbaNavyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#122647" stopOpacity="0.94" />
          <stop offset="100%" stopColor="#071124" stopOpacity="0.98" />
        </linearGradient>
      </defs>
      {/* Outer & inner six-sided hexagon frame */}
      <polygon
        points="60,8 106,34 106,86 60,112 14,86 14,34"
        fill="url(#stbaNavyGrad)"
        stroke="url(#stbaGoldGrad)"
        strokeWidth="2.2"
      />
      <polygon
        points="60,15 100,38 100,82 60,105 20,82 20,38"
        fill="none"
        stroke="url(#stbaGoldGrad)"
        strokeWidth="0.9"
        strokeOpacity="0.6"
      />

      {/* Luminous Gold Seventh-day Adventist Emblem (Three Flames, Open Bible & Cross) */}
      <g transform="translate(0, 1)">
        {/* Left Three Rising Flames (sweeping upward to the central peak) */}
        <path
          d="M 46.5 55.5 C 43 47, 50 40, 56 34 C 60 30, 62.5 26.5, 63.5 22.5 C 65 28, 64.5 34.5, 60.5 39.5 C 55.5 45.5, 49.5 49, 46.5 55.5 Z"
          fill="url(#stbaGoldGrad)"
        />
        <path
          d="M 46.5 63.5 C 43.5 56, 49.5 49.5, 55.5 44 C 59.5 40.5, 62.5 36.5, 63.5 32.5 C 64.8 37.5, 64 43.5, 60 48.2 C 55.5 53.5, 49.5 57.5, 46.5 63.5 Z"
          fill="url(#stbaGoldGrad)"
        />
        <path
          d="M 48.5 70 C 45.8 63.5, 51 57.5, 56 52.8 C 59.5 49.5, 62.2 46, 63.5 42.5 C 64.5 47, 63.5 52, 60 56.5 C 56 61.5, 51 64.8, 48.5 70 Z"
          fill="url(#stbaGoldGrad)"
        />

        {/* Right Three Rising Flames (interlocking beneath the peak) */}
        <path
          d="M 61.5 63 C 62 56.5, 66.5 52, 69 47.5 C 70.5 44.8, 70 42, 68.5 40 C 72.5 42.2, 74.2 47, 72 52.2 C 70 57, 65 60, 61.5 63 Z"
          fill="url(#stbaGoldGrad)"
        />
        <path
          d="M 61.5 70.5 C 62.2 64.5, 67.5 60.2, 71.2 55.5 C 73.2 53, 73.8 50, 73.2 47.5 C 76.2 50.5, 76.5 55.5, 73.5 60.5 C 70.8 65, 65.5 67.8, 61.5 70.5 Z"
          fill="url(#stbaGoldGrad)"
        />
        <path
          d="M 61.5 77.5 C 62.5 72, 68 68, 72 63.8 C 74.2 61.5, 75.5 58.8, 75.5 56 C 77.8 59.2, 77.2 64.2, 74 68.8 C 71 73, 66 75.2, 61.5 77.5 Z"
          fill="url(#stbaGoldGrad)"
        />

        {/* Open Bible — Left Page */}
        <path
          d="M 27 87.5 L 39 76.5 C 44.5 74.5, 52 74.2, 58.2 76 L 58.2 87.5 C 52.5 84.8, 43.5 85.2, 27 87.5 Z"
          fill="url(#stbaGoldGrad)"
        />
        {/* Open Bible — Right Page */}
        <path
          d="M 93 87.5 L 81 76.5 C 75.5 74.5, 68 74.2, 61.8 76 L 61.8 87.5 C 67.5 84.8, 76.5 85.2, 93 87.5 Z"
          fill="url(#stbaGoldGrad)"
        />

        {/* Iconic Negative-Space Cross at the heart of the Open Bible & Flames */}
        <rect x="58.7" y="71.5" width="2.6" height="17.2" fill="#091831" />
        <rect x="54.2" y="77.2" width="11.6" height="2.4" fill="#091831" />
      </g>
    </svg>
  </div>
);

export const DoctrineBlueprintEngine: React.FC<DoctrineBlueprintEngineProps> = ({
  selectedTrackId,
  onSelectTrack,
  onLaunchBibleStudy
}) => {
  const { updateDoctrineContext } = useElderStephen();
  const { userTier, openUpgradeModal } = useApp();
  const isFreeTier = userTier === "Beginner";
  const FREE_TIER_MAX_FUNDAMENTALS = 7;
  const [stage, setStage] = useState<BlueprintStage>("overview");
  const activeSpec = TRACK_BLUEPRINTS[selectedTrackId] || TRACK_BLUEPRINTS["fundamental-beliefs"];
  const activeTrackDb = DEFAULT_DOCTRINE_TRACKS[selectedTrackId] || DEFAULT_DOCTRINE_TRACKS["fundamental-beliefs"];

  // Dynamic study progress tracking: only shows pills & progress for doctrines the user actually studies
  const DOCTRINE_PROGRESS_STORAGE_KEY = "stba_doctrine_started_tracks_v2";
  const DOCTRINE_NODE_STEPS_STORAGE_KEY = "stba_doctrine_node_steps_v3";
  const DOCTRINE_TRACK_LOCATION_STORAGE_KEY = "stba_doctrine_track_location_v2";
  const DOCTRINE_CLICKED_LINKS_STORAGE_KEY = "stba_doctrine_clicked_links_v1";
  const DOCTRINE_ACTIVE_LOCK_TRACK_KEY = "stba_doctrine_active_focus_track_v1";

  const [activeLockedTrackId, setActiveLockedTrackId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DOCTRINE_ACTIVE_LOCK_TRACK_KEY) || null;
    } catch {
      return null;
    }
  });
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const showLockNotice = (msg: string) => {
    setLockNotice(msg);
    setTimeout(() => {
      setLockNotice((curr) => (curr === msg ? null : curr));
    }, 4200);
  };

  const readJsonBoolMap = (storageKey: string): Record<string, boolean> => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return {};
  };

  const [inProgressTrackIds, setInProgressTrackIds] = useState<Set<string>>(() => {
    try {
      localStorage.removeItem("stba_doctrine_in_progress_tracks");
      localStorage.removeItem("stba_doctrine_explored_nodes_v2");
      const saved = localStorage.getItem(DOCTRINE_PROGRESS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return new Set(parsed);
      }
    } catch {}
    return new Set();
  });

  // Per-node highest completed study step (`1`..`4`): 1=Scriptures, 2=Connected Doctrines, 3=SDA Concepts, 4=Blueprint Opened
  const [nodeStepDepths, setNodeStepDepths] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(DOCTRINE_NODE_STEPS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return {};
  });

  // Tracks where the user currently is inside each track
  const [trackLocations, setTrackLocations] = useState<Record<string, { nodeId: string; step: number }>>(() => {
    try {
      const saved = localStorage.getItem(DOCTRINE_TRACK_LOCATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return {};
  });

  const [clickedLinksMap, setClickedLinksMap] = useState<Record<string, boolean>>(() =>
    readJsonBoolMap(DOCTRINE_CLICKED_LINKS_STORAGE_KEY)
  );
  const [masteredCardMap, setMasteredCardMap] = useState<Record<string, boolean>>(() =>
    readJsonBoolMap("stba_blueprint_mastered_cards")
  );
  const [readMoreCardMap, setReadMoreCardMap] = useState<Record<string, boolean>>(() =>
    readJsonBoolMap("stba_blueprint_read_more_cards")
  );
  const [clickedBpVerseMap, setClickedBpVerseMap] = useState<Record<string, boolean>>(() =>
    readJsonBoolMap("stba_blueprint_clicked_verses")
  );
  const [hoveredNotchId, setHoveredNotchId] = useState<string | null>(null);

  const refreshMasteredCards = () => {
    setMasteredCardMap(readJsonBoolMap("stba_blueprint_mastered_cards"));
    setReadMoreCardMap(readJsonBoolMap("stba_blueprint_read_more_cards"));
    setClickedBpVerseMap(readJsonBoolMap("stba_blueprint_clicked_verses"));
  };

  React.useEffect(() => {
    refreshMasteredCards();
  }, [stage, selectedTrackId]);

  const markTrackInProgress = (trackId: string) => {
    setInProgressTrackIds((prev) => {
      if (prev.has(trackId)) return prev;
      const next = new Set(prev);
      next.add(trackId);
      try {
        localStorage.setItem(DOCTRINE_PROGRESS_STORAGE_KEY, JSON.stringify([...next]));
      } catch {}
      return next;
    });
  };

  const recordClickedLink = (key: string) => {
    if (!key) return;
    markTrackInProgress(selectedTrackId);
    setClickedLinksMap((prev) => {
      if (prev[key]) return prev;
      const next = { ...prev, [key]: true };
      try {
        localStorage.setItem(DOCTRINE_CLICKED_LINKS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const recordNodeProgress = (trackId: string, nodeId: string, step: 0 | 1 | 2 | 3 | 4) => {
    if (!trackId || !nodeId) return;
    setTrackLocations((prev) => {
      const existing = prev[trackId];
      // Preserve prior node location when only entering hub at step 0
      if (step === 0 && existing) return prev;
      const next = { ...prev, [trackId]: { nodeId, step } };
      try {
        localStorage.setItem(DOCTRINE_TRACK_LOCATION_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    if (step >= 1) {
      markTrackInProgress(trackId);
      const key = `${trackId}:${nodeId}`;
      setNodeStepDepths((prev) => {
        const prevDepth = prev[key] || 0;
        if (step <= prevDepth) return prev;
        const next = { ...prev, [key]: step };
        try {
          localStorage.setItem(DOCTRINE_NODE_STEPS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        recordDoctrineNavigatorProgress(key);
        return next;
      });
    }
  };

  const selectedTrackStats = useMemo(() => {
    const nodes = activeSpec.nodes;
    const nodeStats = nodes.map((node) => {
      const key = `${selectedTrackId}:${node.id}`;
      const stepDepth = nodeStepDepths[key] || 0;
      const bp = getArchitecturalBlueprintForNode(node, activeSpec.shortTitle);
      const bpCards = bp.columns.flatMap((col) => col.cards);
      const totalCards = bpCards.length;
      const bpUniqueVerses = Array.from(new Set(bpCards.flatMap((c) => c.verses.map((v) => v.toLowerCase()))));

      const stage2RefHits = node.anchorRefs.filter(
        (r) => !!clickedLinksMap[`${selectedTrackId}:${node.id}:ref:${r.toLowerCase()}`]
      ).length;
      const readMoreHits = bpCards.filter((c) => !!readMoreCardMap[c.id]).length;
      const bpVerseHits = bpUniqueVerses.filter((v) => !!clickedBpVerseMap[`${node.id}:${v}`]).length;
      const tickHits = bpCards.filter((c) => !!masteredCardMap[c.id]).length;

      const hasStudyLaunch = !!clickedLinksMap[`${selectedTrackId}:${node.id}:study`];
      const hasConceptClick = Object.keys(clickedLinksMap).some(
        (k) => k.startsWith(`${selectedTrackId}:${node.id}:concept:`) && clickedLinksMap[k]
      );
      const bonusPts = (hasStudyLaunch ? 1 : 0) + (hasConceptClick ? 1 : 0);

      const effectiveDepth = Math.min(4, stepDepth);
      const nodeMaxPts = 4 + node.anchorRefs.length + bpCards.length + bpUniqueVerses.length + bpCards.length;
      const nodeEarnedPts = Math.min(
        nodeMaxPts,
        effectiveDepth + stage2RefHits + readMoreHits + bpVerseHits + tickHits + bonusPts
      );
      const nodePct = nodeMaxPts > 0 ? Math.min(100, Math.round((nodeEarnedPts / nodeMaxPts) * 100)) : 0;
      const isStarted = nodeEarnedPts > 0;
      const isCompletedNode =
        nodePct === 100 || (tickHits === totalCards && totalCards > 0 && effectiveDepth >= 4);

      let statusLabel = "Not Started";
      if (isCompletedNode) {
        statusLabel = "Completed • All Pillars Mastered";
      } else if (effectiveDepth >= 4) {
        statusLabel =
          tickHits > 0
            ? `Stage 3 • Blueprint (${tickHits}/${totalCards} Pillars Ticked)`
            : "Stage 3 • Blueprint Opened";
      } else if (effectiveDepth === 3) {
        statusLabel = "Step 3/4 • SDA Concepts Revealed";
      } else if (effectiveDepth === 2) {
        statusLabel = "Step 2/4 • Connected Doctrines";
      } else if (effectiveDepth === 1) {
        statusLabel = "Step 1/4 • Anchor Scriptures";
      } else if (nodeEarnedPts > 0) {
        statusLabel = "In Progress • Links Explored";
      }

      return {
        node,
        stepDepth: effectiveDepth,
        masteredCount: tickHits,
        totalCards,
        nodeEarnedPts,
        nodeMaxPts,
        nodePct,
        isStarted,
        isCompletedNode,
        statusLabel
      };
    });

    const totalEarned = nodeStats.reduce((sum, item) => sum + item.nodeEarnedPts, 0);
    const totalMax = nodeStats.reduce((sum, item) => sum + item.nodeMaxPts, 0);
    const rawTrackPct = totalMax > 0 ? Math.min(100, Math.round((totalEarned / totalMax) * 100)) : 0;
    const trackPct = inProgressTrackIds.has(selectedTrackId) && rawTrackPct === 0 ? 1 : rawTrackPct;

    const startedNodesCount = nodeStats.filter((item) => item.isStarted).length;
    const masteredNodesCount = nodeStats.filter((item) => item.isCompletedNode).length;

    const savedLoc = trackLocations[selectedTrackId];
    const currentItem =
      (savedLoc && nodeStats.find((item) => item.node.id === savedLoc.nodeId)) || nodeStats[0];

    return {
      nodeStats,
      trackPct,
      startedNodesCount,
      masteredNodesCount,
      totalNodes: nodes.length,
      currentLocation: currentItem
    };
  }, [
    activeSpec,
    selectedTrackId,
    nodeStepDepths,
    masteredCardMap,
    readMoreCardMap,
    clickedBpVerseMap,
    clickedLinksMap,
    trackLocations,
    inProgressTrackIds
  ]);

  // Stage 2 Interactive Constellation state (Unified 4-Click Adventist Theology Progression on ALL Doctrine Nodes)
  // Click 1: Anchor Scriptures | Click 2: Connected Doctrines | Click 3: Interconnected SDA Concepts | Click 4: Architectural Blueprint
  const [focusedNodeId, setFocusedNodeId] = useState<string>(activeSpec.nodes[0]?.id || "");
  const [focusStep, setFocusStep] = useState<0 | 1 | 2 | 3>(0);
  const [hasInteractedWithNode, setHasInteractedWithNode] = useState<boolean>(false);
  const [elderDrawerOpen, setElderDrawerOpen] = useState<boolean>(false);
  const [revealedNodeIds, setRevealedNodeIds] = useState<Set<string>>(() => new Set([activeSpec.nodes[0]?.id || ""]));
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [previewScripture, setPreviewScripture] = useState<ConstellationScriptureNode | null>(null);
  const [previewConcept, setPreviewConcept] = useState<SdaInterconnectedConcept | null>(null);
  const [breadcrumbPath, setBreadcrumbPath] = useState<string[]>([activeSpec.shortTitle]);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [portalTransitionLabel, setPortalTransitionLabel] = useState<string | null>(null);
  const panStartRef = React.useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  const maxRing = useMemo(() => {
    let m = 1;
    for (const n of activeSpec.nodes) {
      if (typeof n.ring === "number" && n.ring > m) m = n.ring;
    }
    return m;
  }, [activeSpec]);
  const [hubRingLevel, setHubRingLevel] = useState<number>(0); // 0 = hub only, 1..maxRing = sequential layers revealed by clicking hub

  const allRevealed = revealedNodeIds.size >= activeSpec.nodes.length;
  const constellationExpanded = revealedNodeIds.size > 1 || focusStep > 0;
  const isNodeVisible = (node: ConstellationDoctrineNode) => {
    if (node.isHub) return true;
    return revealedNodeIds.has(node.id);
  };
  const visibleNodeCount = useMemo(
    () => activeSpec.nodes.filter((n) => isNodeVisible(n)).length,
    [activeSpec, revealedNodeIds]
  );

  // Dynamically compute Interconnected SDA Concepts around the focused node on Click 3 (wide galactic orbit)
  const focusedConceptSatellites = useMemo(() => {
    if (focusStep < 3 || !focusedNodeId) return [];
    const node = activeSpec.nodes.find((n) => n.id === focusedNodeId);
    if (!node) return [];
    const concepts = getSdaConceptsForNode(node);
    const count = concepts.length;
    const radius = node.anchorRefs.length >= 7 ? 310 : 255;
    return concepts.map((concept, idx) => {
      // Offset angles cleanly between scripture satellites so zero labels collide
      const angle = -Math.PI / 4 + (idx / count) * (Math.PI * 2);
      return {
        id: `concept-${node.id}-${idx}`,
        concept,
        parentNodeId: node.id,
        x: Math.round(node.x + Math.cos(angle) * radius),
        y: Math.round(node.y + Math.sin(angle) * radius)
      };
    });
  }, [activeSpec, focusedNodeId, focusStep]);

  // Keep focused node & progressive state synced when track changes
  React.useEffect(() => {
    const hub = activeSpec.nodes.find((n) => n.isHub) || activeSpec.nodes[0];
    setFocusedNodeId(hub?.id || "");
    setFocusStep(0);
    setHubRingLevel(0);
    setHasInteractedWithNode(false);
    setElderDrawerOpen(false);
    setRevealedNodeIds(new Set(hub ? [hub.id] : []));
    setPreviewScripture(null);
    setPreviewConcept(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPortalTransitionLabel(null);
    setBreadcrumbPath((prev) => (prev.length > 1 && stage === "constellation" ? [activeSpec.shortTitle, hub?.label || ""] : [activeSpec.shortTitle]));
  }, [selectedTrackId]);

  const [liveKjvCache, setLiveKjvCache] = useState<Record<string, string>>({});

  // Live 1ms KJV lookup via /api/study/quick-verse so EVERY supporting scripture across all 28 beliefs & tracks shows real KJV text!
  const openScripturePopup = async (refStr: string, fallbackNode?: ConstellationScriptureNode) => {
    const targetNodeId = fallbackNode?.parentNodeId || focusedNodeId;
    if (targetNodeId) {
      recordClickedLink(`${selectedTrackId}:${targetNodeId}:ref:${refStr.toLowerCase()}`);
    }
    const cached = liveKjvCache[refStr.toLowerCase()];
    const initialText = cached || fallbackNode?.verseText || getInlineKjvText(refStr);
    const nodeObj: ConstellationScriptureNode = fallbackNode
      ? { ...fallbackNode, verseText: initialText }
      : { id: `ref-${refStr}`, reference: refStr, verseText: initialText, parentNodeId: focusedNodeId, x: 500, y: 300 };
    setPreviewScripture(nodeObj);

    if (cached) return;
    try {
      const resp = await fetch("/api/study/quick-verse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ references: [refStr] })
      });
      if (resp.ok) {
        const data = await resp.json();
        const hit = data?.results?.[refStr] || (data?.results ? Object.values(data.results)[0] : null) as any;
        if (hit?.combinedText) {
          const kjvText = String(hit.combinedText).trim();
          setLiveKjvCache((prev) => ({ ...prev, [refStr.toLowerCase()]: kjvText }));
          setPreviewScripture((cur) => (cur && cur.reference === refStr ? { ...cur, verseText: kjvText } : cur));
        }
      }
    } catch {}
  };

  // Built-in KJV lookup helper for instant initial render before live /api/study/quick-verse resolves
  const getInlineKjvText = (refStr: string): string => {
    if (liveKjvCache[refStr.toLowerCase()]) return liveKjvCache[refStr.toLowerCase()];
    const fromStatic = activeSpec.scriptureNodes.find(
      (s) => s.reference.toLowerCase() === refStr.toLowerCase()
    );
    if (fromStatic) return fromStatic.verseText;
    const fromTrack = activeTrackDb.key_references.find(
      (kr) => kr.reference.toLowerCase() === refStr.toLowerCase()
    );
    if (fromTrack) return fromTrack.text;
    const QUICK_KJV: Record<string, string> = {
      "2 timothy 3:16-17": "All scripture is given by inspiration of God, and is profitable for doctrine, for reproof, for correction, for instruction in righteousness: That the man of God may be perfect, throughly furnished unto all good works.",
      "2 peter 1:20-21": "Knowing this first, that no prophecy of the scripture is of any private interpretation. For the prophecy came not in old time by the will of man: but holy men of God spake as they were moved by the Holy Ghost.",
      "isaiah 28:9-10": "Whom shall he teach knowledge? and whom shall he make to understand doctrine? For precept must be upon precept, precept upon precept; line upon line, line upon line; here a little, and there a little.",
      "isaiah 8:20": "To the law and to the testimony: if they speak not according to this word, it is because there is no light in them.",
      "1 timothy 4:15-16": "Meditate upon these things; give thyself wholly to them; that thy profiting may appear to all. Take heed unto thyself, and unto the doctrine; continue in them: for in doing this thou shalt both save thyself, and them that hear thee.",
      "2 timothy 2:15": "Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.",
      "psalm 119:105": "Thy word is a lamp unto my feet, and a light unto my path.",
      "acts 17:11": "These were more noble than those in Thessalonica, in that they received the word with all readiness of mind, and searched the scriptures daily, whether those things were so."
    };
    return QUICK_KJV[refStr.toLowerCase()] || `Loading ${refStr} (KJV)…`;
  };

  // Helper: pick angular slots that stay cleanly in the open gaps BETWEEN outgoing doctrine connector lines
  const pickClearAngles = (node: ConstellationDoctrineNode, count: number, baseOffset = 0): number[] => {
    const blocked: number[] = [];
    for (const targetId of node.connectedTo) {
      const target = activeSpec.nodes.find((n) => n.id === targetId);
      if (target) {
        blocked.push(Math.atan2(target.y - node.y, target.x - node.x));
      }
    }
    const norm = (a: number) => {
      let x = a % (Math.PI * 2);
      if (x < 0) x += Math.PI * 2;
      return x;
    };
    const sorted = blocked.map(norm).sort((a, b) => a - b);
    // Find open gaps between outgoing lines and place satellites at gap midpoints (avoiding lines completely!)
    if (sorted.length >= 2) {
      const gaps: { mid: number; size: number }[] = [];
      for (let i = 0; i < sorted.length; i++) {
        const a = sorted[i];
        const b = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + Math.PI * 2;
        const size = b - a;
        if (size > 0.35) {
          gaps.push({ mid: norm(a + size / 2 + baseOffset), size });
        }
      }
      gaps.sort((g1, g2) => g2.size - g1.size);
      if (gaps.length > 0 && count <= gaps.length) {
        return gaps.slice(0, count).map((g) => g.mid);
      }
      if (gaps.length > 0) {
        // Distribute across the largest open gaps
        const res: number[] = [];
        for (let i = 0; i < count; i++) {
          const g = gaps[i % gaps.length];
          const slot = Math.floor(i / gaps.length);
          const jitter = slot === 0 ? 0 : (slot % 2 === 1 ? 0.24 : -0.24) * Math.ceil(slot / 2);
          res.push(norm(g.mid + jitter));
        }
        return res;
      }
    }
    // Fallback balanced circle avoiding straight diagonals
    return Array.from({ length: count }, (_, idx) => -Math.PI / 2 + baseOffset + (idx / count) * Math.PI * 2);
  };

  // Dynamically compute ONLY the currently focused node's specific anchor scriptures in open gaps between lines!
  const focusedScriptureSatellites = useMemo<ConstellationScriptureNode[]>(() => {
    if (focusStep < 1 || !focusedNodeId) return [];
    const node = activeSpec.nodes.find((n) => n.id === focusedNodeId);
    if (!node || !node.anchorRefs || node.anchorRefs.length === 0) return [];
    const count = node.anchorRefs.length;
    const radius = count >= 7 ? 185 : count >= 5 ? 168 : count >= 4 ? 156 : 148;
    const angles = pickClearAngles(node, count, 0);
    return node.anchorRefs.map((ref, idx) => {
      const angle = angles[idx];
      return {
        id: `sat-${node.id}-${idx}`,
        reference: ref,
        verseText: getInlineKjvText(ref),
        parentNodeId: node.id,
        x: Math.round(node.x + Math.cos(angle) * radius),
        y: Math.round(node.y + Math.sin(angle) * radius)
      };
    });
  }, [activeSpec, focusedNodeId, focusStep, liveKjvCache]);

  // Lock body scroll in dedicated full-screen Stage 2 & Stage 3 overlays; allow ESC in Stage 2
  React.useEffect(() => {
    if (stage !== "constellation" && stage !== "blueprint") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (stage !== "constellation") return;
      if (e.key === "Escape") {
        if (previewScripture) {
          setPreviewScripture(null);
        } else if (previewConcept) {
          setPreviewConcept(null);
        } else if (elderDrawerOpen) {
          setElderDrawerOpen(false);
        } else {
          setStage("overview");
          setBreadcrumbPath([activeSpec.shortTitle]);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [stage, previewScripture, previewConcept, elderDrawerOpen, activeSpec.shortTitle]);

  const handleResetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheelZoom = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.14 : -0.14;
    setZoom((z) => Math.min(2.6, Math.max(0.4, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    // Only pan when dragging background (not clicking a node)
    if ((e.target as HTMLElement).closest("[data-constellation-node='true']")) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = (e.clientX - panStartRef.current.x) / zoom;
    const dy = (e.clientY - panStartRef.current.y) / zoom;
    setPan({ x: panStartRef.current.origX + dx, y: panStartRef.current.origY + dy });
  };

  const handlePointerUpCanvas = (e?: React.PointerEvent<SVGSVGElement>) => {
    if (e && panStartRef.current) {
      const moved = Math.hypot(e.clientX - panStartRef.current.x, e.clientY - panStartRef.current.y);
      if (moved < 6) {
        if (elderDrawerOpen) setElderDrawerOpen(false);
        if (previewScripture) setPreviewScripture(null);
        if (previewConcept) setPreviewConcept(null);
      }
    }
    setIsPanning(false);
    panStartRef.current = null;
  };

  // Tier Gating + Sequential Unlocking Helpers
  // Free (Beginner) tier: access to 28 Fundamental Beliefs (Beliefs #1-#7); Belief #8+ and all other 5 tracks require Scholar Tier.
  const isTrackTierLocked = (trackId: string): boolean => {
    return isFreeTier && trackId !== "fundamental-beliefs";
  };

  const isNodeTierLocked = (nodeId: string): boolean => {
    if (!isFreeTier) return false;
    if (selectedTrackId !== "fundamental-beliefs") return true;
    const idx = activeSpec.nodes.findIndex((n) => n.id === nodeId);
    return idx >= FREE_TIER_MAX_FUNDAMENTALS;
  };

  // Ensure Free-tier users always land on 28 Fundamental Beliefs if another track was selected previously
  React.useEffect(() => {
    if (isFreeTier && selectedTrackId !== "fundamental-beliefs") {
      onSelectTrack("fundamental-beliefs");
    }
  }, [isFreeTier, selectedTrackId, onSelectTrack]);

  const isNodeCompletedInTrack = (trackId: string, nodeId: string): boolean => {
    return (nodeStepDepths[`${trackId}:${nodeId}`] || 0) >= 4;
  };

  const isTrackFullyCompleted = (trackId: string): boolean => {
    const spec = TRACK_BLUEPRINTS[trackId];
    if (!spec || spec.nodes.length === 0) return false;
    return spec.nodes.every((n) => isNodeCompletedInTrack(trackId, n.id));
  };

  const effectiveActiveLockedTrackId =
    activeLockedTrackId && !isTrackFullyCompleted(activeLockedTrackId)
      ? activeLockedTrackId
      : null;

  const isTrackLocked = (trackId: string): boolean => {
    if (isTrackTierLocked(trackId)) return true;
    return Boolean(effectiveActiveLockedTrackId && effectiveActiveLockedTrackId !== trackId);
  };

  const isNodeUnlockedInActiveTrack = (nodeId: string): boolean => {
    if (isNodeTierLocked(nodeId)) return false;
    const idx = activeSpec.nodes.findIndex((n) => n.id === nodeId);
    if (idx <= 0) return true;
    const prevNode = activeSpec.nodes[idx - 1];
    return isNodeCompletedInTrack(selectedTrackId, prevNode.id);
  };

  // Smooth zoom-and-recenter transition into target doctrine portal as new central pillar
  const handlePortalTransition = (portal: ConstellationPortalNode) => {
    if (isTrackTierLocked(portal.targetTrackId)) {
      openUpgradeModal("Scholar", portal.label);
      return;
    }
    if (isTrackLocked(portal.targetTrackId)) {
      const activeTitle =
        TRACK_BLUEPRINTS[effectiveActiveLockedTrackId || selectedTrackId]?.shortTitle || activeSpec.shortTitle;
      showLockNotice(
        `Complete all nodes in "${activeTitle}" first to unlock "${portal.label}".`
      );
      return;
    }
    setPreviewScripture(null);
    setHasInteractedWithNode(false);
    setElderDrawerOpen(false);
    setPortalTransitionLabel(portal.label);
    setZoom(1.55);
    setPan({ x: 500 - portal.x, y: 300 - portal.y });
    setTimeout(() => {
      markTrackInProgress(portal.targetTrackId);
      const targetSpec = TRACK_BLUEPRINTS[portal.targetTrackId];
      const targetHub = targetSpec?.nodes.find((n) => n.isHub) || targetSpec?.nodes[0];
      if (targetHub) recordNodeProgress(portal.targetTrackId, targetHub.id, 0);
      onSelectTrack(portal.targetTrackId);
      setStage("constellation");
    }, 360);
  };

  const focusedNode: ConstellationDoctrineNode = useMemo(() => {
    return activeSpec.nodes.find((n) => n.id === focusedNodeId) || activeSpec.nodes[0];
  }, [activeSpec, focusedNodeId]);

  const activeHighlightId = hoveredNodeId || focusedNodeId;

  const isEdgeHighlighted = (aId: string, bId: string) => {
    if (!activeHighlightId) return false;
    return aId === activeHighlightId || bId === activeHighlightId;
  };

  const isNodeConnectedToHighlight = (nodeId: string) => {
    if (!activeHighlightId) return false;
    if (nodeId === activeHighlightId) return true;
    const target = activeSpec.nodes.find((n) => n.id === activeHighlightId);
    return !!target?.connectedTo.includes(nodeId);
  };

  const handleSelectTrackCard = (trackId: string) => {
    // Free tier: prompt Scholar upgrade on any locked paid doctrine track
    if (isTrackTierLocked(trackId)) {
      const targetTitle = TRACK_BLUEPRINTS[trackId]?.shortTitle || "Advanced Doctrine Track";
      showLockNotice(`"${targetTitle}" is available on the Scholar Tier. Free Tier includes 28 Fundamental Beliefs (#1–#7).`);
      openUpgradeModal("Scholar", targetTitle);
      return;
    }
    // Single-click is a Selection/Preview only (never marks In-Progress or locks other tracks)
    if (isTrackLocked(trackId)) {
      const lockedByTitle =
        TRACK_BLUEPRINTS[effectiveActiveLockedTrackId || ""]?.shortTitle || "your active doctrine track";
      const targetTitle = TRACK_BLUEPRINTS[trackId]?.shortTitle || "this doctrine";
      showLockNotice(
        `Complete "${lockedByTitle}" first to unlock "${targetTitle}".`
      );
      return;
    }
    onSelectTrack(trackId);
    const nextSpec = TRACK_BLUEPRINTS[trackId];
    if (nextSpec) {
      setBreadcrumbPath([nextSpec.shortTitle]);
    }
  };

  const enterConstellationForTrack = (targetTrackId: string, preferredNodeId?: string) => {
    const targetSpec = TRACK_BLUEPRINTS[targetTrackId] || activeSpec;
    if (isTrackTierLocked(targetTrackId)) {
      openUpgradeModal("Scholar", targetSpec.shortTitle);
      return;
    }
    if (isTrackLocked(targetTrackId)) {
      const lockedByTitle =
        TRACK_BLUEPRINTS[effectiveActiveLockedTrackId || ""]?.shortTitle || "your active doctrine track";
      showLockNotice(
        `Complete "${lockedByTitle}" first before entering "${targetSpec.shortTitle}".`
      );
      return;
    }
    if (targetTrackId !== selectedTrackId) {
      onSelectTrack(targetTrackId);
    }
    if (!effectiveActiveLockedTrackId && !isTrackFullyCompleted(targetTrackId)) {
      setActiveLockedTrackId(targetTrackId);
      try {
        localStorage.setItem(DOCTRINE_ACTIVE_LOCK_TRACK_KEY, targetTrackId);
      } catch {}
    }
    markTrackInProgress(targetTrackId);
    const hub = targetSpec.nodes.find((n) => n.isHub) || targetSpec.nodes[0];
    const restoredRevealed = new Set<string>([hub.id]);
    for (const node of targetSpec.nodes) {
      const depth = nodeStepDepths[`${targetTrackId}:${node.id}`] || 0;
      if (depth >= 1) {
        restoredRevealed.add(node.id);
      }
      if (depth >= 2) {
        for (const connId of node.connectedTo) {
          restoredRevealed.add(connId);
        }
      }
    }

    const preferredNode = preferredNodeId
      ? targetSpec.nodes.find((n) => n.id === preferredNodeId && restoredRevealed.has(n.id))
      : undefined;
    const savedLoc = trackLocations[targetTrackId];
    const savedNode = savedLoc ? targetSpec.nodes.find((n) => n.id === savedLoc.nodeId) : undefined;
    const savedNodeDepth = savedNode ? nodeStepDepths[`${targetTrackId}:${savedNode.id}`] || 0 : 0;

    const targetNode = preferredNode || (savedNode && savedNodeDepth >= 1 ? savedNode : hub);
    const savedDepth = nodeStepDepths[`${targetTrackId}:${targetNode.id}`] || 0;
    const initialStep = (savedDepth > 0 ? Math.min(savedDepth, 3) : 0) as 0 | 1 | 2 | 3;

    if (savedDepth === 0) {
      recordNodeProgress(targetTrackId, targetNode.id, 0);
    }

    const unlockedFromNotch = !!preferredNode;
    setHasInteractedWithNode(unlockedFromNotch);
    setElderDrawerOpen(unlockedFromNotch);
    setFocusedNodeId(targetNode.id);
    setFocusStep(initialStep);
    setHubRingLevel(savedDepth >= 3 ? maxRing : savedDepth >= 2 ? 1 : 0);
    setRevealedNodeIds(restoredRevealed);
    setZoom(targetNode.isHub ? 1 : 1.05);
    setPan(targetNode.isHub ? { x: 0, y: 0 } : { x: 500 - targetNode.x, y: 300 - targetNode.y });
    setBreadcrumbPath([targetSpec.shortTitle, targetNode.label]);
    setStage("constellation");
  };

  const enterConstellationAt = (preferredNodeId?: string) => {
    enterConstellationForTrack(selectedTrackId, preferredNodeId);
  };

  const handleEnterConstellation = () => {
    enterConstellationAt();
  };

  /**
   * Unified 4-Click Adventist Theology Progression for ALL Doctrine Nodes:
   * - Click 1: Recenters focus on the node & reveals its supporting KJV Anchor Scriptures.
   * - Click 2: Expands & illuminates its Connected SDA Doctrines outward with glowing gold paths.
   * - Click 3: Reveals its Interconnected Seventh-day Adventist Theological Concepts (non-doctrine supporting concepts).
   * - Click 4: Transitions directly into Stage 3 Detailed Architectural Blueprint.
   */
  const handleConstellationNodeClick = (node: ConstellationDoctrineNode) => {
    const nodeIdx = activeSpec.nodes.findIndex((n) => n.id === node.id);
    if (isNodeTierLocked(node.id)) {
      const featureLabel = `Belief #${nodeIdx + 1}: ${node.label}`;
      showLockNotice(
        `Free Tier includes Beliefs #1–#7. Upgrade to Scholar Tier to unlock ${featureLabel} and all 6 Doctrine Tracks.`
      );
      openUpgradeModal("Scholar", featureLabel);
      return;
    }
    if (!isNodeUnlockedInActiveTrack(node.id)) {
      const prevNode = nodeIdx > 0 ? activeSpec.nodes[nodeIdx - 1] : null;
      showLockNotice(
        prevNode
          ? `Sequential Path: Complete "${prevNode.label}" (all 4 steps & blueprint) first to unlock "${node.label}".`
          : `Complete the previous doctrine step first to unlock "${node.label}".`
      );
      return;
    }

    setPreviewScripture(null);
    setPreviewConcept(null);

    const wasInteracted = hasInteractedWithNode;
    if (!wasInteracted) setHasInteractedWithNode(true);
    // Slide Elder Stephen open whenever selecting or interacting with a doctrine node
    setElderDrawerOpen(true);
    updateDoctrineContext({
      trackId: selectedTrackId,
      trackTitle: activeSpec.shortTitle,
      sectionIndex: node.sectionIndex,
      sectionTitle: node.label,
      keyTexts: node.anchorRefs,
      description: node.summary
    });

    // Click 1: Selecting any new node (or initial click on core hub) -> Recenter & reveal its specific Anchor Scriptures
    if (focusedNodeId !== node.id || focusStep === 0) {
      recordNodeProgress(selectedTrackId, node.id, 1);
      setFocusedNodeId(node.id);
      setFocusStep(1);
      setRevealedNodeIds((prev) => new Set([...prev, node.id]));
      setPan({ x: 500 - node.x, y: 300 - node.y });
      setZoom(node.isHub ? 1 : 1.1);
      setBreadcrumbPath([activeSpec.shortTitle, node.label, "1/4 Anchor Scriptures"]);
      return;
    }

    // Click 2: Expand & illuminate Connected Doctrines outward (for hub, reveals Ring 1; for any node, reveals all connected doctrines)
    if (focusStep === 1) {
      recordNodeProgress(selectedTrackId, node.id, 2);
      setFocusStep(2);
      setRevealedNodeIds((prev) => {
        const next = new Set(prev);
        next.add(node.id);
        for (const connId of node.connectedTo) next.add(connId);
        return next;
      });
      if (node.isHub) {
        setHubRingLevel((r) => Math.max(r, 1));
        setPan({ x: 0, y: 0 });
        setZoom(0.95);
      } else {
        setPan({ x: 500 - node.x, y: 300 - node.y });
        setZoom(0.98);
      }
      setBreadcrumbPath([activeSpec.shortTitle, node.label, "2/4 Connected Doctrines"]);
      return;
    }

    // Click 3: Reveal Interconnected Seventh-day Adventist Theological Concepts around this doctrine!
    if (focusStep === 2) {
      recordNodeProgress(selectedTrackId, node.id, 3);
      setFocusStep(3);
      if (node.isHub && hubRingLevel < maxRing) {
        setHubRingLevel(maxRing);
      }
      setPan({ x: 500 - node.x, y: 300 - node.y });
      setZoom(0.92);
      setBreadcrumbPath([activeSpec.shortTitle, node.label, "3/4 SDA Concepts"]);
      return;
    }

    // Click 4: Transition directly into Stage 3 Detailed Architectural Blueprint!
    recordNodeProgress(selectedTrackId, node.id, 4);
    setBreadcrumbPath([activeSpec.shortTitle, node.label, "Architectural Blueprint"]);
    setStage("blueprint");
  };

  const handleOpenBlueprint = () => {
    if (focusedNode) recordNodeProgress(selectedTrackId, focusedNode.id, 4);
    setBreadcrumbPath([activeSpec.shortTitle, focusedNode.label, "Architectural Blueprint"]);
    setStage("blueprint");
  };

  const handleLaunchBibleStudyWithProgress = (reference: string, topic: string) => {
    if (focusedNode?.id) {
      recordClickedLink(`${selectedTrackId}:${focusedNode.id}:study`);
      recordClickedLink(`${selectedTrackId}:${focusedNode.id}:ref:${reference.toLowerCase()}`);
    }
    onLaunchBibleStudy(reference, topic);
  };

  const currentTrackIdx = TRACK_BLUEPRINT_ORDER.indexOf(selectedTrackId as any);
  const handleCycleTrack = (dir: -1 | 1) => {
    const nextIdx = (currentTrackIdx + dir + TRACK_BLUEPRINT_ORDER.length) % TRACK_BLUEPRINT_ORDER.length;
    handleSelectTrackCard(TRACK_BLUEPRINT_ORDER[nextIdx]);
  };

  // Deduplicate doctrine-to-doctrine edges for SVG rendering
  const doctrineEdges = useMemo(() => {
    const seen = new Set<string>();
    const list: { from: ConstellationDoctrineNode; to: ConstellationDoctrineNode; key: string }[] = [];
    for (const node of activeSpec.nodes) {
      for (const targetId of node.connectedTo) {
        const target = activeSpec.nodes.find((n) => n.id === targetId);
        if (!target) continue;
        const pairKey = [node.id, target.id].sort().join("--");
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        list.push({ from: node, to: target, key: pairKey });
      }
    }
    return list;
  }, [activeSpec]);

  // Dedicated Full-Screen Stage 2 Constellation Portal (rendered outside AnimatePresence so portals mount cleanly)
  const fullScreenConstellationOverlay =
    stage === "constellation" && typeof document !== "undefined"
      ? createPortal(
          <div
            key={`constellation-fullscreen-${selectedTrackId}`}
            className="fixed inset-0 z-[9999] flex flex-row text-[#F4EFE4] overflow-hidden"
            style={{
              width: "100vw",
              height: "100vh",
              background:
                "radial-gradient(circle at 75% 18%, rgba(212,175,55,0.16) 0%, transparent 40%), radial-gradient(circle at 18% 82%, rgba(180,120,45,0.14) 0%, transparent 45%), linear-gradient(160deg, #040914 0%, #09152B 50%, #050E20 100%)"
            }}
          >
            {/* Full-screen starfield texture */}
            <div
              className="pointer-events-none absolute inset-0 opacity-40"
              style={{
                backgroundImage:
                  "radial-gradient(1.5px 1.5px at 14% 22%, #F6E29B 50%, transparent 100%), radial-gradient(1px 1px at 32% 74%, #FFFFFF 50%, transparent 100%), radial-gradient(1.5px 1.5px at 68% 18%, #F6E29B 50%, transparent 100%), radial-gradient(1px 1px at 84% 46%, #FFFFFF 50%, transparent 100%), radial-gradient(1.2px 1.2px at 54% 86%, #E5C158 50%, transparent 100%), radial-gradient(1px 1px at 22% 48%, #FFFFFF 50%, transparent 100%), radial-gradient(1.5px 1.5px at 90% 15%, #F6E29B 50%, transparent 100%)"
              }}
            />

            {/* LEFT MAIN WORKSPACE COLUMN (Smoothly shifts left when Elder Stephen slides out from the right) */}
            <div className="relative flex-1 min-w-0 flex flex-col h-full overflow-hidden transition-all duration-300">
              {/* Full-Viewport Constellation SVG Canvas */}
              <div className="relative flex-1 min-h-0 w-full overflow-hidden">
                {/* Floating Top-Left: Exit Full-Screen + Breadcrumb + Progressive Counter HUD */}
                <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-360px)]">
                <button
                  type="button"
                  onClick={() => {
                    setStage("overview");
                    setBreadcrumbPath([activeSpec.shortTitle]);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#071328]/90 border border-[#D4AF37]/40 text-xs font-semibold text-[#FDF0BE] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer shadow-lg backdrop-blur-md"
                >
                  <ChevronLeft className="w-4 h-4 text-[#E5C158]" />
                  <span>Exit Map</span>
                </button>

                <div className="flex items-center gap-2 text-[11px] font-mono text-[#B7C5DE] bg-[#071328]/85 px-3.5 py-2 rounded-xl border border-[#D4AF37]/30 backdrop-blur-md shadow-lg">
                  <Sparkles className="w-3.5 h-3.5 text-[#E5C158] shrink-0" />
                  <span className="text-[#FDF0BE] font-bold">{activeSpec.shortTitle}</span>
                  <span className="text-[#D4AF37]/50">•</span>
                  <span className="text-[#F3D77D] font-bold">
                    {visibleNodeCount}/{activeSpec.nodes.length}
                  </span>
                  <span className="hidden lg:inline text-[#9FB0CD]">
                    {focusStep === 0
                      ? `— Click 1/4: Reveal ${focusedNode.label} Scriptures`
                      : focusStep === 1
                        ? `— Click 2/4: Expand Connected Doctrines`
                        : focusStep === 2
                          ? `— Click 3/4: Reveal Interconnected SDA Concepts`
                          : `— Click 4/4: Open Architectural Blueprint`}
                  </span>
                </div>
              </div>

              {/* Portal Zoom-and-Recenter Transition Overlay */}
              <AnimatePresence>
                {portalTransitionLabel && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-30 flex items-center justify-center bg-[#040B1A]/60 backdrop-blur-xs pointer-events-none"
                  >
                    <div className="px-5 py-2.5 rounded-full bg-[#091F36]/95 border border-[#5EEAD4]/60 text-[#99F6E4] font-mono text-xs tracking-wider shadow-[0_0_25px_rgba(45,212,191,0.35)]">
                      Entering Portal → {portalTransitionLabel}…
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Sequential Lock Notice Banner in Stage 2 Constellation */}
              {lockNotice && (
                <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-md px-4 py-2.5 rounded-xl bg-[#091831]/95 border border-[#E5C158]/70 text-[#FDF0BE] text-xs font-medium shadow-2xl flex items-center gap-2 backdrop-blur-md">
                  <Lock className="w-3.5 h-3.5 text-[#E5C158] shrink-0" />
                  <span>{lockNotice}</span>
                </div>
              )}

              {/* Isolated Floating Top-Right Pan & Zoom + Progressive Ring Build Controls */}
              <div className="absolute top-4 right-4 z-20 flex items-center gap-1 bg-[#071328]/90 border border-[#D4AF37]/35 rounded-xl p-1.5 shadow-xl backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => {
                    if (!allRevealed) {
                      setRevealedNodeIds(new Set(activeSpec.nodes.map((n) => n.id)));
                      setFocusStep(2);
                      handleResetViewport();
                    } else {
                      const hub = activeSpec.nodes.find((n) => n.isHub) || activeSpec.nodes[0];
                      setFocusedNodeId(hub.id);
                      setFocusStep(0);
                      setRevealedNodeIds(new Set([hub.id]));
                      setElderDrawerOpen(false);
                      handleResetViewport();
                    }
                  }}
                  title={!allRevealed ? `Reveal All ${activeSpec.nodes.length} Nodes` : "Collapse to Core Pillar"}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold text-[#F6E29B] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer flex items-center gap-1"
                >
                  {!allRevealed ? <Maximize2 className="w-3.5 h-3.5" /> : <Minimize2 className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">
                    {!allRevealed ? `Build All (${activeSpec.nodes.length})` : "Core"}
                  </span>
                </button>
                <div className="w-px h-4 bg-[#D4AF37]/25" />
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))))}
                  title="Zoom In"
                  className="p-1.5 rounded-lg text-[#CFD9EC] hover:text-[#FDF0BE] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono text-[#9FB0CD] px-1 min-w-[40px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.2).toFixed(2))))}
                  title="Zoom Out"
                  className="p-1.5 rounded-lg text-[#CFD9EC] hover:text-[#FDF0BE] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleResetViewport}
                  title="Reset Pan & Zoom"
                  className="p-1.5 rounded-lg text-[#CFD9EC] hover:text-[#FDF0BE] hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <div className="w-px h-4 bg-[#D4AF37]/25" />
                <button
                  type="button"
                  disabled={!hasInteractedWithNode}
                  onClick={() => {
                    if (hasInteractedWithNode) {
                      setElderDrawerOpen((prev) => !prev);
                    }
                  }}
                  title={
                    hasInteractedWithNode
                      ? elderDrawerOpen
                        ? "Collapse Elder Stephen slide-out"
                        : "Open Elder Stephen contextual guide"
                      : "Click a doctrine node first to unlock Elder Stephen"
                  }
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold transition-all flex items-center gap-1.5 ${
                    !hasInteractedWithNode
                      ? "text-[#6D81A6] bg-white/5 cursor-not-allowed opacity-70"
                      : elderDrawerOpen
                        ? "bg-[#E5C158] text-[#081326] shadow-[0_0_14px_rgba(229,193,88,0.45)] cursor-pointer"
                        : "text-[#FDF0BE] bg-[#D4AF37]/15 hover:bg-[#D4AF37]/30 border border-[#D4AF37]/40 cursor-pointer"
                  }`}
                >
                  {hasInteractedWithNode ? (
                    <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="hidden sm:inline">Elder Stephen</span>
                </button>
              </div>

              <svg
                viewBox="-440 -360 1880 1420"
                preserveAspectRatio="xMidYMid meet"
                onWheel={handleWheelZoom}
                onPointerDown={handlePointerDownCanvas}
                onPointerMove={handlePointerMoveCanvas}
                onPointerUp={handlePointerUpCanvas}
                onPointerLeave={() => handlePointerUpCanvas()}
                className={`w-full h-full block select-none touch-none ${isPanning ? "cursor-grabbing" : "cursor-grab"}`}
                role="img"
                aria-label={`${activeSpec.shortTitle} Full-Screen Interactive Doctrine Constellation`}
              >
                <defs>
                  <radialGradient id="hubGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#FFF5C8" stopOpacity="1" />
                    <stop offset="40%" stopColor="#E5C158" stopOpacity="0.9" />
                    <stop offset="75%" stopColor="#C9973A" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#C9973A" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="portalGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#99F6E4" stopOpacity="0.95" />
                    <stop offset="50%" stopColor="#2DD4BF" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#2DD4BF" stopOpacity="0" />
                  </radialGradient>
                  <filter id="goldSoftGlow" x="-40%" y="-40%" width="180%" height="180%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Interactive Pan & Zoom Group */}
                <g
                  transform={`translate(${500 + pan.x}, ${300 + pan.y}) scale(${zoom}) translate(-500, -300)`}
                  style={{ transition: isPanning ? "none" : "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)" }}
                >
                  {/* Concentric astrolabe rings matching the wide galactic expanse */}
                  <circle cx="500" cy="300" r="290" fill="none" stroke="#D4AF37" strokeOpacity="0.12" strokeDasharray="5 8" />
                  <circle cx="500" cy="300" r="520" fill="none" stroke="#D4AF37" strokeOpacity="0.09" strokeDasharray="4 10" />
                  <circle cx="500" cy="300" r="760" fill="none" stroke="#D4AF37" strokeOpacity="0.07" strokeDasharray="3 12" />

                  {/* 1. Doctrine-to-Doctrine Connectors */}
                  {doctrineEdges
                    .filter(({ from, to }) => isNodeVisible(from) && isNodeVisible(to))
                    .map(({ from, to, key }) => {
                      const highlighted = isEdgeHighlighted(from.id, to.id);
                      return (
                        <motion.line
                          key={key}
                          initial={{ x1: 500, y1: 300, x2: 500, y2: 300, opacity: 0 }}
                          animate={{ x1: from.x, y1: from.y, x2: to.x, y2: to.y, opacity: highlighted ? 0.95 : 0.38 }}
                          transition={{ type: "spring", stiffness: 120, damping: 18 }}
                          stroke={highlighted ? "#F3D77D" : "#5D7499"}
                          strokeWidth={highlighted ? 2.2 : 1.1}
                          filter={highlighted ? "url(#goldSoftGlow)" : undefined}
                        />
                      );
                    })}

                  {/* 2. Focused Node's Specific Anchor Scripture Connectors (Step 1+: Only the focused node's scriptures radiate outward!) */}
                  {focusedScriptureSatellites.map((sn) => {
                    const parent = activeSpec.nodes.find((n) => n.id === sn.parentNodeId);
                    if (!parent) return null;
                    return (
                      <motion.line
                        key={`edge-${sn.id}`}
                        initial={{ x1: parent.x, y1: parent.y, x2: parent.x, y2: parent.y, opacity: 0 }}
                        animate={{ x1: parent.x, y1: parent.y, x2: sn.x, y2: sn.y, opacity: 0.92 }}
                        transition={{ type: "spring", stiffness: 130, damping: 18 }}
                        stroke="#E5C158"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                      />
                    );
                  })}

                  {/* 3. Outer Perimeter Cross-Doctrine Portal Bridge Edges (visible once parent node is revealed at Step 2+) */}
                  {(activeSpec.portalNodes || []).map((portal) => {
                    const parent = activeSpec.nodes.find((n) => n.id === portal.fromNodeId);
                    if (!parent || !isNodeVisible(parent) || (focusStep < 2 && !allRevealed)) return null;
                    const highlighted = activeHighlightId === parent.id;
                    return (
                      <motion.line
                        key={`portal-edge-${portal.id}`}
                        initial={{ x1: parent.x, y1: parent.y, x2: parent.x, y2: parent.y, opacity: 0 }}
                        animate={{ x1: parent.x, y1: parent.y, x2: portal.x, y2: portal.y, opacity: highlighted ? 0.95 : 0.65 }}
                        transition={{ type: "spring", stiffness: 100, damping: 18, delay: 0.1 }}
                        stroke="#2DD4BF"
                        strokeWidth={highlighted ? 2.2 : 1.4}
                        strokeDasharray="6 5"
                      />
                    );
                  })}

                  {/* 4. Focused Node's Specific Anchor Scripture Satellites (Click to trigger inline KJV Pop-up) */}
                  {focusedScriptureSatellites.map((sn) => {
                    const parent = activeSpec.nodes.find((n) => n.id === sn.parentNodeId);
                    if (!parent) return null;
                    const isSelectedRef = previewScripture?.id === sn.id;
                    return (
                      <motion.g
                        key={sn.id}
                        data-constellation-node="true"
                        initial={{ x: parent.x - sn.x, y: parent.y - sn.y, opacity: 0, scale: 0.4 }}
                        animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                        transition={{ type: "spring", stiffness: 130, damping: 16 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          openScripturePopup(sn.reference, sn);
                        }}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={sn.x}
                          cy={sn.y}
                          r={isSelectedRef ? 10.5 : 8}
                          fill={isSelectedRef ? "#F6E29B" : "#15294A"}
                          stroke="#F3D77D"
                          strokeWidth={isSelectedRef ? 2.4 : 1.6}
                          filter="url(#goldSoftGlow)"
                        />
                        {/* Crisp Royal Navy pill backing so scripture text is NEVER hidden behind lines */}
                        <rect
                          x={sn.x - Math.max(46, sn.reference.length * 3.7 + 12)}
                          y={sn.y - 30}
                          width={Math.max(92, sn.reference.length * 7.4 + 24)}
                          height={20}
                          rx={6}
                          fill="#050D1E"
                          fillOpacity="0.92"
                          stroke="#D4AF37"
                          strokeOpacity={isSelectedRef ? 0.9 : 0.4}
                          strokeWidth={1}
                        />
                        <text
                          x={sn.x}
                          y={sn.y - 17}
                          textAnchor="middle"
                          fill="#FDF0BE"
                          fontSize="10.5"
                          fontFamily="monospace"
                          fontWeight="700"
                        >
                          {sn.reference}
                        </text>
                      </motion.g>
                    );
                  })}

                  {/* 4b. Interconnected Seventh-day Adventist Theological Concepts — Emerald Green Trace Lines (Revealed on Click 3) */}
                  {focusedConceptSatellites.map((item) => {
                    const parent = activeSpec.nodes.find((n) => n.id === item.parentNodeId);
                    if (!parent) return null;
                    const isSelectedConcept = previewConcept?.label === item.concept.label;
                    return (
                      <React.Fragment key={item.id}>
                        <motion.line
                          initial={{ x1: parent.x, y1: parent.y, x2: parent.x, y2: parent.y, opacity: 0 }}
                          animate={{ x1: parent.x, y1: parent.y, x2: item.x, y2: item.y, opacity: 0.85 }}
                          transition={{ type: "spring", stiffness: 115, damping: 18 }}
                          stroke="#34D399"
                          strokeWidth={isSelectedConcept ? 2.2 : 1.5}
                          strokeDasharray="4 4"
                        />
                        <motion.g
                          data-constellation-node="true"
                          initial={{ x: parent.x - item.x, y: parent.y - item.y, opacity: 0, scale: 0.4 }}
                          animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                          transition={{ type: "spring", stiffness: 120, damping: 16 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            recordClickedLink(`${selectedTrackId}:${item.parentNodeId}:concept:${item.concept.label.toLowerCase()}`);
                            setPreviewScripture(null);
                            setPreviewConcept(item.concept);
                          }}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={item.x}
                            cy={item.y}
                            r={isSelectedConcept ? 10 : 7.5}
                            fill={isSelectedConcept ? "#10B981" : "#064E3B"}
                            stroke="#6EE7B7"
                            strokeWidth={isSelectedConcept ? 2.2 : 1.5}
                          />
                          <text
                            x={item.x}
                            y={item.y + 21}
                            textAnchor="middle"
                            fill="#A7F3D0"
                            fontSize="10"
                            fontWeight="600"
                          >
                            {item.concept.label}
                          </text>
                        </motion.g>
                      </React.Fragment>
                    );
                  })}

                  {/* 5. Outer Perimeter Cross-Doctrine Portal Nodes */}
                  {(activeSpec.portalNodes || []).map((portal) => {
                    const parent = activeSpec.nodes.find((n) => n.id === portal.fromNodeId);
                    if (!parent || !isNodeVisible(parent) || (focusStep < 2 && !allRevealed)) return null;
                    return (
                      <motion.g
                        key={portal.id}
                        data-constellation-node="true"
                        initial={{ x: parent.x - portal.x, y: parent.y - portal.y, opacity: 0, scale: 0.4 }}
                        animate={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                        transition={{ type: "spring", stiffness: 110, damping: 16, delay: 0.12 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePortalTransition(portal);
                        }}
                        className="cursor-pointer"
                      >
                        <circle cx={portal.x} cy={portal.y} r="22" fill="url(#portalGlow)" opacity="0.55" />
                        <polygon
                          points={`${portal.x},${portal.y - 11} ${portal.x + 11},${portal.y} ${portal.x},${portal.y + 11} ${portal.x - 11},${portal.y}`}
                          fill="#0B2A3A"
                          stroke="#5EEAD4"
                          strokeWidth="2"
                        />
                        <circle cx={portal.x} cy={portal.y} r="3.2" fill="#F3D77D" />
                        <text
                          x={portal.x}
                          y={portal.y + 24}
                          textAnchor="middle"
                          fill="#99F6E4"
                          fontSize="10.5"
                          fontWeight="700"
                        >
                          ↗ {portal.label}
                        </text>
                        <text
                          x={portal.x}
                          y={portal.y + 36}
                          textAnchor="middle"
                          fill="#5EEAD4"
                          fillOpacity="0.8"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          {portal.relationTag}
                        </text>
                      </motion.g>
                    );
                  })}

                  {/* 6. Primary Doctrine Nodes & Central Core Hub (Sequential Unlocking + 4-Click Progression) */}
                  {activeSpec.nodes.map((node, nodeIdx) => {
                    if (!isNodeVisible(node)) return null;
                    const isFocused = focusedNodeId === node.id;
                    const isConnected = isNodeConnectedToHighlight(node.id);
                    const isTierLocked = isNodeTierLocked(node.id);
                    const isUnlocked = isNodeUnlockedInActiveTrack(node.id);
                    const isNodeDone = isNodeCompletedInTrack(selectedTrackId, node.id);
                    const isDense = activeSpec.nodes.length > 10;
                    const radius = isFocused
                      ? isDense
                        ? 20
                        : 24
                      : node.isHub
                        ? isDense
                          ? 15
                          : 18
                        : isDense
                          ? 11
                          : 14;
                    const subLabel = isTierLocked
                      ? `Scholar Tier • Belief #${nodeIdx + 1}`
                      : !isUnlocked
                        ? `Locked • Complete #${nodeIdx} first`
                        : isFocused
                          ? focusStep === 0
                            ? "Click 1/4 • Scriptures"
                            : focusStep === 1
                              ? "Click 2/4 • Doctrines"
                              : focusStep === 2
                                ? "Click 3/4 • SDA Concepts"
                                : "Click 4/4 • Blueprint"
                          : isNodeDone
                            ? `✓ ${node.shortTag}`
                            : node.shortTag;
                    return (
                      <motion.g
                        key={node.id}
                        data-constellation-node="true"
                        initial={node.isHub ? { opacity: 1, scale: 1 } : { x: 500 - node.x, y: 300 - node.y, opacity: 0, scale: 0.35 }}
                        animate={{ x: 0, y: 0, opacity: isUnlocked ? 1 : 0.45, scale: 1 }}
                        transition={{ type: "spring", stiffness: 130, damping: 17 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleConstellationNodeClick(node);
                        }}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        className={isUnlocked ? "cursor-pointer" : "cursor-not-allowed"}
                      >
                        {(node.isHub || isFocused) && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={isFocused ? 52 : isDense ? 26 : 34}
                            fill="url(#hubGlow)"
                            opacity={isFocused ? 0.95 : 0.45}
                          />
                        )}
                        {isFocused && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={radius + 10}
                            fill="none"
                            stroke="#F3D77D"
                            strokeWidth="1.5"
                            strokeOpacity="0.7"
                            strokeDasharray="5 5"
                          />
                        )}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={radius}
                          fill={isFocused ? "#E5C158" : isConnected ? "#19345F" : "#0D1E3B"}
                          stroke={isFocused || isConnected || node.isHub ? "#FDF0BE" : "#4A6187"}
                          strokeWidth={isFocused ? 2.6 : 1.4}
                          filter={isFocused ? "url(#goldSoftGlow)" : undefined}
                        />
                        <text
                          x={node.x}
                          y={node.y + (isFocused ? 38 : isDense ? 24 : 32)}
                          textAnchor="middle"
                          fill={isFocused ? "#FDF0BE" : isConnected ? "#FFFFFF" : "#B7C5DE"}
                          fontSize={isFocused ? "14" : isDense ? "10.5" : "13"}
                          fontWeight={isFocused ? "700" : "600"}
                        >
                          {node.label}
                        </text>
                        <text
                          x={node.x}
                          y={node.y + (isFocused ? 52 : isDense ? 35 : 46)}
                          textAnchor="middle"
                          fill={isFocused ? "#F3D77D" : "#8FA2C2"}
                          fontSize={isFocused ? "9.5" : isDense ? "8.5" : "10"}
                          fontFamily="monospace"
                        >
                          {subLabel}
                        </text>
                      </motion.g>
                    );
                  })}
                </g>
              </svg>

              {/* Inline SDA Interconnected Concept Pop-up (Emerald Green Trace Theme + Clickable Supporting Scriptures) */}
              <AnimatePresence>
                {previewConcept && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute bottom-4 right-4 left-4 sm:left-auto sm:w-96 p-4 rounded-xl bg-[#06221B]/95 border border-[#34D399]/60 shadow-2xl backdrop-blur-md z-20"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#A7F3D0]">
                        <Sparkles className="w-3.5 h-3.5 text-[#34D399]" />
                        SDA Concept • {previewConcept.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewConcept(null)}
                        className="text-[#9FB0CD] hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[#EFE9DC] leading-relaxed border-l-2 border-[#34D399] pl-3 my-2">
                      {previewConcept.explanation}
                    </p>
                    {(() => {
                      const extractedRefs =
                        previewConcept.explanation.match(/\b(?:[1-3]\s+)?[A-Z][a-z]+(?:\s+of\s+[A-Z][a-z]+)?\s+\d+:\d+(?:-\d+)?\b/g) ||
                        focusedNode.anchorRefs.slice(0, 2);
                      return extractedRefs.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 mb-2">
                          {extractedRefs.map((ref) => (
                            <button
                              key={ref}
                              type="button"
                              onClick={() => {
                                setPreviewConcept(null);
                                openScripturePopup(ref);
                              }}
                              className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-[#064E3B]/80 border border-[#34D399]/50 text-[#A7F3D0] hover:bg-[#10B981]/30 transition-colors cursor-pointer"
                            >
                              {ref} (KJV)
                            </button>
                          ))}
                        </div>
                      ) : null;
                    })()}
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#6EE7B7]">
                      Connected to {focusedNode.label} • Seventh-day Adventist Theology
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Inline KJV Scripture Preview Pop-up */}
              <AnimatePresence>
                {previewScripture && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute bottom-4 right-4 left-4 sm:left-auto sm:w-96 p-4 rounded-xl bg-[#07152E]/95 border border-[#E5C158]/60 shadow-2xl backdrop-blur-md z-20"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#F3D77D]">
                        <Bookmark className="w-3.5 h-3.5" />
                        {previewScripture.reference} (KJV)
                      </span>
                      <button
                        type="button"
                        onClick={() => setPreviewScripture(null)}
                        className="text-[#8FA2C2] hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs sm:text-sm text-[#EFE9DC] leading-relaxed italic border-l-2 border-[#D4AF37] pl-3 my-2">
                      “{previewScripture.verseText}”
                    </p>
                    <button
                      type="button"
                      onClick={() => handleLaunchBibleStudyWithProgress(previewScripture.reference, activeSpec.shortTitle)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#081326] bg-[#E5C158] hover:bg-[#F3D77D] px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open in Split Bible Study</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Floating Bottom Focused Doctrine Inspector Dock */}
            <div className="relative z-20 mx-4 mb-4 px-5 py-4 rounded-2xl bg-[#07152E]/92 border border-[#D4AF37]/35 backdrop-blur-md shadow-2xl shrink-0">
              <div className="flex flex-col gap-2.5 w-full">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F6E29B]">
                    {focusedNode.shortTag}
                  </span>
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-[#FDF0BE] tracking-wide">
                    {focusedNode.label}
                  </h3>
                </div>
                <p className="text-sm text-[#DDE5F3] leading-relaxed">
                  {focusedNode.summary}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#D4AF37]/20">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#9FB0CD] mr-1">
                    Anchor Scriptures:
                  </span>
                  {focusedNode.anchorRefs.map((ref) => (
                    <button
                      key={ref}
                      type="button"
                      onClick={() => openScripturePopup(ref)}
                      title={`Preview ${ref} (KJV)`}
                      className="text-[11px] font-mono px-2.5 py-0.5 rounded-md bg-white/5 border border-[#D4AF37]/30 text-[#F3D77D] hover:bg-[#D4AF37]/20 transition-colors cursor-pointer"
                    >
                      {ref}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            </div>

            {/* RIGHT SLIDE-OUT DRAWER: ELDER STEPHEN AI CONTEXTUAL GUIDE */}
            <DoctrineElderStephenDrawer
              isOpen={elderDrawerOpen}
              onClose={() => setElderDrawerOpen(false)}
              trackId={selectedTrackId}
              trackTitle={activeSpec.shortTitle}
              focusedNode={focusedNode}
              connectedNodeLabels={focusedNode.connectedTo
                .map((id) => activeSpec.nodes.find((n) => n.id === id)?.label || "")
                .filter(Boolean)}
              focusStep={focusStep}
              onPreQuestionAsked={() => markTrackInProgress(selectedTrackId)}
            />
          </div>,
          document.body
        )
      : null;

  // Dedicated Full-Screen Stage 3 Architectural Blueprint Portal (rendered outside AnimatePresence so portals mount cleanly)
  const fullScreenBlueprintOverlay =
    stage === "blueprint" && typeof document !== "undefined"
      ? createPortal(
          <ArchitecturalBlueprintView
            node={focusedNode}
            trackTitle={activeSpec.shortTitle}
            onBackToConstellation={() => {
              setStage("constellation");
              setBreadcrumbPath([activeSpec.shortTitle, focusedNode.label]);
            }}
            onExitToOverview={() => {
              setStage("overview");
              setBreadcrumbPath([activeSpec.shortTitle]);
            }}
            onLaunchBibleStudy={handleLaunchBibleStudyWithProgress}
            onMasteryChange={refreshMasteredCards}
          />,
          document.body
        )
      : null;

  return (
    <>
      {fullScreenConstellationOverlay}
      {fullScreenBlueprintOverlay}
      <div
      className="relative rounded-3xl overflow-hidden border border-[#D4AF37]/65 bg-[#09162B]/65 backdrop-blur-xl shadow-[0_0_0_1px_rgba(212,175,55,0.18),0_24px_70px_rgba(4,10,24,0.72),inset_0_1px_0_rgba(246,226,155,0.16)] text-[#F4EFE4]"
      style={{
        background:
          "radial-gradient(circle at 50% 42%, rgba(72,149,215,0.2) 0%, transparent 48%), radial-gradient(circle at 82% 16%, rgba(212,175,55,0.1) 0%, transparent 38%), linear-gradient(165deg, rgba(6,13,28,0.88) 0%, rgba(11,24,48,0.82) 52%, rgba(6,15,32,0.88) 100%)"
      }}
    >
      {/* Sparse, subtle starry sky texture (kept intentionally light and calm) */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(1.2px 1.2px at 12% 18%, #F6E29B 50%, transparent 100%), radial-gradient(1px 1px at 78% 22%, #FFFFFF 50%, transparent 100%), radial-gradient(1.2px 1.2px at 88% 72%, #F6E29B 50%, transparent 100%), radial-gradient(1px 1px at 24% 82%, #FFFFFF 50%, transparent 100%), radial-gradient(1px 1px at 56% 12%, #FFFFFF 50%, transparent 100%)"
        }}
      />

      {/* Unified Full-Edge Stage Canvas (No nested boxes, no side rail, no breadcrumbs) */}
      <div className="relative z-10 w-full">
        <AnimatePresence mode="wait">
          {/* ===================================================================== */}
          {/* STAGE 1: UNIFIED FEATURED TRACK HERO + DISCOVER YOUR DOCTRINE PATH     */}
          {/* ===================================================================== */}
          {stage === "overview" && (
            <motion.div
              key={`overview-${selectedTrackId}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.25 }}
              className="w-full"
            >
              {/* TOP SECTION: FEATURED TRACK HERO */}
              <div className="relative px-6 sm:px-14 py-8 md:py-10">
                {/* Prev / Next Track Chevrons */}
                <button
                  type="button"
                  onClick={() => handleCycleTrack(-1)}
                  aria-label="Previous doctrine track"
                  className="absolute left-2.5 sm:left-4 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#09172E]/85 border border-[#D4AF37]/45 text-[#E5C158] hover:bg-[#D4AF37]/20 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleCycleTrack(1)}
                  aria-label="Next doctrine track"
                  className="absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-[#09172E]/85 border border-[#D4AF37]/45 text-[#E5C158] hover:bg-[#D4AF37]/20 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                  {/* Left Column: Centered Track Title, Description & Explore CTA */}
                  <div className="lg:col-span-6 flex flex-col items-center text-center space-y-3.5 px-2">
                    <h2
                      className="font-serif text-2xl sm:text-3xl font-bold tracking-wide uppercase leading-tight"
                      style={{
                        background: "linear-gradient(180deg, #FDF0BE 0%, #E2BE5B 58%, #B88B2B 100%)",
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent"
                      }}
                    >
                      {activeSpec.heroTitle}
                    </h2>

                    <p className="text-sm text-[#DCE3F0]/90 leading-relaxed max-w-lg">
                      {activeSpec.heroSummary}
                    </p>

                    <div className="pt-2 flex flex-col items-center gap-3.5">
                      <button
                        id="doctrine-explore-btn"
                        type="button"
                        onClick={handleEnterConstellation}
                        className="inline-flex items-center gap-2 px-7 py-2.5 rounded-xl font-bold text-xs sm:text-sm tracking-[0.12em] uppercase text-[#081326] shadow-[0_8px_24px_rgba(212,175,55,0.35)] hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer border border-[#FDF0BE]/65"
                        style={{
                          background: "linear-gradient(180deg, #F1D37A 0%, #D4AF37 55%, #BA8F28 100%)"
                        }}
                      >
                        <span>Explore Doctrine</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>

                      {/* Track Progress Dots */}
                      <div className="flex items-center justify-center gap-1.5">
                        {TRACK_BLUEPRINT_ORDER.map((tid, tidIdx) => {
                          const active = tid === selectedTrackId;
                          return (
                            <button
                              key={tid}
                              type="button"
                              onClick={() => handleSelectTrackCard(tid)}
                              aria-label={`Select ${TRACK_BLUEPRINTS[tid].shortTitle}`}
                              className={`h-2 rounded-full transition-all cursor-pointer ${
                                active ? "w-6 bg-[#E5C158]" : "w-2 bg-[#4A5E82] hover:bg-[#9FB0CD]"
                              }`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Dynamic Selected Doctrine Title + Prominent 16:9 Showcase Image */}
                  <div className="lg:col-span-6 flex flex-col items-center text-center space-y-3.5 px-2">
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <h3 className="font-serif text-xl sm:text-2xl font-bold text-[#F7F1E3] tracking-wide">
                        {activeSpec.shortTitle}
                      </h3>
                      {inProgressTrackIds.has(selectedTrackId) && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#E2BE5B] text-[#0A1528] border border-[#F6E29B] shadow-xs">
                          In-Progress
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleEnterConstellation}
                      className="group relative w-full max-w-md aspect-video rounded-2xl overflow-hidden border border-[#D4AF37]/55 shadow-[0_14px_36px_rgba(0,0,0,0.5),0_0_24px_rgba(212,175,55,0.16)] hover:border-[#F6E29B] transition-all cursor-pointer focus:outline-none"
                      title={`Explore ${activeSpec.shortTitle}`}
                    >
                      <img
                        src={TRACK_CARD_IMAGES[selectedTrackId] || featuredBibleCovenantImg}
                        alt={activeSpec.shortTitle}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060F22]/55 via-transparent to-transparent" />
                    </button>
                  </div>
                </div>
              </div>

              {/* UNIFIED INTERNAL HAIRLINE GOLD DIVIDER */}
              <div className="border-t border-[#D4AF37]/25 mx-6 sm:mx-10" />

              {/* BOTTOM SECTION: DISCOVER YOUR DOCTRINE PATH (All 6 SDA Tracks) */}
              <div className="px-6 sm:px-10 py-7 space-y-5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="font-serif text-lg sm:text-xl font-bold text-[#F7F1E3] tracking-wide">
                    Discover Your Doctrine Path
                  </h3>
                  <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#E5C158]/85">
                    6 Interconnected SDA Study Architectures
                  </span>
                </div>

                {lockNotice && (
                  <div className="px-4 py-2.5 rounded-xl bg-[#091831]/95 border border-[#E5C158]/60 text-[#FDF0BE] text-xs font-medium flex items-center gap-2 shadow-lg">
                    <Lock className="w-3.5 h-3.5 text-[#E5C158] shrink-0" />
                    <span>{lockNotice}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                  {TRACK_BLUEPRINT_ORDER.map((tid) => {
                    const spec = TRACK_BLUEPRINTS[tid];
                    const isSelected = tid === selectedTrackId;
                    const cardImg = TRACK_CARD_IMAGES[tid] || featuredBibleCovenantImg;
                    const isActivelyStudying = inProgressTrackIds.has(tid);
                    const tierLocked = isTrackTierLocked(tid);
                    const locked = isTrackLocked(tid);
                    const completed = isTrackFullyCompleted(tid);
                    return (
                      <button
                        key={tid}
                        id={tidIdx === 0 ? "doctrine-path-first-card" : undefined}
                        type="button"
                        onClick={() => handleSelectTrackCard(tid)}
                        onDoubleClick={() => enterConstellationForTrack(tid)}
                        title={
                          tierLocked
                            ? "Upgrade to Scholar Tier to unlock this Doctrine Track"
                            : locked
                              ? `Locked until ${TRACK_BLUEPRINTS[effectiveActiveLockedTrackId || ""]?.shortTitle || "active track"} is complete`
                              : "Click once to preview • Double-click to begin In-Progress study"
                        }
                        className={`text-left rounded-xl border overflow-hidden transition-all group flex flex-col bg-[#102038]/75 backdrop-blur-md ${
                          locked
                            ? "border-[#2A3B58] opacity-65 cursor-pointer"
                            : isSelected
                              ? "border-[#E5C158] ring-1 ring-[#E5C158]/60 shadow-[0_0_24px_rgba(212,175,55,0.28)] cursor-pointer"
                              : "border-[#D4AF37]/30 hover:border-[#E5C158]/80 hover:bg-[#142744]/85 cursor-pointer"
                        }`}
                      >
                        {/* Top Atmospheric Image Banner + Dynamic Status Badge */}
                        <div className="relative h-24 w-full overflow-hidden bg-[#071225] shrink-0">
                          <img
                            src={cardImg}
                            alt={spec.shortTitle}
                            className={`w-full h-full object-cover transition-transform duration-500 ${
                              locked ? "grayscale opacity-60" : "group-hover:scale-105"
                            }`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0B172A]/80 via-transparent to-black/25" />
                          {tierLocked ? (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold shadow-xs bg-[#091831]/95 text-[#F6E29B] border border-[#E5C158]/60 inline-flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5 text-[#E5C158]" />
                              Scholar
                            </span>
                          ) : locked ? (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold shadow-xs bg-[#091831]/90 text-[#CFD9EC] border border-[#4A5E82] inline-flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5 text-[#E5C158]" />
                              Locked
                            </span>
                          ) : completed ? (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold shadow-xs bg-emerald-600/95 text-white border border-emerald-300/60">
                              Completed ✓
                            </span>
                          ) : isActivelyStudying ? (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-semibold shadow-xs bg-[#B88B2B]/95 text-white border border-[#F6E29B]/50">
                              In-Progress
                            </span>
                          ) : null}
                          <span className="absolute bottom-1.5 right-2 text-[9.5px] font-mono px-1.5 py-0.5 rounded bg-black/55 text-[#F6E29B] border border-[#D4AF37]/30">
                            {spec.nodes.length} nodes
                          </span>
                        </div>

                        {/* Card Title & Description */}
                        <div className="p-3 flex-1 flex flex-col">
                          <h4 className="font-serif text-sm font-bold text-[#F7F1E3] group-hover:text-[#F6E29B] transition-colors leading-snug">
                            {spec.shortTitle}
                          </h4>
                          <p className="text-xs text-[#B6C4DC] mt-1.5 line-clamp-3 leading-relaxed">
                            {spec.heroSummary}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Bottom Track-Specific Notched Doctrine Study Progression Bar */}
                <div className="pt-2">
                  <div className="rounded-2xl bg-[#071326]/85 border border-[#D4AF37]/40 px-5 sm:px-6 py-4 shadow-[0_12px_32px_rgba(3,9,22,0.55),inset_0_1px_0_rgba(246,226,155,0.14)] backdrop-blur-md">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <Sparkles className="w-4 h-4 text-[#E5C158] shrink-0" />
                        <span className="font-serif text-sm sm:text-base font-bold tracking-wide text-[#F6E29B]">
                          {activeSpec.shortTitle} Progress
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border ${
                            selectedTrackStats.trackPct === 100
                              ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/50"
                              : selectedTrackStats.trackPct > 0 || inProgressTrackIds.has(selectedTrackId)
                                ? "bg-[#D4AF37]/20 text-[#FDF0BE] border-[#E5C158]/60"
                                : "bg-white/5 text-[#9FB0CD] border-[#D4AF37]/25"
                          }`}
                        >
                          {selectedTrackStats.trackPct === 100
                            ? "Completed"
                            : selectedTrackStats.trackPct > 0 || inProgressTrackIds.has(selectedTrackId)
                              ? "In Progress"
                              : "Ready"}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#CFD9EC]">
                        <span>
                          {selectedTrackStats.startedNodesCount}/{selectedTrackStats.totalNodes} Nodes
                        </span>
                        <span className="text-[#D4AF37]/50">•</span>
                        <span className="font-bold text-[#FDF0BE]">
                          {selectedTrackStats.trackPct}% Completed
                        </span>
                      </div>
                    </div>

                    {/* Interactive Notched Progress Ruler */}
                    <div className="relative py-2">
                      <div
                        className="relative h-3.5 w-full"
                        role="progressbar"
                        aria-valuenow={selectedTrackStats.trackPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${activeSpec.shortTitle} Progress`}
                      >
                        {/* Clipped Gold Gradient Fill Track */}
                        <div className="absolute inset-0 rounded-full bg-[#040B18] border border-[#D4AF37]/35 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85)] overflow-hidden">
                          <motion.div
                            initial={false}
                            animate={{ width: `${selectedTrackStats.trackPct}%` }}
                            transition={{ duration: 0.55, ease: "easeOut" }}
                            className="h-full rounded-full shadow-[0_0_16px_rgba(229,193,88,0.6)]"
                            style={{
                              background: "linear-gradient(90deg, #8F6518 0%, #D4AF37 45%, #F1D37A 82%, #FFF3C4 100%)"
                            }}
                          />
                        </div>

                        {/* Luminous Frontier Jewel */}
                        {selectedTrackStats.trackPct > 0 && (
                          <motion.div
                            initial={false}
                            animate={{ left: `${Math.min(99.2, Math.max(1, selectedTrackStats.trackPct))}%` }}
                            transition={{ duration: 0.55, ease: "easeOut" }}
                            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#FFF7D6] border-2 border-[#C8962E] shadow-[0_0_14px_rgba(253,240,190,0.95)] z-10"
                          />
                        )}

                        {/* Interactive Milestone Notches with Hover Pop-ups */}
                        {selectedTrackStats.nodeStats.map((item, idx) => {
                          const total = selectedTrackStats.totalNodes;
                          const milestonePct = Math.round(((idx + 1) / total) * 100);
                          const rawLeftPct = ((idx + 1) / total) * 100;
                          const notchLeftPct = Math.min(99.2, rawLeftPct);
                          const isCurrentLoc = selectedTrackStats.currentLocation?.node.id === item.node.id;
                          const isStarted = item.isStarted;
                          const isCompletedNode = item.isCompletedNode;
                          const isHovered = hoveredNotchId === item.node.id;
                          const popupAlignClass =
                            notchLeftPct <= 24
                              ? "left-0 translate-x-0"
                              : notchLeftPct >= 76
                                ? "right-0 translate-x-0"
                                : "left-1/2 -translate-x-1/2";
                          const caretAlignClass =
                            notchLeftPct <= 24
                              ? "left-2"
                              : notchLeftPct >= 76
                                ? "right-2"
                                : "left-1/2 -translate-x-1/2";

                          return (
                            <div
                              key={item.node.id}
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20"
                              style={{ left: `${notchLeftPct}%` }}
                            >
                              <button
                                type="button"
                                onMouseEnter={() => setHoveredNotchId(item.node.id)}
                                onMouseLeave={() => setHoveredNotchId(null)}
                                onFocus={() => setHoveredNotchId(item.node.id)}
                                onBlur={() => setHoveredNotchId(null)}
                                onClick={() => enterConstellationAt(item.node.id)}
                                aria-label={`${item.node.label}: ${selectedTrackStats.trackPct}% track completed, ${item.statusLabel}`}
                                className="group relative flex items-center justify-center w-4 h-7 cursor-pointer focus:outline-none"
                              >
                                <span
                                  className={`block transition-all duration-200 rounded-full ${
                                    isCurrentLoc && isStarted
                                      ? "w-2 h-5 bg-[#FFF6D1] border border-[#071326] shadow-[0_0_12px_rgba(253,240,190,0.95)] scale-110"
                                      : isCompletedNode
                                        ? "w-1.5 h-4 bg-[#FDF0BE] border border-[#8F6518] shadow-[0_0_8px_rgba(229,193,88,0.85)] group-hover:scale-125"
                                        : isStarted
                                          ? "w-1.5 h-4 bg-[#E5C158] border border-[#071326]/70 shadow-[0_0_8px_rgba(229,193,88,0.65)] group-hover:scale-125 group-hover:bg-[#FFF3C4]"
                                          : "w-1 h-3.5 bg-[#2A3E61] border border-[#D4AF37]/45 group-hover:h-4 group-hover:w-1.5 group-hover:bg-[#E5C158]"
                                  }`}
                                />
                              </button>

                              {/* Hover Pop-up showing Track % Completed + Node Depth + Where You Are */}
                              <AnimatePresence>
                                {isHovered && (
                                  <motion.div
                                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                                    animate={{ opacity: 1, y: 0, scale: 1 }}
                                    exit={{ opacity: 0, y: 4, scale: 0.96 }}
                                    transition={{ duration: 0.14 }}
                                    className={`pointer-events-none absolute bottom-full mb-2.5 w-64 rounded-xl bg-[#07162E]/98 border border-[#E5C158]/75 p-3 shadow-[0_14px_34px_rgba(0,0,0,0.78),0_0_18px_rgba(212,175,55,0.24)] backdrop-blur-xl text-left z-40 ${popupAlignClass}`}
                                  >
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C158]">
                                        Node {idx + 1}/{total} • {milestonePct}% Mark
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-[#D4AF37]/20 border border-[#E5C158]/55 text-[10px] font-mono font-bold text-[#FDF0BE]">
                                        {selectedTrackStats.trackPct}% Completed
                                      </span>
                                    </div>

                                    <div className="font-serif text-xs font-bold text-[#F7F1E3] leading-snug">
                                      {item.node.label}
                                    </div>

                                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                                      <span className="text-[#CFD9EC] truncate">{item.statusLabel}</span>
                                      <span className="font-mono font-semibold text-[#F1D37A] shrink-0">
                                        {item.nodePct}%
                                      </span>
                                    </div>

                                    <div className="mt-2 pt-1.5 border-t border-[#D4AF37]/25 flex items-center justify-between gap-2 text-[10px] text-[#9FB0CD]">
                                      <span className="truncate">
                                        {isCurrentLoc && (isStarted || inProgressTrackIds.has(selectedTrackId))
                                          ? "★ You are here"
                                          : selectedTrackStats.currentLocation &&
                                              (selectedTrackStats.startedNodesCount > 0 ||
                                                inProgressTrackIds.has(selectedTrackId))
                                            ? `Where you are: ${selectedTrackStats.currentLocation.node.label}`
                                            : `Start at: ${selectedTrackStats.currentLocation?.node.label}`}
                                      </span>
                                      <span className="font-mono text-[#E5C158] shrink-0">
                                        {item.node.shortTag}
                                      </span>
                                    </div>

                                    <span
                                      className={`absolute top-full -mt-1 w-2.5 h-2.5 rotate-45 bg-[#07162E] border-r border-b border-[#E5C158]/75 ${caretAlignClass}`}
                                    />
                                  </motion.div>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9FB0CD]">
                      <span>
                        <span className="text-[#E5C158] font-semibold">Where you are:</span>{" "}
                        {selectedTrackStats.currentLocation
                          ? `${selectedTrackStats.currentLocation.node.label} (${selectedTrackStats.currentLocation.statusLabel})`
                          : activeSpec.shortTitle}
                      </span>
                      <span className="text-[10.5px] font-mono text-[#CFD9EC]/80">
                        Hover any notch to inspect progress
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Stage 2 & Stage 3 render via full-screen portals outside AnimatePresence */}
        </AnimatePresence>
      </div>
    </div>
    </>
  );
};
