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
  Sun,
  Moon,
  RotateCcw,
  CheckCircle2,
  Timer,
  Play,
  Pause,
  Eye
} from "lucide-react";
import { useCardSoundEffects } from "../hooks/useCardSoundEffects";
import { playGeminiSpeech, stopActiveGeminiSpeech } from "../utils/geminiSpeechPlayer";
import { stitchDictatedFragments, recombineFragmentedTranscript } from "../utils/dictationBuffer";

type CubeFaceId = "front" | "right" | "back" | "left" | "bottom" | "top";

interface CubePassage {
  id: string;
  reference: string;
  refMatchTokens: string[];
  kjvText: string;
  clozeParts: { text: string; blank?: string }[];
  applicationCue: string;
  contextText: string;
  exegesisText: string;
  ellenWhiteQuote: string;
  ellenWhiteSource: string;
  keywords: string[];
}

const CUBE_PASSAGES: CubePassage[] = [
  {
    id: "psalm-23",
    applicationCue: "Surrender today's anxieties to the Good Shepherd and walk peacefully in His paths of righteousness.",
    reference: "Psalm 23:1–3",
    refMatchTokens: ["psalm", "psalms", "23", "twenty three"],
    kjvText:
      "The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.",
    clozeParts: [
      { text: "The LORD is my " },
      { text: "", blank: "shepherd" },
      { text: "; I shall not " },
      { text: "", blank: "want" },
      { text: ". He maketh me to lie down in " },
      { text: "", blank: "green" },
      { text: " pastures: he leadeth me beside the " },
      { text: "", blank: "still" },
      { text: " waters. He " },
      { text: "", blank: "restoreth" },
      { text: " my soul." }
    ],
    contextText:
      "David writes from his years as a shepherd in Bethlehem's hills, portraying the LORD as our personal covenant Guardian.",
    exegesisText:
      "Hebrew ro'eh (shepherd) and ma'gelei-tsedeq (paths of righteousness) point directly to Christ the Good Shepherd (John 10:11).",
    ellenWhiteQuote:
      "The Lord is our Shepherd; we shall not want. He leads us beside the still waters of His grace and restores the weary soul.",
    ellenWhiteSource: "The Desire of Ages, p. 480",
    keywords: ["lord", "shepherd", "want", "pastures", "still", "waters", "restoreth", "soul", "righteousness"]
  },
  {
    id: "exodus-20-8",
    applicationCue: "Prepare intentionally on Friday so sunset ushers in unhurried worship, rest, and delight in our Creator.",
    reference: "Exodus 20:8–11",
    refMatchTokens: ["exodus", "20", "twenty"],
    kjvText:
      "Remember the sabbath day, to keep it holy. Six days shalt thou labour, and do all thy work: But the seventh day is the sabbath of the LORD thy God: in it thou shalt not do any work.",
    clozeParts: [
      { text: "" },
      { text: "", blank: "Remember" },
      { text: " the sabbath day, to keep it " },
      { text: "", blank: "holy" },
      { text: ". Six days shalt thou " },
      { text: "", blank: "labour" },
      { text: ", and do all thy work: But the " },
      { text: "", blank: "seventh" },
      { text: " day is the sabbath of the LORD thy God." }
    ],
    contextText:
      "Spoken by God from Mount Sinai at the heart of the Ten Commandments, anchoring Israel in Creation week.",
    exegesisText:
      "Hebrew zakor (remember) establishes the seventh day as a perpetual sign of creation and sanctification (Gen 2:1–3; Ezek 20:12).",
    ellenWhiteQuote:
      "The Sabbath was given to all mankind to commemorate the work of creation.",
    ellenWhiteSource: "Patriarchs and Prophets, p. 48",
    keywords: ["remember", "sabbath", "holy", "six", "labour", "seventh", "lord", "work"]
  },
  {
    id: "rev-14-12",
    applicationCue: "Hold fast to loving obedience to God's law and complete reliance on Christ's indwelling faith.",
    reference: "Revelation 14:12",
    refMatchTokens: ["revelation", "14", "fourteen"],
    kjvText:
      "Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.",
    clozeParts: [
      { text: "Here is the " },
      { text: "", blank: "patience" },
      { text: " of the saints: here are they that keep the " },
      { text: "", blank: "commandments" },
      { text: " of God, and the " },
      { text: "", blank: "faith" },
      { text: " of Jesus." }
    ],
    contextText:
      "The climax of the Three Angels' Messages in Revelation 14, identifying God's faithful end-time remnant.",
    exegesisText:
      "Greek hypomone (steadfast endurance) unites loving obedience to God's law with pistis Iesou—the indwelling faith of Jesus.",
    ellenWhiteQuote:
      "The commandments of God and the faith of Jesus are both important, immensely important, and must not be separated.",
    ellenWhiteSource: "Selected Messages, Book 3, p. 184",
    keywords: ["patience", "saints", "keep", "commandments", "god", "faith", "jesus"]
  },
  {
    id: "2-tim-2-15",
    applicationCue: "Let Scripture interpret Scripture with prayerful discipline rather than imposing personal bias onto the text.",
    reference: "2 Timothy 2:15",
    refMatchTokens: ["timothy", "2 timothy", "second timothy", "2 15", "two fifteen"],
    kjvText:
      "Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.",
    clozeParts: [
      { text: "" },
      { text: "", blank: "Study" },
      { text: " to shew thyself " },
      { text: "", blank: "approved" },
      { text: " unto God, a workman that needeth not to be " },
      { text: "", blank: "ashamed" },
      { text: ", rightly " },
      { text: "", blank: "dividing" },
      { text: " the word of truth." }
    ],
    contextText:
      "Paul's final letter from a Roman prison urging young Timothy to handle Scripture faithfully amidst doctrinal error.",
    exegesisText:
      "Greek orthotomeo (to cut straight) calls every student to honest exegesis, letting Scripture interpret Scripture.",
    ellenWhiteQuote:
      "We should diligently study the Bible, comparing scripture with scripture, that we may become workmen that need not to be ashamed.",
    ellenWhiteSource: "Counsels to Writers and Editors, p. 37",
    keywords: ["study", "approved", "god", "workman", "ashamed", "rightly", "dividing", "truth"]
  },
  {
    id: "john-14-1-3",
    applicationCue: "Anchor your peace in Christ's personal, literal return rather than the shifting uncertainties of this world.",
    reference: "John 14:1–3",
    refMatchTokens: ["john", "14", "fourteen"],
    kjvText:
      "Let not your heart be troubled: ye believe in God, believe also in me. In my Father's house are many mansions: if it were not so, I would have told you. I go to prepare a place for you. And if I go and prepare a place for you, I will come again, and receive you unto myself.",
    clozeParts: [
      { text: "Let not your heart be " },
      { text: "", blank: "troubled" },
      { text: ": ye believe in God, believe also in me. I go to " },
      { text: "", blank: "prepare" },
      { text: " a place for you. I will " },
      { text: "", blank: "come" },
      { text: " again, and receive you unto " },
      { text: "", blank: "myself" },
      { text: "." }
    ],
    contextText:
      "Spoken by Jesus in the Upper Room before His crucifixion to comfort His disciples with the promise of His return.",
    exegesisText:
      "Greek erchomai palin (I am coming again) uses the present tense of absolute certainty for Christ's literal Second Advent.",
    ellenWhiteQuote:
      "One of the most solemn and yet most glorious truths revealed in the Bible is that of Christ's second coming.",
    ellenWhiteSource: "The Great Controversy, p. 299",
    keywords: ["heart", "troubled", "believe", "mansions", "prepare", "come", "again", "receive"]
  },
  {
    id: "hebrews-8-1-2",
    applicationCue: "Come boldly to the throne of grace today knowing Jesus ministers for you in the true heavenly sanctuary.",
    reference: "Hebrews 8:1–2",
    refMatchTokens: ["hebrews", "hebrew", "8", "eight"],
    kjvText:
      "Now of the things which we have spoken this is the sum: We have such an high priest, who is set on the right hand of the throne of the Majesty in the heavens; A minister of the sanctuary, and of the true tabernacle, which the Lord pitched, and not man.",
    clozeParts: [
      { text: "We have such an " },
      { text: "", blank: "high" },
      { text: " priest, who is set on the right hand of the " },
      { text: "", blank: "throne" },
      { text: " of the Majesty in the heavens; A minister of the " },
      { text: "", blank: "sanctuary" },
      { text: ", and of the true " },
      { text: "", blank: "tabernacle" },
      { text: "." }
    ],
    contextText:
      "The centerpiece of Hebrews, showing that the earthly tabernacle was a shadow of Christ's ministry in heaven.",
    exegesisText:
      "Greek leitourgos (minister) reveals Jesus actively interceding for believers in the true heavenly sanctuary (Dan 8:14).",
    ellenWhiteQuote:
      "The sanctuary in heaven is the very center of Christ's work in behalf of men.",
    ellenWhiteSource: "The Great Controversy, p. 488",
    keywords: ["high", "priest", "throne", "majesty", "heavens", "minister", "sanctuary", "tabernacle"]
  },
  {
    id: "isaiah-8-20",
    applicationCue: "Test every teaching, impression, and spiritual claim strictly against the written Word of God.",
    reference: "Isaiah 8:20",
    refMatchTokens: ["isaiah", "8", "eight", "20", "twenty"],
    kjvText:
      "To the law and to the testimony: if they speak not according to this word, it is because there is no light in them.",
    clozeParts: [
      { text: "To the " },
      { text: "", blank: "law" },
      { text: " and to the " },
      { text: "", blank: "testimony" },
      { text: ": if they speak not according to this " },
      { text: "", blank: "word" },
      { text: ", it is because there is no " },
      { text: "", blank: "light" },
      { text: " in them." }
    ],
    contextText:
      "Delivered during Judah's crisis under King Ahaz when people turned to spiritism instead of God's Word.",
    exegesisText:
      "Hebrew torah (law) and te'udah (prophetic testimony) establish Sola Scriptura as the sole safeguard of truth.",
    ellenWhiteQuote:
      "The people of God are directed to the Scriptures as their safeguard against false teachers.",
    ellenWhiteSource: "The Great Controversy, p. 593",
    keywords: ["law", "testimony", "speak", "according", "word", "light"]
  }
];

