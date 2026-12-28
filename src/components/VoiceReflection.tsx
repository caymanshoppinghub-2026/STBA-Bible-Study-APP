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
  BookOpen,
  Sun,
  Moon,
  RotateCcw,
  CheckCircle2,
  Quote,
  Compass,
  Layers,
  Box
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
      "Surrender today's anxieties to the Good Shepherd. Pause before rushing into tasks to trust His provision and walk in His paths of righteousness.",
    exegeticalContext:
      "David writes from lived pastoral experience (Heb. ro'eh — shepherd/guardian). 'Paths of righteousness' (ma'gelei-tsedeq) refers to well-worn, safe tracks that keep the flock from straying, pointing to Christ the Good Shepherd (John 10:11).",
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
      "The Hebrew command zakor ('Remember') points back to Creation (Gen 2:1–3). Rooted in God's creative sovereignty before sin entered, the Sabbath is a perpetual sign of sanctification (Ezek 20:12) and loyalty (Rev 14:7).",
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
      "Greek hypomone ('steadfast endurance') paired with pistis Iesou ('the faith of Jesus') crowns the Three Angels' Messages (Rev 14:6–12). Commandment-keeping is the fruit of Christ's own faith living within the believer (Gal 2:20).",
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
      "Paul uses orthotomeo ('to cut straight' — like a stonecutter laying a true line). Faithful exegesis draws meaning out of the inspired Word with intellectual honesty and spiritual reverence.",
    ellenWhiteQuote:
      "We should diligently study the Bible, comparing scripture with scripture, that we may become workmen that need not to be ashamed.",
    ellenWhiteSource: "Counsels to Writers and Editors, p. 37",
    keywords: ["study", "approved", "god", "workman", "ashamed", "rightly", "dividing", "truth"]
  },
  {
    id: "john-14-1-3",
    reference: "John 14:1–3",
    title: "The Blessed Hope",
    kjvText:
      "Let not your heart be troubled: ye believe in God, believe also in me. In my Father's house are many mansions: if it were not so, I would have told you. I go to prepare a place for you. And if I go and prepare a place for you, I will come again, and receive you unto myself; that where I am, there ye may be also.",
    clozeCue:
      "Let not your heart be _____: ye believe in God, believe also in me. I go to _____ a place for you. I will _____ again, and receive you unto _____.",
    applicationCue:
      "Anchor your peace in Christ's personal, literal return rather than the shifting uncertainties of this world.",
    exegeticalContext:
      "Jesus speaks directly to His anxious disciples on the eve of the cross. The Greek 'erchomai palin' ('I am coming again') is a present-tense promise of certainty—Christ's literal, visible Second Advent (Acts 1:11; 1 Thess 4:16–17).",
    ellenWhiteQuote:
      "One of the most solemn and yet most glorious truths revealed in the Bible is that of Christ's second coming, to complete the great work of redemption.",
    ellenWhiteSource: "The Great Controversy, p. 299",
    keywords: ["heart", "troubled", "believe", "mansions", "prepare", "come", "again", "receive"]
  },
  {
    id: "hebrews-8-1-2",
    reference: "Hebrews 8:1–2",
    title: "The Heavenly Sanctuary",
    kjvText:
      "Now of the things which we have spoken this is the sum: We have such an high priest, who is set on the right hand of the throne of the Majesty in the heavens; A minister of the sanctuary, and of the true tabernacle, which the Lord pitched, and not man.",
    clozeCue:
      "We have such an _____ priest, who is set on the right hand of the _____ of the Majesty in the heavens; A minister of the _____, and of the true _____.",
    applicationCue:
      "Come boldly to the throne of grace today knowing Jesus Himself ministers for you in the true heavenly sanctuary.",
    exegeticalContext:
      "The epistle to the Hebrews unveils the antitypical fulfillment of the earthly sanctuary (Exod 25:8–9; Dan 8:14). Christ is our living High Priest ('archiereus') interceding in the true heavenly tabernacle ('skene alethine').",
    ellenWhiteQuote:
      "The sanctuary in heaven is the very center of Christ's work in behalf of men. It concerns every soul living upon the earth.",
    ellenWhiteSource: "The Great Controversy, p. 488",
    keywords: ["high", "priest", "throne", "majesty", "heavens", "minister", "sanctuary", "tabernacle"]
  },
  {
    id: "isaiah-8-20",
    reference: "Isaiah 8:20",
    title: "To the Law & Testimony",
    kjvText:
      "To the law and to the testimony: if they speak not according to this word, it is because there is no light in them.",
    clozeCue:
      "To the _____ and to the _____: if they speak not according to this _____, it is because there is no _____ in them.",
    applicationCue:
      "Test every teaching, impression, and spiritual claim strictly against the written Word of God before receiving it.",
    exegeticalContext:
      "Isaiah contrasts human spiritism (Isa 8:19) with God's sure revelation: 'torah' (God's revealed law) and 'te'udah' (the prophetic testimony). Sola Scriptura remains the unerring safeguard against end-time deception.",
    ellenWhiteQuote:
      "The people of God are directed to the Scriptures as their safeguard against the influence of false teachers and the delusive power of spirits of darkness.",
    ellenWhiteSource: "The Great Controversy, p. 593",
    keywords: ["law", "testimony", "speak", "according", "word", "light"]
  }
];

