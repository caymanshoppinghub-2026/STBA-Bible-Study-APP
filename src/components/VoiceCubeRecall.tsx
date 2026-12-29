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
  Play,
  Square
} from "lucide-react";
import { useCardSoundEffects } from "../hooks/useCardSoundEffects";
import {
  playGeminiSpeech,
  prefetchGeminiSpeech,
  stopActiveGeminiSpeech,
  unlockGeminiSpeechAudio
} from "../utils/geminiSpeechPlayer";
import { stitchDictatedFragments, recombineFragmentedTranscript } from "../utils/dictationBuffer";
import confetti from "canvas-confetti";
import { apiFetch } from "../lib/apiFetch";
import { playHooraySound, playApplauseCheerSound, playCorrectAnswerSound } from "../utils/audioFeedback";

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
    applicationCue:
      "Surrender today's anxieties to the Good Shepherd and walk peacefully in His paths of righteousness.",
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
    applicationCue:
      "Prepare intentionally on Friday so sunset ushers in unhurried worship, rest, and delight in our Creator.",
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
    applicationCue:
      "Hold fast to loving obedience to God's law and complete reliance on Christ's indwelling faith.",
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
    applicationCue:
      "Let Scripture interpret Scripture with prayerful discipline rather than imposing personal bias onto the text.",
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
    applicationCue:
      "Anchor your peace in Christ's personal, literal return rather than the shifting uncertainties of this world.",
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
    applicationCue:
      "Come boldly to the throne of grace today knowing Jesus ministers for you in the true heavenly sanctuary.",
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
    applicationCue:
      "Test every teaching, impression, and spiritual claim strictly against the written Word of God.",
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

const KJV_SPEECH_ALIASES: Record<string, string[]> = {
  maketh: ["maketh", "makes", "make", "make it", "make if", "make of", "making"],
  leadeth: ["leadeth", "leads", "lead", "lead it", "lead if", "lead of", "leaded", "leading"],
  restoreth: ["restoreth", "restores", "restore", "restore it", "restore if", "restore of", "restored"],
  needeth: ["needeth", "needs", "need", "need it", "need if", "needed"],
  speaketh: ["speaketh", "speaks", "speak", "speak it", "speak if", "speaking"],
  shew: ["shew", "show"],
  shalt: ["shalt", "shall", "shout", "shot"],
  thou: ["thou", "though", "you"],
  thy: ["thy", "the", "your", "die"],
  thyself: ["thyself", "yourself", "thy self"],
  ye: ["ye", "you", "yeah"],
  unto: ["unto", "into", "onto", "to"],
  sabbath: ["sabbath", "sabbath", "sabath"],
  labour: ["labour", "labor"],
  righteousness: ["righteousness", "righteous", "rightness"]
};

function matchesKjvWord(targetRaw: string, spokenSet: Set<string>, normalizedTranscript: string): boolean {
  const target = targetRaw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!target) return false;
  if (spokenSet.has(target)) return true;

  const aliases = KJV_SPEECH_ALIASES[target];
  if (aliases) {
    for (const alias of aliases) {
      if (alias.includes(" ")) {
        if (normalizedTranscript.includes(alias)) return true;
      } else if (spokenSet.has(alias)) {
        return true;
      }
    }
  }

  // Generic KJV -eth rule (e.g. maketh, leadeth, restoreth, speaketh, walketh, keepeth)
  if (target.endsWith("eth") && target.length > 4) {
    const stem = target.slice(0, -3);
    const stemE = stem.endsWith("e") ? stem : stem + "e";
    const candidates = [
      stem,
      stemE,
      stem + "s",
      stemE + "s",
      stem + "es",
      stem + "ed",
      stemE + "d",
      stem + " it",
      stemE + " it",
      stem + " if",
      stemE + " if",
      stem + " of",
      stemE + " of",
      stem + "eth",
      stemE + "th"
    ];
    for (const c of candidates) {
      if (c.includes(" ")) {
        if (normalizedTranscript.includes(c)) return true;
      } else if (spokenSet.has(c)) {
        return true;
      }
    }
  }

  // Handle possessive apostrophes like "name's" / "father's"
  if (targetRaw.includes("'")) {
    const base = targetRaw.toLowerCase().split("'")[0].replace(/[^a-z0-9]/g, "");
    if (base && (spokenSet.has(base) || spokenSet.has(base + "s"))) return true;
  }

  return false;
}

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
  const dim = size === "lg" ? 44 : 26;
  return (
    <svg
      width={dim}
      height={dim}
      className={size === "lg" ? "w-9 h-9 sm:w-12 sm:h-12" : "w-6 h-6 sm:w-7 sm:h-7"}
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
          <stop offset="0%" stopColor={isDark ? "#FFF2CC" : "#FFFDFB"} />
          <stop offset="42%" stopColor={isDark ? "#DEC068" : "#F0DDD0"} />
          <stop offset="78%" stopColor={isDark ? "#B0892E" : "#D6B7A4"} />
          <stop offset="100%" stopColor={isDark ? "#7C5E18" : "#BA9580"} />
        </linearGradient>
      </defs>
      <path
        d="M28 7.5 C29.8 7.5 31 9.6 29.7 11.2 L19.1 22 L29.7 32.8 C31 34.4 29.8 36.5 28 36.5 C26.9 36.5 26 36 25.2 35.2 L13.1 24 C11.9 22.9 11.9 21.1 13.1 20 L25.2 8.8 C26 8 26.9 7.5 28 7.5 Z"
        fill={`url(#vcChev-${direction}-${size}-${isDark ? "d" : "l"})`}
        stroke={isDark ? "rgba(255,246,220,0.65)" : "rgba(255,255,255,0.95)"}
        strokeWidth="1.4"
      />
      <path
        d="M27.2 10.2 L15.8 21.2 C15.2 21.7 15.2 22.3 15.8 22.8"
        stroke={isDark ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.92)"}
        strokeWidth="1.3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
};

