/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  BookOpen,
  Sparkles,
  Sun,
  Moon,
  RotateCcw,
  CheckCircle2,
  Quote,
  Compass,
  Layers
} from "lucide-react";
import { useCardSoundEffects } from "../hooks/useCardSoundEffects";
import { playGeminiSpeech, stopActiveGeminiSpeech } from "../utils/geminiSpeechPlayer";
import { stitchDictatedFragments, recombineFragmentedTranscript } from "../utils/dictationBuffer";

type CubeFaceId = "front" | "right" | "back" | "left" | "top" | "bottom";

interface CubePassage {
  id: string;
  reference: string;
  title: string;
  kjvText: string;
  clozeCue: string;
  applicationCue: string;
  exegeticalContext: string;
  ellenWhiteQuote: string;
  ellenWhiteSource: string;
  keywords: string[];
}

const CUBE_PASSAGES: CubePassage[] = [
  {
    id: "psalm-23",
    reference: "Psalm 23:1–3",
    title: "The Shepherd's Covenant",
    kjvText:
      "The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.",
    clozeCue:
      "The LORD is my _____; I shall not _____. He maketh me to lie down in _____ pastures: he leadeth me beside the _____ waters. He _____ my soul.",
    applicationCue:
      "Surrender today's anxieties to the Good Shepherd. Before rushing into tasks, pause to trust His provision and walk in His paths of righteousness.",
    exegeticalContext:
      "David writes from lived pastoral experience (Heb. ro'eh — shepherd/guardian). 'Paths of righteousness' (ma'gelei-tsedeq) refers to well-worn, safe tracks that keep the flock from straying into ravines, pointing forward to Christ the Good Shepherd (John 10:11).",
    ellenWhiteQuote:
      "In the words of the psalmist, the Lord is our Shepherd; we shall not want. He leads us beside the still waters of His grace and restores the weary soul through His living Word.",
    ellenWhiteSource: "The Desire of Ages, p. 480",
    keywords: ["lord", "shepherd", "want", "pastures", "still", "waters", "restoreth", "soul", "righteousness"]
  },
  {
    id: "exodus-20-8",
    reference: "Exodus 20:8–11",
    title: "The Sabbath Memorial",
    kjvText:
      "Remember the sabbath day, to keep it holy. Six days shalt thou labour, and do all thy work: But the seventh day is the sabbath of the LORD thy God: in it thou shalt not do any work.",
    clozeCue:
      "_____ the sabbath day, to keep it _____. Six days shalt thou _____, and do all thy work: But the _____ day is the sabbath of the LORD thy God.",
    applicationCue:
      "Prepare intentionally on Friday so sunset ushers in unhurried worship, rest, and delight in our Creator and Redeemer.",
    exegeticalContext:
      "The Hebrew command zakor ('Remember') points back to Creation (Gen 2:1–3). The Sabbath is rooted in God's creative sovereignty before sin entered, making it a perpetual sign of sanctification (Ezek 20:12) and loyalty in the final message (Rev 14:7).",
    ellenWhiteQuote:
      "The Sabbath was given to all mankind to commemorate the work of creation. The great Jehovah has laid the foundations of the earth; He has dressed the whole world in the garb of beauty.",
    ellenWhiteSource: "Patriarchs and Prophets, p. 48",
    keywords: ["remember", "sabbath", "holy", "six", "labour", "seventh", "lord", "work"]
  },
  {
    id: "rev-14-12",
    reference: "Revelation 14:12",
    title: "Patience of the Saints",
    kjvText:
      "Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.",
    clozeCue:
      "Here is the _____ of the saints: here are they that keep the _____ of God, and the _____ of Jesus.",
    applicationCue:
      "Hold fast to both loving obedience to God's law and complete reliance on Christ's indwelling faith during every trial.",
    exegeticalContext:
      "Greek hypomone ('steadfast endurance') paired with pistis Iesou ('the faith of Jesus') crowns the Three Angels' Messages (Rev 14:6–12). True commandment-keeping is never legalism—it is the fruit of Christ's own faith living within the believer (Gal 2:20).",
    ellenWhiteQuote:
      "The commandments of God and the faith of Jesus are both important, immensely important, and must not be separated.",
    ellenWhiteSource: "Selected Messages, Book 3, p. 184",
    keywords: ["patience", "saints", "keep", "commandments", "god", "faith", "jesus"]
  },
  {
    id: "2-tim-2-15",
    reference: "2 Timothy 2:15",
    title: "Rightly Dividing Truth",
    kjvText:
      "Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.",
    clozeCue:
      "_____ to shew thyself _____ unto God, a workman that needeth not to be _____, rightly _____ the word of truth.",
    applicationCue:
      "Approach Scripture with prayerful discipline—letting Scripture interpret Scripture rather than imposing personal opinions onto the text.",
    exegeticalContext:
      "Paul uses orthotomeo ('to cut straight' — like a stonecutter or road-builder laying a true line). Faithful exegesis draws meaning out of the inspired Word with intellectual honesty and spiritual reverence.",
    ellenWhiteQuote:
      "We should diligently study the Bible, comparing scripture with scripture, that we may become workmen that need not to be ashamed.",
    ellenWhiteSource: "Counsels to Writers and Editors, p. 37",
    keywords: ["study", "approved", "god", "workman", "ashamed", "rightly", "dividing", "truth"]
  }
];