const FACE_META: Record<
  CubeFaceId,
  { label: string; edgeColor: string; rimGlow: string; bevelTint: string }
> = {
  front: { label: "Reference Front", edgeColor: "#B8952A", rimGlow: "rgba(218, 178, 92, 0.55)", bevelTint: "rgba(243, 207, 101, 0.28)" },
  right: { label: "Context & Exegesis", edgeColor: "#1A6B72", rimGlow: "rgba(26, 107, 114, 0.6)", bevelTint: "rgba(45, 212, 191, 0.22)" },
  back: { label: "Full KJV Text", edgeColor: "#B8952A", rimGlow: "rgba(218, 178, 92, 0.52)", bevelTint: "rgba(243, 207, 101, 0.24)" },
  left: { label: "Application / Cloze", edgeColor: "#B8952A", rimGlow: "rgba(212, 155, 58, 0.62)", bevelTint: "rgba(234, 179, 8, 0.24)" },
  top: { label: "Audio & Listening", edgeColor: "#1A6B72", rimGlow: "rgba(26, 107, 114, 0.62)", bevelTint: "rgba(45, 212, 191, 0.25)" },
  bottom: { label: "Ellen White & Drill", edgeColor: "#B8952A", rimGlow: "rgba(184, 149, 42, 0.58)", bevelTint: "rgba(15, 31, 61, 0.35)" }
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

/** Sculpted pearlescent glass chevron matching the concept art */
const SculptedChevron: React.FC<{
  direction: "left" | "right" | "up" | "down";
  size?: "lg" | "sm";
  isDark: boolean;
}> = ({ direction, size = "lg", isDark }) => {
  const rot =
    direction === "left" ? 0 : direction === "right" ? 180 : direction === "up" ? 90 : -90;
  const dim = size === "lg" ? 44 : 26;
  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 44 44"
      fill="none"
      style={{
        transform: `rotate(${rot}deg)`,
        filter: isDark
          ? "drop-shadow(0 6px 14px rgba(0,0,0,0.55)) drop-shadow(0 0 8px rgba(243,207,101,0.3))"
          : "drop-shadow(0 8px 14px rgba(120,88,42,0.28)) drop-shadow(0 -1px 2px rgba(255,255,255,0.9))"
      }}
    >
      <defs>
        <linearGradient id={`chevGrad-${direction}-${size}-${isDark ? "d" : "l"}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isDark ? "#FCE8B2" : "#FFFDF8"} />
          <stop offset="48%" stopColor={isDark ? "#D4AF37" : "#E8D3B9"} />
          <stop offset="100%" stopColor={isDark ? "#8A6A1E" : "#C5A07D"} />
        </linearGradient>
      </defs>
      <path
        d="M28 8 C29.6 8 30.8 9.9 29.6 11.4 L19.2 22 L29.6 32.6 C30.8 34.1 29.6 36 28 36 C27 36 26.1 35.5 25.3 34.7 L13.4 23.8 C12.2 22.8 12.2 21.2 13.4 20.2 L25.3 9.3 C26.1 8.5 27 8 28 8 Z"
        fill={`url(#chevGrad-${direction}-${size}-${isDark ? "d" : "l"})`}
        stroke={isDark ? "rgba(255,244,214,0.45)" : "rgba(255,255,255,0.85)"}
        strokeWidth="1.2"
      />
    </svg>
  );
};

export const VoiceReflection: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();

  // Passage & Stage Preferences
  const [passageIdx, setPassageIdx] = useState(0);
  const passage = CUBE_PASSAGES[passageIdx];

  const [stageTheme, setStageTheme] = useState<"light" | "dark">("light");
  const [accentMode, setAccentMode] = useState<"learn" | "stba">("learn");
  const [isometricView, setIsometricView] = useState<boolean>(true);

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

  // Responsive cube face dimension so it fits cleanly on both mobile and desktop
  const [faceSize, setFaceSize] = useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 520 ? 236 : 292
  );
  useEffect(() => {
    const onResize = () => setFaceSize(window.innerWidth < 520 ? 236 : 292);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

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

  // Smooth bouncy spring physics (stiffness 320, damping 22)
  const springTransition = useMemo(
    () =>
      reducedMotion
        ? { duration: 0.15 }
        : { type: "spring" as const, stiffness: 320, damping: 22 },
    [reducedMotion]
  );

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
    window.setTimeout(() => setBloomEdge((prev) => (prev === edge ? null : prev)), 500);
  };

  const rotateCube = useCallback(
    (dir: "left" | "right" | "up" | "down") => {
      if (dir === "left") {
        playCubeTurn("y", 1);
        triggerEdgeBloom("right");
        setRotX(0);
        setRotY((prev) => {
          const next = prev - 90;
          setActiveFace(resolveFaceFromAngles(0, next));
          return next;
        });
      } else if (dir === "right") {
        playCubeTurn("y", -1);
        triggerEdgeBloom("left");
        setRotX(0);
        setRotY((prev) => {
          const next = prev + 90;
          setActiveFace(resolveFaceFromAngles(0, next));
          return next;
        });
      } else if (dir === "up") {
        playCubeTurn("x", 1);
        triggerEdgeBloom("bottom");
        setRotX((prev) => {
          const next = prev === -90 ? 0 : 90;
          setActiveFace(resolveFaceFromAngles(next, rotY));
          return next;
        });
      } else if (dir === "down") {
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
    const vx = Math.abs(dx) / dt;
    const vy = Math.abs(dy) / dt;
    const stageWidth = cubeStageRef.current?.clientWidth || 300;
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

      rec.onend = () => setIsListening(false);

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
    0.38 +
      (pointerTilt.y < 0 ? Math.abs(pointerTilt.y) * 0.35 : 0) +
      (dragDelta.y > 0 ? Math.min(0.45, dragDelta.y / 130) : 0) +
      (bloomEdge === "top" ? 0.55 : 0)
  );
  const rightGlow = Math.min(
    1,
    0.42 +
      (pointerTilt.x > 0 ? Math.abs(pointerTilt.x) * 0.35 : 0) +
      (dragDelta.x < 0 ? Math.min(0.45, Math.abs(dragDelta.x) / 130) : 0) +
      (bloomEdge === "right" ? 0.55 : 0)
  );
  const leftGlow = Math.min(
    1,
    0.42 +
      (pointerTilt.x < 0 ? Math.abs(pointerTilt.x) * 0.35 : 0) +
      (dragDelta.x > 0 ? Math.min(0.45, dragDelta.x / 130) : 0) +
      (bloomEdge === "left" ? 0.55 : 0)
  );
  const bottomGlow = Math.min(
    1,
    0.36 +
      (pointerTilt.y > 0 ? Math.abs(pointerTilt.y) * 0.35 : 0) +
      (dragDelta.y < 0 ? Math.min(0.45, Math.abs(dragDelta.y) / 130) : 0) +
      (bloomEdge === "bottom" ? 0.55 : 0)
  );

  const isDark = stageTheme === "dark";
  const ctaAccentColor = accentMode === "learn" ? "#B8952A" : "#1A6B72";
  const halfSize = faceSize / 2;

  // Isometric crystal resting angles so the 3D prism bevel, adjacent face, and translucent interior are visibly breathtaking!
  const restingTiltX = isometricView ? -15 : 0;
  const restingTiltY = isometricView ? -26 : 0;

  const renderFaceBody = (face: CubeFaceId) => {
    const textInk = isDark ? "text-[#F7F3EC]" : "text-[#1E1915]";
    if (face === "front") {
      return (
        <div className={`flex flex-col justify-between h-full text-center ${textInk}`}>
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.18em] opacity-60">
            <span>Reference</span>
            <span>KJV</span>
          </div>
          <div className="space-y-2.5 my-auto px-1">
            <h3 className="font-serif text-xl sm:text-2xl font-bold tracking-tight">{passage.reference}</h3>
            <p className="text-[10px] font-mono uppercase tracking-[0.18em] font-semibold" style={{ color: ctaAccentColor }}>
              {passage.title}
            </p>
            <p className="font-bible text-xs sm:text-[13.5px] leading-[1.6] line-clamp-6 opacity-90">
              “{passage.kjvText}”
            </p>
          </div>
          <div className="text-[9.5px] font-mono tracking-wider uppercase opacity-50">
            Drag prism · Arrow keys
          </div>
        </div>
      );
    }

    if (face === "right") {
      return (
        <div className={`flex flex-col justify-between h-full text-left ${textInk}`}>
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.16em] text-[#1A6B72] font-bold">
            <span className="flex items-center gap-1"><Compass className="w-3.5 h-3.5" /> Context & Exegesis</span>
            <span>Right</span>
          </div>
          <div className="space-y-2 my-auto">
            <h4 className="font-serif text-base sm:text-lg font-bold">{passage.reference}</h4>
            <p className="font-bible text-xs sm:text-[13px] leading-[1.6] opacity-90">{passage.exegeticalContext}</p>
          </div>
          <div className="text-[9.5px] font-mono text-[#1A6B72] font-semibold">Historic SDA Hermeneutics</div>
        </div>
      );
    }

    if (face === "back") {
      return (
        <div className={`flex flex-col justify-between h-full text-left ${textInk}`}>
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.16em] text-[#B8952A] font-bold">
            <span className="flex items-center gap-1"><BookOpen className="w-3.5 h-3.5" /> Full KJV Text</span>
            <span>Verbatim</span>
          </div>
          <div className="my-auto space-y-2 overflow-y-auto max-h-[195px] pr-1">
            <h4 className="font-serif text-base font-bold">{passage.reference}</h4>
            <p className="font-bible text-xs sm:text-[13.5px] leading-[1.65]">“{passage.kjvText}”</p>
          </div>
          <div className="text-[9.5px] font-mono opacity-55">Recite aloud with Voice Cube Recall</div>
        </div>
      );
    }

    if (face === "left") {
      return (
        <div className={`flex flex-col justify-between h-full text-left ${textInk}`}>
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.16em] text-[#B8952A] font-bold">
            <span className="flex items-center gap-1"><Layers className="w-3.5 h-3.5" /> Cloze & Application</span>
            <span>Left</span>
          </div>
          <div className="space-y-2.5 my-auto">
            <p className="font-bible text-xs leading-[1.55] p-2.5 rounded-xl bg-[#B8952A]/12 border border-[#B8952A]/30">
              {passage.clozeCue}
            </p>
            <p className="text-[11.5px] leading-relaxed opacity-85">
              <strong>Apply:</strong> {passage.applicationCue}
            </p>
          </div>
          <div className="text-[9.5px] font-mono text-[#B8952A] font-semibold">Gold Amber Cloze Cue</div>
        </div>
      );
    }

    if (face === "top") {
      return (
        <div className={`flex flex-col justify-between h-full text-center ${textInk}`}>
          <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.16em] text-[#1A6B72] font-bold">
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
              className="mx-auto inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold text-white shadow-lg cursor-pointer transition-transform active:scale-95"
              style={{ backgroundColor: "#1A6B72" }}
            >
              {isSpeakingTts ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{isSpeakingTts ? "Stop Audio" : "Play JennyNeural Audio"}</span>
            </button>
          </div>
          <div className="text-[9.5px] font-mono text-[#1A6B72] font-semibold">Airy Teal Shimmer</div>
        </div>
      );
    }

    return (
      <div className={`flex flex-col justify-between h-full text-left ${textInk}`}>
        <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-[0.16em] text-[#B8952A] font-bold">
          <span className="flex items-center gap-1"><Quote className="w-3.5 h-3.5" /> Spirit of Prophecy</span>
          <span>Bottom</span>
        </div>
        <div className="space-y-2 my-auto">
          <p className="font-serif italic text-xs sm:text-[13px] leading-[1.6]">“{passage.ellenWhiteQuote}”</p>
          <p className="text-[10.5px] font-mono font-bold text-[#B8952A]">— {passage.ellenWhiteSource}</p>
        </div>
        <div className="flex items-center justify-between text-[9.5px] font-mono opacity-65">
          <span>Drill Trigger Ready</span>
          <span>{passage.keywords.length} Anchors</span>
        </div>
      </div>
    );
  };

  return (
    <div
      className="w-full rounded-3xl p-2.5 sm:p-5 transition-colors duration-500 select-none"
      style={{
        backgroundColor: isDark ? "#091428" : "#F0EDE8"
      }}
    >
      {/* Atmospheric Matte Parchment / Deep Navy Reading Stage */}
      <div
        className="w-full min-h-[78vh] rounded-2xl px-4 py-6 sm:px-8 sm:py-8 flex flex-col items-center justify-between transition-colors duration-500 relative overflow-hidden"
        style={{
          backgroundColor: isDark ? "#0F1F3D" : "#F7F3EC",
          backgroundImage: isDark
            ? "radial-gradient(circle at 22% 14%, rgba(26, 107, 114, 0.22), transparent 52%), radial-gradient(circle at 80% 84%, rgba(184, 149, 42, 0.14), transparent 50%)"
            : "radial-gradient(circle at 22% 12%, rgba(255, 236, 194, 0.72), transparent 48%), radial-gradient(circle at 84% 86%, rgba(226, 214, 192, 0.55), transparent 52%)",
          color: isDark ? "#F7F3EC" : "#0F1F3D"
        }}
      >
        {/* Minimal Top Control Strip: 7 Centered Scriptures + Day/Night Moon Toggle on Right */}
        <div className="w-full max-w-5xl flex items-center justify-between gap-3 z-10">
          <div className="hidden sm:block w-9 shrink-0" aria-hidden="true" />
          <div className="flex-1 flex flex-wrap items-center justify-center gap-1.5">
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
                    ? "bg-[#0F1F3D] text-[#F7F3EC] border-[#B8952A] shadow-sm"
                    : isDark
                      ? "bg-white/5 text-[#F7F3EC]/75 border-white/10 hover:bg-white/10"
                      : "bg-[#FFFDF8]/80 text-[#0F1F3D]/80 border-[#B8952A]/30 hover:bg-white"
                }`}
              >
                {p.reference}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setStageTheme((t) => (t === "light" ? "dark" : "light"))}
            className={`p-2 rounded-full border cursor-pointer shrink-0 transition-transform hover:scale-105 active:scale-95 ${
              isDark ? "border-white/15 bg-white/8 text-[#F3CF65]" : "border-[#B8952A]/35 bg-white/85 text-[#0F1F3D] shadow-xs"
            }`}
            aria-label="Toggle Day / Night reading theme"
            title={isDark ? "Switch to Parchment Day Mode" : "Switch to Deep Navy Night Mode"}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Center Optical 3D Crystal Prism Stage */}
        <div className="w-full max-w-4xl flex-1 flex flex-col items-center justify-center py-10 gap-12 relative">
          {/* Top Directional Cue */}
          <button
            type="button"
            onClick={() => rotateCube("down")}
            className="-mt-4 mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-[0.16em] cursor-pointer transition-opacity hover:opacity-100 opacity-80"
            style={{ color: "#1A6B72" }}
            aria-label="Rotate up to Audio & Listening face"
          >
            <SculptedChevron direction="up" size="sm" isDark={isDark} />
            <span>Audio & Listening</span>
          </button>

          <div className="w-full flex items-center justify-center gap-4 sm:gap-16">
            {/* Left Sculpted Glass Chevron */}
            <button
              type="button"
              onClick={() => rotateCube("right")}
              className="p-2 cursor-pointer transition-transform duration-200 hover:scale-115 active:scale-95"
              aria-label="Rotate cube left to Application & Cloze face"
              title="Left Face: Application / Cloze Cue"
            >
              <SculptedChevron direction="left" size="lg" isDark={isDark} />
            </button>

            {/* 3D PERSPECTIVE CRYSTAL PRISM CONTAINER */}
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
              className="relative flex items-center justify-center touch-none cursor-grab active:cursor-grabbing my-12"
              style={{
                width: `${faceSize}px`,
                height: `${faceSize}px`,
                perspective: "1200px"
              }}
            >
              {/* Soft Ambient Multi-Directional Halo Behind the Floating Prism */}
              <div
                className="pointer-events-none absolute -inset-6 rounded-full blur-2xl transition-all duration-300"
                style={{
                  background: `
                    radial-gradient(circle at 50% 8%, rgba(26, 107, 114, ${topGlow * 0.48}), transparent 55%),
                    radial-gradient(circle at 92% 50%, rgba(26, 107, 114, ${rightGlow * 0.52}), transparent 55%),
                    radial-gradient(circle at 8% 50%, rgba(212, 165, 68, ${leftGlow * 0.58}), transparent 55%),
                    radial-gradient(circle at 50% 94%, rgba(184, 149, 42, ${bottomGlow * 0.44}), transparent 55%)
                  `
                }}
              />

              {/* Soft Ground Contact Shadow beneath the Floating 3D Cube */}
              <div
                className="pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 rounded-full blur-xl"
                style={{
                  width: `${faceSize * 0.92}px`,
                  height: "34px",
                  background: isDark
                    ? "radial-gradient(ellipse, rgba(0,0,0,0.68) 0%, transparent 72%)"
                    : "radial-gradient(ellipse, rgba(112, 84, 46, 0.28) 0%, transparent 72%)"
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
                    className="w-full h-full rounded-2xl border-2 p-6 shadow-2xl"
                    style={{
                      background: isDark
                        ? "linear-gradient(145deg, rgba(22,42,78,0.92), rgba(14,29,56,0.88))"
                        : "linear-gradient(145deg, rgba(255,252,245,0.94), rgba(244,234,218,0.88))",
                      borderColor: FACE_META[activeFace].edgeColor
                    }}
                  >
                    {renderFaceBody(activeFace)}
                  </motion.div>
                </AnimatePresence>
              ) : (
                <motion.div
                  animate={{
                    rotateX: restingTiltX + rotX + dragDelta.y * -0.2 + pointerTilt.y * -5,
                    rotateY: restingTiltY + rotY + dragDelta.x * 0.2 + pointerTilt.x * 6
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
                  ).map((face) => {
                    const isActive = activeFace === face.id;
                    return (
                      <div
                        key={face.id}
                        className="absolute inset-0 rounded-xl p-5 sm:p-6 overflow-hidden"
                        style={{
                          transform: face.transform,
                          // Translucent frosted crystal glass: lets subtle inner light & beveled edges shine through in 3D!
                          backfaceVisibility: isometricView ? "visible" : "hidden",
                          WebkitBackfaceVisibility: isometricView ? "visible" : "hidden",
                          background: isDark
                            ? isActive
                              ? "linear-gradient(145deg, rgba(25, 48, 88, 0.88) 0%, rgba(15, 31, 61, 0.82) 100%)"
                              : "linear-gradient(145deg, rgba(20, 39, 74, 0.62) 0%, rgba(13, 27, 54, 0.56) 100%)"
                            : isActive
                              ? "linear-gradient(145deg, rgba(255, 253, 248, 0.88) 0%, rgba(246, 236, 222, 0.78) 60%, rgba(235, 218, 206, 0.76) 100%)"
                              : "linear-gradient(145deg, rgba(255, 250, 242, 0.66) 0%, rgba(238, 224, 212, 0.58) 100%)",
                          backdropFilter: "blur(6px)",
                          WebkitBackdropFilter: "blur(6px)",
                          border: isActive
                            ? `1.5px solid ${isDark ? "rgba(243, 207, 101, 0.65)" : "rgba(218, 178, 118, 0.85)"}`
                            : `1.5px solid ${isDark ? "rgba(148, 184, 218, 0.28)" : "rgba(210, 178, 152, 0.65)"}`,
                          boxShadow: isActive
                            ? `inset 0 1px 0 rgba(255,255,255,${isDark ? "0.22" : "0.9"}), inset 0 0 28px ${FACE_META[face.id].bevelTint}, 0 0 26px ${FACE_META[face.id].rimGlow}`
                            : `inset 0 1px 0 rgba(255,255,255,${isDark ? "0.1" : "0.65"}), inset 0 0 18px rgba(255,235,205,0.22)`
                        }}
                      >
                        {/* Specular Crystal Glass Corner Reflection */}
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: isDark
                              ? "linear-gradient(130deg, rgba(255,255,255,0.12) 0%, transparent 38%, rgba(26,107,114,0.08) 100%)"
                              : "linear-gradient(130deg, rgba(255,255,255,0.68) 0%, transparent 42%, rgba(196,154,108,0.14) 100%)"
                          }}
                        />
                        <div className="relative z-10 h-full">{renderFaceBody(face.id)}</div>
                      </div>
                    );
                  })}
                </motion.div>
              )}
            </div>

            {/* Right Sculpted Glass Chevron */}
            <button
              type="button"
              onClick={() => rotateCube("left")}
              className="p-2 cursor-pointer transition-transform duration-200 hover:scale-115 active:scale-95"
              aria-label="Rotate cube right to Context & Exegesis face"
              title="Right Face: Context & Exegesis"
            >
              <SculptedChevron direction="right" size="lg" isDark={isDark} />
            </button>
          </div>

          {/* Bottom Directional Cue */}
          <button
            type="button"
            onClick={() => rotateCube("up")}
            className="mt-4 mb-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-mono uppercase tracking-[0.16em] cursor-pointer transition-opacity hover:opacity-100 opacity-80"
            style={{ color: "#B8952A" }}
            aria-label="Rotate down to Ellen White Quote & Drill face"
          >
            <SculptedChevron direction="down" size="sm" isDark={isDark} />
            <span>Ellen White & Drill</span>
          </button>
        </div>

        {/* Live Voice Alignment Readout */}
        {(isListening || transcript || voiceError) && (
          <div
            className={`w-full max-w-xl mb-4 px-4 py-3 rounded-2xl border text-xs space-y-1.5 backdrop-blur-md ${
              isDark
                ? "bg-white/8 border-[#B8952A]/40 text-[#F7F3EC]"
                : "bg-white/85 border-[#B8952A]/40 text-[#0F1F3D] shadow-sm"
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

        {/* Primary Action: Sculpted Voice Cube Recall Pill CTA + Flanking Chevrons */}
        <div className="w-full max-w-2xl flex flex-col items-center gap-5 pt-4 z-10">
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={() => rotateCube("right")}
              className="p-1.5 cursor-pointer transition-transform hover:scale-115 active:scale-95"
              aria-label="Previous cube face"
            >
              <SculptedChevron direction="left" size="sm" isDark={isDark} />
            </button>

            <button
              type="button"
              onClick={handleToggleVoiceRecall}
              className="inline-flex items-center gap-2.5 px-9 py-3.5 rounded-full font-serif font-semibold text-base tracking-wide cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98]"
              style={{
                background: isListening
                  ? "linear-gradient(180deg, #1A2F5A 0%, #0F1F3D 100%)"
                  : isDark
                    ? "linear-gradient(180deg, #1B3360 0%, #0F1F3D 100%)"
                    : "linear-gradient(180deg, #FBF4E4 0%, #EBDCBE 55%, #DEC89F 100%)",
                color: isListening ? "#FFFFFF" : isDark ? ctaAccentColor : "#2B2118",
                border: isListening
                  ? "1.5px solid #EF4444"
                  : isDark
                    ? `1.5px solid ${ctaAccentColor}`
                    : "1.5px solid rgba(255, 250, 238, 0.9)",
                boxShadow: isListening
                  ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 0 0 4px rgba(239,68,68,0.24), 0 14px 32px rgba(15,31,61,0.38)"
                  : isDark
                    ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 14px 30px rgba(0,0,0,0.45), 0 0 20px rgba(184,149,42,0.25)"
                    : "inset 0 2px 3px rgba(255,255,255,0.92), inset 0 -2px 4px rgba(168,136,88,0.28), 0 12px 26px rgba(118,88,46,0.24)"
              }}
            >
              {isListening ? (
                <MicOff className="w-4.5 h-4.5 text-rose-400" />
              ) : (
                <Mic className="w-4.5 h-4.5" style={{ color: isDark ? ctaAccentColor : "#3B2B1C" }} />
              )}
              <span>{isListening ? "Stop Voice Cube Recall" : "Voice Cube Recall"}</span>
            </button>

            <button
              type="button"
              onClick={() => rotateCube("left")}
              className="p-1.5 cursor-pointer transition-transform hover:scale-115 active:scale-95"
              aria-label="Next cube face"
            >
              <SculptedChevron direction="right" size="sm" isDark={isDark} />
            </button>
          </div>

          {/* Face Quick-Select Pills + Reset (spaced cleanly below CTA) */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-5 text-[10px] font-mono">
            {(["front", "right", "back", "left", "top", "bottom"] as CubeFaceId[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => jumpToFace(f)}
                className={`px-2.5 py-1 rounded-full cursor-pointer transition-all border ${
                  activeFace === f
                    ? "font-bold text-white shadow-xs"
                    : isDark
                      ? "border-white/12 text-white/60 hover:text-white"
                      : "border-[#B8952A]/30 text-[#0F1F3D]/70 hover:text-[#0F1F3D] bg-white/50"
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
              className="p-1.5 rounded-full opacity-65 hover:opacity-100 cursor-pointer"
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