const RING_FACES: ("front" | "right" | "back" | "left")[] = ["front", "right", "back", "left"];

const ALL_FACE_PILLS: { id: CubeFaceId; label: string; accent: string }[] = [
  { id: "front", label: "Reference", accent: "#B8952A" },
  { id: "right", label: "Scripture", accent: "#1A6B72" },
  { id: "back", label: "Application", accent: "#B8952A" },
  { id: "left", label: "Ellen White", accent: "#B8952A" },
  { id: "bottom", label: "Context & Exegesis", accent: "#1A6B72" },
  { id: "top", label: "Blank Slate", accent: "#0F1F3D" }
];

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

function matchesSpokenReference(spoken: string, passage: CubePassage): boolean {
  const norm = spoken.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  let hits = 0;
  for (const token of passage.refMatchTokens) {
    if (norm.includes(token)) hits++;
  }
  return hits >= 2;
}

/** Sculpted pearlescent glass chevron matching the concept art */
const SculptedChevron: React.FC<{
  direction: "left" | "right" | "up" | "down";
  size?: "lg" | "sm";
  isDark: boolean;
}> = ({ direction, size = "lg", isDark }) => {
  const rot =
    direction === "left"
      ? 0
      : direction === "right"
        ? 180
        : direction === "up"
          ? 90
          : -90;
  const dim = size === "lg" ? 48 : 28;
  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 44 44"
      fill="none"
      style={{
        transform: `rotate(${rot}deg)`,
        filter: isDark
          ? "drop-shadow(0 6px 14px rgba(0,0,0,0.55)) drop-shadow(0 0 10px rgba(243,207,101,0.28))"
          : "drop-shadow(0 8px 14px rgba(126,96,58,0.3)) drop-shadow(0 -1px 2px rgba(255,255,255,0.95))"
      }}
    >
      <defs>
        <linearGradient id={`vcChev-${direction}-${size}-${isDark ? "d" : "l"}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={isDark ? "#FCE8B2" : "#FFFDF9"} />
          <stop offset="48%" stopColor={isDark ? "#D4AF37" : "#E9D4BB"} />
          <stop offset="100%" stopColor={isDark ? "#8A6A1E" : "#C49D78"} />
        </linearGradient>
      </defs>
      <path
        d="M28 8 C29.6 8 30.8 9.9 29.6 11.4 L19.2 22 L29.6 32.6 C30.8 34.1 29.6 36 28 36 C27 36 26.1 35.5 25.3 34.7 L13.4 23.8 C12.2 22.8 12.2 21.2 13.4 20.2 L25.3 9.3 C26.1 8.5 27 8 28 8 Z"
        fill={`url(#vcChev-${direction}-${size}-${isDark ? "d" : "l"})`}
        stroke={isDark ? "rgba(255,244,214,0.45)" : "rgba(255,255,255,0.9)"}
        strokeWidth="1.2"
      />
    </svg>
  );
};

export const VoiceReflection: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();

  const [passageIdx, setPassageIdx] = useState(0);
  const passage = CUBE_PASSAGES[passageIdx];
  const [stageTheme, setStageTheme] = useState<"light" | "dark">("light");

  // Horizontal turntable (0=Reference, 1=Scripture, 2=Fill-in-the-Blank, 3=Ellen White)
  // Plus clean tilt for Context (bottom) and Voice Blank Slate (top)
  const [turnIndex, setTurnIndex] = useState(0);
  const [verticalFace, setVerticalFace] = useState<"none" | "top" | "bottom">("none");

  const ringIdx = ((turnIndex % 4) + 4) % 4;
  const activeFace: CubeFaceId =
    verticalFace === "top"
      ? "top"
      : verticalFace === "bottom"
        ? "bottom"
        : RING_FACES[ringIdx];

  // Interactive Fill-in-the-Blank inputs & reveal
  const [blankInputs, setBlankInputs] = useState<Record<number, string>>({});
  const [revealBlanks, setRevealBlanks] = useState(false);

  // Auto-Swap Memorization Timer (flips smoothly between Reference <-> Scripture Text)
  const [autoSwapEnabled, setAutoSwapEnabled] = useState(false);
  const [swapIntervalSec, setSwapIntervalSec] = useState<5 | 8 | 12>(8);
  const [secondsLeft, setSecondsLeft] = useState<number>(8);

  // Two-stage Blank Slate Voice Cube Recall:
  // "reference" -> user speaks reference (e.g. "Psalm 23:1-3") -> cube flips -> "verbatim" -> user recites verse verbatim!
  const [voiceStage, setVoiceStage] = useState<"idle" | "reference" | "verbatim">("idle");
  const voiceStageRef = useRef<"idle" | "reference" | "verbatim">("idle");
  useEffect(() => {
    voiceStageRef.current = voiceStage;
  }, [voiceStage]);

  // Responsive prism size
  const [faceSize, setFaceSize] = useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 520 ? 256 : 310
  );
  useEffect(() => {
    const onResize = () => setFaceSize(window.innerWidth < 520 ? 256 : 310);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Swipe drag tracking (horizontal only — clean predictable turntable turn)
  const dragStartRef = useRef<{ x: number; time: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  // Reduced motion preference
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

  // Bouncy spring physics (smooth & predictable, zero wild tumbling)
  const turntableTransition = useMemo(
    () =>
      reducedMotion
        ? { duration: 0.15 }
        : { type: "spring" as const, stiffness: 230, damping: 24, mass: 0.9 },
    [reducedMotion]
  );

  const turnNext = useCallback(() => {
    playCubeTurn("y", 1);
    setVerticalFace("none");
    setTurnIndex((prev) => prev + 1);
    setSecondsLeft(swapIntervalSec);
  }, [playCubeTurn, swapIntervalSec]);

  const turnPrev = useCallback(() => {
    playCubeTurn("y", -1);
    setVerticalFace("none");
    setTurnIndex((prev) => prev - 1);
    setSecondsLeft(swapIntervalSec);
  }, [playCubeTurn, swapIntervalSec]);

  const jumpToFace = useCallback(
    (target: CubeFaceId) => {
      if (target === "top") {
        playCubeTurn("x", 1);
        setVerticalFace("top");
        setSecondsLeft(swapIntervalSec);
        return;
      }
      if (target === "bottom") {
        playCubeTurn("x", -1);
        setVerticalFace("bottom");
        setSecondsLeft(swapIntervalSec);
        return;
      }
      setVerticalFace("none");
      const targetIdx = RING_FACES.indexOf(target);
      setTurnIndex((prev) => {
        const currentMod = ((prev % 4) + 4) % 4;
        let delta = targetIdx - currentMod;
        if (delta === 3) delta = -1;
        if (delta === -3) delta = 1;
        if (delta !== 0) {
          playCubeTurn("y", delta > 0 ? 1 : -1);
          return prev + delta;
        }
        return prev;
      });
      setSecondsLeft(swapIntervalSec);
    },
    [playCubeTurn, swapIntervalSec]
  );

  // Auto-Swap Timer: alternates cleanly between Reference (front) and Scripture Text (right)
  useEffect(() => {
    if (!autoSwapEnabled) {
      setSecondsLeft(swapIntervalSec);
      return;
    }
    const tick = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setVerticalFace("none");
          setTurnIndex((currentTurn) => {
            const mod = ((currentTurn % 4) + 4) % 4;
            const target = mod === 0 ? 1 : 0;
            let delta = target - mod;
            if (delta === 3) delta = -1;
            if (delta === -3) delta = 1;
            playCubeTurn("y", delta >= 0 ? 1 : -1);
            return currentTurn + (delta || 1);
          });
          return swapIntervalSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(tick);
  }, [autoSwapEnabled, swapIntervalSec, playCubeTurn]);

  // Arrow-key navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        turnNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        turnPrev();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        jumpToFace(verticalFace === "bottom" ? RING_FACES[ringIdx] : "top");
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        jumpToFace(verticalFace === "top" ? RING_FACES[ringIdx] : "bottom");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turnNext, turnPrev, jumpToFace, verticalFace, ringIdx]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    dragStartRef.current = { x: e.clientX, time: performance.now() };
    triggerHaptic(8);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = Math.max(-90, Math.min(90, e.clientX - dragStartRef.current.x));
    setDragOffsetX(dx);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDragOffsetX(0);
    if (!start) return;
    const dx = e.clientX - start.x;
    const dt = Math.max(1, performance.now() - start.time);
    const vx = Math.abs(dx) / dt;
    if (Math.abs(dx) >= 55 || vx >= 0.45) {
      if (dx < 0) turnNext();
      else turnPrev();
    }
  };

  const handleToggleTts = useCallback(() => {
    if (isSpeakingTts) {
      stopActiveGeminiSpeech();
      setIsSpeakingTts(false);
      return;
    }
    const textToRead =
      activeFace === "bottom"
        ? `${passage.reference}. ${passage.contextText} ${passage.exegesisText}`
        : activeFace === "left"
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
      setVoiceStage("idle");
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
      setAutoSwapEnabled(false);

      // Flip cleanly to the completely blank slate face for Stage 1 (Speak Reference)
      setVerticalFace("top");
      setVoiceStage("reference");
      setTranscript("");

      const rec = new SpeechRecognitionClass();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let accumulated = "";
      let verbatimAccumulated = "";

      rec.onresult = (event: any) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            if (voiceStageRef.current === "verbatim") {
              verbatimAccumulated = stitchDictatedFragments(verbatimAccumulated, piece);
            } else {
              accumulated = stitchDictatedFragments(accumulated, piece);
            }
          } else {
            interim += piece;
          }
        }

        if (voiceStageRef.current === "reference") {
          const spokenRef = recombineFragmentedTranscript(accumulated, interim);
          setTranscript(spokenRef);
          // Once the user speaks the reference (e.g. "Psalm 23:1-3"), flip the block to Stage 2 (Verbatim Recitation)
          if (matchesSpokenReference(spokenRef, passage)) {
            voiceStageRef.current = "verbatim";
            setVoiceStage("verbatim");
            setTurnIndex((prev) => prev + 1);
            playCubeTurn("y", 1);
            triggerHaptic(16);
            accumulated = "";
            verbatimAccumulated = "";
            setTranscript("");
          }
        } else {
          setTranscript(recombineFragmentedTranscript(verbatimAccumulated, interim));
        }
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
      rec.start();
      setIsListening(true);
      playVoiceStart();
    } catch {
      setVoiceError("Unable to access microphone. Please allow microphone permissions.");
      setIsListening(false);
    }
  }, [isListening, passage, playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      stopActiveGeminiSpeech();
    };
  }, []);

  const isDark = stageTheme === "dark";
  const halfSize = faceSize / 2;

  // Clean, decluttered, centered typography on each of the 6 flashcard faces
  const renderFaceContent = (face: CubeFaceId) => {
    const inkClass = isDark ? "text-[#F7F3EC]" : "text-[#231C16]";

    if (face === "front") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-2 ${inkClass}`}>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            {passage.reference}
          </h2>
        </div>
      );
    }

    if (face === "right") {
      return (
        <div className={`relative flex flex-col items-center justify-center h-full w-full text-center px-1 ${inkClass}`}>
          <p className="font-bible text-[14.5px] sm:text-[16px] leading-[1.66] text-center my-auto">
            {passage.kjvText}
          </p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleToggleTts();
            }}
            className="absolute bottom-0 right-0 p-1.5 rounded-full opacity-65 hover:opacity-100 transition-opacity cursor-pointer"
            style={{ color: isDark ? "#4FD1C5" : "#1A6B72" }}
            title={isSpeakingTts ? "Stop audio" : "Listen to Scripture"}
            aria-label={isSpeakingTts ? "Stop audio" : "Listen to Scripture"}
          >
            {isSpeakingTts ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      );
    }

    if (face === "back") {
      return (
        <div className={`relative flex flex-col items-center justify-between h-full w-full text-center px-1 py-0.5 ${inkClass}`}>
          <div className="w-full flex items-center justify-between">
            <span className="w-10" aria-hidden="true" />
            <p className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#B8952A]">
              Application
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRevealBlanks((r) => !r);
              }}
              className="inline-flex items-center gap-1 text-[10px] font-mono opacity-65 hover:opacity-100 cursor-pointer"
              title="Peek / Hide Answers"
            >
              <Eye className="w-3 h-3" />
              <span>{revealBlanks ? "Hide" : "Peek"}</span>
            </button>
          </div>

          <div className="font-bible text-[12px] sm:text-[13px] leading-[2.15] text-center my-auto px-0.5">
            {passage.clozeParts.map((part, i) => {
              if (!part.blank) return <span key={i}>{part.text}</span>;
              const typed = (blankInputs[i] || "").trim().toLowerCase();
              const isCorrect = typed === part.blank.toLowerCase();
              return (
                <input
                  key={i}
                  type="text"
                  value={revealBlanks ? part.blank : blankInputs[i] || ""}
                  onChange={(e) => setBlankInputs((prev) => ({ ...prev, [i]: e.target.value }))}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="_____"
                  className={`inline-block w-[4.6rem] sm:w-[5.2rem] mx-1 px-1.5 py-0.5 text-center font-serif font-semibold rounded border-b-2 bg-transparent focus:outline-none transition-colors ${
                    revealBlanks || isCorrect
                      ? "border-emerald-500 text-emerald-600 dark:text-emerald-400"
                      : isDark
                        ? "border-[#F3CF65]/75 text-[#F3CF65] placeholder:text-white/30"
                        : "border-[#B8952A] text-[#0F1F3D] placeholder:text-[#231C16]/30"
                  }`}
                  aria-label="Fill in the blank word"
                />
              );
            })}
          </div>

          <p
            className={`text-[11px] sm:text-[11.5px] leading-relaxed pt-3 mt-2 border-t w-full text-center ${
              isDark ? "border-white/12 text-[#F7F3EC]/85" : "border-[#C6A77D]/35 text-[#231C16]/85"
            }`}
          >
            <strong className="font-semibold text-[#B8952A]">Apply:</strong> {passage.applicationCue}
          </p>
        </div>
      );
    }

    if (face === "left") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-2 space-y-3 ${inkClass}`}>
          <p className="font-serif italic text-[14.5px] sm:text-[16px] leading-[1.64] text-center">
            “{passage.ellenWhiteQuote}”
          </p>
          <p className="text-[11px] font-mono font-semibold opacity-75">
            — {passage.ellenWhiteSource}
          </p>
        </div>
      );
    }

    if (face === "bottom") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-2 ${inkClass}`}>
          <p className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#1A6B72] mb-1">
            Context &amp; Exegesis
          </p>
          <h3 className="font-serif text-base sm:text-lg font-bold tracking-tight mb-3">
            {passage.reference}
          </h3>
          <div className="space-y-3.5 text-center">
            <p className="font-bible text-[12px] sm:text-[13px] leading-[1.55]">
              {passage.contextText}
            </p>
            <p className="font-bible text-[12px] sm:text-[13px] leading-[1.55] opacity-90">
              {passage.exegesisText}
            </p>
          </div>
        </div>
      );
    }

    // Top face: Completely Blank Slate for hands-free Voice Cube Recall
    return (
      <div className={`flex flex-col items-center justify-center h-full w-full text-center px-3 ${inkClass}`}>
        {isListening ? (
          <div className="flex flex-col items-center gap-4">
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                voiceStage === "verbatim" ? "bg-emerald-500/20 text-emerald-500" : "bg-[#B8952A]/20 text-[#B8952A]"
              }`}
            >
              <Mic className="w-5 h-5 animate-pulse" />
            </div>
            <p className="font-serif text-sm sm:text-base opacity-75">
              {voiceStage === "reference"
                ? "Speak the Scripture reference..."
                : "Now recite the verse verbatim..."}
            </p>
          </div>
        ) : (
          <div className="opacity-30 flex flex-col items-center gap-2">
            <Mic className="w-6 h-6" />
          </div>
        )}
      </div>
    );
  };

  // Compute rock-steady cube orientation:
  // Straight-on slightly tilted down (-12deg) for all 4 horizontal faces;
  // Clean single-axis 90deg tilt only when viewing Context (bottom) or Blank Slate (top).
  const cubeRotateX =
    verticalFace === "top" ? -90 : verticalFace === "bottom" ? 90 : 0;

  return (
    <div
      className="w-full rounded-3xl p-2 sm:p-4 transition-colors duration-500 select-none"
      style={{ backgroundColor: isDark ? "#091428" : "#EDE7DA" }}
    >
      {/* Warm Sunlit Parchment / Deep Navy Stage */}
      <div
        className="w-full min-h-[78vh] rounded-2xl px-4 py-6 sm:px-8 sm:py-8 flex flex-col items-center justify-between transition-colors duration-500 relative overflow-hidden"
        style={{
          backgroundColor: isDark ? "#0F1F3D" : "#F2EBDC",
          backgroundImage: isDark
            ? "radial-gradient(circle at 22% 14%, rgba(26, 107, 114, 0.24), transparent 52%), radial-gradient(circle at 78% 82%, rgba(184, 149, 42, 0.16), transparent 50%)"
            : "radial-gradient(circle at 18% 12%, rgba(255, 244, 214, 0.85), transparent 46%), radial-gradient(circle at 50% 48%, rgba(255, 250, 238, 0.55), transparent 58%), radial-gradient(circle at 86% 88%, rgba(212, 196, 168, 0.5), transparent 52%)",
          color: isDark ? "#F7F3EC" : "#231C16"
        }}
      >
        {/* Top Bar: 7 Centered Scriptures + Right-Side Day/Night Moon Toggle */}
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
                  setBlankInputs({});
                  setRevealBlanks(false);
                  jumpToFace("front");
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-all border ${
                  idx === passageIdx
                    ? "bg-[#0F1F3D] text-[#F7F3EC] border-[#B8952A] shadow-sm"
                    : isDark
                      ? "bg-white/5 text-[#F7F3EC]/75 border-white/10 hover:bg-white/10"
                      : "bg-[#FFFDF8]/75 text-[#231C16]/80 border-[#C6A77D]/40 hover:bg-white"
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
              isDark
                ? "border-white/15 bg-white/8 text-[#F3CF65]"
                : "border-[#C6A77D]/45 bg-white/85 text-[#231C16] shadow-xs"
            }`}
            aria-label="Toggle Day / Night reading theme"
            title={isDark ? "Switch to Parchment Day Mode" : "Switch to Deep Navy Night Mode"}
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Center Straight-On Slightly-Tilted Frosted Glass Cube Stage with 4-Way Navigation */}
        <div className="w-full max-w-4xl flex-1 flex flex-col items-center justify-center py-4 relative">
          {/* Top Directional Trigger — spaced cleanly above the cube */}
          <button
            type="button"
            onClick={() => jumpToFace(verticalFace === "top" ? RING_FACES[ringIdx] : "top")}
            className="mb-5 flex flex-col items-center gap-0.5 cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 z-10 group"
            aria-label="Rotate cube to top Blank Slate / Voice face"
          >
            <span
              className={`text-[10px] font-mono uppercase tracking-widest font-semibold transition-opacity ${
                verticalFace === "top"
                  ? "opacity-100 text-[#1A6B72]"
                  : "opacity-65 group-hover:opacity-100"
              }`}
            >
              Audio &amp; Listen
            </span>
            <SculptedChevron direction="up" size="sm" isDark={isDark} />
          </button>

          <div className="w-full flex items-center justify-center gap-4 sm:gap-16 relative">
          {/* Left Sculpted Pearlescent Chevron */}
          <button
            type="button"
            onClick={turnPrev}
            className="p-2 cursor-pointer transition-transform duration-200 hover:scale-115 active:scale-95 z-10"
            aria-label="Rotate cube left"
          >
            <SculptedChevron direction="left" size="lg" isDark={isDark} />
          </button>

          {/* 3D PERSPECTIVE VIEWPORT — Straight-On Camera Tilted Slightly Down (-12deg) */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              dragStartRef.current = null;
              setDragOffsetX(0);
            }}
            className="relative flex items-center justify-center touch-pan-y cursor-grab active:cursor-grabbing my-6"
            style={{
              width: `${faceSize}px`,
              height: `${faceSize}px`,
              perspective: "1200px"
            }}
          >
            {/* Warm Luminous Crystal Halo Behind the Cube */}
            <div
              className="pointer-events-none absolute -inset-8 rounded-full blur-2xl"
              style={{
                background: isDark
                  ? "radial-gradient(circle, rgba(243,207,101,0.20) 0%, rgba(26,107,114,0.18) 45%, transparent 72%)"
                  : "radial-gradient(circle, rgba(255,244,224,0.92) 0%, rgba(236,204,174,0.40) 48%, transparent 72%)"
              }}
            />

            {/* Soft Elliptical Shadow Anchoring the Floating Glass Cube */}
            <div
              className="pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 rounded-full blur-xl"
              style={{
                width: `${faceSize * 0.92}px`,
                height: "30px",
                background: isDark
                  ? "radial-gradient(ellipse, rgba(0,0,0,0.68) 0%, transparent 72%)"
                  : "radial-gradient(ellipse, rgba(126, 94, 58, 0.28) 0%, transparent 72%)"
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
                  className="w-full h-full rounded-xl p-6 shadow-2xl border"
                  style={{
                    background: isDark
                      ? "linear-gradient(145deg, rgba(25,48,88,0.92), rgba(15,31,61,0.88))"
                      : "linear-gradient(145deg, rgba(255,253,249,0.94), rgba(242,230,218,0.88))",
                    borderColor: isDark ? "rgba(243,207,101,0.5)" : "rgba(218,186,162,0.85)"
                  }}
                >
                  {renderFaceContent(activeFace)}
                </motion.div>
              </AnimatePresence>
            ) : (
              /* OUTER CAMERA: straight-on, tilted slightly down (-12deg) so you see the frosted top face cleanly */
              <div
                style={{
                  width: `${faceSize}px`,
                  height: `${faceSize}px`,
                  transformStyle: "preserve-3d",
                  transform: verticalFace === "none" ? "rotateX(-12deg)" : "rotateX(0deg)",
                  transition: "transform 350ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
              >
                {/* INNER 6-SIDED FLASHCARD CUBE */}
                <motion.div
                  animate={{
                    rotateX: cubeRotateX,
                    rotateY: verticalFace === "none" ? -turnIndex * 90 + dragOffsetX * 0.25 : 0
                  }}
                  transition={turntableTransition}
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
                      { id: "left" as const, transform: `rotateY(270deg) translateZ(${halfSize}px)` },
                      { id: "top" as const, transform: `rotateX(90deg) translateZ(${halfSize}px)` },
                      { id: "bottom" as const, transform: `rotateX(-90deg) translateZ(${halfSize}px)` }
                    ] as const
                  ).map((wall) => {
                    const isPrimary = wall.id === activeFace;
                    const isTopCap = wall.id === "top" && verticalFace === "none";
                    return (
                      <div
                        key={wall.id}
                        className="absolute inset-0 p-6 overflow-hidden"
                        style={{
                          transform: wall.transform,
                          backfaceVisibility: "hidden",
                          WebkitBackfaceVisibility: "hidden",
                          borderRadius: "8px",
                          background: isTopCap
                            ? isDark
                              ? "linear-gradient(180deg, rgba(46, 86, 146, 0.72) 0%, rgba(24, 50, 92, 0.62) 100%)"
                              : "linear-gradient(180deg, rgba(255, 254, 250, 0.94) 0%, rgba(242, 228, 214, 0.80) 100%)"
                            : isDark
                              ? "linear-gradient(150deg, rgba(26, 52, 96, 0.88) 0%, rgba(15, 31, 61, 0.82) 100%)"
                              : "linear-gradient(155deg, rgba(255, 252, 248, 0.88) 0%, rgba(244, 232, 224, 0.80) 58%, rgba(232, 214, 206, 0.78) 100%)",
                          backdropFilter: "blur(8px)",
                          WebkitBackdropFilter: "blur(8px)",
                          border: isDark
                            ? "1.5px solid rgba(243, 207, 101, 0.55)"
                            : isTopCap
                              ? "1.5px solid rgba(255, 255, 255, 0.95)"
                              : "1.5px solid rgba(212, 180, 166, 0.85)",
                          boxShadow: isDark
                            ? "inset 0 1.5px 0 rgba(255,255,255,0.22), inset 0 0 24px rgba(243,207,101,0.14), 0 0 20px rgba(26,107,114,0.22)"
                            : "inset 0 2px 2px rgba(255,255,255,0.95), inset 0 0 24px rgba(255,236,214,0.45), 0 0 18px rgba(226,192,158,0.36)"
                        }}
                      >
                        {/* Frosted Glass Diagonal Specular Sheen */}
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: isDark
                              ? "linear-gradient(135deg, rgba(255,255,255,0.14) 0%, transparent 42%, rgba(243,207,101,0.08) 100%)"
                              : "linear-gradient(135deg, rgba(255,255,255,0.75) 0%, transparent 44%, rgba(210,174,152,0.16) 100%)"
                          }}
                        />

                        {/* Subtle Auto-Swap Progress Bar on Active Face */}
                        {autoSwapEnabled && isPrimary && (
                          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-1 bg-black/5 overflow-hidden">
                            <div
                              className="h-full transition-all duration-1000 ease-linear"
                              style={{
                                width: `${((swapIntervalSec - secondsLeft) / swapIntervalSec) * 100}%`,
                                backgroundColor: isDark ? "#F3CF65" : "#B8952A"
                              }}
                            />
                          </div>
                        )}

                        {!isTopCap && (
                          <div className="relative z-10 h-full">
                            {renderFaceContent(wall.id)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </motion.div>
              </div>
            )}
          </div>

          {/* Right Sculpted Pearlescent Chevron */}
          <button
            type="button"
            onClick={turnNext}
            className="p-2 cursor-pointer transition-transform duration-200 hover:scale-115 active:scale-95 z-10"
            aria-label="Rotate cube right"
          >
            <SculptedChevron direction="right" size="lg" isDark={isDark} />
          </button>
          </div>

          {/* Bottom Directional Trigger — spaced cleanly between the cube and Voice Cube Recall CTA */}
          <button
            type="button"
            onClick={() => jumpToFace(verticalFace === "bottom" ? RING_FACES[ringIdx] : "bottom")}
            className="mt-7 flex flex-col items-center gap-0.5 cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 z-10 group"
            aria-label="Rotate cube to bottom Context & Exegesis face"
          >
            <SculptedChevron direction="down" size="sm" isDark={isDark} />
            <span
              className={`text-[10px] font-mono uppercase tracking-widest font-semibold transition-opacity ${
                verticalFace === "bottom"
                  ? "opacity-100 text-[#B8952A]"
                  : "opacity-65 group-hover:opacity-100"
              }`}
            >
              Context &amp; Exegesis
            </span>
          </button>
        </div>

        {/* Live Voice Alignment Readout (only shown when reciting) */}
        {(isListening || transcript || voiceError) && (
          <div
            className={`w-full max-w-xl mb-4 px-4 py-3 rounded-2xl border text-xs space-y-1.5 backdrop-blur-md z-10 ${
              isDark
                ? "bg-white/8 border-[#B8952A]/40 text-[#F7F3EC]"
                : "bg-white/85 border-[#C6A77D]/45 text-[#231C16] shadow-sm"
            }`}
          >
            {voiceError ? (
              <p className="text-rose-500 font-medium">{voiceError}</p>
            ) : (
              <>
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold flex items-center gap-1.5 text-[#B8952A]">
                    {isListening ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                        {voiceStage === "reference"
                          ? "Step 1: Speak Reference..."
                          : "Step 2: Recite Verse Verbatim..."}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Voice Cube Alignment
                      </>
                    )}
                  </span>
                  {voiceStage !== "reference" && (
                    <span className="font-bold">
                      {alignment.score}% Match ({alignment.matchedKeywords}/{alignment.totalKeywords} anchors)
                    </span>
                  )}
                </div>
                <p className="font-bible text-sm leading-relaxed">
                  {transcript ||
                    (voiceStage === "reference"
                      ? `Say "${passage.reference}" to flip the cube...`
                      : "Recite the verse verbatim...")}
                </p>
              </>
            )}
          </div>
        )}

        {/* Bottom Primary CTA + Auto-Swap Memorization Timer */}
        <div className="w-full max-w-2xl flex flex-col items-center gap-4 pt-2 z-10">
          {/* Primary Satin-Champagne CTA flanked by Sculpted Chevrons */}
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={turnPrev}
              className="p-1.5 cursor-pointer transition-transform hover:scale-115 active:scale-95"
              aria-label="Previous face"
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
                color: isListening ? "#FFFFFF" : isDark ? "#F3CF65" : "#2B2118",
                border: isListening
                  ? "1.5px solid #EF4444"
                  : isDark
                    ? "1.5px solid #B8952A"
                    : "1.5px solid rgba(255, 250, 238, 0.92)",
                boxShadow: isListening
                  ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 0 0 4px rgba(239,68,68,0.24), 0 14px 32px rgba(15,31,61,0.38)"
                  : isDark
                    ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 14px 30px rgba(0,0,0,0.45), 0 0 20px rgba(184,149,42,0.25)"
                    : "inset 0 2px 3px rgba(255,255,255,0.92), inset 0 -2px 4px rgba(168,136,88,0.28), 0 12px 26px rgba(118,88,46,0.26)"
              }}
            >
              {isListening ? (
                <MicOff className="w-4.5 h-4.5 text-rose-400" />
              ) : (
                <Mic className="w-4.5 h-4.5" style={{ color: isDark ? "#F3CF65" : "#3B2B1C" }} />
              )}
              <span>{isListening ? "Stop Voice Cube Recall" : "Voice Cube Recall"}</span>
            </button>

            <button
              type="button"
              onClick={turnNext}
              className="p-1.5 cursor-pointer transition-transform hover:scale-115 active:scale-95"
              aria-label="Next face"
            >
              <SculptedChevron direction="right" size="sm" isDark={isDark} />
            </button>
          </div>

          {/* Auto-Swap Memorization Timer Controls + 6-Sided Flashcard Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px] font-mono">
            {/* Auto-Swap Toggle */}
            <button
              type="button"
              onClick={() => {
                setAutoSwapEnabled((prev) => {
                  const next = !prev;
                  if (next) {
                    setVerticalFace("none");
                    setSecondsLeft(swapIntervalSec);
                  }
                  return next;
                });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full cursor-pointer transition-all border font-semibold ${
                autoSwapEnabled
                  ? "bg-[#1A6B72] text-white border-[#1A6B72] shadow-xs"
                  : isDark
                    ? "border-white/15 bg-white/5 text-[#F7F3EC]/80 hover:bg-white/10"
                    : "border-[#C6A77D]/55 bg-white/70 text-[#231C16]/85 hover:bg-white"
              }`}
              title="Automatically swap between Reference and Scripture text"
            >
              {autoSwapEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <Timer className="w-3 h-3" />
              <span>
                {autoSwapEnabled ? `Auto-Swap (${secondsLeft}s)` : "Auto-Swap Timer"}
              </span>
            </button>

            {/* Interval Selector (5s / 8s / 12s) */}
            <div
              className={`inline-flex items-center rounded-full border p-0.5 ${
                isDark ? "border-white/12 bg-white/5" : "border-[#C6A77D]/45 bg-white/60"
              }`}
            >
              {([5, 8, 12] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setSwapIntervalSec(sec);
                    setSecondsLeft(sec);
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10px] cursor-pointer transition-all ${
                    swapIntervalSec === sec
                      ? "bg-[#B8952A] text-white font-bold"
                      : isDark
                        ? "text-white/60 hover:text-white"
                        : "text-[#231C16]/70 hover:text-[#231C16]"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>

            <span className="opacity-30 hidden sm:inline">|</span>

            {/* 6-Sided Flashcard Switcher */}
            {ALL_FACE_PILLS.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => jumpToFace(pill.id)}
                className={`px-2.5 py-1 rounded-full cursor-pointer transition-all border text-[10px] ${
                  activeFace === pill.id
                    ? "font-bold text-white shadow-xs"
                    : isDark
                      ? "border-white/12 text-white/60 hover:text-white"
                      : "border-[#C6A77D]/45 text-[#231C16]/70 hover:text-[#231C16] bg-white/55"
                }`}
                style={
                  activeFace === pill.id
                    ? { backgroundColor: pill.accent, borderColor: pill.accent }
                    : undefined
                }
              >
                {pill.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                setAutoSwapEnabled(false);
                setVoiceStage("idle");
                jumpToFace("front");
                setTranscript("");
              }}
              className="p-1.5 rounded-full opacity-65 hover:opacity-100 cursor-pointer"
              title="Reset cube to Reference face"
              aria-label="Reset cube to Reference face"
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
