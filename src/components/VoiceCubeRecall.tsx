/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import confetti from "canvas-confetti";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Brain,
  ChevronLeft,
  ChevronRight,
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
import { apiFetch } from "../lib/apiFetch";
import { playHooraySound, playApplauseCheerSound, playCorrectAnswerSound } from "../utils/audioFeedback";

type CubeFaceId = "front" | "right" | "back" | "left" | "bottom" | "top";
type TopicId = "Hope" | "Faith" | "Strength" | "Peace" | "Wisdom" | "Grace" | "Prayer";

interface CubePassage {
  id: string;
  topic: TopicId;
  reference: string;
  kjvText: string;
  applicationCue: string;
  contextText: string;
  exegesisText: string;
  ellenWhiteQuote: string;
  ellenWhiteSource: string;
  keywords: string[];
}

const TOPICS: TopicId[] = ["Hope", "Faith", "Strength", "Peace", "Wisdom", "Grace", "Prayer"];

const TOPIC_PASSAGES: Record<TopicId, CubePassage[]> = {
  Peace: [
    {
      id: "psalm-23",
      topic: "Peace",
      reference: "Psalm 23:1–3",
      kjvText:
        "The LORD is my shepherd; I shall not want. He maketh me to lie down in green pastures: he leadeth me beside the still waters. He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.",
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
      id: "phil-4-13",
      topic: "Peace",
      reference: "Philippians 4:13",
      kjvText: "I can do all things through Christ which strengtheneth me.",
      applicationCue:
        "Face today's hardest task not in self-reliance, but anchored in Christ's indwelling strength.",
      contextText:
        "Written by Paul from Roman imprisonment, declaring learned contentment in both abundance and want.",
      exegesisText:
        "Greek endynamoo ('to empower from within') describes continuous spiritual vitality supplied by union with Christ.",
      ellenWhiteQuote:
        "Through Christ we may be more than conquerors; His strength is made perfect in our weakness.",
      ellenWhiteSource: "Steps to Christ, p. 70",
      keywords: ["all", "things", "through", "christ", "strengtheneth"]
    },
    {
      id: "matt-28-19",
      topic: "Peace",
      reference: "Matthew 28:19–20",
      kjvText:
        "Go ye therefore, and teach all nations, baptizing them in the name of the Father, and of the Son, and of the Holy Ghost: Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world.",
      applicationCue:
        "Carry the gospel with quiet assurance knowing Christ personally walks beside you to the very end.",
      contextText:
        "Christ's Great Commission on a mountain in Galilee just before His ascension to the heavenly sanctuary.",
      exegesisText:
        "Greek matheteuo ('make disciples') is anchored by the unbroken promise ego meth' hymon eimi ('I Myself am with you always').",
      ellenWhiteQuote:
        "The Saviour's promise, 'Lo, I am with you alway,' is our unfailing pledge of peace and power in service.",
      ellenWhiteSource: "The Desire of Ages, p. 822",
      keywords: ["teach", "nations", "baptizing", "father", "son", "holy", "commanded", "alway", "world"]
    },
    {
      id: "isa-26-3",
      topic: "Peace",
      reference: "Isaiah 26:3",
      kjvText:
        "Thou wilt keep him in perfect peace, whose mind is stayed on thee: because he trusteth in thee.",
      applicationCue:
        "Anchor your thoughts deliberately on God's character whenever worry tries to crowd your heart.",
      contextText:
        "Part of Judah's song of deliverance celebrating the unshakable city of God's salvation.",
      exegesisText:
        "Hebrew shalom shalom ('peace, peace') doubles the noun to express complete, unbroken wholeness of mind.",
      ellenWhiteQuote:
        "When the mind is stayed upon God, the peace of Christ guards the heart like a garrison.",
      ellenWhiteSource: "Thoughts From the Mount of Blessing, p. 16",
      keywords: ["keep", "perfect", "peace", "mind", "stayed", "trusteth"]
    }
  ],
  Hope: [
    {
      id: "john-14-1-3",
      topic: "Hope",
      reference: "John 14:1–3",
      kjvText:
        "Let not your heart be troubled: ye believe in God, believe also in me. In my Father's house are many mansions: if it were not so, I would have told you. I go to prepare a place for you. And if I go and prepare a place for you, I will come again, and receive you unto myself.",
      applicationCue:
        "Anchor your hope in Christ's personal, literal return rather than the shifting uncertainties of this world.",
      contextText:
        "Spoken by Jesus in the Upper Room before His crucifixion to comfort His disciples with the promise of His return.",
      exegesisText:
        "Greek erchomai palin ('I am coming again') uses the present tense of absolute certainty for Christ's literal Second Advent.",
      ellenWhiteQuote:
        "One of the most solemn and yet most glorious truths revealed in the Bible is that of Christ's second coming.",
      ellenWhiteSource: "The Great Controversy, p. 299",
      keywords: ["heart", "troubled", "believe", "mansions", "prepare", "come", "again", "receive"]
    },
    {
      id: "titus-2-13",
      topic: "Hope",
      reference: "Titus 2:13",
      kjvText:
        "Looking for that blessed hope, and the glorious appearing of the great God and our Saviour Jesus Christ.",
      applicationCue:
        "Live each day with joyful expectancy, letting the Blessed Hope shape your priorities and speech.",
      contextText:
        "Paul instructs Titus on Crete how saving grace trains believers to live soberly while awaiting Christ's return.",
      exegesisText:
        "Greek prosdechomai ('eagerly awaiting') pairs makarian elpida ('blessed hope') directly with Christ's visible epiphaneia.",
      ellenWhiteQuote:
        "The coming of the Lord has been in all ages the hope of His true followers.",
      ellenWhiteSource: "The Great Controversy, p. 302",
      keywords: ["looking", "blessed", "hope", "glorious", "appearing", "saviour", "jesus", "christ"]
    },
    {
      id: "jer-29-11",
      topic: "Hope",
      reference: "Jeremiah 29:11",
      kjvText:
        "For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.",
      applicationCue:
        "Trust God's long-range covenant faithfulness even when present circumstances feel like exile.",
      contextText:
        "God's letter through Jeremiah to the Judean exiles in Babylon promising restoration after seventy years.",
      exegesisText:
        "Hebrew acharit vetiqvah ('a future and a hope') guarantees God's redemptive purpose outlasts every trial.",
      ellenWhiteQuote:
        "God never leads His children otherwise than they would choose to be led, if they could see the end from the beginning.",
      ellenWhiteSource: "The Desire of Ages, p. 224",
      keywords: ["know", "thoughts", "lord", "peace", "evil", "expected", "end"]
    }
  ],
  Faith: [
    {
      id: "rev-14-12",
      topic: "Faith",
      reference: "Revelation 14:12",
      kjvText:
        "Here is the patience of the saints: here are they that keep the commandments of God, and the faith of Jesus.",
      applicationCue:
        "Hold fast to loving obedience to God's law united with complete reliance on Christ's indwelling faith.",
      contextText:
        "The climax of the Three Angels' Messages in Revelation 14, identifying God's faithful end-time remnant.",
      exegesisText:
        "Greek hypomone ('steadfast endurance') unites loving obedience to God's law with pistis Iesou—the faith of Jesus.",
      ellenWhiteQuote:
        "The commandments of God and the faith of Jesus are both important, immensely important, and must not be separated.",
      ellenWhiteSource: "Selected Messages, Book 3, p. 184",
      keywords: ["patience", "saints", "keep", "commandments", "god", "faith", "jesus"]
    },
    {
      id: "heb-11-1",
      topic: "Faith",
      reference: "Hebrews 11:1",
      kjvText:
        "Now faith is the substance of things hoped for, the evidence of things not seen.",
      applicationCue:
        "Step forward in obedience on God's written promise even before your eyes see the visible outcome.",
      contextText:
        "Opening definition of the great 'Hall of Faith' encouraging weary Jewish Christians not to cast away their confidence.",
      exegesisText:
        "Greek hypostasis ('title-deed / solid foundation') and elenchos ('conviction / proof') show biblical faith is grounded reality, not blind wish.",
      ellenWhiteQuote:
        "Faith is trusting God—believing that He loves us and knows best what is for our good.",
      ellenWhiteSource: "Education, p. 253",
      keywords: ["faith", "substance", "things", "hoped", "evidence", "seen"]
    },
    {
      id: "rom-10-17",
      topic: "Faith",
      reference: "Romans 10:17",
      kjvText: "So then faith cometh by hearing, and hearing by the word of God.",
      applicationCue:
        "Nourish your faith daily by listening to and meditating upon Scripture rather than relying on passing feelings.",
      contextText:
        "Paul explains how the gospel proclamation awakens saving trust in both Jew and Gentile.",
      exegesisText:
        "Greek rhema Christou ('the spoken word of Christ') teaches that genuine faith is born directly from Scripture.",
      ellenWhiteQuote:
        "The creative energy that called the worlds into existence is in the word of God.",
      ellenWhiteSource: "Education, p. 126",
      keywords: ["faith", "cometh", "hearing", "word", "god"]
    }
  ],
  Strength: [
    {
      id: "isa-40-31",
      topic: "Strength",
      reference: "Isaiah 40:31",
      kjvText:
        "But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.",
      applicationCue:
        "Exchange your exhaustion for God's quiet power by waiting upon Him in prayer and Scripture today.",
      contextText:
        "Isaiah comforts weary Israel by contrasting human frailty with the tireless Creator of the universe.",
      exegesisText:
        "Hebrew qavah ('to wait / entwine like strands of a rope') paired with chalaph ('exchange/renew') promises fresh strength.",
      ellenWhiteQuote:
        "Those who wait upon the Lord shall renew their strength; in every crisis His grace is sufficient.",
      ellenWhiteSource: "Prophets and Kings, p. 316",
      keywords: ["wait", "lord", "renew", "strength", "wings", "eagles", "weary", "faint"]
    },
    {
      id: "josh-1-9",
      topic: "Strength",
      reference: "Joshua 1:9",
      kjvText:
        "Have not I commanded thee? Be strong and of a good courage; be not afraid, neither be thou dismayed: for the LORD thy God is with thee whithersoever thou goest.",
      applicationCue:
        "Move forward courageously into God's calling, knowing His presence goes before and beside you.",
      contextText:
        "God commissions Joshua on the banks of the Jordan after Moses' death to lead Israel into Canaan.",
      exegesisText:
        "Hebrew chazaq ('hold fast / be strong') and amats ('be resolute') rest on the covenant presence of YHWH.",
      ellenWhiteQuote:
        "We have nothing to fear for the future, except as we shall forget the way the Lord has led us.",
      ellenWhiteSource: "Life Sketches, p. 196",
      keywords: ["commanded", "strong", "courage", "afraid", "dismayed", "lord", "god", "goest"]
    },
    {
      id: "psalm-46-1",
      topic: "Strength",
      reference: "Psalm 46:1",
      kjvText: "God is our refuge and strength, a very present help in trouble.",
      applicationCue:
        "Run immediately to God as your shelter the moment pressure or trouble strikes.",
      contextText:
        "A triumphal song of Zion celebrating God's protection even when mountains shake and nations roar.",
      exegesisText:
        "Hebrew machseh ('shelter from storm') and nimtsa me'od ('abundantly proved/found') declare God's tested nearness.",
      ellenWhiteQuote:
        "In the darkest days, when appearances seem most forbidding, have faith in God.",
      ellenWhiteSource: "Prophets and Kings, p. 164",
      keywords: ["god", "refuge", "strength", "present", "help", "trouble"]
    }
  ],
  Wisdom: [
    {
      id: "2-tim-2-15",
      topic: "Wisdom",
      reference: "2 Timothy 2:15",
      kjvText:
        "Study to shew thyself approved unto God, a workman that needeth not to be ashamed, rightly dividing the word of truth.",
      applicationCue:
        "Let Scripture interpret Scripture with prayerful discipline rather than imposing personal bias onto the text.",
      contextText:
        "Paul's final letter from a Roman prison urging young Timothy to handle Scripture faithfully amidst doctrinal error.",
      exegesisText:
        "Greek orthotomeo ('to cut straight') calls every student to honest exegesis, letting Scripture interpret Scripture.",
      ellenWhiteQuote:
        "We should diligently study the Bible, comparing scripture with scripture, that we may become workmen that need not to be ashamed.",
      ellenWhiteSource: "Counsels to Writers and Editors, p. 37",
      keywords: ["study", "approved", "god", "workman", "ashamed", "rightly", "dividing", "truth"]
    },
    {
      id: "james-1-5",
      topic: "Wisdom",
      reference: "James 1:5",
      kjvText:
        "If any of you lack wisdom, let him ask of God, that giveth to all men liberally, and upbraideth not; and it shall be given him.",
      applicationCue:
        "Ask God directly for clarity on today's decisions without hesitation, trusting His generous heart.",
      contextText:
        "James encourages scattered believers enduring trials to seek heavenly discernment rather than human cleverness.",
      exegesisText:
        "Greek haplos ('generously, with single-hearted goodness') assures God never scolds a sincere seeker.",
      ellenWhiteQuote:
        "The Lord is more willing to give the Holy Spirit to them that ask Him than parents are to give good gifts to their children.",
      ellenWhiteSource: "Christ's Object Lessons, p. 145",
      keywords: ["lack", "wisdom", "ask", "god", "giveth", "liberally", "upbraideth", "given"]
    },
    {
      id: "isa-8-20",
      topic: "Wisdom",
      reference: "Isaiah 8:20",
      kjvText:
        "To the law and to the testimony: if they speak not according to this word, it is because there is no light in them.",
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
  ],
  Grace: [
    {
      id: "eph-2-8-9",
      topic: "Grace",
      reference: "Ephesians 2:8–9",
      kjvText:
        "For by grace are ye saved through faith; and that not of yourselves: it is the gift of God: Not of works, lest any man should boast.",
      applicationCue:
        "Rest in Christ's finished righteousness as a free gift today, letting gratitude—not fear—inspire your obedience.",
      contextText:
        "Paul celebrates how God's rich mercy raises sinners from spiritual death into new life in Christ.",
      exegesisText:
        "Greek chariti este sesosmenoi ('by grace you have been saved') highlights both Christ's completed gift and its continuing power.",
      ellenWhiteQuote:
        "We have no righteousness of our own with which to meet the claims of the law of God. But Christ has made a way of escape for us.",
      ellenWhiteSource: "Steps to Christ, p. 62",
      keywords: ["grace", "saved", "through", "faith", "yourselves", "gift", "god", "works", "boast"]
    },
    {
      id: "hebrews-8-1-2",
      topic: "Grace",
      reference: "Hebrews 8:1–2",
      kjvText:
        "Now of the things which we have spoken this is the sum: We have such an high priest, who is set on the right hand of the throne of the Majesty in the heavens; A minister of the sanctuary, and of the true tabernacle, which the Lord pitched, and not man.",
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
      id: "2-cor-12-9",
      topic: "Grace",
      reference: "2 Corinthians 12:9",
      kjvText:
        "And he said unto me, My grace is sufficient for thee: for my strength is made perfect in weakness.",
      applicationCue:
        "Bring your acknowledged weakness honestly to Jesus so His sufficiency can shine through your life.",
      contextText:
        "Christ's direct answer to Paul's threefold prayer regarding his 'thorn in the flesh.'",
      exegesisText:
        "Greek arkei ('is continually enough') paired with teleitai ('reaches full perfection') shows grace thrives where human pride ends.",
      ellenWhiteQuote:
        "Christ's grace is sufficient for every trial; we need never yield to discouragement.",
      ellenWhiteSource: "The Ministry of Healing, p. 250",
      keywords: ["grace", "sufficient", "strength", "made", "perfect", "weakness"]
    }
  ],
  Prayer: [
    {
      id: "phil-4-6-7",
      topic: "Prayer",
      reference: "Philippians 4:6–7",
      kjvText:
        "Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God. And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.",
      applicationCue:
        "Turn every anxious thought into a specific prayer of thanksgiving before worry takes root.",
      contextText:
        "Paul's joyous prison counsel teaching believers how prayer exchanges anxiety for Christ's peace.",
      exegesisText:
        "Greek phroureo ('to guard like a sentinel') pictures God's peace standing watch over your heart and thoughts.",
      ellenWhiteQuote:
        "Prayer is the opening of the heart to God as to a friend.",
      ellenWhiteSource: "Steps to Christ, p. 93",
      keywords: ["careful", "nothing", "prayer", "supplication", "thanksgiving", "requests", "peace", "hearts", "minds"]
    },
    {
      id: "exodus-20-8",
      topic: "Prayer",
      reference: "Exodus 20:8–11",
      kjvText:
        "Remember the sabbath day, to keep it holy. Six days shalt thou labour, and do all thy work: But the seventh day is the sabbath of the LORD thy God: in it thou shalt not do any work.",
      applicationCue:
        "Set aside unhurried communion with your Creator each Sabbath as a sanctuary in time.",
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
      id: "1-thess-5-17",
      topic: "Prayer",
      reference: "1 Thessalonians 5:16–18",
      kjvText:
        "Rejoice evermore. Pray without ceasing. In every thing give thanks: for this is the will of God in Christ Jesus concerning you.",
      applicationCue:
        "Cultivate an unbroken spirit of quiet conversation with God throughout every hour of your day.",
      contextText:
        "Paul's closing exhortations to the young Thessalonian church awaiting the Second Coming.",
      exegesisText:
        "Greek adialeiptos ('constantly, without dropping out') portrays prayer as the steady breathing of the soul.",
      ellenWhiteQuote:
        "Keep your wants, your joys, your sorrows, your cares, and your fears before God.",
      ellenWhiteSource: "Steps to Christ, p. 100",
      keywords: ["rejoice", "evermore", "pray", "without", "ceasing", "thanks", "will", "god"]
    }
  ]
};

const RING_FACES: ("front" | "right" | "back" | "left")[] = ["front", "right", "back", "left"];

const KJV_SPEECH_ALIASES: Record<string, string[]> = {
  maketh: ["maketh", "makes", "make", "make it", "make if", "make of", "making"],
  leadeth: ["leadeth", "leads", "lead", "lead it", "lead if", "lead of", "leaded", "leading"],
  restoreth: ["restoreth", "restores", "restore", "restore it", "restore if", "restore of", "restored"],
  needeth: ["needeth", "needs", "need", "need it", "need if", "needed"],
  speaketh: ["speaketh", "speaks", "speak", "speak it", "speak if", "speaking"],
  strengtheneth: ["strengtheneth", "strengthens", "strengthen", "strengthen it", "strengthen if"],
  trusteth: ["trusteth", "trusts", "trust", "trust it", "trust if"],
  cometh: ["cometh", "comes", "come", "come it", "come if"],
  giveth: ["giveth", "gives", "give", "give it", "give if"],
  upbraideth: ["upbraideth", "upbraids", "upbraid"],
  passeth: ["passeth", "passes", "pass", "pass it"],
  goest: ["goest", "goes", "go"],
  shew: ["shew", "show"],
  shalt: ["shalt", "shall", "shout", "shot"],
  wilt: ["wilt", "will"],
  thou: ["thou", "though", "you"],
  thy: ["thy", "the", "your", "die"],
  thee: ["thee", "the", "you"],
  thyself: ["thyself", "yourself", "thy self"],
  ye: ["ye", "you", "yeah"],
  unto: ["unto", "into", "onto", "to"],
  alway: ["alway", "always"],
  labour: ["labour", "labor"],
  saviour: ["saviour", "savior"],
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
      stemE + " of"
    ];
    for (const c of candidates) {
      if (c.includes(" ")) {
        if (normalizedTranscript.includes(c)) return true;
      } else if (spokenSet.has(c)) {
        return true;
      }
    }
  }

  if (targetRaw.includes("'")) {
    const base = targetRaw.toLowerCase().split("'")[0].replace(/[^a-z0-9]/g, "");
    if (base && (spokenSet.has(base) || spokenSet.has(base + "s"))) return true;
  }

  return false;
}