const FACE_META: Record<
  CubeFaceId,
  { label: string; edgeColor: string; glowHex: string; badge: string }
> = {
  front: { label: "Reference Front", edgeColor: "#B8952A", glowHex: "rgba(184, 149, 42, 0.35)", badge: "Front Face" },
  right: { label: "Context & Exegesis", edgeColor: "#1A6B72", glowHex: "rgba(26, 107, 114, 0.42)", badge: "Right Face" },
  back: { label: "Full KJV Text", edgeColor: "#B8952A", glowHex: "rgba(184, 149, 42, 0.38)", badge: "Full Text" },
  left: { label: "Application / Cloze", edgeColor: "#B8952A", glowHex: "rgba(184, 149, 42, 0.44)", badge: "Left Face" },
  top: { label: "Audio & Listening", edgeColor: "#1A6B72", glowHex: "rgba(26, 107, 114, 0.44)", badge: "Top Face" },
  bottom: { label: "Ellen White & Drill", edgeColor: "#B8952A", glowHex: "rgba(15, 31, 61, 0.48)", badge: "Bottom Face" }
};

function computeVoiceAlignment(spoken: string, targetText: string, keywords: string[]) {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .split(/\s+/)
      .filter(Boolean);
  const spokenWords = new Set(clean(spoken));
  if (spokenWords.size === 0) return { score: 0, matchedKeywords: 0, totalKeywords: keywords.length };
  const targetWords = clean(targetText);
  let matched = 0;
  for (const w of targetWords) {
    if (spokenWords.has(w)) matched++;
  }
  const matchedKw = keywords.filter((k) => spokenWords.has(k.toLowerCase())).length;
  const score = Math.min(100, Math.round((matched / Math.max(1, targetWords.length)) * 100));
  return { score, matchedKeywords: matchedKw, totalKeywords: keywords.length };
}