export const VoiceCubeRecall: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();

  const [passageIdx, setPassageIdx] = useState(0);
  const passage = CUBE_PASSAGES[passageIdx];
  const [stageTheme, setStageTheme] = useState<"light" | "dark">("dark");

  // Horizontal turntable (0=Reference, 1=Scripture, 2=Fill in the Blank, 3=Ellen White)
  // Top = Application, Bottom = Context & Exegesis
  const [turnIndex, setTurnIndex] = useState(0);
  const [verticalFace, setVerticalFace] = useState<"none" | "top" | "bottom">("none");

  const ringIdx = ((turnIndex % 4) + 4) % 4;
  const activeFace: CubeFaceId =
    verticalFace === "top"
      ? "top"
      : verticalFace === "bottom"
        ? "bottom"
        : RING_FACES[ringIdx];

  // Interactive Fill-in-the-Blank inputs (pure memory test — no Peek/Hide)
  const [blankInputs, setBlankInputs] = useState<Record<number, string>>({});

  // Sequential Memorization Timer (Right side Start button):
  // Default = Front (Reference) -> Click Start -> turns Right to Verbatim Text for 5s -> flips to Fill in the Blank
  const [drillTimerPhase, setDrillTimerPhase] = useState<"idle" | "reading" | "fillBlank">("idle");
  const [drillSecondsLeft, setDrillSecondsLeft] = useState<number>(5);

  // Two-stage Voice Cube Recall + Word-by-Word Speak Verse Evaluation
  const [voiceStage, setVoiceStage] = useState<"idle" | "reference" | "verbatim">("idle");
  const [matchedWordIndices, setMatchedWordIndices] = useState<Set<number>>(() => new Set());
  const [gradedResult, setGradedResult] = useState<"none" | "perfect" | "needsRetry">("none");
  const [retryWordIdx, setRetryWordIdx] = useState<number | null>(null);
  const retryWordIdxRef = useRef<number | null>(null);
  useEffect(() => {
    retryWordIdxRef.current = retryWordIdx;
  }, [retryWordIdx]);
  const celebratedRef = useRef(false);
  const voiceStageRef = useRef<"idle" | "reference" | "verbatim">("idle");
  useEffect(() => {
    voiceStageRef.current = voiceStage;
  }, [voiceStage]);

  // Responsive prism size
  const [faceSize, setFaceSize] = useState<number>(() =>
    typeof window !== "undefined" && window.innerWidth < 520 ? 248 : 364
  );
  useEffect(() => {
    const onResize = () => setFaceSize(window.innerWidth < 520 ? 248 : 364);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Pre-warm/cache active passage audio immediately so clicking the speaker button plays instantaneously
  useEffect(() => {
    prefetchGeminiSpeech(`${passage.reference}. ${passage.kjvText}`, {
      voice: "Jenny",
      verbatimReadAloud: true
    });
  }, [passage]);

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
  const [isTranscribingFallback, setIsTranscribingFallback] = useState(false);
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const verseWords = useMemo(() => passage.kjvText.trim().split(/\s+/), [passage.kjvText]);

  const alignment = useMemo(
    () => computeVoiceAlignment(transcript, passage.kjvText, passage.keywords),
    [transcript, passage]
  );

  const triggerPerfectCelebration = useCallback(() => {
    if (celebratedRef.current) return;
    celebratedRef.current = true;
    setGradedResult("perfect");
    setRetryWordIdx(null);
    playHooraySound();
    playApplauseCheerSound();
    try {
      confetti({
        particleCount: 85,
        spread: 75,
        origin: { y: 0.6 },
        colors: ["#B8952A", "#F3CF65", "#1A6B72", "#10B981", "#FFFFFF"]
      });
    } catch {}
  }, []);

  // Reset word tracking when switching passages
  useEffect(() => {
    setMatchedWordIndices(new Set());
    setGradedResult("none");
    setRetryWordIdx(null);
    celebratedRef.current = false;
  }, [passage.id]);

  // Live fill-in of spoken words + targeted retry word check + completion trigger on reaching the last word
  useEffect(() => {
    if (!transcript.trim()) return;
    const cleanWord = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
    const spokenTokens = transcript
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (spokenTokens.length === 0) return;
    const spokenSet = new Set(spokenTokens);

    const normalizedTranscript = ` ${spokenTokens.join(" ")} `;

    // If user clicked a specific red-strikethrough word to re-say it
    if (retryWordIdxRef.current !== null) {
      const targetIdx = retryWordIdxRef.current;
      if (matchesKjvWord(verseWords[targetIdx] || "", spokenSet, normalizedTranscript)) {
        playCorrectAnswerSound();
        setMatchedWordIndices((prev) => {
          const next = new Set(prev);
          next.add(targetIdx);
          // Check if all interior words are now filled!
          let allDone = true;
          for (let i = 1; i < verseWords.length - 1; i++) {
            if (!next.has(i)) {
              allDone = false;
              break;
            }
          }
          if (allDone) {
            setTimeout(() => triggerPerfectCelebration(), 120);
          }
          return next;
        });
        setRetryWordIdx(null);
      }
      return;
    }

    // Normal verbatim recitation: fill every matched interior word live
    setMatchedWordIndices((prev) => {
      const next = new Set(prev);
      for (let i = 1; i < verseWords.length - 1; i++) {
        if (matchesKjvWord(verseWords[i], spokenSet, normalizedTranscript)) {
          next.add(i);
        }
      }

      const lastWordClean = cleanWord(verseWords[verseWords.length - 1] || "");
      const reachedLastWord = lastWordClean && spokenSet.has(lastWordClean) && spokenTokens.length >= Math.max(3, Math.floor(verseWords.length * 0.35));
      let missedCount = 0;
      for (let i = 1; i < verseWords.length - 1; i++) {
        if (!next.has(i)) missedCount++;
      }

      if (missedCount === 0) {
        setTimeout(() => triggerPerfectCelebration(), 120);
      } else if (reachedLastWord) {
        setGradedResult("needsRetry");
      }
      return next;
    });
  }, [transcript, verseWords, triggerPerfectCelebration]);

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
  }, [playCubeTurn]);

  const turnPrev = useCallback(() => {
    playCubeTurn("y", -1);
    setVerticalFace("none");
    setTurnIndex((prev) => prev - 1);
  }, [playCubeTurn]);

  const jumpToFace = useCallback(
    (target: CubeFaceId) => {
      if (target === "top") {
        playCubeTurn("x", 1);
        setVerticalFace("top");
        return;
      }
      if (target === "bottom") {
        playCubeTurn("x", -1);
        setVerticalFace("bottom");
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
    },
    [playCubeTurn]
  );

  // Start / Stop Sequential Memorization Drill Timer:
  // Front (Reference) -> turns Right to Verbatim Text for 5 seconds -> flips automatically to Fill in the Blank
  const readingDurationSec = useMemo(
    () => Math.max(6, Math.min(10, Math.ceil(verseWords.length / 4))),
    [verseWords.length]
  );

  const handleToggleDrillTimer = useCallback(() => {
    if (drillTimerPhase !== "idle") {
      setDrillTimerPhase("idle");
      setDrillSecondsLeft(readingDurationSec);
      return;
    }
    setBlankInputs({});
    setMatchedWordIndices(new Set());
    setGradedResult("none");
    setRetryWordIdx(null);
    celebratedRef.current = false;
    setDrillSecondsLeft(readingDurationSec);
    setDrillTimerPhase("reading");
    jumpToFace("right");
  }, [drillTimerPhase, jumpToFace, readingDurationSec]);

  useEffect(() => {
    if (drillTimerPhase !== "reading") return;
    const interval = window.setInterval(() => {
      setDrillSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          setDrillTimerPhase("fillBlank");
          jumpToFace("back");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [drillTimerPhase, jumpToFace]);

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
    if ((e.target as HTMLElement)?.closest?.("button, input, textarea, select")) return;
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

  // Instantaneous crystal-clear playback using pre-warmed JennyNeural TTS buffer (with instant SpeechSynthesis fallback)
  const handleToggleTts = useCallback(() => {
    unlockGeminiSpeechAudio();
    if (isSpeakingTts) {
      stopActiveGeminiSpeech();
      try {
        window.speechSynthesis?.cancel();
      } catch {}
      setIsSpeakingTts(false);
      return;
    }
    const textToRead =
      activeFace === "bottom"
        ? `${passage.reference}. ${passage.contextText} ${passage.exegesisText}`
        : activeFace === "left"
          ? `${passage.ellenWhiteQuote} ${passage.ellenWhiteSource}`
          : activeFace === "top"
            ? `${passage.reference}. ${passage.applicationCue}`
            : `${passage.reference}. ${passage.kjvText}`;

    setIsSpeakingTts(true);
    let started = false;
    const speakBrowserFallback = () => {
      if (started) return;
      started = true;
      stopActiveGeminiSpeech();
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(textToRead);
          utter.rate = 0.96;
          utter.onend = () => setIsSpeakingTts(false);
          utter.onerror = () => setIsSpeakingTts(false);
          window.speechSynthesis.speak(utter);
          return;
        }
      } catch {}
      setIsSpeakingTts(false);
    };

    const watchdog = window.setTimeout(speakBrowserFallback, 2500);
    playGeminiSpeech(textToRead, {
      voice: "Jenny",
      verbatimReadAloud: true,
      rate: 0.96,
      onStart: () => {
        started = true;
        window.clearTimeout(watchdog);
      },
      onEnd: () => {
        window.clearTimeout(watchdog);
        setIsSpeakingTts(false);
      },
      onError: () => {
        window.clearTimeout(watchdog);
        speakBrowserFallback();
      }
    });
  }, [activeFace, isSpeakingTts, passage]);

  const startServerAudioRecorder = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceError("Microphone access is not available in this browser.");
        setIsListening(false);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "audio/mp4";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        try {
          mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          const blob = new Blob(recordedChunksRef.current, { type: mimeType || "audio/webm" });
          if (blob.size < 400) return;
          setIsTranscribingFallback(true);
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ""));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const res = await apiFetch("/api/recall/transcribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ audioBase64: base64, mimeType: mimeType || "audio/webm" })
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.transcript) {
              setTranscript(String(data.transcript).trim());
              setVoiceStage("verbatim");
            }
          }
        } catch {
          setVoiceError("Could not transcribe recording. Please try again.");
        } finally {
          setIsTranscribingFallback(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setVoiceError(null);
      setIsListening(true);
      setVoiceStage("verbatim");
    } catch {
      setVoiceError("Please allow microphone permissions to use Voice Cube Recall.");
      setIsListening(false);
    }
  }, []);

  const handleToggleVoiceRecall = useCallback(() => {
    setVoiceError(null);
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      recognitionRef.current = null;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      setIsListening(false);
      playVoiceStop();
      if (transcript.trim() && gradedResult === "none") {
        let missed = 0;
        for (let i = 1; i < verseWords.length - 1; i++) {
          if (!matchedWordIndices.has(i)) missed++;
        }
        if (missed === 0) triggerPerfectCelebration();
        else setGradedResult("needsRetry");
      }
      return;
    }

    stopActiveGeminiSpeech();
    setIsSpeakingTts(false);
    setDrillTimerPhase("idle");
    setTranscript("");
    jumpToFace("back");

    const SpeechRecognitionClass =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      playVoiceStart();
      startServerAudioRecorder();
      return;
    }

    try {
      setVoiceStage("verbatim");
      const rec = new SpeechRecognitionClass();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let accumulated = "";
      let verbatimAccumulated = "";
      let fellBackToRecorder = false;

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
          if (matchesSpokenReference(spokenRef, passage)) {
            voiceStageRef.current = "verbatim";
            setVoiceStage("verbatim");
            setVerticalFace("none");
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
        const errCode = evt?.error || "";
        // Automatically fall back to server-side transcription if browser Web Speech API hits network/service error
        if (errCode === "network" || errCode === "service-not-allowed") {
          fellBackToRecorder = true;
          try {
            rec.abort();
          } catch {}
          recognitionRef.current = null;
          setVoiceError(null);
          startServerAudioRecorder();
          return;
        }
        if (errCode !== "no-speech" && errCode !== "aborted") {
          setVoiceError(`Microphone notice: ${errCode || "could not listen"}.`);
        }
        setIsListening(false);
      };

      rec.onend = () => {
        if (!fellBackToRecorder) {
          setIsListening(false);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      playVoiceStart();
    } catch {
      playVoiceStart();
      startServerAudioRecorder();
    }
  }, [gradedResult, isListening, jumpToFace, matchedWordIndices, passage, playCubeTurn, playVoiceStart, playVoiceStop, startServerAudioRecorder, transcript, triggerHaptic, triggerPerfectCelebration, verseWords]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      try { mediaRecorderRef.current?.stop(); } catch {}
      try { mediaStreamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
      stopActiveGeminiSpeech();
    };
  }, []);

  const isDark = stageTheme === "dark";
  const halfSize = faceSize / 2;

  // Apply natural horizontal wood grain cleanly behind Active Recall header & Back button in Day Mode
  useEffect(() => {
    if (typeof document === "undefined") return;
    const mainEl = document.querySelector("main") as HTMLElement | null;
    if (!isDark) {
      document.body.style.backgroundColor = "#9A6E43";
      document.body.style.backgroundImage =
        "radial-gradient(circle at 22% 14%, rgba(248, 218, 172, 0.45) 0%, transparent 55%), repeating-linear-gradient(180deg, rgba(72, 42, 18, 0.06) 0px, rgba(72, 42, 18, 0.06) 3px, transparent 3px, transparent 18px, rgba(255, 228, 188, 0.05) 18px, rgba(255, 228, 188, 0.05) 22px, transparent 22px, transparent 48px), linear-gradient(180deg, #BA8E5E 0%, #9E7246 45%, #845B35 80%, #6F4B2A 100%)";
      if (mainEl) mainEl.style.backgroundColor = "transparent";
    } else {
      document.body.style.backgroundColor = "";
      document.body.style.backgroundImage = "";
      if (mainEl) mainEl.style.backgroundColor = "";
    }
    return () => {
      document.body.style.backgroundColor = "";
      document.body.style.backgroundImage = "";
      if (mainEl) mainEl.style.backgroundColor = "";
    };
  }, [isDark]);



  // Clean, dedicated 6-sided flashcard content
  const renderFaceContent = (face: CubeFaceId) => {
    const inkClass = isDark ? "text-[#F7F3EC]" : "text-[#231C16]";

    // Front: Bold, centered Scripture reference only
    if (face === "front") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-2 ${inkClass}`}>
          <h2 className="font-serif text-[19px] sm:text-[42px] font-bold tracking-tight leading-tight whitespace-nowrap">
            {passage.reference}
          </h2>
        </div>
      );
    }

    // Right: Clean centered Verbatim Scripture text (2D Listen button sits outside preserve-3d for 100% reliable taps)
    if (face === "right") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-1 ${inkClass}`}>
          <p className="font-bible text-[11.5px] sm:text-[22px] leading-[1.5] sm:leading-[1.54] text-center my-auto sm:px-2">
            {passage.kjvText}
          </p>
        </div>
      );
    }

    // Back: Speak Verse — shows first & last word anchors, fills words live as spoken, celebrates with confetti/audio, or highlights missed words in clickable red strikethrough
    if (face === "back") {
      return (
        <div className={`flex flex-col items-center justify-between h-full w-full text-center px-1 py-0.5 ${inkClass}`}>
          <div className="flex items-center justify-center gap-2">
            <p className="text-[9.5px] sm:text-[10.5px] font-mono uppercase tracking-widest font-bold text-[#B8952A]">
              Speak Verse
            </p>
            {gradedResult === "perfect" && (
              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-400/40">
                Great Job!
              </span>
            )}
          </div>

          <div className="my-auto flex flex-wrap items-center justify-center gap-x-1 gap-y-1 font-bible text-[10.5px] sm:text-[17.5px] leading-[1.45] sm:leading-[1.62] max-h-[68%] overflow-y-auto px-0.5">
            {verseWords.map((word, idx) => {
              const isEdgeAnchor = idx === 0 || idx === verseWords.length - 1;
              const isMatched = isEdgeAnchor || matchedWordIndices.has(idx);
              const isMissed = !isMatched && gradedResult === "needsRetry";
              const isRetrying = retryWordIdx === idx;

              if (isEdgeAnchor) {
                return (
                  <span key={idx} className="font-bold">
                    {word}
                  </span>
                );
              }
              if (isMatched) {
                return (
                  <span
                    key={idx}
                    className="font-semibold text-emerald-500 dark:text-emerald-400 transition-colors"
                  >
                    {word}
                  </span>
                );
              }
              if (isMissed) {
                return (
                  <button
                    key={idx}
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setRetryWordIdx(idx);
                      setTranscript("");
                      if (!isListening) handleToggleVoiceRecall();
                    }}
                    className={`relative z-30 pointer-events-auto px-1 rounded font-semibold cursor-pointer transition-all ${
                      isRetrying
                        ? "bg-amber-500/25 text-amber-300 ring-1 ring-amber-400 animate-pulse"
                        : "text-rose-500 line-through decoration-2 hover:bg-rose-500/15"
                    }`}
                    title={`Click and re-say "${word}"`}
                  >
                    {word}
                  </button>
                );
              }
              return (
                <span
                  key={idx}
                  className={`inline-block w-5 sm:w-7 border-b ${
                    isDark ? "border-[#F3CF65]/45" : "border-[#B8952A]/55"
                  }`}
                  aria-hidden="true"
                >
                  &nbsp;
                </span>
              );
            })}
          </div>

          {(retryWordIdx !== null || isTranscribingFallback || gradedResult === "needsRetry") && (
            <p className="text-[10px] font-mono opacity-80 pt-1">
              {retryWordIdx !== null
                ? `Re-say "${verseWords[retryWordIdx]}"`
                : isTranscribingFallback
                  ? "Checking..."
                  : "Tap any red word to retry"}
            </p>
          )}
        </div>
      );
    }

    // Left: Ellen White centered header, larger refined quote, bold distinct-color citation with NO hyphen
    if (face === "left") {
      return (
        <div className={`flex flex-col items-center justify-between h-full w-full text-center px-2 py-1 ${inkClass}`}>
          <p className="text-[10.5px] font-mono uppercase tracking-widest font-bold text-[#B8952A]">
            Ellen White
          </p>
          <p
            className={`font-serif italic text-[12.5px] sm:text-[21px] leading-[1.5] sm:leading-[1.58] text-center my-auto ${
              isDark ? "text-[#FFF9EC]" : "text-[#1A355E]"
            }`}
          >
            “{passage.ellenWhiteQuote}”
          </p>
          <p
            className={`text-[10.5px] sm:text-[14px] font-serif font-bold tracking-wide ${
              isDark ? "text-[#F3CF65]" : "text-[#1A6B72]"
            }`}
          >
            {passage.ellenWhiteSource}
          </p>
        </div>
      );
    }

    // Bottom: Context & Exegesis (approved layout)
    if (face === "bottom") {
      return (
        <div className={`flex flex-col items-center justify-center h-full w-full text-center px-2 ${inkClass}`}>
          <p className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#1A6B72] mb-1">
            Context &amp; Exegesis
          </p>
          <h3 className="font-serif text-sm sm:text-xl font-bold tracking-tight mb-2 sm:mb-2">
            {passage.reference}
          </h3>
          <div className="space-y-2 sm:space-y-3.5 text-center">
            <p className="font-bible text-[10.5px] sm:text-[18px] leading-[1.45] sm:leading-[1.5] sm:px-1">
              {passage.contextText}
            </p>
            <p className="font-bible text-[10.5px] sm:text-[18px] leading-[1.45] sm:leading-[1.5] opacity-90 sm:px-1">
              {passage.exegesisText}
            </p>
          </div>
        </div>
      );
    }

    // Top: Application face (high-contrast, dedicated daily application)
    return (
      <div className={`flex flex-col items-center justify-between h-full w-full text-center px-3 py-1 ${inkClass}`}>
        <p className="text-[10.5px] font-mono uppercase tracking-widest font-bold text-[#1A6B72]">
          Application
        </p>
        <p
          className={`font-serif text-[12.5px] sm:text-[21px] leading-[1.52] sm:leading-[1.58] font-medium text-center my-auto ${
            isDark ? "text-[#FFFFFF]" : "text-[#0F1F3D]"
          }`}
        >
          {passage.applicationCue}
        </p>
        <p className="text-[11px] font-mono font-semibold text-[#B8952A]">
          {passage.reference}
        </p>
      </div>
    );
  };

  // Straight-on slightly tilted down (-12deg) for all 4 horizontal faces;
  // Clean single-axis 90deg tilt when viewing Application (top) or Context & Exegesis (bottom).
  const cubeRotateX =
    verticalFace === "top" ? -90 : verticalFace === "bottom" ? 90 : 0;

  return (
    <>
      {/* True Full-Viewport Natural Horizontal Wood Grain Backdrop in Day Mode (behind Active Recall Back button & header, zero vertical lines) */}
      {!isDark && (
        <div
          className="pointer-events-none fixed inset-0 -z-10 transition-opacity duration-500"
          style={{
            backgroundColor: "#9A6E43",
            backgroundImage:
              "radial-gradient(circle at 22% 14%, rgba(248, 218, 172, 0.45) 0%, transparent 55%), repeating-linear-gradient(180deg, rgba(72, 42, 18, 0.06) 0px, rgba(72, 42, 18, 0.06) 3px, transparent 3px, transparent 18px, rgba(255, 228, 188, 0.05) 18px, rgba(255, 228, 188, 0.05) 22px, transparent 22px, transparent 48px), linear-gradient(180deg, #BA8E5E 0%, #9E7246 45%, #845B35 80%, #6F4B2A 100%)"
          }}
        >
          {/* Natural Horizontal Organic Wood Grain Texture */}
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.34] mix-blend-multiply"
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 600 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='wg'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.006 0.14' numOctaves='5' seed='11' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23wg)' opacity='0.9'/%3E%3C/svg%3E\")",
              backgroundRepeat: "repeat",
              backgroundSize: "600px 180px"
            }}
          />
        </div>
      )}

      <div
        className="w-full min-h-[calc(100dvh-148px)] sm:min-h-[82vh] px-2 pt-1 pb-3 sm:px-8 sm:py-6 flex flex-col items-center justify-start sm:justify-between transition-colors duration-500 relative z-10 bg-transparent select-none overflow-x-clip"
        style={{
          color: isDark ? "#F7F3EC" : "#261E18"
        }}
      >
        {/* Top Bar: Minimalist Right-Side Day/Night Moon Toggle */}
        <div className="w-full max-w-5xl flex items-center justify-end z-10">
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
        <div className="w-full max-w-4xl sm:flex-1 flex flex-col items-center justify-center py-0 mt-1 sm:-mt-10 relative">
          {/* Top Directional Trigger: Application */}
          <button
            type="button"
            onClick={() => jumpToFace(verticalFace === "top" ? RING_FACES[ringIdx] : "top")}
            className="mb-6 sm:mb-12 flex flex-col items-center gap-1 cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 z-10 group"
            aria-label="Rotate cube to top Application face"
          >
            <span
              className={`text-[10.5px] font-mono uppercase tracking-widest font-semibold transition-opacity ${
                verticalFace === "top"
                  ? "opacity-100 text-[#F3CF65]"
                  : isDark ? "opacity-75 group-hover:opacity-100" : "text-[#FFF6E5] opacity-90 group-hover:opacity-100 drop-shadow-xs"
              }`}
            >
              Application
            </span>
            <SculptedChevron direction="up" size="sm" isDark={isDark} />
          </button>

          <div className="w-full flex items-center justify-center gap-1.5 sm:gap-14 relative">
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
              className="relative flex items-center justify-center touch-pan-y cursor-grab active:cursor-grabbing"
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
                /* OUTER CAMERA: straight-on, tilted slightly down (-14deg) so you see the luminous translucent crystal top rim */
                <div
                  style={{
                    width: `${faceSize}px`,
                    height: `${faceSize}px`,
                    transformStyle: "preserve-3d",
                    transform: verticalFace === "none" ? "rotateX(-14deg)" : "rotateX(0deg)",
                    transition: "transform 350ms cubic-bezier(0.22, 1, 0.36, 1)"
                  }}
                >
                  {/* INNER 6-SIDED TRANSLUCENT CRYSTAL GLASS CUBE */}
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
                          className="absolute inset-0 p-4 sm:p-6 overflow-hidden"
                          style={{
                            transform: wall.transform,
                            pointerEvents: isPrimary ? "auto" : "none",
                            backfaceVisibility: isTopCap ? "visible" : "hidden",
                            WebkitBackfaceVisibility: isTopCap ? "visible" : "hidden",
                            borderRadius: "6px",
                            background: isTopCap
                              ? isDark
                                ? "linear-gradient(180deg, rgba(168, 206, 255, 0.24) 0%, rgba(44, 78, 134, 0.20) 100%)"
                                : "linear-gradient(180deg, rgba(255, 255, 255, 0.56) 0%, rgba(244, 240, 234, 0.32) 100%)"
                              : isDark
                                ? "linear-gradient(148deg, rgba(72, 110, 168, 0.44) 0%, rgba(26, 52, 96, 0.52) 52%, rgba(16, 34, 68, 0.58) 100%)"
                                : "linear-gradient(148deg, rgba(255, 255, 255, 0.66) 0%, rgba(244, 242, 240, 0.48) 50%, rgba(252, 244, 234, 0.58) 100%)",
                            backdropFilter: isTopCap ? "blur(8px) saturate(130%)" : "blur(18px) saturate(140%)",
                            WebkitBackdropFilter: isTopCap ? "blur(8px) saturate(130%)" : "blur(18px) saturate(140%)",
                            border: isDark
                              ? "1px solid rgba(255, 244, 214, 0.60)"
                              : "1px solid rgba(255, 255, 255, 0.84)",
                            boxShadow: isDark
                              ? "inset 0 0 0 0.5px rgba(255,255,255,0.35), inset 0 12px 24px rgba(255,255,255,0.16), inset 0 -14px 26px rgba(243,207,101,0.18), 0 0 28px rgba(180,220,255,0.28)"
                              : "inset 0 0 0 0.5px rgba(255,255,255,0.85), inset 0 14px 28px rgba(255,255,255,0.65), inset 0 -14px 26px rgba(255,244,220,0.48), 0 0 28px rgba(255,250,240,0.52)"
                          }}
                        >
                          {/* Foggy Frosted Glass Specular Sheen */}
                          <div
                            className="pointer-events-none absolute inset-0"
                            style={{
                              background: isDark
                                ? "linear-gradient(135deg, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0.06) 36%, transparent 58%, rgba(243,207,101,0.14) 100%)"
                                : "linear-gradient(135deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.24) 34%, transparent 56%, rgba(255,248,236,0.48) 100%)"
                            }}
                          />

                          {/* Shiny Chrome/Crystal Top Edge Reflection */}
                          <div
                            className="pointer-events-none absolute top-0 left-1 right-1 h-[1px] rounded-full"
                            style={{
                              background: "linear-gradient(90deg, rgba(255,255,255,0.2), rgba(255,255,255,0.98), rgba(255,255,255,0.2))"
                            }}
                          />

                          {/* Shiny Left & Right Bevel Glints */}
                          <div
                            className="pointer-events-none absolute top-2 bottom-2 left-0 w-[1px] rounded-full"
                            style={{
                              background: "linear-gradient(180deg, rgba(255,255,255,0.95), rgba(255,255,255,0.25), rgba(255,255,255,0.75))"
                            }}
                          />
                          <div
                            className="pointer-events-none absolute top-2 bottom-2 right-0 w-[1px] rounded-full"
                            style={{
                              background: "linear-gradient(180deg, rgba(255,255,255,0.75), rgba(255,255,255,0.2), rgba(255,255,255,0.95))"
                            }}
                          />

                          {/* Shiny Bottom Edge Specular Line */}
                          <div
                            className="pointer-events-none absolute bottom-0 left-1 right-1 h-[1px] rounded-full"
                            style={{
                              background: isDark
                                ? "linear-gradient(90deg, transparent, rgba(255,248,220,0.95), transparent)"
                                : "linear-gradient(90deg, rgba(255,255,255,0.3), rgba(255,255,255,1), rgba(255,255,255,0.3))"
                            }}
                          />

                          {/* 5-Second Reading Countdown Bar during Sequential Drill */}
                          {drillTimerPhase === "reading" && isPrimary && wall.id === "right" && (
                            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-1.5 bg-black/5 overflow-hidden">
                              <div
                                className="h-full transition-all duration-1000 ease-linear"
                                style={{
                                  width: `${((readingDurationSec - drillSecondsLeft) / readingDurationSec) * 100}%`,
                                  backgroundColor: isDark ? "#F3CF65" : "#1A6B72"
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

          {/* 2D Listen Pill (outside preserve-3d so mobile & desktop taps ALWAYS fire immediately!) */}
          {activeFace === "right" && (
            <div className="mt-6 z-20">
              <button
                type="button"
                onClick={handleToggleTts}
                className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-xs font-serif font-semibold cursor-pointer transition-all shadow-md hover:scale-105 active:scale-95 border ${
                  isSpeakingTts
                    ? "bg-[#1A6B72] text-white border-[#4FD1C5]"
                    : isDark
                      ? "bg-[#162C54]/90 text-[#F3CF65] border-[#B8952A]/70 hover:bg-[#1E3A6D]"
                      : "bg-[#FFFDF8]/95 text-[#1A6B72] border-[#C6A77D] hover:bg-white"
                }`}
              >
                {isSpeakingTts ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                <span>{isSpeakingTts ? "Stop Listening" : "Listen to Verse"}</span>
              </button>
            </div>
          )}

          {/* Bottom Directional Trigger — spaced cleanly further down below the cube */}
          <button
            type="button"
            onClick={() => jumpToFace(verticalFace === "bottom" ? RING_FACES[ringIdx] : "bottom")}
            className={`${activeFace === "right" ? "mt-5" : "mt-12 sm:mt-20"} flex flex-col items-center gap-1 cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 z-10 group`}
            aria-label="Rotate cube to bottom Context & Exegesis face"
          >
            <SculptedChevron direction="down" size="sm" isDark={isDark} />
            <span
              className={`text-[10.5px] font-mono uppercase tracking-widest font-semibold transition-opacity ${
                verticalFace === "bottom"
                  ? "opacity-100 text-[#F3CF65]"
                  : isDark ? "opacity-75 group-hover:opacity-100" : "text-[#FFF6E5] opacity-90 group-hover:opacity-100 drop-shadow-xs"
              }`}
            >
              Context &amp; Exegesis
            </span>
          </button>
        </div>

        {/* Bottom Primary CTA (Sleek, Slightly Smaller) + Clean 6-Sided Face Pills */}
        <div className="w-full max-w-2xl flex flex-col items-center gap-3 pt-7 sm:pt-8 z-10">
          <div className="flex flex-nowrap items-center justify-center gap-5 sm:gap-8 w-full">
            {/* Step 1 (Left): Memory Drill Start */}
            <button
              type="button"
              onClick={handleToggleDrillTimer}
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-full font-serif font-semibold text-[11.5px] sm:text-sm tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98]"
              style={{
                background: drillTimerPhase !== "idle"
                  ? "linear-gradient(180deg, #1E7B83 0%, #14555B 100%)"
                  : isDark
                    ? "linear-gradient(180deg, #1B3360 0%, #0F1F3D 100%)"
                    : "linear-gradient(180deg, #FBF4E4 0%, #EBDCBE 55%, #DEC89F 100%)",
                color: drillTimerPhase !== "idle" ? "#FFFFFF" : isDark ? "#F3CF65" : "#2B2118",
                border: drillTimerPhase !== "idle"
                  ? "1.5px solid #4FD1C5"
                  : isDark
                    ? "1.5px solid #B8952A"
                    : "1.5px solid rgba(255, 250, 238, 0.92)",
                boxShadow: drillTimerPhase !== "idle"
                  ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 0 0 3px rgba(26,107,114,0.24), 0 10px 24px rgba(15,31,61,0.34)"
                  : isDark
                    ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 10px 24px rgba(0,0,0,0.42), 0 0 16px rgba(184,149,42,0.22)"
                    : "inset 0 2px 3px rgba(255,255,255,0.92), inset 0 -2px 4px rgba(168,136,88,0.26), 0 8px 20px rgba(118,88,46,0.22)"
              }}
            >
              {drillTimerPhase !== "idle" ? (
                <Square className="w-3.5 h-3.5 text-white" />
              ) : (
                <Play className="w-3.5 h-3.5" style={{ color: isDark ? "#F3CF65" : "#3B2B1C" }} />
              )}
              <span>
                {drillTimerPhase === "reading"
                  ? `Read (${drillSecondsLeft}s) · Stop`
                  : drillTimerPhase === "fillBlank"
                    ? "Ready · Stop"
                    : "Memory Drill Start"}
              </span>
            </button>

            {/* Step 2 (Right): Voice Cube Recall — pulses gently when reading finishes to prompt next tap */}
            <button
              type="button"
              onClick={handleToggleVoiceRecall}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 px-3.5 sm:px-6 py-2 sm:py-2.5 rounded-full font-serif font-semibold text-[11.5px] sm:text-sm tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98] ${
                drillTimerPhase === "fillBlank" && !isListening
                  ? "animate-pulse ring-2 ring-[#F3CF65] ring-offset-2 ring-offset-transparent"
                  : ""
              }`}
              style={{
                background: isListening
                  ? "linear-gradient(180deg, #1A2F5A 0%, #0F1F3D 100%)"
                  : drillTimerPhase === "fillBlank"
                    ? "linear-gradient(180deg, #E7C36A 0%, #C69B36 100%)"
                    : isDark
                      ? "linear-gradient(180deg, #1B3360 0%, #0F1F3D 100%)"
                      : "linear-gradient(180deg, #FBF4E4 0%, #EBDCBE 55%, #DEC89F 100%)",
                color: isListening
                  ? "#FFFFFF"
                  : drillTimerPhase === "fillBlank"
                    ? "#0F1F3D"
                    : isDark
                      ? "#F3CF65"
                      : "#2B2118",
                border: isListening
                  ? "1.5px solid #EF4444"
                  : drillTimerPhase === "fillBlank"
                    ? "1.5px solid #FFF3CC"
                    : isDark
                      ? "1.5px solid #B8952A"
                      : "1.5px solid rgba(255, 250, 238, 0.92)",
                boxShadow: isListening
                  ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 0 0 4px rgba(239,68,68,0.24), 0 10px 24px rgba(15,31,61,0.34)"
                  : drillTimerPhase === "fillBlank"
                    ? "0 0 24px rgba(243,207,101,0.68), 0 8px 22px rgba(184,149,42,0.42)"
                    : isDark
                      ? "inset 0 1px 0 rgba(255,255,255,0.22), 0 10px 24px rgba(0,0,0,0.42), 0 0 16px rgba(184,149,42,0.22)"
                      : "inset 0 2px 3px rgba(255,255,255,0.92), inset 0 -2px 4px rgba(168,136,88,0.26), 0 8px 20px rgba(118,88,46,0.22)"
              }}
            >
              {isListening ? (
                <MicOff className="w-4 h-4 text-rose-400" />
              ) : (
                <Mic
                  className="w-4 h-4"
                  style={{
                    color:
                      drillTimerPhase === "fillBlank"
                        ? "#0F1F3D"
                        : isDark
                          ? "#F3CF65"
                          : "#3B2B1C"
                  }}
                />
              )}
              <span>{isListening ? "Stop Voice Cube Recall" : "Voice Cube Recall"}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default VoiceCubeRecall;