/** Generate SVG annular wedge path for the curved 3D radial topic wheel */
function describeWedgePath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + rOuter * Math.cos(toRad(startDeg));
  const y1 = cy + rOuter * Math.sin(toRad(startDeg));
  const x2 = cx + rOuter * Math.cos(toRad(endDeg));
  const y2 = cy + rOuter * Math.sin(toRad(endDeg));
  const x3 = cx + rInner * Math.cos(toRad(endDeg));
  const y3 = cy + rInner * Math.sin(toRad(endDeg));
  const x4 = cx + rInner * Math.cos(toRad(startDeg));
  const y4 = cy + rInner * Math.sin(toRad(startDeg));
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z"
  ].join(" ");
}

export const VoiceCubeRecall: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();

  // Topic & Passage state (Right Radial Wheel swaps Left Card Stack & loads Center Cube)
  const [selectedTopic, setSelectedTopic] = useState<TopicId>("Peace");
  const topicPassages = TOPIC_PASSAGES[selectedTopic];
  const [passageIdx, setPassageIdx] = useState(0);
  const passage = topicPassages[passageIdx] || topicPassages[0];

  // Cube orientation: Front (0) = Verbatim Scripture, Right (1) = Reference, Back (2) = Speak Verse, Left (3) = Ellen White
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

  // Responsive cube size
  const [faceSize, setFaceSize] = useState<number>(() => {
    if (typeof window === "undefined") return 284;
    if (window.innerWidth < 520) return 226;
    if (window.innerWidth < 1100) return 256;
    return 290;
  });
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 520) setFaceSize(226);
      else if (window.innerWidth < 1100) setFaceSize(256);
      else setFaceSize(290);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Memorization Drill Timer
  const verseWords = useMemo(() => passage.kjvText.trim().split(/\s+/), [passage.kjvText]);
  const readingDurationSec = useMemo(
    () => Math.max(6, Math.min(10, Math.ceil(verseWords.length / 4))),
    [verseWords.length]
  );
  const [drillTimerPhase, setDrillTimerPhase] = useState<"idle" | "reading" | "readyToSpeak">("idle");
  const [drillSecondsLeft, setDrillSecondsLeft] = useState<number>(8);

  // Word-by-word Speak Verse state
  const [matchedWordIndices, setMatchedWordIndices] = useState<Set<number>>(() => new Set());
  const [gradedResult, setGradedResult] = useState<"none" | "perfect" | "needsRetry">("none");
  const [retryWordIdx, setRetryWordIdx] = useState<number | null>(null);
  const retryWordIdxRef = useRef<number | null>(null);
  useEffect(() => {
    retryWordIdxRef.current = retryWordIdx;
  }, [retryWordIdx]);
  const celebratedRef = useRef(false);

  // Voice & TTS state
  const [isListening, setIsListening] = useState(false);
  const [isSpeakingTts, setIsSpeakingTts] = useState(false);
  const [isTranscribingFallback, setIsTranscribingFallback] = useState(false);
  const [transcript, setTranscript] = useState("");
  const recognitionRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Swipe drag tracking
  const dragStartRef = useRef<{ x: number; time: number } | null>(null);
  const [dragOffsetX, setDragOffsetX] = useState(0);

  // Pre-warm audio for active passage
  useEffect(() => {
    prefetchGeminiSpeech(`${passage.reference}. ${passage.kjvText}`, {
      voice: "Jenny",
      verbatimReadAloud: true
    });
  }, [passage]);

  // Reset recitation progress when passage changes
  useEffect(() => {
    setMatchedWordIndices(new Set());
    setGradedResult("none");
    setRetryWordIdx(null);
    celebratedRef.current = false;
    setTranscript("");
  }, [passage.id]);

  // Dark alcove page background
  useEffect(() => {
    if (typeof document === "undefined") return;
    const mainEl = document.querySelector("main") as HTMLElement | null;
    const prevBodyBg = document.body.style.background;
    const prevMainBg = mainEl ? mainEl.style.backgroundColor : "";
    document.body.style.background =
      "radial-gradient(ellipse at 50% 42%, #0E1F3D 0%, #071124 52%, #030712 100%)";
    if (mainEl) mainEl.style.backgroundColor = "transparent";
    return () => {
      document.body.style.background = prevBodyBg;
      if (mainEl) mainEl.style.backgroundColor = prevMainBg;
    };
  }, []);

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
        origin: { y: 0.58 },
        colors: ["#B8952A", "#F3CF65", "#8ED6FF", "#10B981", "#FFFFFF"]
      });
    } catch {}
  }, []);

  // Live KJV word-by-word fill & grading
  useEffect(() => {
    if (!transcript.trim()) return;
    const spokenTokens = transcript
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter(Boolean);
    if (spokenTokens.length === 0) return;
    const spokenSet = new Set(spokenTokens);
    const normalizedTranscript = ` ${spokenTokens.join(" ")} `;

    if (retryWordIdxRef.current !== null) {
      const targetIdx = retryWordIdxRef.current;
      if (matchesKjvWord(verseWords[targetIdx] || "", spokenSet, normalizedTranscript)) {
        playCorrectAnswerSound();
        setMatchedWordIndices((prev) => {
          const next = new Set(prev);
          next.add(targetIdx);
          let allDone = true;
          for (let i = 1; i < verseWords.length - 1; i++) {
            if (!next.has(i)) {
              allDone = false;
              break;
            }
          }
          if (allDone) setTimeout(() => triggerPerfectCelebration(), 120);
          return next;
        });
        setRetryWordIdx(null);
      }
      return;
    }

    setMatchedWordIndices((prev) => {
      const next = new Set(prev);
      for (let i = 1; i < verseWords.length - 1; i++) {
        if (matchesKjvWord(verseWords[i], spokenSet, normalizedTranscript)) {
          next.add(i);
        }
      }

      const lastWord = verseWords[verseWords.length - 1] || "";
      const reachedLast =
        matchesKjvWord(lastWord, spokenSet, normalizedTranscript) &&
        spokenTokens.length >= Math.max(3, Math.floor(verseWords.length * 0.35));

      let missed = 0;
      for (let i = 1; i < verseWords.length - 1; i++) {
        if (!next.has(i)) missed++;
      }

      if (missed === 0) {
        setTimeout(() => triggerPerfectCelebration(), 120);
      } else if (reachedLast) {
        setGradedResult("needsRetry");
      }
      return next;
    });
  }, [transcript, verseWords, triggerPerfectCelebration]);

  const turntableTransition = useMemo(
    () => ({ type: "spring" as const, stiffness: 220, damping: 24, mass: 0.9 }),
    []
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
        setVerticalFace((prev) => (prev === "top" ? "none" : "top"));
        return;
      }
      if (target === "bottom") {
        playCubeTurn("x", -1);
        setVerticalFace((prev) => (prev === "bottom" ? "none" : "bottom"));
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

  // Select topic from right radial wheel
  const handleSelectTopic = useCallback(
    (topic: TopicId) => {
      if (topic === selectedTopic) return;
      playCubeTurn("y", 1);
      setSelectedTopic(topic);
      setPassageIdx(0);
      setDrillTimerPhase("idle");
      setVerticalFace("none");
      setTurnIndex((prev) => prev - (((prev % 4) + 4) % 4) + 4);
    },
    [playCubeTurn, selectedTopic]
  );

  // ===== Draggable 3D Topic Wheel (pointer delta + velocity inertia + snap-to-segment) =====
  const WHEEL_SLOTS = TOPICS.length * 2; // each topic appears twice around the full drum for endless spinning
  const WHEEL_STEP = 360 / WHEEL_SLOTS;
  const [wheelRotation, setWheelRotation] = useState<number>(() => -TOPICS.indexOf("Peace") * (360 / (TOPICS.length * 2)));
  const [isWheelDragging, setIsWheelDragging] = useState(false);
  const wheelRotationRef = useRef(wheelRotation);
  useEffect(() => {
    wheelRotationRef.current = wheelRotation;
  }, [wheelRotation]);
  const wheelDragRef = useRef<{ lastY: number; lastTime: number; velocity: number; moved: number } | null>(null);
  const suppressWheelClickRef = useRef(false);
  const lastWheelScrollRef = useRef(0);

  const slotFromRotation = useCallback(
    (rot: number) => ((Math.round(-rot / WHEEL_STEP) % WHEEL_SLOTS) + WHEEL_SLOTS) % WHEEL_SLOTS,
    [WHEEL_SLOTS, WHEEL_STEP]
  );
  const liveActiveSlot = slotFromRotation(wheelRotation);

  const snapWheelTo = useCallback(
    (rot: number) => {
      const slot = Math.round(-rot / WHEEL_STEP);
      const snapped = -slot * WHEEL_STEP;
      setWheelRotation(snapped);
      const idx = ((slot % WHEEL_SLOTS) + WHEEL_SLOTS) % WHEEL_SLOTS;
      handleSelectTopic(TOPICS[idx % TOPICS.length]);
    },
    [WHEEL_SLOTS, WHEEL_STEP, handleSelectTopic]
  );

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    wheelDragRef.current = { lastY: e.clientY, lastTime: performance.now(), velocity: 0, moved: 0 };
    suppressWheelClickRef.current = false;
    setIsWheelDragging(true);
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = wheelDragRef.current;
    if (!d) return;
    const now = performance.now();
    const dy = e.clientY - d.lastY;
    const dt = Math.max(1, now - d.lastTime);
    const deltaDeg = -dy * 0.45; // dragging down rolls the segments downward along the arc
    d.velocity = deltaDeg / dt;
    d.moved += Math.abs(dy);
    d.lastY = e.clientY;
    d.lastTime = now;
    if (d.moved > 6) suppressWheelClickRef.current = true;
    setWheelRotation((prev) => prev + deltaDeg);
  };

  const handleWheelPointerUp = () => {
    const d = wheelDragRef.current;
    wheelDragRef.current = null;
    setIsWheelDragging(false);
    if (!d) return;
    let finalRot = wheelRotationRef.current;
    if (Math.abs(d.velocity) > 0.05) {
      finalRot += d.velocity * 220; // inertia carry based on release velocity
    }
    if (d.moved > 6) {
      triggerHaptic(10);
      snapWheelTo(finalRot);
    }
  };

  const handleWheelScroll = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = performance.now();
    if (now - lastWheelScrollRef.current < 260 || Math.abs(e.deltaY) < 4) return;
    lastWheelScrollRef.current = now;
    snapWheelTo(wheelRotationRef.current + (e.deltaY > 0 ? WHEEL_STEP : -WHEEL_STEP));
  };

  const handleWheelSlotClick = (slot: number) => {
    if (suppressWheelClickRef.current) {
      suppressWheelClickRef.current = false;
      return;
    }
    const current = wheelRotationRef.current;
    const target = -slot * WHEEL_STEP;
    const diff = ((((target - current + 180) % 360) + 360) % 360) - 180;
    snapWheelTo(current + diff);
  };

  // Keep the wheel synced when a topic is chosen elsewhere (e.g. mobile topic chips)
  useEffect(() => {
    if (isWheelDragging) return;
    const currentTopic = TOPICS[slotFromRotation(wheelRotationRef.current) % TOPICS.length];
    if (currentTopic === selectedTopic) return;
    const topicIdx = TOPICS.indexOf(selectedTopic);
    const current = wheelRotationRef.current;
    let best = current;
    let bestDist = Infinity;
    for (const slot of [topicIdx, topicIdx + TOPICS.length]) {
      const target = -slot * WHEEL_STEP;
      const diff = ((((target - current + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(diff) < bestDist) {
        bestDist = Math.abs(diff);
        best = current + diff;
      }
    }
    setWheelRotation(best);
  }, [selectedTopic, isWheelDragging, slotFromRotation, WHEEL_STEP]);

  // Select card from left 3D stack
  const handleSelectCard = useCallback(
    (idx: number) => {
      if (idx === passageIdx && verticalFace === "none" && ringIdx === 0) return;
      playCubeTurn("y", idx > passageIdx ? 1 : -1);
      setPassageIdx(idx);
      setDrillTimerPhase("idle");
      setVerticalFace("none");
      setTurnIndex((prev) => {
        const m = ((prev % 4) + 4) % 4;
        return m === 0 ? prev : prev - m + (m > 2 ? 4 : 0);
      });
    },
    [passageIdx, playCubeTurn, ringIdx, verticalFace]
  );

  // Memory Drill Start: Read Verbatim on Front face -> flips to Speak Verse -> pulses Voice Cube Recall
  const handleToggleDrillTimer = useCallback(() => {
    if (drillTimerPhase !== "idle") {
      setDrillTimerPhase("idle");
      setDrillSecondsLeft(readingDurationSec);
      return;
    }
    setMatchedWordIndices(new Set());
    setGradedResult("none");
    setRetryWordIdx(null);
    celebratedRef.current = false;
    setDrillSecondsLeft(readingDurationSec);
    setDrillTimerPhase("reading");
    jumpToFace("front");
  }, [drillTimerPhase, jumpToFace, readingDurationSec]);

  useEffect(() => {
    if (drillTimerPhase !== "reading") return;
    const interval = window.setInterval(() => {
      setDrillSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          setDrillTimerPhase("readyToSpeak");
          jumpToFace("back");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [drillTimerPhase, jumpToFace]);

  // Instant Listen to Verse (with 2.5s browser SpeechSynthesis watchdog)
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
    const textToRead = `${passage.reference}. ${passage.kjvText}`;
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
  }, [isSpeakingTts, passage]);

  // Server MediaRecorder fallback when Web Speech API hits network/service error
  const startServerAudioRecorder = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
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
            }
          }
        } catch {} finally {
          setIsTranscribingFallback(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  }, []);

  // Voice Cube Recall button: rotates straight to Speak Verse and activates speech-to-text silently
  const handleToggleVoiceRecall = useCallback(() => {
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
      const rec = new SpeechRecognitionClass();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = "en-US";
      let accumulated = "";
      let fellBack = false;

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
        const code = evt?.error || "";
        if (code === "network" || code === "service-not-allowed") {
          fellBack = true;
          try {
            rec.abort();
          } catch {}
          recognitionRef.current = null;
          startServerAudioRecorder();
          return;
        }
        setIsListening(false);
      };

      rec.onend = () => {
        if (!fellBack) setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
      playVoiceStart();
    } catch {
      playVoiceStart();
      startServerAudioRecorder();
    }
  }, [
    gradedResult,
    isListening,
    jumpToFace,
    matchedWordIndices,
    playVoiceStart,
    playVoiceStop,
    startServerAudioRecorder,
    transcript,
    triggerPerfectCelebration,
    verseWords
  ]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {}
      try {
        mediaRecorderRef.current?.stop();
      } catch {}
      try {
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      } catch {}
      stopActiveGeminiSpeech();
    };
  }, []);

  // Arrow-key cube navigation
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
        jumpToFace("top");
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        jumpToFace("bottom");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [turnNext, turnPrev, jumpToFace]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest?.("button, input")) return;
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

  const halfSize = faceSize / 2;

  // Isometric alcove angle: shows glowing APPLICATION top face + Front-Left KJV face + Front-Right frosted glass face!
  const cubeRotateX =
    verticalFace === "top" ? -90 : verticalFace === "bottom" ? 90 : 0;
  const cubeRotateY =
    verticalFace === "none" ? 32 - turnIndex * 90 + dragOffsetX * 0.25 : 0;

  const renderFaceContent = (face: CubeFaceId) => {
    // Front-Left (Default primary): Crisp KJV Scripture on frosted parchment-white crystal pane
    if (face === "front") {
      return (
        <div className="flex flex-col items-center justify-center h-full w-full text-center px-3 py-2 text-[#1A1612]">
          <h3 className="font-serif text-base sm:text-xl font-bold tracking-tight mb-2 text-[#16120E]">
            {passage.reference}
          </h3>
          <p className="font-bible text-[11.5px] sm:text-[14.5px] leading-[1.52] sm:leading-[1.58] text-left text-[#1E1A15]">
            {passage.kjvText}
          </p>
        </div>
      );
    }

    // Right face (Visible blurred/frosted glass side with glowing Listen to Verse aesthetic)
    if (face === "right") {
      const isRightActive = activeFace === "right";
      return (
        <div className="flex flex-col items-center justify-center h-full w-full text-center px-3 py-2 relative">
          <p
            className={`font-bible text-[11.5px] sm:text-[14px] leading-[1.55] text-center transition-all duration-300 ${
              isRightActive
                ? "text-[#F4EFE6] opacity-95 blur-0"
                : "text-[#D9EEFF]/55 blur-[1.8px] select-none"
            }`}
          >
            {passage.kjvText}
          </p>
        </div>
      );
    }

    // Back face: Speak Verse (first & last word anchors, live emerald fill, clickable red strikethrough retry)
    if (face === "back") {
      return (
        <div className="flex flex-col items-center justify-between h-full w-full text-center px-3 py-2 text-[#F7F3EC]">
          <div className="flex items-center justify-center gap-2">
            <p className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#F3CF65]">
              Speak Verse
            </p>
            {gradedResult === "perfect" && (
              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/25 text-emerald-300 border border-emerald-400/50">
                Great Job!
              </span>
            )}
          </div>

          <div className="my-auto flex flex-wrap items-center justify-center gap-x-1 gap-y-1 font-bible text-[11.5px] sm:text-[14.5px] leading-[1.52] max-h-[75%] overflow-y-auto px-1">
            {verseWords.map((word, idx) => {
              const isEdge = idx === 0 || idx === verseWords.length - 1;
              const isMatched = isEdge || matchedWordIndices.has(idx);
              const isMissed = !isMatched && gradedResult === "needsRetry";
              const isRetrying = retryWordIdx === idx;

              if (isEdge) {
                return (
                  <span key={idx} className="font-bold text-white">
                    {word}
                  </span>
                );
              }
              if (isMatched) {
                return (
                  <span key={idx} className="font-semibold text-emerald-400 transition-colors">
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
                    className={`relative z-30 pointer-events-auto px-1 rounded font-semibold cursor-pointer ${
                      isRetrying
                        ? "bg-amber-500/30 text-amber-200 ring-1 ring-amber-300 animate-pulse"
                        : "text-rose-400 line-through decoration-2 hover:bg-rose-500/20"
                    }`}
                  >
                    {word}
                  </button>
                );
              }
              return (
                <span
                  key={idx}
                  className="inline-block w-5 sm:w-6 border-b border-[#F3CF65]/50"
                  aria-hidden="true"
                >
                  &nbsp;
                </span>
              );
            })}
          </div>

          <p className="text-[10px] font-mono text-[#D9EEFF]/80">
            {retryWordIdx !== null
              ? `Re-say "${verseWords[retryWordIdx]}"`
              : isTranscribingFallback
                ? "Checking..."
                : gradedResult === "needsRetry"
                  ? "Tap any red word to retry"
                  : passage.reference}
          </p>
        </div>
      );
    }

    // Left face: Ellen White quote
    if (face === "left") {
      return (
        <div className="flex flex-col items-center justify-between h-full w-full text-center px-3 py-2 text-[#FFF9EC]">
          <p className="text-[10.5px] font-mono uppercase tracking-widest font-bold text-[#F3CF65]">
            Ellen White
          </p>
          <p className="font-serif italic text-[13px] sm:text-[16px] leading-[1.58] my-auto">
            “{passage.ellenWhiteQuote}”
          </p>
          <p className="text-[11px] sm:text-[12.5px] font-serif font-bold text-[#8ED6FF]">
            {passage.ellenWhiteSource}
          </p>
        </div>
      );
    }

    // Bottom face: Context & Exegesis
    if (face === "bottom") {
      return (
        <div className="flex flex-col items-center justify-center h-full w-full text-center px-3 py-2 text-[#F7F3EC]">
          <p className="text-[10px] font-mono uppercase tracking-widest font-bold text-[#8ED6FF] mb-1">
            Context &amp; Exegesis
          </p>
          <h3 className="font-serif text-base sm:text-lg font-bold mb-2 text-[#F3CF65]">
            {passage.reference}
          </h3>
          <div className="space-y-2.5 text-center">
            <p className="font-bible text-[11px] sm:text-[13.5px] leading-[1.5]">
              {passage.contextText}
            </p>
            <p className="font-bible text-[11px] sm:text-[13.5px] leading-[1.5] opacity-90">
              {passage.exegesisText}
            </p>
          </div>
        </div>
      );
    }

    // Top face: APPLICATION (glows cleanly in isometric view & expands when clicked)
    return (
      <div className="flex flex-col items-center justify-center h-full w-full text-center px-4 py-3 text-[#FFF8E6]">
        <p className="text-[12px] sm:text-[14px] font-sans uppercase tracking-[0.22em] font-semibold text-[#F5D78E] drop-shadow-[0_0_10px_rgba(243,207,101,0.55)]">
          APPLICATION
        </p>
        {verticalFace === "top" && (
          <p className="font-serif text-[13.5px] sm:text-[16.5px] leading-[1.6] mt-3 text-white">
            {passage.applicationCue}
          </p>
        )}
      </div>
    );
  };

  // Draggable 3D topic drum geometry (center sits on the right edge so only the left arc is visible)
  const wheelCx = 300;
  const wheelCy = 230;
  const wheelInnerR = 84;
  const wheelOuterR = 202;

  return (
    <div className="w-full min-h-[calc(100dvh-120px)] lg:min-h-0 lg:h-[calc(100dvh-140px)] lg:overflow-hidden flex flex-col items-center justify-between px-3 sm:px-6 lg:px-8 py-3 sm:py-4 relative select-none overflow-x-clip text-[#F7F3EC]">
      <style>{`.stba-alcove-scroll::-webkit-scrollbar{width:5px}.stba-alcove-scroll::-webkit-scrollbar-thumb{background:rgba(243,207,101,0.35);border-radius:9999px}.stba-alcove-scroll::-webkit-scrollbar-track{background:transparent}`}</style>
      {/* Soft Radial Alcove Glow Behind Center Cube */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(ellipse at 50% 42%, rgba(28, 62, 114, 0.34) 0%, rgba(10, 22, 46, 0.85) 48%, rgba(4, 9, 20, 0.98) 100%)"
        }}
      />

      {/* Mobile Compact Topic Selector (visible on < lg screens only; widescreen uses the Right Curved Radial Wheel) */}
      <div className="flex lg:hidden items-center justify-center flex-wrap gap-1.5 w-full pb-2 z-20">
        {TOPICS.map((topic) => {
          const active = topic === selectedTopic;
          return (
            <button
              key={topic}
              type="button"
              onClick={() => handleSelectTopic(topic)}
              className={`px-3 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-all border ${
                active
                  ? "bg-[#3A2D18]/85 text-[#F7DC88] border-[#F3CF65] shadow-[0_0_12px_rgba(243,207,101,0.45)]"
                  : "bg-[#0F203A]/70 text-[#CFE6FA]/85 border-[#8AC4EA]/35 hover:border-[#8AC4EA]/70"
              }`}
            >
              {topic}
            </button>
          );
        })}
      </div>

      {/* MAIN 3-COLUMN WIDESCREEN ALCOVE: Left 3D Card Stack | Center Glowing Cube | Right Curved 3D Radial Wheel */}
      <div className="w-full max-w-[1440px] flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[300px_1fr_340px] items-center gap-6 lg:gap-4 z-10">
        {/* LEFT PANEL: Vertical scrollable stack of standalone frosted-glass Scripture cards (warm gold text) */}
        <div className="hidden lg:flex flex-col h-full min-h-0 py-4" style={{ perspective: "1000px" }}>
          <p className="text-[10px] font-mono uppercase tracking-[0.24em] text-[#E8C57B]/80 mb-3 pl-1">
            {selectedTopic} · Scriptures
          </p>
          <div
            className="stba-alcove-scroll flex-1 min-h-0 overflow-y-auto pr-2 pl-1 py-1 space-y-3.5"
            style={{ transform: "rotateY(10deg)", transformOrigin: "left center" }}
          >
            <AnimatePresence mode="popLayout">
              {topicPassages.map((card, idx) => {
                const isSelected = idx === passageIdx;
                return (
                  <motion.button
                    key={`${selectedTopic}-${card.id}`}
                    type="button"
                    layout
                    initial={{ opacity: 0, x: -28 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -28 }}
                    transition={{ duration: 0.32, delay: idx * 0.05 }}
                    whileHover={{ x: 6 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleSelectCard(idx)}
                    className="block w-full text-left rounded-2xl p-4 cursor-pointer"
                    style={{
                      background: isSelected
                        ? "linear-gradient(155deg, rgba(255,246,220,0.16) 0%, rgba(243,207,101,0.10) 55%, rgba(20,36,64,0.42) 100%)"
                        : "linear-gradient(155deg, rgba(255,255,255,0.09) 0%, rgba(150,190,230,0.05) 55%, rgba(14,28,52,0.40) 100%)",
                      backdropFilter: "blur(14px) saturate(140%)",
                      WebkitBackdropFilter: "blur(14px) saturate(140%)",
                      border: isSelected ? "1.5px solid rgba(243,207,101,0.95)" : "1px solid rgba(226,188,108,0.38)",
                      boxShadow: isSelected
                        ? "0 14px 30px rgba(0,0,0,0.5), 0 0 22px rgba(243,207,101,0.32), inset 0 1px 0 rgba(255,255,255,0.22)"
                        : "0 10px 24px rgba(0,0,0,0.42), inset 0 1px 0 rgba(255,255,255,0.12)"
                    }}
                  >
                    <p className="font-serif font-bold text-[14.5px] text-[#F3CF65] tracking-tight mb-1.5">
                      {card.reference}
                    </p>
                    <p className="font-bible text-[11.5px] leading-[1.5] text-[#EADBB4]/90 line-clamp-4">
                      {card.kjvText}
                    </p>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </div>

        {/* CENTER STAGE: Large Glowing Translucent 3D Glass Cube + Listen Pill + Context & Exegesis + Dual CTAs */}
        <div className="flex flex-col items-center justify-center relative py-2">
          {/* Subtle Side Turn Arrows + 3D Cube Viewport */}
          <div className="flex items-center justify-center gap-3 sm:gap-10 relative">
            <button
              type="button"
              onClick={turnPrev}
              className="p-2 rounded-full text-[#D9EEFF]/60 hover:text-[#F3CF65] hover:bg-white/5 transition-all cursor-pointer z-20"
              aria-label="Rotate cube left"
            >
              <ChevronLeft className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                dragStartRef.current = null;
                setDragOffsetX(0);
              }}
              className="relative flex items-center justify-center touch-pan-y cursor-grab active:cursor-grabbing my-6 sm:my-8"
              style={{
                width: `${faceSize}px`,
                height: `${faceSize}px`,
                perspective: "1200px"
              }}
            >
              {/* Radiant Cyan-White-Gold Bloom Behind Glowing Glass Cube */}
              <div
                className="pointer-events-none absolute -inset-12 rounded-full blur-3xl"
                style={{
                  background:
                    "radial-gradient(circle, rgba(190, 232, 255, 0.28) 0%, rgba(243, 207, 101, 0.16) 42%, transparent 72%)"
                }}
              />

              {/* OUTER ISOMETRIC ALCOVE CAMERA (-24deg X tilt shows APPLICATION top face cleanly!) */}
              <div
                style={{
                  width: `${faceSize}px`,
                  height: `${faceSize}px`,
                  transformStyle: "preserve-3d",
                  transform: verticalFace === "none" ? "rotateX(-24deg)" : "rotateX(0deg)",
                  transition: "transform 380ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
              >
                {/* INNER 6-SIDED GLOWING CRYSTAL CUBE */}
                <motion.div
                  animate={{
                    rotateX: cubeRotateX,
                    rotateY: cubeRotateY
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
                    const isFrontKjv = wall.id === "front";
                    const isTopApp = wall.id === "top";
                    const isPrimary = wall.id === activeFace;
                    const isClickableWall =
                      isPrimary || (verticalFace === "none" && (wall.id === "top" || wall.id === "right"));

                    return (
                      <div
                        key={wall.id}
                        onClick={
                          isTopApp
                            ? (e) => {
                                e.stopPropagation();
                                jumpToFace("top");
                              }
                            : undefined
                        }
                        className={`absolute inset-0 p-3.5 sm:p-5 overflow-hidden ${isTopApp ? "cursor-pointer" : ""}`}
                        style={{
                          transform: wall.transform,
                          pointerEvents: isClickableWall ? "auto" : "none",
                          backfaceVisibility: isTopApp ? "visible" : "hidden",
                          WebkitBackfaceVisibility: isTopApp ? "visible" : "hidden",
                          borderRadius: "10px",
                          background: isFrontKjv
                            ? "linear-gradient(150deg, rgba(242, 240, 236, 0.90) 0%, rgba(220, 224, 232, 0.82) 55%, rgba(196, 206, 220, 0.78) 100%)"
                            : isTopApp
                              ? "linear-gradient(180deg, rgba(164, 212, 248, 0.24) 0%, rgba(243, 207, 101, 0.14) 55%, rgba(28, 56, 98, 0.26) 100%)"
                              : "linear-gradient(150deg, rgba(32, 68, 114, 0.42) 0%, rgba(14, 34, 68, 0.56) 55%, rgba(10, 24, 52, 0.66) 100%)",
                          backdropFilter: isFrontKjv ? "blur(10px)" : "blur(16px) saturate(140%)",
                          WebkitBackdropFilter: isFrontKjv ? "blur(10px)" : "blur(16px) saturate(140%)",
                          border: isFrontKjv
                            ? "1.5px solid rgba(255, 245, 214, 0.95)"
                            : "1.5px solid rgba(212, 242, 255, 0.88)",
                          boxShadow: isFrontKjv
                            ? "0 0 22px rgba(255, 232, 178, 0.42), inset 0 0 0 1px rgba(255,255,255,0.9)"
                            : "0 0 24px rgba(158, 224, 255, 0.42), inset 0 0 20px rgba(190, 232, 255, 0.22)"
                        }}
                      >
                        {/* Crisp Glowing Rim Specular Highlight */}
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background: isFrontKjv
                              ? "linear-gradient(135deg, rgba(255,255,255,0.55) 0%, transparent 45%, rgba(243,207,101,0.14) 100%)"
                              : "linear-gradient(135deg, rgba(214,242,255,0.24) 0%, transparent 42%, rgba(243,207,101,0.12) 100%)"
                          }}
                        />

                        {/* Reading Timer Progress Bar on Front KJV Face */}
                        {drillTimerPhase === "reading" && wall.id === "front" && (
                          <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-1.5 bg-black/15 overflow-hidden">
                            <div
                              className="h-full transition-all duration-1000 ease-linear bg-[#B8952A]"
                              style={{
                                width: `${((readingDurationSec - drillSecondsLeft) / readingDurationSec) * 100}%`
                              }}
                            />
                          </div>
                        )}

                        <div className="relative z-10 h-full">
                          {renderFaceContent(wall.id)}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              </div>

              {/* 2D Floating "Listen to Verse" Pill anchored cleanly over the lower-right bevel (100% reliable clicks on every device!) */}
              <button
                type="button"
                onClick={handleToggleTts}
                className={`absolute -bottom-3 -right-2 sm:right-0 z-30 inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-xs font-serif font-semibold cursor-pointer transition-all hover:scale-105 active:scale-95 border backdrop-blur-md ${
                  isSpeakingTts
                    ? "bg-[#1A6B72]/95 text-white border-[#8ED6FF] shadow-[0_0_20px_rgba(142,214,255,0.55)]"
                    : "bg-[#2A2620]/85 text-[#F6EBD4] border-[#E6C574]/75 shadow-[0_8px_22px_rgba(0,0,0,0.5),0_0_14px_rgba(243,207,101,0.28)]"
                }`}
                aria-label={isSpeakingTts ? "Stop listening" : "Listen to Verse"}
              >
                {isSpeakingTts ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#8ED6FF]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#F3CF65]" />
                )}
                <span>{isSpeakingTts ? "Stop Audio" : "Listen to Verse"}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={turnNext}
              className="p-2 rounded-full text-[#D9EEFF]/60 hover:text-[#F3CF65] hover:bg-white/5 transition-all cursor-pointer z-20"
              aria-label="Rotate cube right"
            >
              <ChevronRight className="w-6 h-6 sm:w-7 sm:h-7" />
            </button>
          </div>

          {/* BOTTOM: Centered CONTEXT & EXEGESIS Label + Two Matching Dark Glass Pill Buttons */}
          <div className="flex flex-col items-center gap-4 mt-8 sm:mt-10 z-20 w-full">
            <button
              type="button"
              onClick={() => jumpToFace("bottom")}
              className={`text-xs sm:text-sm font-sans uppercase tracking-[0.22em] font-medium cursor-pointer transition-all hover:scale-105 ${
                verticalFace === "bottom"
                  ? "text-[#F3CF65] drop-shadow-[0_0_12px_rgba(243,207,101,0.6)]"
                  : "text-[#F5E9CE]/90 hover:text-[#F3CF65]"
              }`}
            >
              CONTEXT &amp; EXEGESIS
            </button>

            <div className="flex flex-nowrap items-center justify-center gap-3.5 sm:gap-5 w-full">
              {/* Left Pill: Memory Drill Start */}
              <button
                type="button"
                onClick={handleToggleDrillTimer}
                className="inline-flex items-center justify-center gap-2 px-4 sm:px-7 py-2.5 sm:py-3 rounded-full font-serif font-medium text-xs sm:text-[15px] tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98] backdrop-blur-md"
                style={{
                  background:
                    drillTimerPhase !== "idle"
                      ? "linear-gradient(180deg, rgba(30, 123, 131, 0.85) 0%, rgba(16, 76, 84, 0.92) 100%)"
                      : "linear-gradient(180deg, rgba(54, 46, 36, 0.78) 0%, rgba(34, 28, 22, 0.88) 100%)",
                  color: "#F6ECD6",
                  border:
                    drillTimerPhase !== "idle"
                      ? "1.5px solid #8ED6FF"
                      : "1.5px solid rgba(226, 188, 108, 0.65)",
                  boxShadow:
                    "inset 0 1px 1px rgba(255,255,255,0.2), 0 10px 26px rgba(0,0,0,0.5), 0 0 18px rgba(226,188,108,0.18)"
                }}
              >
                {drillTimerPhase !== "idle" ? (
                  <Square className="w-4 h-4 text-[#8ED6FF]" />
                ) : (
                  <Brain className="w-4 h-4 sm:w-5 sm:h-5 text-[#E8C57B]" />
                )}
                <span>
                  {drillTimerPhase === "reading"
                    ? `Read (${drillSecondsLeft}s) · Stop`
                    : drillTimerPhase === "readyToSpeak"
                      ? "Ready · Stop"
                      : "Memory Drill Start"}
                </span>
              </button>

              {/* Right Pill: Voice Cube Recall (pulses gold when reading finishes) */}
              <button
                type="button"
                onClick={handleToggleVoiceRecall}
                className={`inline-flex items-center justify-center gap-2 px-4 sm:px-7 py-2.5 sm:py-3 rounded-full font-serif font-medium text-xs sm:text-[15px] tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98] backdrop-blur-md ${
                  drillTimerPhase === "readyToSpeak" && !isListening
                    ? "animate-pulse ring-2 ring-[#F3CF65] ring-offset-2 ring-offset-[#071124]"
                    : ""
                }`}
                style={{
                  background: isListening
                    ? "linear-gradient(180deg, rgba(168, 34, 52, 0.85) 0%, rgba(112, 18, 34, 0.92) 100%)"
                    : "linear-gradient(180deg, rgba(32, 54, 78, 0.78) 0%, rgba(18, 34, 54, 0.88) 100%)",
                  color: "#E8F4FF",
                  border: isListening
                    ? "1.5px solid #FB7185"
                    : "1.5px solid rgba(154, 206, 240, 0.62)",
                  boxShadow: isListening
                    ? "0 0 24px rgba(251,113,133,0.45), 0 10px 26px rgba(0,0,0,0.5)"
                    : drillTimerPhase === "readyToSpeak"
                      ? "0 0 26px rgba(243,207,101,0.55), 0 10px 26px rgba(0,0,0,0.5)"
                      : "inset 0 1px 1px rgba(255,255,255,0.22), 0 10px 26px rgba(0,0,0,0.5), 0 0 18px rgba(142,214,255,0.18)"
                }}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4 text-rose-200 animate-pulse" />
                ) : (
                  <Mic className="w-4 h-4 sm:w-5 sm:h-5 text-[#CFE8FF]" />
                )}
                <span>{isListening ? "Stop Reciting" : "Voice Cube Recall"}</span>
              </button>
            </div>
          </div>

          {/* Mobile Compact Scripture Card Switcher (visible on < lg screens only) */}
          <div className="flex lg:hidden items-center justify-center gap-2 mt-5 flex-wrap z-20">
            {topicPassages.map((card, idx) => (
              <button
                key={card.id}
                type="button"
                onClick={() => handleSelectCard(idx)}
                className={`px-3 py-1 rounded-lg text-[11px] font-serif font-semibold cursor-pointer transition-all border ${
                  idx === passageIdx
                    ? "bg-[#F4EFE6] text-[#171410] border-[#F3CF65] shadow-sm"
                    : "bg-white/10 text-[#E8F4FF]/80 border-white/20"
                }`}
              >
                {card.reference}
              </button>
            ))}
          </div>
        </div>

        {/* RIGHT DIAL: Draggable 3D curved topic wheel (preserve-3d, pointer delta + velocity inertia + snap) */}
        <div className="hidden lg:flex flex-col items-end justify-center relative h-full min-h-0">
          <div
            onPointerDown={handleWheelPointerDown}
            onPointerMove={handleWheelPointerMove}
            onPointerUp={handleWheelPointerUp}
            onPointerCancel={handleWheelPointerUp}
            onWheel={handleWheelScroll}
            className={`relative w-[330px] h-[470px] touch-none ${isWheelDragging ? "cursor-grabbing" : "cursor-grab"}`}
            style={{
              transform: "perspective(1000px) rotateY(-25deg)",
              transformStyle: "preserve-3d"
            }}
            role="listbox"
            aria-label="Drag to turn topic wheel"
          >
            <svg viewBox="70 0 250 460" className="w-full h-full overflow-hidden drop-shadow-[0_14px_28px_rgba(0,0,0,0.65)]">
              <defs>
                <linearGradient id="stbaWedgeActive" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F5D782" stopOpacity="0.62" />
                  <stop offset="50%" stopColor="#B88E38" stopOpacity="0.48" />
                  <stop offset="100%" stopColor="#5C4418" stopOpacity="0.72" />
                </linearGradient>
                <linearGradient id="stbaWedgeIdle" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#8ED0F5" stopOpacity="0.30" />
                  <stop offset="55%" stopColor="#264A72" stopOpacity="0.46" />
                  <stop offset="100%" stopColor="#122642" stopOpacity="0.74" />
                </linearGradient>
                <filter id="stbaGoldGlow" x="-30%" y="-30%" width="160%" height="160%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Rotating drum of frosted wedges */}
              <g
                style={{
                  transform: `rotate(${wheelRotation}deg)`,
                  transformOrigin: `${wheelCx}px ${wheelCy}px`,
                  transformBox: "view-box",
                  transition: isWheelDragging ? "none" : "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
              >
                {Array.from({ length: WHEEL_SLOTS }).map((_, slot) => {
                  const topic = TOPICS[slot % TOPICS.length];
                  const a1 = 180 + slot * WHEEL_STEP - WHEEL_STEP / 2 + 1.6;
                  const a2 = 180 + slot * WHEEL_STEP + WHEEL_STEP / 2 - 1.6;
                  const midAngle = 180 + slot * WHEEL_STEP;
                  const midRad = (midAngle * Math.PI) / 180;
                  const labelR = (wheelInnerR + wheelOuterR) / 2 + 4;
                  const lx = wheelCx + labelR * Math.cos(midRad);
                  const ly = wheelCy + labelR * Math.sin(midRad);
                  const textRot = midAngle - 180;
                  const isActive = slot === liveActiveSlot;

                  // Depth fade: segments far from the cube-facing position recede
                  const screenAngle = ((((midAngle + wheelRotation) % 360) + 360) % 360);
                  const distFromFront = Math.abs(screenAngle - 180);
                  const depthOpacity = Math.max(0.12, Math.min(1, 1 - (distFromFront - 55) / 55));

                  return (
                    <g
                      key={slot}
                      onClick={() => handleWheelSlotClick(slot)}
                      className="cursor-pointer group"
                      filter={isActive ? "url(#stbaGoldGlow)" : undefined}
                      style={{ opacity: depthOpacity, transition: "opacity 300ms" }}
                    >
                      <path
                        d={describeWedgePath(wheelCx, wheelCy, wheelInnerR, wheelOuterR, a1, a2)}
                        fill={isActive ? "url(#stbaWedgeActive)" : "url(#stbaWedgeIdle)"}
                        stroke={isActive ? "#FCE6A2" : "rgba(226, 196, 120, 0.55)"}
                        strokeWidth={isActive ? "2.4" : "1.3"}
                        className="transition-all duration-300 group-hover:brightness-125"
                      />
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        dominantBaseline="central"
                        transform={`rotate(${textRot.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})`}
                        fill={isActive ? "#FFF7DC" : "#E4F2FF"}
                        fontSize="15"
                        fontWeight={isActive ? "700" : "500"}
                        fontFamily="Georgia, serif"
                        letterSpacing="0.03em"
                        style={{ pointerEvents: "none" }}
                      >
                        {topic}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Static glowing hub & gold selector ring */}
              <circle cx={wheelCx} cy={wheelCy} r={62} fill="rgba(14, 32, 60, 0.82)" stroke="rgba(170, 224, 255, 0.72)" strokeWidth="2.5" style={{ pointerEvents: "none" }} />
              <circle cx={wheelCx} cy={wheelCy} r={72} fill="none" stroke="rgba(243, 207, 101, 0.55)" strokeWidth="1.5" style={{ pointerEvents: "none" }} />
              <path
                d={`M ${wheelCx - wheelOuterR - 10} ${wheelCy} l 8 -6 l 0 12 z`}
                fill="#F3CF65"
                style={{ pointerEvents: "none", filter: "drop-shadow(0 0 6px rgba(243,207,101,0.8))" }}
              />
            </svg>
          </div>
          <p className="mt-1 mr-10 text-[9.5px] font-mono uppercase tracking-[0.24em] text-[#CFE6FA]/50">
            Drag to turn · {selectedTopic}
          </p>
        </div>
      </div>
    </div>
  );
};

export default VoiceCubeRecall;