export const VoiceReflection: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();

  // Passage & Stage Preferences
  const [passageIdx, setPassageIdx] = useState(0);
  const passage = CUBE_PASSAGES[passageIdx];

  const [stageTheme, setStageTheme] = useState<"light" | "dark">("light");
  const [accentMode, setAccentMode] = useState<"learn" | "stba">("learn");
  const [audienceMode, setAudienceMode] = useState<"adult" | "kids">("adult");

  // 3D Cube Rotation State (supports full 4-axis 90-degree prism turns)
  const [rotX, setRotX] = useState(0);
  const [rotY, setRotY] = useState(0);
  const [activeFace, setActiveFace] = useState<CubeFaceId>("front");
  const [bloomEdge, setBloomEdge] = useState<"top" | "right" | "bottom" | "left" | null>(null);

  // Pointer tilt & swipe drag state for dynamic edge-light scaling
  const [dragDelta, setDragDelta] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [pointerTilt, setPointerTilt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerStartRef = useRef<{ x: number; y: number; time: number; active: boolean } | null>(null);
  const cubeStageRef = useRef<HTMLDivElement | null>(null);

  // Reduced motion accessibility detection
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Voice Cube Recall (Web Speech API + JennyNeural TTS)
  const [isListening, setIsListening] = useState(false);
  const [isSpeakingTts, setIsSpeakingTts] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  const alignment = useMemo(
    () => computeVoiceAlignment(transcript, passage.kjvText, passage.keywords),
    [transcript, passage]
  );

  // Spring tuning: Kids Mode (stiffness 320, damping 22) vs Adult Focus Mode (stiffness 420, damping 36)
  const springTransition = useMemo(
    () =>
      reducedMotion
        ? { duration: 0.15 }
        : audienceMode === "kids"
          ? { type: "spring" as const, stiffness: 320, damping: 22 }
          : { type: "spring" as const, stiffness: 420, damping: 36 },
    [audienceMode, reducedMotion]
  );

  // Resolve active face from rotX / rotY
  const resolveFaceFromAngles = (nx: number, ny: number): CubeFaceId => {
    const modX = ((nx % 360) + 360) % 360;
    if (modX === 90) return "bottom";
    if (modX === 270) return "top";
    const modY = ((ny % 360) + 360) % 360;
    if (modY === 0) return "front";
    if (modY === 270) return "right";
    if (modY === 180) return "back";
    return "left";
  };

  const triggerEdgeBloom = (edge: "top" | "right" | "bottom" | "left") => {
    setBloomEdge(edge);
    window.setTimeout(() => setBloomEdge((prev) => (prev === edge ? null : prev)), 460);
  };

  const rotateCube = useCallback(
    (dir: "left" | "right" | "up" | "down") => {
      if (dir === "left") {
        // Turn right face into view (rotateY -90)
        playCubeTurn("y", 1);
        triggerEdgeBloom("right");
        setRotX(0);
        setRotY((prev) => {
          const next = prev - 90;
          setActiveFace(resolveFaceFromAngles(0, next));
          return next;
        });
      } else if (dir === "right") {
        // Turn left face into view (rotateY +90)
        playCubeTurn("y", -1);
        triggerEdgeBloom("left");
        setRotX(0);
        setRotY((prev) => {
          const next = prev + 90;
          setActiveFace(resolveFaceFromAngles(0, next));
          return next;
        });
      } else if (dir === "up") {
        // Reveal bottom face (rotateX +90) or return to front if currently on top
        playCubeTurn("x", 1);
        triggerEdgeBloom("bottom");
        setRotX((prev) => {
          const next = prev === -90 ? 0 : 90;
          setActiveFace(resolveFaceFromAngles(next, rotY));
          return next;
        });
      } else if (dir === "down") {
        // Reveal top face (rotateX -90) or return to front if currently on bottom
        playCubeTurn("x", -1);
        triggerEdgeBloom("top");
        setRotX((prev) => {
          const next = prev === 90 ? 0 : -90;
          setActiveFace(resolveFaceFromAngles(next, rotY));
          return next;
        });
      }
    },
    [playCubeTurn, rotY]
  );

  const jumpToFace = useCallback(
    (face: CubeFaceId) => {
      playCubeTurn(face === "top" || face === "bottom" ? "x" : "y", 1);
      if (face === "front") {
        setRotX(0);
        setRotY(0);
      } else if (face === "right") {
        setRotX(0);
        setRotY(-90);
        triggerEdgeBloom("right");
      } else if (face === "back") {
        setRotX(0);
        setRotY(-180);
      } else if (face === "left") {
        setRotX(0);
        setRotY(90);
        triggerEdgeBloom("left");
      } else if (face === "top") {
        setRotX(-90);
        setRotY(0);
        triggerEdgeBloom("top");
      } else if (face === "bottom") {
        setRotX(90);
        setRotY(0);
        triggerEdgeBloom("bottom");
      }
      setActiveFace(face);
    },
    [playCubeTurn]
  );

  // Full Arrow-key navigation mirroring all 4 cube rotations
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        rotateCube("left");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        rotateCube("right");
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        rotateCube("up");
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        rotateCube("down");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rotateCube]);

  // Pointer/Touch swipe handlers with 35% width / 110px or 0.55 px/ms velocity threshold
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY, time: performance.now(), active: true };
    triggerHaptic(8);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (cubeStageRef.current) {
      const rect = cubeStageRef.current.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      setPointerTilt({ x: nx, y: ny });
    }
    if (!pointerStartRef.current?.active) return;
    setDragDelta({
      x: e.clientX - pointerStartRef.current.x,
      y: e.clientY - pointerStartRef.current.y
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    setDragDelta({ x: 0, y: 0 });
    if (!start?.active) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Math.max(1, performance.now() - start.time);
    const vx = Math.abs(dx) / dt; // px/ms
    const vy = Math.abs(dy) / dt; // px/ms
    const stageWidth = cubeStageRef.current?.clientWidth || 320;
    const distThreshold = Math.min(110, stageWidth * 0.35);

    if (Math.abs(dx) >= Math.abs(dy)) {
      if (Math.abs(dx) >= distThreshold || vx >= 0.55) {
        rotateCube(dx < 0 ? "left" : "right");
      }
    } else {
      if (Math.abs(dy) >= distThreshold || vy >= 0.55) {
        rotateCube(dy < 0 ? "up" : "down");
      }
    }
  };

  // JennyNeural TTS Playback
  const handleToggleTts = useCallback(() => {
    if (isSpeakingTts) {
      stopActiveGeminiSpeech();
      setIsSpeakingTts(false);
      return;
    }
    const textToRead =
      activeFace === "right"
        ? `${passage.reference}. ${passage.exegeticalContext}`
        : activeFace === "left"
          ? `${passage.reference}. ${passage.applicationCue}`
          : activeFace === "bottom"
            ? `${passage.ellenWhiteQuote} — ${passage.ellenWhiteSource}`
            : `${passage.reference}. ${passage.kjvText}`;

    setIsSpeakingTts(true);
    playGeminiSpeech(textToRead, {
      voice: "Jenny",
      verbatimReadAloud: true,
      rate: 0.96,
      onEnd: () => setIsSpeakingTts(false),
      onError: () => setIsSpeakingTts(false)
    });
  }, [activeFace, isSpeakingTts, passage]);

  // Hands-free Voice Cube Recall via Web Speech API
  const handleToggleVoiceRecall = useCallback(() => {
    setVoiceError(null);
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      recognitionRef.current = null;
      setIsListening(false);
      playVoiceStop();
      return;
    }

    const SpeechRecognitionClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionClass) {
      setVoiceError("Voice recognition is not supported in this browser. Try Chrome, Edge, or Safari.");
      return;
    }

    try {
      stopActiveGeminiSpeech();
      setIsSpeakingTts(false);
      const rec = new SpeechRecognitionClass();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let accumulated = "";

      rec.onresult = (event: any) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            accumulated = stitchDictatedFragments(accumulated, piece);
          } else {
            interim += piece;
          }
        }
        setTranscript(recombineFragmentedTranscript(accumulated, interim));
      };

      rec.onerror = (evt: any) => {
        if (evt?.error !== "no-speech" && evt?.error !== "aborted") {
          setVoiceError(`Microphone notice: ${evt?.error || "could not listen"}.`);
        }
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      setTranscript("");
      rec.start();
      setIsListening(true);
      playVoiceStart();
    } catch {
      setVoiceError("Unable to access microphone. Please allow microphone permissions.");
      setIsListening(false);
    }
  }, [isListening, playVoiceStart, playVoiceStop]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      stopActiveGeminiSpeech();
    };
  }, []);

  // Dynamic ambient edge glow intensities scaled by pointer tilt + drag distance + turn bloom
  const topGlow = Math.min(
    1,
    0.34 +
      (pointerTilt.y < 0 ? Math.abs(pointerTilt.y) * 0.35 : 0) +
      (dragDelta.y > 0 ? Math.min(0.45, dragDelta.y / 140) : 0) +
      (bloomEdge === "top" ? 0.55 : 0)
  );
  const rightGlow = Math.min(
    1,
    0.34 +
      (pointerTilt.x > 0 ? Math.abs(pointerTilt.x) * 0.35 : 0) +
      (dragDelta.x < 0 ? Math.min(0.45, Math.abs(dragDelta.x) / 140) : 0) +
      (bloomEdge === "right" ? 0.55 : 0)
  );
  const leftGlow = Math.min(
    1,
    0.34 +
      (pointerTilt.x < 0 ? Math.abs(pointerTilt.x) * 0.35 : 0) +
      (dragDelta.x > 0 ? Math.min(0.45, dragDelta.x / 140) : 0) +
      (bloomEdge === "left" ? 0.55 : 0)
  );
  const bottomGlow = Math.min(
    1,
    0.32 +
      (pointerTilt.y > 0 ? Math.abs(pointerTilt.y) * 0.35 : 0) +
      (dragDelta.y < 0 ? Math.min(0.45, Math.abs(dragDelta.y) / 140) : 0) +
      (bloomEdge === "bottom" ? 0.55 : 0)
  );

  const isDark = stageTheme === "dark";
  const ctaAccentColor = accentMode === "learn" ? "#B8952A" : "#1A6B72";
  const faceSize = 310; // px prism face dimension
  const halfSize = faceSize / 2;

  const faceSurfaceClass = isDark
    ? "bg-[#14274A]/95 text-[#F7F3EC] border-[#B8952A]/35"
    : "bg-[#FCF9F3]/95 text-[#0F1F3D] border-[#B8952A]/40";

  const renderFaceBody = (face: CubeFaceId) => {
    if (face === "front") {
      return (
        <div className="flex flex-col justify-between h-full text-center">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest opacity-65">
            <span>Reference Front</span>
            <span>KJV</span>
          </div>
          <div className="space-y-3 my-auto px-1">
            <h3 className="font-serif text-2xl font-bold tracking-tight">{passage.reference}</h3>
            <p className="text-xs font-mono uppercase tracking-widest" style={{ color: ctaAccentColor }}>
              {passage.title}
            </p>
            <p className="font-bible text-sm leading-relaxed line-clamp-5 opacity-90">
              “{passage.kjvText}”
            </p>
          </div>
          <div className="text-[10px] font-mono opacity-55">
            Swipe or use arrow keys to rotate prism
          </div>
        </div>
      );
    }

    if (face === "right") {
      return (
        <div className="flex flex-col justify-between h-full text-left">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#1A6B72] font-bold">
            <span className="flex items-center gap-1"><Compass className="w-3.5 h-3.5" /> Context & Exegesis</span>
            <span>Right</span>
          </div>
          <div className="space-y-2.5 my-auto">
            <h4 className="font-serif text-lg font-bold">{passage.reference}</h4>
            <p className="text-xs sm:text-sm leading-relaxed opacity-90">{passage.exegeticalContext}</p>
          </div>
          <div className="text-[10px] font-mono text-[#1A6B72]">Historic SDA Hermeneutics</div>
        </div>
      );
    }

    if (face === "back") {
      return (
        <div className="flex flex-col justify-between h-full text-left">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#B8952A] font-bold">
            <span className="flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> Full KJV Text</span>
            <span>Verbatim</span>
          </div>
          <div className="my-auto space-y-2 overflow-y-auto max-h-[210px] pr-1">
            <h4 className="font-serif text-base font-bold">{passage.reference}</h4>
            <p className="font-bible text-sm leading-relaxed">“{passage.kjvText}”</p>
          </div>
          <div className="text-[10px] font-mono opacity-60">Tap Voice Cube Recall below to recite</div>
        </div>
      );
    }

    if (face === "left") {
      return (
        <div className="flex flex-col justify-between h-full text-left">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#B8952A] font-bold">
            <span className="flex items-center gap-1"><Layers className="w-3.5 h-3.5" /> Cloze & Application</span>
            <span>Left</span>
          </div>
          <div className="space-y-3 my-auto">
            <p className="font-bible text-xs sm:text-sm leading-relaxed p-2.5 rounded-xl bg-[#B8952A]/10 border border-[#B8952A]/25">
              {passage.clozeCue}
            </p>
            <p className="text-xs leading-relaxed opacity-85">
              <strong>Life Application:</strong> {passage.applicationCue}
            </p>
          </div>
          <div className="text-[10px] font-mono text-[#B8952A]">Fill blanks aloud via Voice Cube Recall</div>
        </div>
      );
    }

    if (face === "top") {
      return (
        <div className="flex flex-col justify-between h-full text-center">
          <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#1A6B72] font-bold">
            <span className="flex items-center gap-1"><Volume2 className="w-3.5 h-3.5" /> Audio & Listening</span>
            <span>JennyNeural</span>
          </div>
          <div className="space-y-3 my-auto">
            <p className="font-serif text-lg font-bold">{passage.reference}</p>
            <p className="text-xs opacity-80">Listen to clear neural recitation, then echo back hands-free.</p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleTts();
              }}
              className="mx-auto inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold text-white shadow-md cursor-pointer transition-transform active:scale-95"
              style={{ backgroundColor: "#1A6B72" }}
            >
              {isSpeakingTts ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{isSpeakingTts ? "Stop Audio" : "Play JennyNeural Audio"}</span>
            </button>
          </div>
          <div className="text-[10px] font-mono text-[#1A6B72]">Top Edge · Airy Teal Shimmer</div>
        </div>
      );
    }

    return (
      <div className="flex flex-col justify-between h-full text-left">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-widest text-[#B8952A] font-bold">
          <span className="flex items-center gap-1"><Quote className="w-3.5 h-3.5" /> Spirit of Prophecy</span>
          <span>Bottom</span>
        </div>
        <div className="space-y-2.5 my-auto">
          <p className="font-serif italic text-xs sm:text-sm leading-relaxed">“{passage.ellenWhiteQuote}”</p>
          <p className="text-[11px] font-mono font-bold text-[#B8952A]">— {passage.ellenWhiteSource}</p>
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono opacity-70">
          <span>Drill Trigger Ready</span>
          <span>{passage.keywords.length} Key Anchors</span>
        </div>
      </div>
    );
  };

  return (
    <div
      className="w-full rounded-3xl p-3 sm:p-6 transition-colors duration-300 select-none"
      style={{
        backgroundColor: isDark ? "#0A162C" : "#F0EDE8"
      }}
    >
      {/* Flat Matte Reading Stage */}
      <div
        className="w-full min-h-[76vh] rounded-2xl px-4 py-6 sm:px-8 sm:py-8 flex flex-col items-center justify-between transition-colors duration-300 relative overflow-hidden"
        style={{
          backgroundColor: isDark ? "#0F1F3D" : "#F7F3EC",
          color: isDark ? "#F7F3EC" : "#0F1F3D"
        }}
      >
        {/* Minimal Top Control Strip (Passage Selector + Light/Dark + Learn/STBA + Kids/Adult) */}
        <div className="w-full max-w-4xl flex flex-wrap items-center justify-between gap-2 z-10">
          <div className="flex flex-wrap items-center gap-1.5">
            {CUBE_PASSAGES.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPassageIdx(idx);
                  setTranscript("");
                  jumpToFace("front");
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                  idx === passageIdx
                    ? "bg-[#0F1F3D] text-[#F7F3EC] border-[#B8952A]"
                    : isDark
                      ? "bg-white/5 text-[#F7F3EC]/75 border-white/10 hover:bg-white/10"
                      : "bg-white/70 text-[#0F1F3D]/75 border-[#0F1F3D]/15 hover:bg-white"
                }`}
              >
                {p.reference}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setAccentMode((m) => (m === "learn" ? "stba" : "learn"))}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-bold ${
                isDark ? "border-white/15 bg-white/5" : "border-[#0F1F3D]/15 bg-white/70"
              }`}
              title="Toggle Learn Mode (Gold) vs STBA Mode (Teal)"
            >
              {accentMode === "learn" ? "Learn · Gold" : "STBA · Teal"}
            </button>
            <button
              type="button"
              onClick={() => setAudienceMode((a) => (a === "adult" ? "kids" : "adult"))}
              className={`px-2.5 py-1 rounded-full border cursor-pointer font-bold ${
                isDark ? "border-white/15 bg-white/5" : "border-[#0F1F3D]/15 bg-white/70"
              }`}
              title="Spring physics tuning"
            >
              {audienceMode === "adult" ? "Adult Focus" : "Kids Spring"}
            </button>
            <button
              type="button"
              onClick={() => setStageTheme((t) => (t === "light" ? "dark" : "light"))}
              className={`p-1.5 rounded-full border cursor-pointer ${
                isDark ? "border-white/15 bg-white/5 text-[#F3CF65]" : "border-[#0F1F3D]/15 bg-white/70 text-[#0F1F3D]"
              }`}
              aria-label="Toggle stage reading theme"
              title="Switch Parchment / Deep Navy reading stage"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Center Optical Stage with Left/Right Quick-Turn Chevrons + 3D Prism */}
        <div className="w-full max-w-4xl flex-1 flex flex-col items-center justify-center py-6 gap-4 relative">
          {/* Top Directional Cue Button */}
          <button
            type="button"
            onClick={() => rotateCube("down")}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-wider cursor-pointer transition-opacity hover:opacity-100 opacity-75"
            style={{ color: "#1A6B72" }}
            aria-label="Rotate up to Audio & Listening face"
          >
            <ChevronUp className="w-4 h-4" />
            <span>Audio & Listening</span>
          </button>

          <div className="w-full flex items-center justify-center gap-4 sm:gap-10">
            {/* Left Stage Chevron */}
            <button
              type="button"
              onClick={() => rotateCube("right")}
              className={`p-3 rounded-full border shadow-sm cursor-pointer transition-all hover:scale-110 active:scale-95 ${
                isDark
                  ? "bg-white/5 border-[#B8952A]/30 text-[#F3CF65]"
                  : "bg-[#FCF9F3] border-[#B8952A]/35 text-[#B8952A]"
              }`}
              aria-label="Rotate cube left to Application & Cloze face"
              title="Left Face: Application / Cloze Cue"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {/* 3D PERSPECTIVE CUBE VIEWPORT */}
            <div
              ref={cubeStageRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                setPointerTilt({ x: 0, y: 0 });
                setDragDelta({ x: 0, y: 0 });
                pointerStartRef.current = null;
              }}
              className="relative flex items-center justify-center touch-none cursor-grab active:cursor-grabbing"
              style={{
                width: `${faceSize}px`,
                height: `${faceSize}px`,
                perspective: "1200px"
              }}
            >
              {/* Dynamic Directional Ambient Edge Lighting Rim-Glow */}
              <div
                className="pointer-events-none absolute -inset-3 rounded-3xl transition-opacity duration-200 animate-pulse"
                style={{
                  boxShadow: `
                    0 -14px 28px -8px rgba(26, 107, 114, ${topGlow}),
                    14px 0 28px -8px rgba(26, 107, 114, ${rightGlow}),
                    -14px 0 28px -8px rgba(184, 149, 42, ${leftGlow}),
                    0 14px 28px -8px rgba(15, 31, 61, ${bottomGlow})
                  `
                }}
              />

              {reducedMotion ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeFace}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className={`w-full h-full rounded-2xl border-2 p-6 shadow-xl ${faceSurfaceClass}`}
                    style={{ borderColor: FACE_META[activeFace].edgeColor }}
                  >
                    {renderFaceBody(activeFace)}
                  </motion.div>
                </AnimatePresence>
              ) : (
                <motion.div
                  animate={{
                    rotateX: rotX + dragDelta.y * -0.18 + pointerTilt.y * -4,
                    rotateY: rotY + dragDelta.x * 0.18 + pointerTilt.x * 4
                  }}
                  transition={springTransition}
                  style={{
                    width: `${faceSize}px`,
                    height: `${faceSize}px`,
                    transformStyle: "preserve-3d",
                    position: "relative"
                  }}
                >
                  {(
                    [
                      { id: "front" as const, transform: `rotateY(0deg) translateZ(${halfSize}px)` },
                      { id: "right" as const, transform: `rotateY(90deg) translateZ(${halfSize}px)` },
                      { id: "back" as const, transform: `rotateY(180deg) translateZ(${halfSize}px)` },
                      { id: "left" as const, transform: `rotateY(-90deg) translateZ(${halfSize}px)` },
                      { id: "top" as const, transform: `rotateX(90deg) translateZ(${halfSize}px)` },
                      { id: "bottom" as const, transform: `rotateX(-90deg) translateZ(${halfSize}px)` }
                    ] as const
                  ).map((face) => (
                    <div
                      key={face.id}
                      className={`absolute inset-0 rounded-2xl border p-6 shadow-xl ${faceSurfaceClass}`}
                      style={{
                        transform: face.transform,
                        backfaceVisibility: "hidden",
                        WebkitBackfaceVisibility: "hidden",
                        borderColor:
                          activeFace === face.id
                            ? FACE_META[face.id].edgeColor
                            : isDark
                              ? "rgba(255,255,255,0.14)"
                              : "rgba(184,149,42,0.32)",
                        boxShadow:
                          activeFace === face.id
                            ? `inset 0 0 24px ${FACE_META[face.id].glowHex}, 0 18px 40px rgba(15,31,61,0.16)`
                            : "none"
                      }}
                    >
                      {renderFaceBody(face.id)}
                    </div>
                  ))}
                </motion.div>
              )}
            </div>

            {/* Right Stage Chevron */}
            <button
              type="button"
              onClick={() => rotateCube("left")}
              className={`p-3 rounded-full border shadow-sm cursor-pointer transition-all hover:scale-110 active:scale-95 ${
                isDark
                  ? "bg-white/5 border-[#1A6B72]/40 text-[#4FD1C5]"
                  : "bg-[#FCF9F3] border-[#1A6B72]/35 text-[#1A6B72]"
              }`}
              aria-label="Rotate cube right to Context & Exegesis face"
              title="Right Face: Context & Exegesis"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>

          {/* Bottom Directional Cue Button */}
          <button
            type="button"
            onClick={() => rotateCube("up")}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-wider cursor-pointer transition-opacity hover:opacity-100 opacity-75"
            style={{ color: "#B8952A" }}
            aria-label="Rotate down to Ellen White Quote & Drill face"
          >
            <ChevronDown className="w-4 h-4" />
            <span>Ellen White & Drill</span>
          </button>
        </div>

        {/* Live Voice Alignment Readout (appears cleanly when reciting) */}
        {(isListening || transcript || voiceError) && (
          <div
            className={`w-full max-w-xl mb-4 px-4 py-3 rounded-2xl border text-xs space-y-1.5 ${
              isDark
                ? "bg-white/5 border-[#B8952A]/35 text-[#F7F3EC]"
                : "bg-white/85 border-[#B8952A]/35 text-[#0F1F3D]"
            }`}
          >
            {voiceError ? (
              <p className="text-rose-500 font-medium">{voiceError}</p>
            ) : (
              <>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold flex items-center gap-1.5" style={{ color: ctaAccentColor }}>
                    {isListening ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                        Listening Hands-Free...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Voice Cube Alignment
                      </>
                    )}
                  </span>
                  <span className="font-bold">
                    {alignment.score}% Match ({alignment.matchedKeywords}/{alignment.totalKeywords} anchors)
                  </span>
                </div>
                <p className="font-bible text-sm leading-relaxed">
                  {transcript || "Begin reciting the passage or sharing your reflection aloud..."}
                </p>
              </>
            )}
          </div>
        )}

        {/* Primary Action: Voice Cube Recall Pill CTA + Flanking Quick Chevrons */}
        <div className="w-full max-w-2xl flex flex-col items-center gap-3 z-10">
          <div className="flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => rotateCube("right")}
              className="p-2 rounded-full opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Previous cube face"
            >
              <ChevronLeft className="w-5 h-5" style={{ color: "#B8952A" }} />
            </button>

            <button
              type="button"
              onClick={handleToggleVoiceRecall}
              className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-full font-serif font-bold text-sm sm:text-base shadow-xl cursor-pointer transition-all hover:scale-[1.02] active:scale-[0.98] border"
              style={{
                backgroundColor: "#0F1F3D",
                color: isListening ? "#FFFFFF" : ctaAccentColor,
                borderColor: isListening ? "#EF4444" : ctaAccentColor,
                boxShadow: isListening
                  ? "0 0 0 4px rgba(239,68,68,0.22), 0 14px 30px rgba(15,31,61,0.35)"
                  : `0 12px 28px rgba(15,31,61,0.28)`
              }}
            >
              {isListening ? (
                <MicOff className="w-4.5 h-4.5 text-rose-400" />
              ) : (
                <Mic className="w-4.5 h-4.5" style={{ color: ctaAccentColor }} />
              )}
              <span>{isListening ? "Stop Voice Cube Recall" : "Voice Cube Recall"}</span>
            </button>

            <button
              type="button"
              onClick={() => rotateCube("left")}
              className="p-2 rounded-full opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Next cube face"
            >
              <ChevronRight className="w-5 h-5" style={{ color: "#1A6B72" }} />
            </button>
          </div>

          {/* Subtle Face Indicator Pills + Reset */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono">
            {(["front", "right", "back", "left", "top", "bottom"] as CubeFaceId[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => jumpToFace(f)}
                className={`px-2.5 py-1 rounded-full cursor-pointer transition-all border ${
                  activeFace === f
                    ? "font-bold text-white"
                    : isDark
                      ? "border-white/10 text-white/60 hover:text-white"
                      : "border-[#0F1F3D]/15 text-[#0F1F3D]/65 hover:text-[#0F1F3D]"
                }`}
                style={
                  activeFace === f
                    ? { backgroundColor: FACE_META[f].edgeColor, borderColor: FACE_META[f].edgeColor }
                    : undefined
                }
              >
                {FACE_META[f].label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                jumpToFace("front");
                setTranscript("");
              }}
              className="p-1.5 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
              title="Reset cube to Front Face"
              aria-label="Reset cube to Front Face"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const VoiceCubeRecall = VoiceReflection;
export default VoiceReflection;
