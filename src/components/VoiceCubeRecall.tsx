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
  ChevronUp,
  ChevronDown,
  Square,
  Sun,
  Moon,
  Lock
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
import { useApp } from "../context/AppContext";
import {
  FREE_TRIAL_SESSION_LIMIT,
  getFreeTrialSessionsUsed,
  incrementFreeTrialSessionsUsed
} from "../lib/freeTierLimits";
import { playHooraySound, playApplauseCheerSound, playCorrectAnswerSound } from "../utils/audioFeedback";

type CubeFaceId = "front" | "right" | "back" | "left" | "bottom" | "top";
type TopicId = "Hope" | "Faith" | "Strength" | "Peace" | "Wisdom" | "Grace" | "Prayer";

interface CubePassage {
  id: string;
  topic: TopicId;
  reference: string;
  shortTitle?: string;
  kjvText: string;
  applicationCue: string;
  contextText: string;
  exegesisText: string;
  ellenWhiteQuote: string;
  ellenWhiteSource: string;
  keywords: string[];
}

// Ordered top-to-bottom around the right curved radial wheel (Peace dead-center gold)
const TOPICS: TopicId[] = ["Hope", "Faith", "Strength", "Peace", "Wisdom", "Grace", "Prayer"];

const TOPIC_PASSAGES: Record<TopicId, CubePassage[]> = {
  Peace: [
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
    },
    {
      id: "john-14-27",
      topic: "Peace",
      reference: "John 14:27",
      kjvText:
        "Peace I leave with you, my peace I give unto you: not as the world giveth, give I unto you. Let not your heart be troubled, neither let it be afraid.",
      applicationCue:
        "Receive Christ's own tranquil presence today rather than waiting for outer circumstances to settle.",
      contextText:
        "Spoken by Jesus in the Upper Room on the night before Calvary as His farewell covenant gift.",
      exegesisText:
        "Greek eirene ('peace') paired with the emphatic 'my peace' transfers Christ's own undisturbed fellowship with the Father.",
      ellenWhiteQuote:
        "The peace of Christ is not dependent on outward conditions; it flows from an abiding trust in God.",
      ellenWhiteSource: "The Desire of Ages, p. 664",
      keywords: ["peace", "leave", "give", "world", "heart", "troubled", "afraid"]
    },
    {
      id: "psalm-4-8",
      topic: "Peace",
      reference: "Psalm 4:8",
      kjvText:
        "I will both lay me down in peace, and sleep: for thou, LORD, only makest me dwell in safety.",
      applicationCue:
        "Release the day's burdens into God's keeping tonight and rest under His watchful protection.",
      contextText:
        "David's evening psalm of calm trust even while surrounded by distress and false accusations.",
      exegesisText:
        "Hebrew beshalom ('in peace') paired with labetach ('in secure confidence') shows God Himself is our night watch.",
      ellenWhiteQuote:
        "True rest of soul comes from committing every care to the Keeper of Israel who never slumbers.",
      ellenWhiteSource: "Steps to Christ, p. 122",
      keywords: ["lay", "down", "peace", "sleep", "lord", "makest", "dwell", "safety"]
    },
    {
      id: "psalm-29-11",
      topic: "Peace",
      reference: "Psalm 29:11",
      kjvText:
        "The LORD will give strength unto his people; the LORD will bless his people with peace.",
      applicationCue:
        "Look above every storm to the sovereign King who crowns His people with quiet peace.",
      contextText:
        "Closing benediction of David's storm psalm, shifting from thunderous majesty to serene blessing.",
      exegesisText:
        "Hebrew oz (strength) and shalom (peace) form God's covenant blessing upon His worshipping people.",
      ellenWhiteQuote:
        "Above the distractions of the earth He sits enthroned; all things are open to His divine survey.",
      ellenWhiteSource: "The Ministry of Healing, p. 417",
      keywords: ["lord", "give", "strength", "people", "bless", "peace"]
    },
    {
      id: "rom-5-1",
      topic: "Peace",
      reference: "Romans 5:1",
      kjvText:
        "Therefore being justified by faith, we have peace with God through our Lord Jesus Christ.",
      applicationCue:
        "Stand confidently in Christ's justifying righteousness rather than striving to earn God's favor.",
      contextText:
        "Paul summarizes the priceless fruit of justification by faith after explaining Abraham's trust.",
      exegesisText:
        "Greek eirenen pros ton Theon ('peace toward God') declares the end of hostility through Christ's atoning blood.",
      ellenWhiteQuote:
        "By faith in Christ we are reconciled to God and enter into a peace that passes all understanding.",
      ellenWhiteSource: "Steps to Christ, p. 51",
      keywords: ["justified", "faith", "peace", "god", "lord", "jesus", "christ"]
    },
    {
      id: "psalm-119-165",
      topic: "Peace",
      reference: "Psalm 119:165",
      kjvText:
        "Great peace have they which love thy law: and nothing shall offend them.",
      applicationCue:
        "Delight in God's law as a transcript of His love, walking steadily without stumbling.",
      contextText:
        "From the grand acrostic Psalm celebrating the beauty and stability of God's written Word.",
      exegesisText:
        "Hebrew shalom rav ('abundant peace') flows directly from loving God's torah (instruction/law).",
      ellenWhiteQuote:
        "True obedience to the law of God brings enduring peace and harmony to the soul.",
      ellenWhiteSource: "Thoughts From the Mount of Blessing, p. 50",
      keywords: ["great", "peace", "love", "law", "nothing", "offend"]
    },
    {
      id: "col-3-15",
      topic: "Peace",
      reference: "Colossians 3:15",
      kjvText:
        "And let the peace of God rule in your hearts, to the which also ye are called in one body; and be ye thankful.",
      applicationCue:
        "Allow Christ's peace to act as the quiet umpire over your reactions and relationships today.",
      contextText:
        "Paul counsels believers in Colossae to clothe themselves in Christlike humility and unity.",
      exegesisText:
        "Greek brabeuo ('to act as umpire or arbiter') invites God's peace to settle every inward conflict.",
      ellenWhiteQuote:
        "When the peace of Christ rules the heart, gratitude and unity naturally follow.",
      ellenWhiteSource: "Steps to Christ, p. 122",
      keywords: ["peace", "god", "rule", "hearts", "called", "body", "thankful"]
    }
  ],
  Hope: [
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
      id: "rom-15-13",
      topic: "Hope",
      reference: "Romans 15:13",
      kjvText:
        "Now the God of hope fill you with all joy and peace in believing, that ye may abound in hope, through the power of the Holy Ghost.",
      applicationCue:
        "Ask the Holy Spirit to overflow your heart with steady hope that encourages everyone around you.",
      contextText:
        "Paul's benediction closing his appeal for joyful unity among Jewish and Gentile believers in Rome.",
      exegesisText:
        "Greek perisseuo ('to overflow abundantly') shows biblical hope is Spirit-powered confidence, not fragile optimism.",
      ellenWhiteQuote:
        "The Holy Spirit fills the trusting heart with joy, peace, and an unshakable hope in Christ.",
      ellenWhiteSource: "The Acts of the Apostles, p. 51",
      keywords: ["god", "hope", "fill", "joy", "peace", "believing", "abound", "power", "holy"]
    },
    {
      id: "heb-6-19",
      topic: "Hope",
      reference: "Hebrews 6:19",
      kjvText:
        "Which hope we have as an anchor of the soul, both sure and stedfast, and which entereth into that within the veil.",
      applicationCue:
        "Anchor your soul directly in Christ's ministry within the heavenly sanctuary whenever storms arise.",
      contextText:
        "Hebrews points believers upward to Jesus our Forerunner ministering inside the heavenly sanctuary.",
      exegesisText:
        "Greek ankyra ('anchor') cast 'within the veil' ties Christian hope to Christ's real intercession in heaven.",
      ellenWhiteQuote:
        "Our faith must enter within the veil, whither the Forerunner is for us entered.",
      ellenWhiteSource: "The Great Controversy, p. 488",
      keywords: ["hope", "anchor", "soul", "sure", "stedfast", "entereth", "within", "veil"]
    },
    {
      id: "psalm-71-5",
      topic: "Hope",
      reference: "Psalm 71:5",
      kjvText:
        "For thou art my hope, O Lord GOD: thou art my trust from my youth.",
      applicationCue:
        "Trace God's past faithfulness from your earliest years and lean on Him as your lifelong hope.",
      contextText:
        "An aging believer's psalm looking back over decades of God's sustaining providence.",
      exegesisText:
        "Hebrew tiqvah ('expectant cord of hope') and mibtach ('secure refuge') unite memory with future confidence.",
      ellenWhiteQuote:
        "We have nothing to fear for the future, except as we shall forget the way the Lord has led us.",
      ellenWhiteSource: "Life Sketches, p. 196",
      keywords: ["hope", "lord", "god", "trust", "youth"]
    },
    {
      id: "psalm-146-5",
      topic: "Hope",
      reference: "Psalm 146:5",
      kjvText:
        "Happy is he that hath the God of Jacob for his help, whose hope is in the LORD his God.",
      applicationCue:
        "Shift your reliance away from fragile human promises and place your full hope in the Creator.",
      contextText:
        "Opening of the final Hallel psalms contrasting mortal rulers with the eternal Creator who keeps truth forever.",
      exegesisText:
        "Hebrew ashrei ('deeply blessed') and seber ('watchful hope') celebrate the security of trusting YHWH.",
      ellenWhiteQuote:
        "Those who make the Lord their helper and hope will never be put to confusion.",
      ellenWhiteSource: "Prophets and Kings, p. 387",
      keywords: ["happy", "god", "jacob", "help", "hope", "lord"]
    },
    {
      id: "rom-12-12",
      topic: "Hope",
      reference: "Romans 12:12",
      kjvText:
        "Rejoicing in hope; patient in tribulation; continuing instant in prayer.",
      applicationCue:
        "Respond to today's pressures with hopeful joy, steady endurance, and persevering prayer.",
      contextText:
        "Paul's practical portrait of living-sacrifice discipleship inside the Christian community.",
      exegesisText:
        "Greek elpidi chairontes ('rejoicing in hope') fuels hypomene (patient endurance) through present trials.",
      ellenWhiteQuote:
        "Let hope illuminate the pathway through every trial, lifting the soul above discouragement.",
      ellenWhiteSource: "The Ministry of Healing, p. 241",
      keywords: ["rejoicing", "hope", "patient", "tribulation", "continuing", "instant", "prayer"]
    },
    {
      id: "lam-3-24",
      topic: "Hope",
      reference: "Lamentations 3:24",
      kjvText:
        "The LORD is my portion, saith my soul; therefore will I hope in him.",
      applicationCue:
        "Even when earthly supports fall away, declare that the LORD Himself is enough for your soul.",
      contextText:
        "Spoken by Jeremiah amid Jerusalem's ruins right after celebrating God's unfailing morning mercies.",
      exegesisText:
        "Hebrew cheleq ('inheritance/portion') echoes the Levites' calling—making YHWH Himself the ground of hope.",
      ellenWhiteQuote:
        "When every earthly stay gives way, the faithful soul finds an enduring portion in God.",
      ellenWhiteSource: "Prophets and Kings, p. 421",
      keywords: ["lord", "portion", "saith", "soul", "therefore", "hope"]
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
    },
    {
      id: "hab-2-4",
      topic: "Faith",
      reference: "Habakkuk 2:4",
      kjvText:
        "Behold, his soul which is lifted up is not upright in him: but the just shall live by his faith.",
      applicationCue:
        "Walk humbly by steady faithfulness to God's Word even when surrounding culture turns away.",
      contextText:
        "God's answer to Habakkuk's watchtower prayer on the eve of the Babylonian invasion.",
      exegesisText:
        "Hebrew emunah ('steadfast trust and faithfulness') becomes Paul's cornerstone for righteousness by faith (Rom 1:17).",
      ellenWhiteQuote:
        "The faith that works by love and purifies the soul is the lifeline of every true believer.",
      ellenWhiteSource: "Prophets and Kings, p. 386",
      keywords: ["soul", "lifted", "upright", "just", "live", "faith"]
    },
    {
      id: "2-cor-5-7",
      topic: "Faith",
      reference: "2 Corinthians 5:7",
      kjvText: "For we walk by faith, not by sight.",
      applicationCue:
        "Make today's decisions by God's unseen promises rather than fluctuating outward appearances.",
      contextText:
        "Paul encourages the Corinthian church to fix their confidence on eternal realities amid earthly weakness.",
      exegesisText:
        "Greek peripateo ('to walk as a daily way of life') contrasts trusting God's Word against living only by visible feelings.",
      ellenWhiteQuote:
        "We are to walk by faith, taking God at His word even when the path ahead is veiled.",
      ellenWhiteSource: "Steps to Christ, p. 51",
      keywords: ["walk", "faith", "not", "sight"]
    },
    {
      id: "gal-2-20",
      topic: "Faith",
      reference: "Galatians 2:20",
      kjvText:
        "I am crucified with Christ: nevertheless I live; yet not I, but Christ liveth in me: and the life which I now live in the flesh I live by the faith of the Son of God, who loved me, and gave himself for me.",
      applicationCue:
        "Surrender self completely so Christ's own indwelling faith animates your thoughts and actions today.",
      contextText:
        "Paul's personal testimony of justification and daily union with the crucified and risen Saviour.",
      exegesisText:
        "Greek pistis tou Huiou tou Theou ('the faith of the Son of God') highlights Christ's faithful life lived within the believer.",
      ellenWhiteQuote:
        "When self is crucified with Christ, His own victorious life becomes our daily experience.",
      ellenWhiteSource: "The Desire of Ages, p. 676",
      keywords: ["crucified", "christ", "live", "liveth", "flesh", "faith", "loved", "himself"]
    },
    {
      id: "heb-11-6",
      topic: "Faith",
      reference: "Hebrews 11:6",
      kjvText:
        "But without faith it is impossible to please him: for he that cometh to God must believe that he is, and that he is a rewarder of them that diligently seek him.",
      applicationCue:
        "Draw near to God earnestly today, confident that He welcomes and rewards every sincere seeker.",
      contextText:
        "Spoken right after Enoch's testimony of walking with God before his translation to heaven.",
      exegesisText:
        "Greek ekzeteo ('to seek out diligently') describes active, wholehearted communion that honors God's goodness.",
      ellenWhiteQuote:
        "God delights to honor the faith that takes Him at His word and seeks Him with the whole heart.",
      ellenWhiteSource: "Patriarchs and Prophets, p. 85",
      keywords: ["without", "faith", "impossible", "please", "believe", "rewarder", "diligently", "seek"]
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
    },
    {
      id: "exod-15-2",
      topic: "Strength",
      reference: "Exodus 15:2",
      kjvText:
        "The LORD is my strength and song, and he is become my salvation: he is my God, and I will prepare him an habitation.",
      applicationCue:
        "Turn God's past deliverances into present praise, welcoming Him as the strength of your heart.",
      contextText:
        "Sung by Moses and Israel on the eastern shore of the Red Sea after miraculous deliverance from Egypt.",
      exegesisText:
        "Hebrew ozzi vezimrat ('my strength and my song') later echoes in Revelation 15 as the song of Moses and the Lamb.",
      ellenWhiteQuote:
        "The song of deliverance at the Red Sea foreshadows the final triumph of God's redeemed people.",
      ellenWhiteSource: "Patriarchs and Prophets, p. 288",
      keywords: ["lord", "strength", "song", "salvation", "god", "prepare", "habitation"]
    },
    {
      id: "isa-12-2",
      topic: "Strength",
      reference: "Isaiah 12:2",
      kjvText:
        "Behold, God is my salvation; I will trust, and not be afraid: for the LORD JEHOVAH is my strength and my song; he also is become my salvation.",
      applicationCue:
        "Answer fear directly with praise, claiming the eternal LORD as both your strength and salvation.",
      contextText:
        "Isaiah's joyful hymn of redemption celebrating the coming Messiah and deliverance of God's people.",
      exegesisText:
        "Doubling the covenant name Yah YHWH ('LORD JEHOVAH') underscores God's inexhaustible strength.",
      ellenWhiteQuote:
        "When we trust in the Lord Jehovah as our strength, fear gives way to joyful assurance.",
      ellenWhiteSource: "Prophets and Kings, p. 729",
      keywords: ["god", "salvation", "trust", "afraid", "lord", "strength", "song"]
    },
    {
      id: "neh-8-10",
      topic: "Strength",
      reference: "Nehemiah 8:10",
      kjvText:
        "Neither be ye sorry; for the joy of the LORD is your strength.",
      applicationCue:
        "Let gratitude for God's mercy replenish your spiritual courage rather than sinking into discouragement.",
      contextText:
        "Spoken as Ezra read the Book of the Law aloud to the returned exiles weeping at the Water Gate in Jerusalem.",
      exegesisText:
        "Hebrew ma'oz ('fortress / stronghold') declares that rejoicing in God's covenant grace fortifies the soul.",
      ellenWhiteQuote:
        "Courage, hope, faith, sympathy, love, promote health and prolong life; the joy of the Lord is our strength.",
      ellenWhiteSource: "The Ministry of Healing, p. 241",
      keywords: ["neither", "sorry", "joy", "lord", "strength"]
    },
    {
      id: "psalm-73-26",
      topic: "Strength",
      reference: "Psalm 73:26",
      kjvText:
        "My flesh and my heart faileth: but God is the strength of my heart, and my portion for ever.",
      applicationCue:
        "When physical or emotional reserves run dry, lean wholly on God as the rock of your heart.",
      contextText:
        "Asaph's sanctuary breakthrough after wrestling with envy and finding eternal perspective in God's presence.",
      exegesisText:
        "Hebrew tsur lebabi ('the rock / strength of my heart') reveals God stays unshakable when human vigor fades.",
      ellenWhiteQuote:
        "In the sanctuary of God our perplexities vanish and He becomes the unfailing strength of our heart.",
      ellenWhiteSource: "Education, p. 255",
      keywords: ["flesh", "heart", "faileth", "god", "strength", "portion", "ever"]
    },
    {
      id: "psalm-27-1",
      topic: "Strength",
      reference: "Psalm 27:1",
      kjvText:
        "The LORD is my light and my salvation; whom shall I fear? the LORD is the strength of my life; of whom shall I be afraid?",
      applicationCue:
        "Face every shadow boldly today because the LORD Himself illuminates and guards your path.",
      contextText:
        "David's fearless psalm of confidence composed while surrounded by adversaries.",
      exegesisText:
        "Hebrew or (light), yesha (salvation), and ma'oz (stronghold) form a threefold shield against every fear.",
      ellenWhiteQuote:
        "Those who make the Lord their light and strength need never tremble before any earthly foe.",
      ellenWhiteSource: "Patriarchs and Prophets, p. 655",
      keywords: ["lord", "light", "salvation", "fear", "strength", "life", "afraid"]
    }
  ],
  Wisdom: [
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
      id: "prov-9-10",
      topic: "Wisdom",
      reference: "Proverbs 9:10",
      kjvText:
        "The fear of the LORD is the beginning of wisdom: and the knowledge of the holy is understanding.",
      applicationCue:
        "Begin every study and decision with humble reverence for God's holiness and authority.",
      contextText:
        "Wisdom's invitation in Proverbs contrasting reverent obedience with hollow human folly.",
      exegesisText:
        "Hebrew yir'at YHWH ('reverent awe of the LORD') is techillah—the founding principle of all true discernment.",
      ellenWhiteQuote:
        "True education and wisdom begin with a reverent knowledge of God and His character.",
      ellenWhiteSource: "Education, p. 13",
      keywords: ["fear", "lord", "beginning", "wisdom", "knowledge", "holy", "understanding"]
    },
    {
      id: "prov-2-6",
      topic: "Wisdom",
      reference: "Proverbs 2:6",
      kjvText:
        "For the LORD giveth wisdom: out of his mouth cometh knowledge and understanding.",
      applicationCue:
        "Open Scripture before consulting worldly opinions, drawing wisdom straight from God's mouth.",
      contextText:
        "Solomon promises that those who search for truth like hidden treasure receive discernment from YHWH.",
      exegesisText:
        "Hebrew chokmah (practical godly wisdom), da'at (knowledge), and tebunah (discernment) all flow from God's Word.",
      ellenWhiteQuote:
        "All true wisdom and knowledge originate in God and are revealed through His inspired Word.",
      ellenWhiteSource: "Education, p. 14",
      keywords: ["lord", "giveth", "wisdom", "mouth", "cometh", "knowledge", "understanding"]
    },
    {
      id: "prov-4-7",
      topic: "Wisdom",
      reference: "Proverbs 4:7",
      kjvText:
        "Wisdom is the principal thing; therefore get wisdom: and with all thy getting get understanding.",
      applicationCue:
        "Make prayerful Bible understanding your highest daily priority above every lesser pursuit.",
      contextText:
        "A father's earnest charge passed down across generations in Proverbs 4.",
      exegesisText:
        "Hebrew reshit chokmah ('the supreme priority is wisdom') calls believers to invest wholeheartedly in truth.",
      ellenWhiteQuote:
        "A knowledge of God and of Christ is the highest wisdom that any human being can attain.",
      ellenWhiteSource: "Counsels to Parents, Teachers, and Students, p. 422",
      keywords: ["wisdom", "principal", "thing", "therefore", "getting", "understanding"]
    },
    {
      id: "psalm-90-12",
      topic: "Wisdom",
      reference: "Psalm 90:12",
      kjvText:
        "So teach us to number our days, that we may apply our hearts unto wisdom.",
      applicationCue:
        "Invest today's hours deliberately in what matters for eternity rather than drifting through distraction.",
      contextText:
        "A prayer of Moses the man of God reflecting on human brevity beside the eternal Creator.",
      exegesisText:
        "Hebrew lebab chokmah ('a heart of wisdom') ties wise stewardship of time to humble awareness of eternity.",
      ellenWhiteQuote:
        "Our time belongs to God; every moment is His, and we are under solemn obligation to improve it to His glory.",
      ellenWhiteSource: "Christ's Object Lessons, p. 342",
      keywords: ["teach", "number", "days", "apply", "hearts", "wisdom"]
    },
    {
      id: "james-3-17",
      topic: "Wisdom",
      reference: "James 3:17",
      kjvText:
        "But the wisdom that is from above is first pure, then peaceable, gentle, and easy to be intreated, full of mercy and good fruits, without partiality, and without hypocrisy.",
      applicationCue:
        "Measure your counsel and tone today by heaven's standard: pure, peaceable, gentle, and full of mercy.",
      contextText:
        "James contrasts harsh, bitter self-ambition with the Christlike wisdom descending from heaven.",
      exegesisText:
        "Greek anothen sophia ('wisdom from above') begins with hagne (moral purity) and blossoms into gentle peacemaking.",
      ellenWhiteQuote:
        "Heavenly wisdom reveals itself in gentleness, humility, and unselfish love toward all.",
      ellenWhiteSource: "Thoughts From the Mount of Blessing, p. 28",
      keywords: ["wisdom", "above", "pure", "peaceable", "gentle", "mercy", "fruits", "hypocrisy"]
    },
    {
      id: "col-2-3",
      topic: "Wisdom",
      reference: "Colossians 2:3",
      kjvText:
        "In whom are hid all the treasures of wisdom and knowledge.",
      applicationCue:
        "Seek every answer in Christ rather than in human philosophy or speculation.",
      contextText:
        "Paul safeguards the Colossian believers against empty speculative philosophies by centering everything in Jesus.",
      exegesisText:
        "Greek thesauroi tes sophias ('storehouses of wisdom') are apokryphoi—safely treasured inside Christ for believers to discover.",
      ellenWhiteQuote:
        "In Christ are hid all the treasures of wisdom and knowledge; He is the center of all true science and Scripture.",
      ellenWhiteSource: "Education, p. 123",
      keywords: ["whom", "hid", "treasures", "wisdom", "knowledge"]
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
    },
    {
      id: "heb-4-16",
      topic: "Grace",
      reference: "Hebrews 4:16",
      kjvText:
        "Let us therefore come boldly unto the throne of grace, that we may obtain mercy, and find grace to help in time of need.",
      applicationCue:
        "Approach your sympathetic High Priest openly today for timely mercy and sustaining strength.",
      contextText:
        "Following Christ's empathy as High Priest, Hebrews invites believers straight into God's throne room.",
      exegesisText:
        "Greek parrhesia ('open, unafraid confidence') and eukairon ('well-timed help') assure timely sanctuary grace.",
      ellenWhiteQuote:
        "Through Jesus our Intercessor, the throne of grace is ever accessible to every needy soul.",
      ellenWhiteSource: "Steps to Christ, p. 97",
      keywords: ["boldly", "throne", "grace", "obtain", "mercy", "help", "need"]
    },
    {
      id: "titus-2-11-12",
      topic: "Grace",
      reference: "Titus 2:11–12",
      kjvText:
        "For the grace of God that bringeth salvation hath appeared to all men, Teaching us that, denying ungodliness and worldly lusts, we should live soberly, righteously, and godly, in this present world.",
      applicationCue:
        "Welcome God's saving grace not only to forgive your past, but to train your daily character.",
      contextText:
        "Paul shows Titus that genuine saving grace transforms conduct rather than excusing sin.",
      exegesisText:
        "Greek paideuo ('to train and mentor like a loving parent') proves grace empowers victorious godly living.",
      ellenWhiteQuote:
        "The grace of Christ does not merely pardon sin; it imparts power to overcome every temptation.",
      ellenWhiteSource: "Steps to Christ, p. 62",
      keywords: ["grace", "salvation", "appeared", "teaching", "soberly", "righteously", "godly", "world"]
    },
    {
      id: "john-1-16-17",
      topic: "Grace",
      reference: "John 1:16–17",
      kjvText:
        "And of his fulness have all we received, and grace for grace. For the law was given by Moses, but grace and truth came by Jesus Christ.",
      applicationCue:
        "Draw freshly from Christ's inexhaustible fullness today, receiving wave upon wave of His grace.",
      contextText:
        "Climax of John's prologue unveiling the incarnate Word dwelling among humanity.",
      exegesisText:
        "Greek charin anti charitos ('grace upon grace') pictures an unbroken stream of mercy replacing each spent supply.",
      ellenWhiteQuote:
        "Grace upon grace is freely bestowed upon all who receive Christ by living faith.",
      ellenWhiteSource: "The Desire of Ages, p. 176",
      keywords: ["fulness", "received", "grace", "law", "moses", "truth", "jesus", "christ"]
    },
    {
      id: "2-pet-3-18",
      topic: "Grace",
      reference: "2 Peter 3:18",
      kjvText:
        "But grow in grace, and in the knowledge of our Lord and Saviour Jesus Christ. To him be glory both now and for ever. Amen.",
      applicationCue:
        "Pursue steady daily growth in Christ's grace and personal fellowship rather than standing still.",
      contextText:
        "Peter's final inspired exhortation closing his second epistle in view of Christ's return.",
      exegesisText:
        "Greek auxanete ('keep growing continuously') pairs sanctifying grace with deepening relational knowledge of Jesus.",
      ellenWhiteQuote:
        "Sanctification is not the work of a moment, an hour, a day, but of a lifetime; we are to grow daily in grace.",
      ellenWhiteSource: "The Acts of the Apostles, p. 560",
      keywords: ["grow", "grace", "knowledge", "lord", "saviour", "jesus", "christ", "glory"]
    },
    {
      id: "psalm-84-11",
      topic: "Grace",
      reference: "Psalm 84:11",
      kjvText:
        "For the LORD God is a sun and shield: the LORD will give grace and glory: no good thing will he withhold from them that walk uprightly.",
      applicationCue:
        "Walk uprightly in confidence knowing your Sun and Shield never withholds anything truly good.",
      contextText:
        "A pilgrim psalm of the sons of Korah longing for the courts of God's sanctuary.",
      exegesisText:
        "Hebrew chen (favor/grace) and kabod (honor/glory) unite present help with eternal reward.",
      ellenWhiteQuote:
        "He who gave His only-begotten Son for us will withhold no good thing from those who walk uprightly.",
      ellenWhiteSource: "Steps to Christ, p. 96",
      keywords: ["lord", "god", "sun", "shield", "give", "grace", "glory", "withhold", "uprightly"]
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
      id: "matt-21-22",
      topic: "Prayer",
      reference: "Matthew 21:22",
      kjvText:
        "And all things, whatsoever ye shall ask in prayer, believing, ye shall receive.",
      applicationCue:
        "Lift your requests in living faith today, trusting God's wisdom and timing for every promise.",
      contextText:
        "Spoken by Jesus to His disciples on the Mount of Olives while teaching the power of believing prayer.",
      exegesisText:
        "Greek pisteuontes ('continuously believing') links prayer directly to active trust in Christ's faithfulness.",
      ellenWhiteQuote:
        "Ask in faith, nothing wavering; heaven's richest blessings respond to earnest, believing prayer.",
      ellenWhiteSource: "Christ's Object Lessons, p. 146",
      keywords: ["things", "whatsoever", "ask", "prayer", "believing", "receive"]
    },
    {
      id: "james-5-16",
      topic: "Prayer",
      reference: "James 5:16",
      kjvText:
        "Confess your faults one to another, and pray one for another, that ye may be healed. The effectual fervent prayer of a righteous man availeth much.",
      applicationCue:
        "Intercede earnestly by name for someone who needs spiritual or physical healing today.",
      contextText:
        "James closes his letter by urging humble mutual confession and persistent intercessory prayer.",
      exegesisText:
        "Greek energoumene deesis ('energetic, Spirit-empowered prayer') releases real heavenly power in human lives.",
      ellenWhiteQuote:
        "The prayer of faith is the great strength of the Christian and will assuredly prevail against Satan.",
      ellenWhiteSource: "Testimonies for the Church, Vol. 1, p. 296",
      keywords: ["confess", "faults", "pray", "healed", "effectual", "fervent", "prayer", "righteous"]
    },
    {
      id: "psalm-66-19-20",
      topic: "Prayer",
      reference: "Psalm 66:19–20",
      kjvText:
        "But verily God hath heard me; he hath attended to the voice of my prayer. Blessed be God, which hath not turned away my prayer, nor his mercy from me.",
      applicationCue:
        "Pause to thank God specifically for prayers He has already heard and answered in your life.",
      contextText:
        "A psalm of public thanksgiving testifying to God's attentive ear during deep trial.",
      exegesisText:
        "Hebrew hiqshib ('inclined His ear closely') depicts God leaning in attentively to every sincere prayer.",
      ellenWhiteQuote:
        "Not a sigh is breathed, not a pain felt, not a grief pierces the soul, but the throb vibrates to the Father's heart.",
      ellenWhiteSource: "The Desire of Ages, p. 356",
      keywords: ["verily", "god", "heard", "attended", "voice", "prayer", "blessed", "mercy"]
    },
    {
      id: "eph-6-18",
      topic: "Prayer",
      reference: "Ephesians 6:18",
      kjvText:
        "Praying always with all prayer and supplication in the Spirit, and watching thereunto with all perseverance and supplication for all saints.",
      applicationCue:
        "Keep every piece of God's spiritual armor active today through alert, Spirit-led prayer.",
      contextText:
        "Paul's climax to the Armor of God passage—making prayer the lifeline of spiritual victory.",
      exegesisText:
        "Greek proseuche (worshipful prayer) and deesis (specific petition) 'in the Spirit' empower watchful intercession.",
      ellenWhiteQuote:
        "Keep your wants, your joys, your sorrows, your cares, and your fears before God in constant prayer.",
      ellenWhiteSource: "Steps to Christ, p. 100",
      keywords: ["praying", "always", "prayer", "supplication", "spirit", "watching", "perseverance", "saints"]
    },
    {
      id: "prov-15-29",
      topic: "Prayer",
      reference: "Proverbs 15:29",
      kjvText:
        "The LORD is far from the wicked: but he heareth the prayer of the righteous.",
      applicationCue:
        "Walk honestly before God today, enjoying the closeness of a Father who listens to your prayer.",
      contextText:
        "Solomon contrasts the distance created by unrepented rebellion with the intimacy of righteous fellowship.",
      exegesisText:
        "Hebrew yishma ('hears and responds favorably') assures that prayer anchored in humble obedience is never ignored.",
      ellenWhiteQuote:
        "Every sincere prayer is heard in heaven; it may not be fluently expressed, yet if the heart is in it, it ascends to the sanctuary.",
      ellenWhiteSource: "The Desire of Ages, p. 667",
      keywords: ["lord", "wicked", "heareth", "prayer", "righteous"]
    },
    {
      id: "col-4-2",
      topic: "Prayer",
      reference: "Colossians 4:2",
      kjvText:
        "Continue in prayer, and watch in the same with thanksgiving.",
      applicationCue:
        "Stay steadfast and alert in prayer today, weaving gratitude into every petition.",
      contextText:
        "Paul's closing spiritual discipline instruction to the church at Colossae.",
      exegesisText:
        "Greek proskartereo ('devote yourself steadfastly') joins alert watchfulness (gregoreo) with grateful thanksgiving.",
      ellenWhiteQuote:
        "Unceasing prayer is the unbroken union of the soul with God, so that life from God flows into our life.",
      ellenWhiteSource: "Steps to Christ, p. 98",
      keywords: ["continue", "prayer", "watch", "same", "thanksgiving"]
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
  knowest: ["knowest", "knows", "know"],
  goest: ["goest", "goes", "go"],
  shew: ["shew", "show"],
  shalt: ["shalt", "shall", "shout", "shot"],
  wilt: ["wilt", "will"],
  thou: ["thou", "though", "you"],
  thy: ["thy", "the", "your", "die"],
  thine: ["thine", "your", "thy"],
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

/** Generate smooth rounded-corner frosted glass annular wedge SVG path */
function describeRoundedWedgePath(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startDeg: number,
  endDeg: number,
  cornerR: number = 10
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const pt = (r: number, deg: number) => [cx + r * Math.cos(toRad(deg)), cy + r * Math.sin(toRad(deg))] as const;

  const rC = Math.min(cornerR, (rOuter - rInner) * 0.28);
  const dOuter = (rC / rOuter) * (180 / Math.PI);
  const dInner = (rC / rInner) * (180 / Math.PI);

  const [oStartCornerX, oStartCornerY] = pt(rOuter, startDeg);
  const [oStartArcX, oStartArcY] = pt(rOuter, startDeg + dOuter);
  const [oEndArcX, oEndArcY] = pt(rOuter, endDeg - dOuter);
  const [oEndCornerX, oEndCornerY] = pt(rOuter, endDeg);
  const [oEndRadX, oEndRadY] = pt(rOuter - rC, endDeg);

  const [iEndRadX, iEndRadY] = pt(rInner + rC, endDeg);
  const [iEndCornerX, iEndCornerY] = pt(rInner, endDeg);
  const [iEndArcX, iEndArcY] = pt(rInner, endDeg - dInner);
  const [iStartArcX, iStartArcY] = pt(rInner, startDeg + dInner);
  const [iStartCornerX, iStartCornerY] = pt(rInner, startDeg);
  const [iStartRadX, iStartRadY] = pt(rInner + rC, startDeg);
  const [oStartRadX, oStartRadY] = pt(rOuter - rC, startDeg);

  return [
    `M ${oStartRadX.toFixed(2)} ${oStartRadY.toFixed(2)}`,
    `Q ${oStartCornerX.toFixed(2)} ${oStartCornerY.toFixed(2)} ${oStartArcX.toFixed(2)} ${oStartArcY.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 0 1 ${oEndArcX.toFixed(2)} ${oEndArcY.toFixed(2)}`,
    `Q ${oEndCornerX.toFixed(2)} ${oEndCornerY.toFixed(2)} ${oEndRadX.toFixed(2)} ${oEndRadY.toFixed(2)}`,
    `L ${iEndRadX.toFixed(2)} ${iEndRadY.toFixed(2)}`,
    `Q ${iEndCornerX.toFixed(2)} ${iEndCornerY.toFixed(2)} ${iEndArcX.toFixed(2)} ${iEndArcY.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 0 0 ${iStartArcX.toFixed(2)} ${iStartArcY.toFixed(2)}`,
    `Q ${iStartCornerX.toFixed(2)} ${iStartCornerY.toFixed(2)} ${iStartRadX.toFixed(2)} ${iStartRadY.toFixed(2)}`,
    "Z"
  ].join(" ");
}

// Staggered fan geometry for the overlapping 3D frosted/white cards on the left
const CARD_FAN_STYLES = [
  { offsetX: 6, rotateZ: -3.8 },
  { offsetX: 32, rotateZ: 2.8 },
  { offsetX: 8, rotateZ: -3.0 },
  { offsetX: 30, rotateZ: 3.2 },
  { offsetX: 6, rotateZ: -3.4 },
  { offsetX: 28, rotateZ: 2.6 },
  { offsetX: 4, rotateZ: -4.0 }
];

// SDA-aligned devotional enrichment metadata for dynamically dealt KJV Bible verses
const TOPIC_DYNAMIC_META: Record<
  TopicId,
  {
    applicationCue: string;
    contextLead: string;
    exegesisLead: string;
    egwQuote: string;
    egwSource: string;
  }
> = {
  Peace: {
    applicationCue:
      "Quiet your mind in God's presence today and let this promise of biblical peace guard your heart.",
    contextLead:
      "Drawn from the full King James Scripture witness revealing God as the true Source of peace.",
    exegesisLead:
      "Biblical shalom / eirene signifies complete covenant wholeness and reconciliation with God in Christ.",
    egwQuote:
      "Christ is the Prince of Peace, and it is His mission to restore to earth and heaven the peace that sin has broken.",
    egwSource: "Thoughts From the Mount of Blessing, p. 27"
  },
  Hope: {
    applicationCue:
      "Lift your eyes above today's uncertainties and anchor your expectancy in God's unfailing promise of hope.",
    contextLead:
      "Drawn from the full King James Scripture witness pointing believers toward God's sure covenant future.",
    exegesisLead:
      "Biblical tiqvah / elpis describes confident, anchored expectation grounded in God's written Word.",
    egwQuote:
      "The hope set before us in the gospel is an anchor of the soul, both sure and steadfast.",
    egwSource: "The Acts of the Apostles, p. 518"
  },
  Faith: {
    applicationCue:
      "Take God strictly at His written Word today and walk forward in active, obedient faith.",
    contextLead:
      "Drawn from the full King James Scripture witness unfolding how saving faith trusts and obeys God.",
    exegesisLead:
      "Biblical emunah / pistis unites living reliance on Christ with steadfast loyalty to God's truth.",
    egwQuote:
      "Faith is taking God at His word, believing that He will fulfill every promise He has made.",
    egwSource: "Education, p. 253"
  },
  Strength: {
    applicationCue:
      "Exchange human weariness for God's sustaining might by leaning directly on this Scripture today.",
    contextLead:
      "Drawn from the full King James Scripture witness magnifying the LORD as our unfailing fortress.",
    exegesisLead:
      "Biblical oz / dynamis affirms that spiritual endurance flows from union with the Creator, not self-effort.",
    egwQuote:
      "Our strength is in God alone; He gives power to the faint and increases strength to those who have no might.",
    egwSource: "Prophets and Kings, p. 316"
  },
  Wisdom: {
    applicationCue:
      "Apply this inspired word of wisdom to your choices today, testing every step by Scripture.",
    contextLead:
      "Drawn from the full King James Scripture witness showing that true discernment begins with God's Word.",
    exegesisLead:
      "Biblical chokmah / sophia represents practical, reverent skill in living harmoniously with God's will.",
    egwQuote:
      "A single sentence of Scripture is of more value than ten thousand of man's ideas or arguments.",
    egwSource: "The Ministry of Healing, p. 462"
  },
  Grace: {
    applicationCue:
      "Receive Christ's free, empowering grace today—both pardoning guilt and renewing your character.",
    contextLead:
      "Drawn from the full King James Scripture witness celebrating God's unmerited covenant favor in Christ.",
    exegesisLead:
      "Biblical chen / charis reveals God's active, transforming mercy freely bestowed through Jesus our High Priest.",
    egwQuote:
      "Grace is an attribute of God exercised toward undeserving human beings—bringing pardon and power to obey.",
    egwSource: "Steps to Christ, p. 62"
  },
  Prayer: {
    applicationCue:
      "Turn this verse directly into personal conversation with your Heavenly Father today.",
    contextLead:
      "Drawn from the full King James Scripture witness inviting believers into bold, continual communion with God.",
    exegesisLead:
      "Biblical tephillah / proseuche portrays prayer as the living breath of the soul entering God's sanctuary.",
    egwQuote:
      "Prayer is the key in the hand of faith to unlock heaven's storehouse, where are treasured the boundless resources of Omnipotence.",
    egwSource: "Steps to Christ, p. 94"
  }
};

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Organic natural walnut wood grain CSS backdrop for Day Mode (horizontal grain, zero vertical plank seams)
const DAY_WOOD_GRAIN_BG =
  "radial-gradient(ellipse 75% 65% at 50% 44%, rgba(255, 224, 174, 0.16) 0%, rgba(72, 42, 20, 0.42) 68%, rgba(36, 20, 9, 0.78) 100%), repeating-linear-gradient(178deg, rgba(255, 228, 186, 0.045) 0px, rgba(255, 228, 186, 0.045) 2px, transparent 2px, transparent 9px, rgba(38, 20, 8, 0.09) 9px, rgba(38, 20, 8, 0.09) 12px, transparent 12px, transparent 22px), repeating-linear-gradient(182deg, rgba(168, 114, 62, 0.08) 0px, transparent 6px, rgba(64, 34, 14, 0.08) 16px, transparent 28px), linear-gradient(180deg, #6E4728 0%, #59371D 48%, #472B16 100%)";

const NIGHT_ALCOVE_BG =
  "radial-gradient(ellipse 68% 62% at 50% 45%, #142B50 0%, #0A1830 44%, #050C1B 80%, #020610 100%)";

export const VoiceCubeRecall: React.FC = () => {
  const { playCubeTurn, playVoiceStart, playVoiceStop, triggerHaptic } = useCardSoundEffects();
  const { user, hasTierAccess, openUpgradeModal } = useApp();
  const hasScholarAccess = hasTierAccess("Scholar");
  const trialUserKey = user?.id || user?.email || "guest";
  const [voiceCubeSessionsUsed, setVoiceCubeSessionsUsed] = useState<number>(() =>
    getFreeTrialSessionsUsed("voice_cube_recall", trialUserKey)
  );
  useEffect(() => {
    setVoiceCubeSessionsUsed(getFreeTrialSessionsUsed("voice_cube_recall", trialUserKey));
  }, [trialUserKey]);
  const isVoiceCubeLocked = !hasScholarAccess && voiceCubeSessionsUsed >= FREE_TRIAL_SESSION_LIMIT;

  const consumeVoiceCubeTrialOrLock = useCallback((): boolean => {
    if (hasScholarAccess) return true;
    const usedNow = getFreeTrialSessionsUsed("voice_cube_recall", trialUserKey);
    setVoiceCubeSessionsUsed(usedNow);
    if (usedNow >= FREE_TRIAL_SESSION_LIMIT) {
      openUpgradeModal("Scholar", "Unlimited Voice Cube Recall Sessions");
      return false;
    }
    const nextUsed = incrementFreeTrialSessionsUsed("voice_cube_recall", trialUserKey);
    setVoiceCubeSessionsUsed(nextUsed);
    return true;
  }, [hasScholarAccess, openUpgradeModal, trialUserKey]);

  // Theme toggle (Night navy alcove default matching concept art; Day warm natural wood grain)
  const [themeMode, setThemeMode] = useState<"night" | "day">("night");
  const isNight = themeMode === "night";

  // Topic & Dynamic 7-Card Deck state (Clicking an already-active topic deals 7 fresh KJV verses with that exact word!)
  const [selectedTopic, setSelectedTopic] = useState<TopicId>("Peace");
  const [activeDeck, setActiveDeck] = useState<CubePassage[]>(() => TOPIC_PASSAGES["Peace"]);
  const [deckGeneration, setDeckGeneration] = useState<number>(0);
  const topicPoolCacheRef = useRef<Partial<Record<TopicId, CubePassage[]>>>({});
  const topicPageRef = useRef<Partial<Record<TopicId, number>>>({});
  const seenRefsByTopicRef = useRef<Partial<Record<TopicId, Set<string>>>>({});
  const topicPassages = activeDeck;
  const [passageIdx, setPassageIdx] = useState(0);
  const passage = topicPassages[passageIdx] || topicPassages[0];

  const loadTopicCorpusPool = useCallback(async (topic: TopicId, pageToLoad: number): Promise<CubePassage[]> => {
    try {
      const res = await apiFetch("/api/study/topic-theme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: topic.toLowerCase(), page: pageToLoad, limit: 30 })
      });
      if (!res.ok) return [];
      const data = await res.json();
      const rawVerses = Array.isArray(data?.verses) ? data.verses : [];
      const wordRegex = new RegExp(`\\b${topic}\\b`, "i");
      const meta = TOPIC_DYNAMIC_META[topic];
      const existingPool = topicPoolCacheRef.current[topic] || [];
      const existingRefSet = new Set([
        ...TOPIC_PASSAGES[topic].map((p) => p.reference.toLowerCase()),
        ...existingPool.map((p) => p.reference.toLowerCase())
      ]);

      const parsed: CubePassage[] = [];
      for (const v of rawVerses) {
        const ref = String(v?.reference || "").trim();
        const kjv = String(v?.text?.KJV || v?.text || "").replace(/\s+/g, " ").trim();
        if (!ref || !kjv) continue;
        if (kjv.length < 34 || kjv.length > 245) continue;
        if (!wordRegex.test(kjv)) continue;
        if (existingRefSet.has(ref.toLowerCase())) continue;
        existingRefSet.add(ref.toLowerCase());
        const words = kjv
          .toLowerCase()
          .replace(/[^a-z\s]/g, " ")
          .split(/\s+/)
          .filter((w) => w.length > 3);
        parsed.push({
          id: `${topic.toLowerCase()}-dyn-${ref.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          topic,
          reference: ref,
          kjvText: kjv,
          applicationCue: meta.applicationCue,
          contextText: `${ref} — ${meta.contextLead}`,
          exegesisText: meta.exegesisLead,
          ellenWhiteQuote: meta.egwQuote,
          ellenWhiteSource: meta.egwSource,
          keywords: Array.from(new Set(words)).slice(0, 8)
        });
      }

      const merged = [...existingPool, ...parsed];
      topicPoolCacheRef.current[topic] = merged;
      topicPageRef.current[topic] = pageToLoad;
      return merged;
    } catch {
      return topicPoolCacheRef.current[topic] || [];
    }
  }, []);

  // Pre-warm the full KJV corpus pool for the current topic so repeated topic clicks deal 7 fresh verses in 0ms!
  useEffect(() => {
    if (!topicPoolCacheRef.current[selectedTopic] || (topicPoolCacheRef.current[selectedTopic]?.length || 0) < 14) {
      loadTopicCorpusPool(selectedTopic, 1).then((firstPool) => {
        if (firstPool.length < 21) {
          loadTopicCorpusPool(selectedTopic, 2);
        }
      });
    }
  }, [selectedTopic, loadTopicCorpusPool]);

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

  // Viewport-aware cube sizing so BOTH desktop & mobile stay 100% locked inside viewport with generous arrow spacing
  const computeFaceSize = () => {
    if (typeof window === "undefined") return 280;
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (w < 640) {
      return Math.max(184, Math.min(230, Math.floor((h - 365) * 0.72), Math.floor(w - 126)));
    }
    if (w < 1024) {
      return Math.max(220, Math.min(266, Math.floor((h - 350) * 0.68)));
    }
    return Math.max(276, Math.min(322, Math.floor((h - 260) * 0.64), Math.floor((w - 750) * 0.56)));
  };

  const [faceSize, setFaceSize] = useState<number>(computeFaceSize);
  useEffect(() => {
    const onResize = () => setFaceSize(computeFaceSize());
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

  // Cube horizontal swipe tracking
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

  // Hard-lock document & body scroll/bounce so the viewport stays completely still while interacting
  useEffect(() => {
    if (typeof document === "undefined") return;
    const html = document.documentElement;
    const body = document.body;
    const mainEl = document.querySelector("main") as HTMLElement | null;

    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehavior;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    const prevBodyBg = body.style.background;
    const prevMainBg = mainEl ? mainEl.style.backgroundColor : "";

    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    body.style.background = isNight ? NIGHT_ALCOVE_BG : DAY_WOOD_GRAIN_BG;
    if (mainEl) mainEl.style.backgroundColor = "transparent";

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehavior = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
      body.style.background = prevBodyBg;
      if (mainEl) mainEl.style.backgroundColor = prevMainBg;
    };
  }, [isNight]);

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
    () => ({ type: "spring" as const, stiffness: 215, damping: 24, mass: 0.9 }),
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

  // Deal a fresh random batch of 7 KJV verses explicitly containing the topic word
  const dealFreshTopicDeck = useCallback(
    async (topic: TopicId) => {
      let pool = topicPoolCacheRef.current[topic] || [];
      const nextPage = (topicPageRef.current[topic] || 0) + 1;
      if (pool.length < 14) {
        pool = await loadTopicCorpusPool(topic, nextPage);
      } else {
        // Quietly top up next page in background for endless non-repeating discovery
        loadTopicCorpusPool(topic, nextPage);
      }

      const fullPool = [...TOPIC_PASSAGES[topic], ...pool];
      const seen = seenRefsByTopicRef.current[topic] || new Set<string>(
        activeDeck.map((p) => p.reference.toLowerCase())
      );
      seenRefsByTopicRef.current[topic] = seen;

      let candidates = fullPool.filter((p) => !seen.has(p.reference.toLowerCase()));
      if (candidates.length < 7) {
        // Reset cycle once all discovered verses have been reviewed, excluding only the currently shown 7
        const currentSet = new Set(activeDeck.map((p) => p.reference.toLowerCase()));
        seen.clear();
        candidates = fullPool.filter((p) => !currentSet.has(p.reference.toLowerCase()));
        if (candidates.length < 7) candidates = fullPool;
      }

      const freshSeven = shuffleArray(candidates).slice(0, 7);
      freshSeven.forEach((p) => seen.add(p.reference.toLowerCase()));

      playCubeTurn("y", 1);
      setActiveDeck(freshSeven);
      setDeckGeneration((g) => g + 1);
      setPassageIdx(0);
      setDrillTimerPhase("idle");
      setVerticalFace("none");
      setTurnIndex((prev) => prev - (((prev % 4) + 4) % 4) + 4);
    },
    [activeDeck, loadTopicCorpusPool, playCubeTurn]
  );

  // Select topic from right radial wheel or mobile strip -> swaps left cards & spins cube smoothly.
  // Clicking the SAME active topic again deals 7 fresh random KJV verses containing that topic word!
  const handleSelectTopic = useCallback(
    (topic: TopicId, cycleIfSame: boolean = false) => {
      if (topic === selectedTopic) {
        if (cycleIfSame) {
          void dealFreshTopicDeck(topic);
        }
        return;
      }
      playCubeTurn("y", 1);
      setSelectedTopic(topic);
      setActiveDeck(TOPIC_PASSAGES[topic]);
      setDeckGeneration((g) => g + 1);
      seenRefsByTopicRef.current[topic] = new Set(
        TOPIC_PASSAGES[topic].map((p) => p.reference.toLowerCase())
      );
      setPassageIdx(0);
      setDrillTimerPhase("idle");
      setVerticalFace("none");
      setTurnIndex((prev) => prev - (((prev % 4) + 4) % 4) + 4);
    },
    [dealFreshTopicDeck, playCubeTurn, selectedTopic]
  );

  // ===== Draggable & Clickable 3D StudyWheel (pointer angle + velocity inertia + snap + reliable click) =====
  // Order top-to-bottom: Hope (top) -> Faith -> Strength -> Peace (center 180deg gold) -> Wisdom -> Grace -> Prayer (bottom)
  const WHEEL_SLOTS = TOPICS.length * 2;
  const WHEEL_STEP = 360 / WHEEL_SLOTS;
  const [wheelRotation, setWheelRotation] = useState<number>(
    () => TOPICS.indexOf("Peace") * WHEEL_STEP
  );
  const [isWheelDragging, setIsWheelDragging] = useState(false);
  const wheelRotationRef = useRef(wheelRotation);
  useEffect(() => {
    wheelRotationRef.current = wheelRotation;
  }, [wheelRotation]);

  const wheelSvgRef = useRef<SVGSVGElement | null>(null);
  const wheelDragRef = useRef<{
    pointerId: number;
    captured: boolean;
    lastAngle: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    moved: number;
    clickedSlot: number | null;
  } | null>(null);
  const lastWheelScrollRef = useRef(0);

  const wheelCx = 320;
  const wheelCy = 240;
  const wheelInnerR = 88;
  const wheelOuterR = 212;

  const slotFromRotation = useCallback(
    (rot: number) => ((Math.round(rot / WHEEL_STEP) % WHEEL_SLOTS) + WHEEL_SLOTS) % WHEEL_SLOTS,
    [WHEEL_SLOTS, WHEEL_STEP]
  );
  const liveActiveSlot = slotFromRotation(wheelRotation);

  const snapWheelTo = useCallback(
    (rot: number, cycleIfSame: boolean = false) => {
      const slot = Math.round(rot / WHEEL_STEP);
      const snapped = slot * WHEEL_STEP;
      setWheelRotation(snapped);
      const idx = ((slot % WHEEL_SLOTS) + WHEEL_SLOTS) % WHEEL_SLOTS;
      handleSelectTopic(TOPICS[idx % TOPICS.length], cycleIfSame);
    },
    [WHEEL_SLOTS, WHEEL_STEP, handleSelectTopic]
  );

  const rotateToWheelSlot = useCallback(
    (slot: number) => {
      const current = wheelRotationRef.current;
      const target = slot * WHEEL_STEP;
      const diff = ((((target - current + 180) % 360) + 360) % 360) - 180;
      triggerHaptic(8);
      snapWheelTo(current + diff, true);
    },
    [WHEEL_STEP, snapWheelTo, triggerHaptic]
  );

  const getPointerAngleAroundHub = (clientX: number, clientY: number) => {
    const svg = wheelSvgRef.current;
    if (!svg) return 0;
    const rect = svg.getBoundingClientRect();
    const hubX = rect.left + ((wheelCx - 74) / 266) * rect.width;
    const hubY = rect.top + (wheelCy / 480) * rect.height;
    return (Math.atan2(clientY - hubY, clientX - hubX) * 180) / Math.PI;
  };

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const slotEl = (e.target as Element | null)?.closest?.("[data-wheel-slot]");
    const clickedSlotAttr = slotEl?.getAttribute("data-wheel-slot");
    const clickedSlot =
      clickedSlotAttr !== null && clickedSlotAttr !== undefined ? Number(clickedSlotAttr) : null;

    wheelDragRef.current = {
      pointerId: e.pointerId,
      captured: false,
      lastAngle: getPointerAngleAroundHub(e.clientX, e.clientY),
      lastY: e.clientY,
      lastTime: performance.now(),
      velocity: 0,
      moved: 0,
      clickedSlot
    };
  };

  const handleWheelPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = wheelDragRef.current;
    if (!d) return;
    e.stopPropagation();

    const now = performance.now();
    const dy = e.clientY - d.lastY;
    const currentAngle = getPointerAngleAroundHub(e.clientX, e.clientY);
    let dAngle = currentAngle - d.lastAngle;
    if (dAngle > 180) dAngle -= 360;
    if (dAngle < -180) dAngle += 360;

    d.moved += Math.abs(dy) + Math.abs(dAngle * 1.4);

    if (!d.captured && d.moved > 7) {
      d.captured = true;
      setIsWheelDragging(true);
      try {
        e.currentTarget.setPointerCapture(d.pointerId);
      } catch {}
    }

    if (d.captured) {
      const dt = Math.max(1, now - d.lastTime);
      const deltaDeg = dAngle * 1.05;
      d.velocity = deltaDeg / dt;
      setWheelRotation((prev) => prev + deltaDeg);
    }

    d.lastAngle = currentAngle;
    d.lastY = e.clientY;
    d.lastTime = now;
  };

  const handleWheelPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = wheelDragRef.current;
    wheelDragRef.current = null;
    if (d?.captured) {
      try {
        e.currentTarget.releasePointerCapture(d.pointerId);
      } catch {}
    }
    setIsWheelDragging(false);
    if (!d) return;

    // Clean click on any topic label/wedge rotates that topic to active gold and refreshes all left cards!
    if (d.moved <= 7 && d.clickedSlot !== null) {
      rotateToWheelSlot(d.clickedSlot);
      return;
    }

    let finalRot = wheelRotationRef.current;
    if (Math.abs(d.velocity) > 0.04) {
      finalRot += d.velocity * 210;
    }
    triggerHaptic(10);
    snapWheelTo(finalRot);
  };

  const handleWheelScroll = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const now = performance.now();
    if (now - lastWheelScrollRef.current < 220 || Math.abs(e.deltaY) < 4) return;
    lastWheelScrollRef.current = now;
    snapWheelTo(wheelRotationRef.current + (e.deltaY > 0 ? WHEEL_STEP : -WHEEL_STEP));
  };

  // Sync wheel rotation when topic changes from mobile topic rail
  useEffect(() => {
    if (isWheelDragging) return;
    const currentTopic = TOPICS[slotFromRotation(wheelRotationRef.current) % TOPICS.length];
    if (currentTopic === selectedTopic) return;
    const topicIdx = TOPICS.indexOf(selectedTopic);
    const current = wheelRotationRef.current;
    let best = current;
    let bestDist = Infinity;
    for (const slot of [topicIdx, topicIdx + TOPICS.length]) {
      const target = slot * WHEEL_STEP;
      const diff = ((((target - current + 180) % 360) + 360) % 360) - 180;
      if (Math.abs(diff) < bestDist) {
        bestDist = Math.abs(diff);
        best = current + diff;
      }
    }
    setWheelRotation(best);
  }, [selectedTopic, isWheelDragging, slotFromRotation, WHEEL_STEP]);

  // Select card from left 3D overlapping stack or mobile deck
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
    if (!consumeVoiceCubeTrialOrLock()) return;
    setMatchedWordIndices(new Set());
    setGradedResult("none");
    setRetryWordIdx(null);
    celebratedRef.current = false;
    setDrillSecondsLeft(readingDurationSec);
    setDrillTimerPhase("reading");
    jumpToFace("front");
  }, [consumeVoiceCubeTrialOrLock, drillTimerPhase, jumpToFace, readingDurationSec]);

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

  // Instant Listen to Verse (JennyNeural + 2.5s browser SpeechSynthesis watchdog fallback)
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

  // Voice Cube Recall button: rotates straight to Speak Verse and silently activates speech-to-text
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

    if (!consumeVoiceCubeTrialOrLock()) return;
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
    consumeVoiceCubeTrialOrLock,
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

  const handleCubePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement)?.closest?.("button, input")) return;
    dragStartRef.current = { x: e.clientX, time: performance.now() };
    triggerHaptic(8);
  };

  const handleCubePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const dx = Math.max(-90, Math.min(90, e.clientX - dragStartRef.current.x));
    setDragOffsetX(dx);
  };

  const handleCubePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    setDragOffsetX(0);
    if (!start) return;
    const dx = e.clientX - start.x;
    const dt = Math.max(1, performance.now() - start.time);
    const vx = Math.abs(dx) / dt;
    if (Math.abs(dx) >= 48 || vx >= 0.42) {
      if (dx < 0) turnNext();
      else turnPrev();
    }
  };

  const halfSize = faceSize / 2;

  // Centered frontal 3D crystal lock (-16deg X, -16deg Y):
  // Keeps text 96% straight-on and effortlessly readable while showcasing clear glowing 3D top & right crystal glass depth!
  const outerPitchX = verticalFace !== "none" ? 0 : -16;
  const cubeRotateX =
    verticalFace === "top" ? -90 : verticalFace === "bottom" ? 90 : 0;
  const cubeRotateY =
    verticalFace === "none" ? -16 - turnIndex * 90 + dragOffsetX * 0.28 : 0;

  const renderFaceContent = (face: CubeFaceId) => {
    // FRONT FACE: Elevated Scripture reference at top + generous left/right padding so verses flow gracefully vertically!
    if (face === "front") {
      const len = passage.kjvText.length;
      const isShortVerse = len <= 115;
      const isLongVerse = len > 190;
      return (
        <div
          className={`h-full w-full rounded-[18px] sm:rounded-[22px] pt-5 sm:pt-7 pb-4 sm:pb-6 flex flex-col items-center justify-start text-center relative overflow-hidden ${
            isShortVerse
              ? "px-4 sm:px-6"
              : isLongVerse
                ? "px-3 sm:px-4"
                : "px-3.5 sm:px-5"
          }`}
          style={{
            background:
              "linear-gradient(158deg, rgba(232, 238, 246, 0.84) 0%, rgba(196, 208, 224, 0.73) 56%, rgba(148, 168, 196, 0.58) 100%)",
            border: "1.2px solid rgba(255, 255, 255, 0.68)",
            boxShadow:
              "inset 0 1px 12px rgba(255,255,255,0.58), inset 0 -14px 26px rgba(18,38,72,0.22)"
          }}
        >
          <h3 className="font-serif text-[16px] sm:text-[20px] font-bold tracking-tight mb-3 sm:mb-4 text-[#10141C] shrink-0">
            {passage.shortTitle || passage.reference}
          </h3>
          <p
            className={`font-bible text-center text-[#141923] overflow-y-auto stba-no-scrollbar my-auto ${
              isShortVerse
                ? "text-[13px] sm:text-[16.5px] leading-[1.58] sm:leading-[1.65]"
                : isLongVerse
                  ? "text-[11px] sm:text-[13.5px] leading-[1.46] sm:leading-[1.52]"
                  : "text-[12px] sm:text-[15px] leading-[1.52] sm:leading-[1.6]"
            }`}
          >
            {passage.kjvText}
          </p>
        </div>
      );
    }

    // RIGHT FACE: Bold Scripture Reference (with crystal refraction depth when glimpsed on the right side!)
    if (face === "right") {
      const isRightFocused = activeFace === "right";
      return (
        <div
          className="h-full w-full rounded-[16px] sm:rounded-[20px] px-4 sm:px-6 py-4 flex flex-col items-center justify-center text-center relative overflow-hidden"
          style={{
            background:
              "linear-gradient(145deg, rgba(36, 76, 122, 0.36) 0%, rgba(14, 34, 68, 0.56) 55%, rgba(8, 22, 48, 0.70) 100%)",
            border: "1px solid rgba(210, 242, 255, 0.52)",
            boxShadow: "inset 0 0 24px rgba(142, 214, 255, 0.24)"
          }}
        >
          {isRightFocused ? (
            <div className="flex flex-col items-center justify-center gap-2.5">
              <p className="text-[10px] font-mono uppercase tracking-[0.22em] text-[#9EDBFF]/85">
                {selectedTopic}
              </p>
              <h3 className="font-serif text-[22px] sm:text-[28px] font-bold tracking-tight text-white whitespace-nowrap">
                {passage.reference}
              </h3>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div
                className="w-[70%] h-[70%] rounded-full"
                style={{
                  background:
                    "radial-gradient(circle at 46% 44%, rgba(230, 250, 255, 0.42) 0%, rgba(132, 214, 255, 0.24) 40%, transparent 74%)",
                  border: "1px solid rgba(216, 246, 255, 0.36)"
                }}
              />
            </div>
          )}
        </div>
      );
    }

    // BACK FACE: Speak Verse (first & last word anchors, live emerald fill, clickable red strikethrough retry)
    if (face === "back") {
      return (
        <div
          className="h-full w-full rounded-[16px] sm:rounded-[20px] px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col items-center justify-between text-center text-[#F7F3EC]"
          style={{
            background:
              "linear-gradient(155deg, rgba(22, 48, 86, 0.76) 0%, rgba(10, 24, 52, 0.88) 100%)",
            border: "1px solid rgba(212, 242, 255, 0.54)"
          }}
        >
          <div className="flex items-center justify-center gap-2">
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] font-bold text-[#F5D782]">
              Speak Verse
            </p>
            {gradedResult === "perfect" && (
              <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-emerald-500/25 text-emerald-300 border border-emerald-400/50">
                Great Job!
              </span>
            )}
          </div>

          <div className="my-auto flex flex-wrap items-center justify-center gap-x-1 gap-y-1 font-bible text-[11.5px] sm:text-[14.5px] leading-[1.5] max-h-[74%] overflow-y-auto overscroll-contain touch-pan-y px-1">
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
                  className="inline-block w-4 sm:w-6 border-b border-[#F3CF65]/55"
                  aria-hidden="true"
                >
                  &nbsp;
                </span>
              );
            })}
          </div>

          <p className="text-[10px] font-mono text-[#D9EEFF]/85">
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

    // LEFT FACE: Ellen White Quote
    if (face === "left") {
      return (
        <div
          className="h-full w-full rounded-[16px] sm:rounded-[20px] px-4 sm:px-5 py-4 flex flex-col items-center justify-between text-center text-[#FFF9EC]"
          style={{
            background:
              "linear-gradient(155deg, rgba(28, 52, 88, 0.76) 0%, rgba(12, 26, 52, 0.88) 100%)",
            border: "1px solid rgba(243, 207, 101, 0.56)"
          }}
        >
          <p className="text-[10px] font-mono uppercase tracking-[0.22em] font-bold text-[#F5D782]">
            Ellen White
          </p>
          <p className="font-serif italic text-[12.5px] sm:text-[16px] leading-[1.56] my-auto">
            “{passage.ellenWhiteQuote}”
          </p>
          <p className="text-[10.5px] sm:text-[12.5px] font-serif font-bold text-[#9EDBFF]">
            {passage.ellenWhiteSource}
          </p>
        </div>
      );
    }

    // BOTTOM FACE: Context & Exegesis
    if (face === "bottom") {
      return (
        <div
          className="h-full w-full rounded-[16px] sm:rounded-[20px] px-4 sm:px-5 py-4 flex flex-col items-center justify-center text-center text-[#F7F3EC]"
          style={{
            background:
              "linear-gradient(155deg, rgba(24, 50, 88, 0.78) 0%, rgba(10, 24, 50, 0.90) 100%)",
            border: "1px solid rgba(243, 207, 101, 0.56)"
          }}
        >
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] font-bold text-[#9EDBFF] mb-1">
            Context &amp; Exegesis
          </p>
          <h3 className="font-serif text-[14.5px] sm:text-[18px] font-bold mb-2 text-[#F5D782]">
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

    // TOP FACE: Clean luminous optical glass crown at rest; expands cleanly to show Application when tilted open
    return (
      <div
        className="h-full w-full rounded-[16px] sm:rounded-[20px] px-4 sm:px-5 py-4 flex flex-col items-center justify-center text-center relative"
        style={{
          background:
            verticalFace === "top"
              ? "linear-gradient(155deg, rgba(24, 50, 88, 0.80) 0%, rgba(10, 24, 50, 0.90) 100%)"
              : "radial-gradient(circle, rgba(212, 240, 255, 0.24) 0%, rgba(140, 198, 242, 0.12) 56%, transparent 100%)",
          border:
            verticalFace === "top"
              ? "1px solid rgba(243, 207, 101, 0.6)"
              : "1px solid rgba(226, 246, 255, 0.45)"
        }}
      >
        {verticalFace === "top" ? (
          <>
            <p className="text-[10.5px] font-mono uppercase tracking-[0.22em] font-bold text-[#F5D782] mb-2">
              Application
            </p>
            <p className="font-serif text-[13px] sm:text-[16px] leading-[1.58] text-white">
              {passage.applicationCue}
            </p>
          </>
        ) : (
          <div
            className="pointer-events-none w-[72%] h-[72%] rounded-full"
            style={{
              border: "1.2px solid rgba(232, 248, 255, 0.55)",
              boxShadow:
                "0 0 22px rgba(186, 234, 255, 0.42), inset 0 0 14px rgba(255, 255, 255, 0.22)"
            }}
          />
        )}
      </div>
    );
  };

  return (
    <div
      className="w-full h-full overflow-hidden relative select-none flex flex-col justify-between text-[#F7F3EC] transition-[background] duration-500"
      style={{
        overscrollBehavior: "none",
        touchAction: "none",
        background: isNight ? NIGHT_ALCOVE_BG : DAY_WOOD_GRAIN_BG
      }}
    >
      <style>{`
        .stba-alcove-scroll { scrollbar-width: thin; scrollbar-color: rgba(243,207,101,0.32) transparent; }
        .stba-alcove-scroll::-webkit-scrollbar { width: 4px; height: 4px; }
        .stba-alcove-scroll::-webkit-scrollbar-thumb { background: rgba(243,207,101,0.35); border-radius: 9999px; }
        .stba-alcove-scroll::-webkit-scrollbar-track { background: transparent; }
        .stba-no-scrollbar::-webkit-scrollbar { display: none; }
        .stba-no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
        .stba-wheel-svg g:focus, .stba-wheel-svg g:focus-visible { outline: none !important; }
      `}</style>

      {/* Subtle Ambient Alcove Top Rim & Fine Texture */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: isNight
            ? "radial-gradient(rgba(255,255,255,0.03) 1px, transparent 0), radial-gradient(ellipse 52% 28% at 50% 0%, rgba(164, 214, 255, 0.09) 0%, transparent 72%)"
            : "radial-gradient(ellipse 60% 34% at 50% 0%, rgba(255, 224, 170, 0.14) 0%, transparent 74%)",
          backgroundSize: isNight ? "18px 18px, 100% 100%" : "100% 100%"
        }}
      />

      {/* TOP-RIGHT CLEAN UTILITY PAIR: Trial Badge (Free Tier) + Listen to Verse + Day/Night Theme Toggle */}
      <div className="absolute top-2.5 right-3 z-40 flex items-center gap-2">
        {!hasScholarAccess && (
          <button
            type="button"
            onClick={() => openUpgradeModal("Scholar", "Unlimited Voice Cube Recall Sessions")}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[10.5px] sm:text-[11px] font-mono font-bold cursor-pointer transition-all hover:scale-105 active:scale-95 backdrop-blur-md"
            style={{
              background: isVoiceCubeLocked
                ? "linear-gradient(180deg, rgba(168, 122, 34, 0.35) 0%, rgba(72, 48, 16, 0.86) 100%)"
                : "linear-gradient(180deg, rgba(22, 42, 72, 0.78) 0%, rgba(10, 22, 42, 0.88) 100%)",
              color: isVoiceCubeLocked ? "#FCE5A2" : "#DCEBFF",
              border: isVoiceCubeLocked
                ? "1px solid rgba(246, 215, 130, 0.85)"
                : "1px solid rgba(223, 197, 123, 0.42)",
              boxShadow: "0 4px 14px rgba(0, 0, 0, 0.42)"
            }}
            title="Upgrade to Scholar for unlimited Voice Cube Recall sessions"
          >
            {isVoiceCubeLocked && <Lock className="w-3 h-3 text-[#F6D67E]" />}
            <span>
              {isVoiceCubeLocked
                ? `${FREE_TRIAL_SESSION_LIMIT}/${FREE_TRIAL_SESSION_LIMIT} Free · Upgrade`
                : `${Math.max(0, FREE_TRIAL_SESSION_LIMIT - voiceCubeSessionsUsed)}/${FREE_TRIAL_SESSION_LIMIT} Free Left`}
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={handleToggleTts}
          className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-sans font-semibold cursor-pointer transition-all hover:scale-105 active:scale-95 backdrop-blur-md"
          style={{
            background: isSpeakingTts
              ? "linear-gradient(180deg, rgba(24, 118, 128, 0.92) 0%, rgba(12, 68, 78, 0.96) 100%)"
              : isNight
                ? "linear-gradient(180deg, rgba(58, 50, 38, 0.80) 0%, rgba(32, 26, 20, 0.90) 100%)"
                : "linear-gradient(180deg, rgba(46, 30, 18, 0.78) 0%, rgba(28, 18, 10, 0.88) 100%)",
            color: "#F8EED8",
            border: isSpeakingTts
              ? "1px solid #9AE0FF"
              : "1px solid rgba(236, 204, 134, 0.65)",
            boxShadow: isSpeakingTts
              ? "0 0 18px rgba(154, 224, 255, 0.55)"
              : "0 4px 14px rgba(0, 0, 0, 0.42)"
          }}
          aria-label={isSpeakingTts ? "Stop listening" : "Listen to Verse"}
        >
          {isSpeakingTts ? (
            <VolumeX className="w-3.5 h-3.5 text-[#9AE0FF]" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-[#F6D67E]" />
          )}
          <span>{isSpeakingTts ? "Stop" : "Listen"}</span>
        </button>

        <button
          type="button"
          onClick={() => setThemeMode((prev) => (prev === "night" ? "day" : "night"))}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-sans font-semibold cursor-pointer transition-all hover:scale-105 active:scale-95 backdrop-blur-md"
          style={{
            background: isNight
              ? "linear-gradient(180deg, rgba(22, 42, 72, 0.78) 0%, rgba(10, 22, 42, 0.88) 100%)"
              : "linear-gradient(180deg, rgba(72, 44, 22, 0.80) 0%, rgba(42, 24, 12, 0.90) 100%)",
            color: "#F6E9CE",
            border: "1px solid rgba(223, 197, 123, 0.48)",
            boxShadow: "0 4px 14px rgba(0, 0, 0, 0.42)"
          }}
          aria-label={isNight ? "Switch to Day Wood Theme" : "Switch to Night Alcove Theme"}
          title={isNight ? "Switch to Day Mode" : "Switch to Night Mode"}
        >
          {isNight ? (
            <Sun className="w-3.5 h-3.5 text-[#F6D67E]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#9EDBFF]" />
          )}
          <span className="hidden sm:inline">{isNight ? "Day" : "Night"}</span>
        </button>
      </div>

      {/* MOBILE TOP TOPIC RAIL (< lg only; spacious tap targets instead of a tiny squished wheel) */}
      <div
        className="flex lg:hidden items-center gap-1.5 w-full pt-[58px] pb-1 px-3 overflow-x-auto stba-no-scrollbar shrink-0 z-20"
        style={{ touchAction: "pan-x", overscrollBehaviorX: "contain" }}
      >
        {TOPICS.map((topic) => {
          const active = topic === selectedTopic;
          return (
            <button
              key={topic}
              type="button"
              onClick={() => handleSelectTopic(topic, true)}
              className={`shrink-0 px-3 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-all border ${
                active
                  ? "bg-[#4A3818]/90 text-[#FCE5A2] border-[#F6D782] shadow-[0_0_14px_rgba(243,207,101,0.48)]"
                  : isNight
                    ? "bg-[#112544]/75 text-[#D8ECFF]/85 border-[#8BC6EC]/35 hover:border-[#8BC6EC]/70"
                    : "bg-[#2C1B0E]/75 text-[#F4E3C5]/85 border-[#DFC57B]/35 hover:border-[#F6D782]"
              }`}
            >
              {topic}
            </button>
          );
        })}
      </div>

      {/* MAIN FULL-VIEWPORT 3-COLUMN WIDESCREEN ALCOVE */}
      <div className="w-full flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[380px_1fr_320px] xl:grid-cols-[430px_1fr_355px] items-center relative z-10 overflow-hidden">
        {/* LEFT PANEL (Desktop): Taller Portrait Frosted-Glass Cards Strictly Sequenced Bottom-Frontmost -> Top-Backmost (Zero Right-Edge Clipping!) */}
        <div
          className="hidden lg:flex flex-col justify-center h-full min-h-0 pl-2 xl:pl-4 pr-0 pt-10 pb-4 overflow-visible"
          style={{ perspective: "1100px" }}
        >
          <div
            className="stba-alcove-scroll w-full max-h-full overflow-y-auto overscroll-contain touch-pan-y py-6 pl-14 pr-14 xl:pl-28 xl:pr-16"
            style={{
              transform: "rotateY(14deg)",
              transformOrigin: "left center"
            }}
          >
            <AnimatePresence mode="wait">
              <motion.div
                key={`${selectedTopic}-${deckGeneration}`}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                transition={{ duration: 0.24, ease: "easeOut" }}
              >
              {topicPassages.map((card, idx) => {
                const isSelected = idx === passageIdx;
                const fan = CARD_FAN_STYLES[idx % CARD_FAN_STYLES.length];
                // Strict sequential z-order: top card is furthest back (10), each card below sits cleanly in front of the one above it, bottom card frontmost!
                const sequentialZ = 10 + idx * 10;
                const baseX = fan.offsetX + (isSelected ? 10 : 0);
                return (
                  <motion.button
                    key={`${selectedTopic}-${card.id}`}
                    type="button"
                    initial={{ opacity: 0, x: baseX - 24, rotate: fan.rotateZ }}
                    animate={{
                      opacity: 1,
                      x: baseX,
                      y: 0,
                      rotate: fan.rotateZ
                    }}
                    transition={{
                      opacity: { duration: 0.26, delay: idx * 0.03 },
                      x: { type: "spring", stiffness: 420, damping: 30, mass: 0.6 },
                      y: { type: "spring", stiffness: 420, damping: 30, mass: 0.6 },
                      rotate: { type: "spring", stiffness: 380, damping: 28 }
                    }}
                    whileHover={{
                      x: baseX + 14,
                      y: -5,
                      transition: { type: "spring", stiffness: 460, damping: 28, mass: 0.55 }
                    }}
                    whileTap={{ scale: 0.99 }}
                    onClick={() => handleSelectCard(idx)}
                    className={`block w-[178px] xl:w-[192px] h-[206px] xl:h-[220px] text-left rounded-[16px] px-4 xl:px-5 pt-3 pb-4 cursor-pointer relative flex flex-col justify-start overflow-hidden transition-shadow focus:outline-none ${
                      idx > 0 ? "-mt-[154px] xl:-mt-[164px]" : ""
                    }`}
                    style={{
                      zIndex: sequentialZ,
                      willChange: "transform",
                      background: isSelected
                        ? "linear-gradient(162deg, rgba(242, 244, 248, 0.92) 0%, rgba(210, 218, 232, 0.80) 56%, rgba(154, 172, 198, 0.62) 100%)"
                        : "linear-gradient(162deg, rgba(228, 234, 242, 0.82) 0%, rgba(186, 198, 216, 0.68) 56%, rgba(124, 144, 172, 0.48) 100%)",
                      backdropFilter: "blur(14px) saturate(130%)",
                      WebkitBackdropFilter: "blur(14px) saturate(130%)",
                      border: isSelected
                        ? "1.5px solid rgba(248, 218, 128, 0.98)"
                        : "1px solid rgba(226, 206, 160, 0.72)",
                      boxShadow: isSelected
                        ? "0 16px 30px rgba(0,0,0,0.58), 0 0 24px rgba(245, 206, 108, 0.48), inset 0 1px 0 rgba(255,255,255,0.82)"
                        : "0 14px 26px rgba(0,0,0,0.50), inset 0 1px 0 rgba(255,255,255,0.52)"
                    }}
                  >
                    {/* Signature Inner Thin Warm-Gold Double Frame */}
                    <div
                      className="pointer-events-none absolute inset-[5px] rounded-[11px]"
                      style={{
                        border: isSelected
                          ? "1px solid rgba(218, 174, 78, 0.90)"
                          : "1px solid rgba(214, 184, 118, 0.56)"
                      }}
                    />
                    <p className="relative z-10 font-serif font-bold text-[14px] xl:text-[15px] text-[#12161E] tracking-tight mb-1.5 text-center shrink-0">
                      {card.shortTitle || card.reference}
                    </p>
                    <p className="relative z-10 font-bible text-[11px] xl:text-[11.5px] leading-[1.45] text-[#1A202B] line-clamp-7">
                      {card.kjvText}
                    </p>
                  </motion.button>
                );
              })}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        {/* CENTER STAGE: APPLICATION + Up Arrow | Larger Flanking Arrows + Centered 3D Glass Cube | Down Arrow + CONTEXT & EXEGESIS + Dual Pills */}
        <div className="flex flex-col items-center justify-center h-full min-h-0 px-2 sm:px-6 -mt-8 sm:-mt-7 lg:-mt-6 relative">
          {/* TOP HEADER + LARGER UPWARD NAVIGATION ARROW (raised higher to give the larger cube clean headroom) */}
          <button
            type="button"
            onClick={() => jumpToFace("top")}
            className={`group flex flex-col items-center gap-1.5 sm:gap-2 mb-4 sm:mb-5 cursor-pointer transition-all hover:scale-105 active:scale-95 z-20 ${
              verticalFace === "top" ? "text-[#FCE5A2]" : "text-[#F6E2B0] hover:text-white"
            }`}
            aria-label="Tilt cube up to Application"
          >
            <span
              className="text-[13px] sm:text-[16px] font-sans uppercase tracking-[0.22em] font-semibold"
              style={{
                textShadow:
                  verticalFace === "top"
                    ? "0 0 16px rgba(245, 206, 108, 0.78)"
                    : "0 0 10px rgba(245, 206, 108, 0.38)"
              }}
            >
              APPLICATION
            </span>
            <ChevronUp
              strokeWidth={2.2}
              className="w-8 h-8 sm:w-10 sm:h-10 text-[#D9EEFF]/85 group-hover:text-[#F5D782] transition-colors drop-shadow-[0_0_10px_rgba(164,224,255,0.5)]"
            />
          </button>

          {/* CENTER ROW: Generously Spaced Larger Left Arrow | Centered 3D Crystal Cube | Larger Right Arrow */}
          <div className="flex items-center justify-center gap-7 sm:gap-14 relative">
            <button
              type="button"
              onClick={turnPrev}
              className="p-2 sm:p-3 rounded-full text-[#D9EEFF]/85 hover:text-[#F5D782] hover:bg-white/10 transition-all hover:scale-110 active:scale-95 cursor-pointer z-20"
              aria-label="Rotate cube left"
            >
              <ChevronLeft
                strokeWidth={2.2}
                className="w-9 h-9 sm:w-11 sm:h-11 drop-shadow-[0_0_10px_rgba(164,224,255,0.48)]"
              />
            </button>

            <div
              onPointerDown={handleCubePointerDown}
              onPointerMove={handleCubePointerMove}
              onPointerUp={handleCubePointerUp}
              onPointerLeave={() => {
                dragStartRef.current = null;
                setDragOffsetX(0);
              }}
              className="relative flex items-center justify-center cursor-grab active:cursor-grabbing"
              style={{
                width: `${faceSize}px`,
                height: `${faceSize}px`,
                perspective: "1250px",
                touchAction: "none"
              }}
            >
              {/* Soft Luminous White-Gold & Cyan Alcove Bloom Behind Cube */}
              <div
                className="pointer-events-none absolute -inset-12 rounded-full blur-3xl"
                style={{
                  background: isNight
                    ? "radial-gradient(circle, rgba(202, 238, 255, 0.28) 0%, rgba(246, 212, 122, 0.16) 44%, transparent 72%)"
                    : "radial-gradient(circle, rgba(255, 234, 186, 0.28) 0%, rgba(246, 206, 118, 0.14) 44%, transparent 72%)"
                }}
              />

              {/* OUTER SUBTLE 3D CAMERA PITCH (-12deg X keeps cube locked center while showing clear 3D crystal depth!) */}
              <div
                style={{
                  width: `${faceSize}px`,
                  height: `${faceSize}px`,
                  transformStyle: "preserve-3d",
                  transform: `rotateX(${outerPitchX}deg)`,
                  transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
              >
                {/* INNER 6-SIDED GLOWING CRYSTAL GLASS CUBE */}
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
                    const isFront = wall.id === "front";
                    const isTop = wall.id === "top";
                    const isPrimary = wall.id === activeFace;
                    const isClickableWall = isPrimary || (verticalFace === "none" && isTop);

                    const isSideForeshortened = !isPrimary && !isFront;
                    const rimStroke = isFront ? "rgba(255, 248, 224, 0.94)" : "rgba(218, 244, 255, 0.88)";
                    const haloStroke = isFront ? "rgba(255, 220, 146, 0.62)" : "rgba(154, 226, 255, 0.56)";
                    // Compensate stroke thickness on foreshortened 3D planes (top/side) so projected screen width stays >=1px & silky smooth!
                    const coreStrokeWidth = isTop ? 1.25 : isSideForeshortened ? 1.15 : 0.6;
                    const glowStrokeWidth = isTop ? 2.6 : isSideForeshortened ? 2.3 : 1.7;

                    return (
                      <div
                        key={wall.id}
                        onClick={
                          isTop
                            ? (e) => {
                                e.stopPropagation();
                                jumpToFace("top");
                              }
                            : undefined
                        }
                        className={`absolute inset-0 p-2.5 sm:p-3 overflow-visible ${isTop ? "cursor-pointer" : ""}`}
                        style={{
                          transform: wall.transform,
                          pointerEvents: isClickableWall ? "auto" : "none",
                          backfaceVisibility: isTop ? "visible" : "hidden",
                          WebkitBackfaceVisibility: isTop ? "visible" : "hidden",
                          background: "transparent",
                          border: "none",
                          boxShadow: "none",
                          outline: "1px solid transparent",
                          willChange: "transform"
                        }}
                      >
                        {/* Inset Translucent Glass Body (sits 2.5px inside quad so raw 3D polygon edge is 100% transparent & invisible!) */}
                        <div
                          className="pointer-events-none absolute inset-[2.5px] rounded-[7px]"
                          style={{
                            background: isTop
                              ? "linear-gradient(180deg, rgba(164, 214, 252, 0.22) 0%, rgba(112, 172, 224, 0.14) 54%, rgba(246, 216, 134, 0.14) 100%)"
                              : "linear-gradient(145deg, rgba(196, 232, 255, 0.18) 0%, rgba(26, 56, 98, 0.26) 60%, rgba(10, 26, 54, 0.36) 100%)",
                            backdropFilter: isPrimary ? "blur(8px)" : "none",
                            WebkitBackdropFilter: isPrimary ? "blur(8px)" : "none"
                          }}
                        />

                        {/* Anti-Aliased Vector Crystal Edge Rim (SVG geometricPrecision eliminates stair-step jaggedness on tilted 3D planes!) */}
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          shapeRendering="geometricPrecision"
                          className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
                        >
                          <rect
                            x="1.4"
                            y="1.4"
                            width="97.2"
                            height="97.2"
                            rx="2.4"
                            fill="none"
                            stroke={haloStroke}
                            strokeWidth={glowStrokeWidth}
                            style={{ filter: "blur(1.8px)" }}
                          />
                          <rect
                            x="1.4"
                            y="1.4"
                            width="97.2"
                            height="97.2"
                            rx="2.4"
                            fill="none"
                            stroke={rimStroke}
                            strokeWidth={coreStrokeWidth}
                          />
                        </svg>

                        {/* Specular diagonal crystal reflection */}
                        <div
                          className="pointer-events-none absolute inset-[3px] rounded-[6px]"
                          style={{
                            background: isFront
                              ? "linear-gradient(132deg, rgba(255,255,255,0.38) 0%, transparent 38%, rgba(246,210,118,0.14) 100%)"
                              : "linear-gradient(132deg, rgba(218,246,255,0.24) 0%, transparent 40%, rgba(246,210,118,0.10) 100%)"
                          }}
                        />

                        {/* Reading Timer Progress Bar on Front KJV Face */}
                        {drillTimerPhase === "reading" && isFront && (
                          <div className="pointer-events-none absolute bottom-[3px] left-[3px] right-[3px] h-1.5 rounded-b-[6px] bg-black/20 overflow-hidden z-20">
                            <div
                              className="h-full transition-all duration-1000 ease-linear bg-[#F3CF65]"
                              style={{
                                width: `${((readingDurationSec - drillSecondsLeft) / readingDurationSec) * 100}%`
                              }}
                            />
                          </div>
                        )}

                        <div className="relative z-10 h-full w-full">
                          {renderFaceContent(wall.id)}
                        </div>
                      </div>
                    );
                  })}
                </motion.div>
              </div>
            </div>

            <button
              type="button"
              onClick={turnNext}
              className="p-2 sm:p-3 rounded-full text-[#D9EEFF]/85 hover:text-[#F5D782] hover:bg-white/10 transition-all hover:scale-110 active:scale-95 cursor-pointer z-20"
              aria-label="Rotate cube right"
            >
              <ChevronRight
                strokeWidth={2.2}
                className="w-9 h-9 sm:w-11 sm:h-11 drop-shadow-[0_0_10px_rgba(164,224,255,0.48)]"
              />
            </button>
          </div>

          {/* BOTTOM: Clean Clearance Below Tilted Cube -> Larger Downward Arrow -> Breathable CONTEXT & EXEGESIS -> Dual Pill Buttons */}
          <div className="flex flex-col items-center mt-11 sm:mt-16 lg:mt-20 z-20 w-full">
            <button
              type="button"
              onClick={() => jumpToFace("bottom")}
              className={`group flex flex-col items-center gap-2 cursor-pointer transition-all hover:scale-105 active:scale-95 ${
                verticalFace === "bottom"
                  ? "text-[#FCE5A2]"
                  : "text-[#F6E2B0] hover:text-white"
              }`}
              aria-label="Tilt cube down to Context & Exegesis"
            >
              <ChevronDown
                strokeWidth={2.2}
                className="w-8 h-8 sm:w-10 sm:h-10 text-[#D9EEFF]/85 group-hover:text-[#F5D782] transition-colors drop-shadow-[0_0_10px_rgba(164,224,255,0.5)]"
              />
              <span
                className="text-[12.5px] sm:text-[15px] font-sans uppercase tracking-[0.2em] font-semibold"
                style={{
                  textShadow:
                    verticalFace === "bottom"
                      ? "0 0 16px rgba(245, 206, 108, 0.78)"
                      : "0 0 10px rgba(245, 206, 108, 0.38)"
                }}
              >
                CONTEXT &amp; EXEGESIS
              </span>
            </button>

            <div className="flex flex-nowrap items-center justify-center gap-3 sm:gap-5 w-full px-2 mt-5 sm:mt-7">
              {/* Left Pill: Memory Drill Start */}
              <button
                type="button"
                onClick={handleToggleDrillTimer}
                className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-7 py-2 sm:py-2.5 rounded-full font-sans font-normal text-[12px] sm:text-[15px] tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98] backdrop-blur-md"
                style={{
                  background:
                    drillTimerPhase !== "idle"
                      ? "linear-gradient(180deg, rgba(28, 118, 128, 0.85) 0%, rgba(14, 72, 82, 0.92) 100%)"
                      : "linear-gradient(180deg, rgba(64, 52, 38, 0.76) 0%, rgba(30, 24, 18, 0.90) 100%)",
                  color: "#F5E9D0",
                  border:
                    drillTimerPhase !== "idle"
                      ? "1.2px solid #9AE0FF"
                      : "1.2px solid rgba(232, 194, 118, 0.68)",
                  boxShadow:
                    "inset 0 1px 1px rgba(255,255,255,0.22), 0 10px 26px rgba(0,0,0,0.52), 0 0 18px rgba(232,194,118,0.18)"
                }}
              >
                {drillTimerPhase !== "idle" ? (
                  <Square className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#9AE0FF]" />
                ) : (
                  <Brain className="w-4 h-4 sm:w-[19px] sm:h-[19px] text-[#EACBA0]" />
                )}
                <span className="tabular-nums">
                  {drillTimerPhase === "reading"
                    ? `Read (${drillSecondsLeft}s) · Stop`
                    : drillTimerPhase === "readyToSpeak"
                      ? "Ready · Stop"
                      : "Memory Drill Start"}
                </span>
              </button>

              {/* Right Pill: Voice Cube Recall (pulses gold when Memory Drill finishes reading) */}
              <button
                type="button"
                onClick={handleToggleVoiceRecall}
                className={`inline-flex items-center justify-center gap-2 px-3.5 sm:px-7 py-2 sm:py-2.5 rounded-full font-sans font-normal text-[12px] sm:text-[15px] tracking-wide whitespace-nowrap cursor-pointer transition-all hover:scale-[1.03] active:scale-[0.98] backdrop-blur-md ${
                  drillTimerPhase === "readyToSpeak" && !isListening
                    ? "animate-pulse ring-2 ring-[#F5D782] ring-offset-2 ring-offset-[#071124]"
                    : ""
                }`}
                style={{
                  background: isListening
                    ? "linear-gradient(180deg, rgba(168, 34, 52, 0.86) 0%, rgba(112, 18, 34, 0.94) 100%)"
                    : "linear-gradient(180deg, rgba(38, 60, 84, 0.76) 0%, rgba(18, 32, 50, 0.90) 100%)",
                  color: "#E8F4FF",
                  border: isListening
                    ? "1.2px solid #FB7185"
                    : "1.2px solid rgba(168, 212, 238, 0.66)",
                  boxShadow: isListening
                    ? "0 0 24px rgba(251,113,133,0.48), 0 10px 26px rgba(0,0,0,0.52)"
                    : drillTimerPhase === "readyToSpeak"
                      ? "0 0 26px rgba(245,215,130,0.58), 0 10px 26px rgba(0,0,0,0.52)"
                      : "inset 0 1px 1px rgba(255,255,255,0.22), 0 10px 26px rgba(0,0,0,0.52), 0 0 18px rgba(154,218,255,0.18)"
                }}
              >
                {isVoiceCubeLocked ? (
                  <Lock className="w-4 h-4 text-[#F6D67E]" />
                ) : isListening ? (
                  <MicOff className="w-4 h-4 text-rose-200 animate-pulse" />
                ) : (
                  <Mic className="w-4 h-4 sm:w-[19px] sm:h-[19px] text-[#D8EEFF]" />
                )}
                <span>
                  {isVoiceCubeLocked
                    ? "Upgrade to Scholar"
                    : isListening
                      ? "Stop Reciting"
                      : "Voice Cube Recall"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT DIAL (Desktop): Rounded Frosted-Glass Draggable & Clickable 3D Radial Topic Wheel */}
        <div className="hidden lg:flex items-center justify-end relative h-full min-h-0 overflow-hidden">
          <div
            onPointerDown={handleWheelPointerDown}
            onPointerMove={handleWheelPointerMove}
            onPointerUp={handleWheelPointerUp}
            onPointerCancel={handleWheelPointerUp}
            onWheel={handleWheelScroll}
            className={`relative w-[315px] xl:w-[355px] h-[480px] xl:h-[530px] -mr-2 touch-none ${
              isWheelDragging ? "cursor-grabbing" : "cursor-grab"
            }`}
            style={{
              transform: "perspective(1100px) rotateY(-18deg)",
              transformOrigin: "right center",
              transformStyle: "preserve-3d"
            }}
            role="listbox"
            aria-label="Click or drag topic wheel"
          >
            <svg
              ref={wheelSvgRef}
              viewBox="74 0 266 480"
              className="stba-wheel-svg w-full h-full overflow-visible drop-shadow-[0_18px_32px_rgba(0,0,0,0.72)]"
            >
              <defs>
                {/* Radiant Champagne-Gold Active Frosted Wedge */}
                <linearGradient id="stbaWedgeActive" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FCE79D" stopOpacity="0.68" />
                  <stop offset="45%" stopColor="#C89B42" stopOpacity="0.46" />
                  <stop offset="100%" stopColor="#5C441A" stopOpacity="0.72" />
                </linearGradient>

                {/* Cool Frosted Slate-Cyan Idle Glass Wedge */}
                <linearGradient id="stbaWedgeIdle" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#9ED8FA" stopOpacity="0.34" />
                  <stop offset="48%" stopColor="#355C84" stopOpacity="0.44" />
                  <stop offset="100%" stopColor="#142945" stopOpacity="0.74" />
                </linearGradient>

                {/* Subtle Warm-Amber Secondary Sheen */}
                <linearGradient id="stbaWedgeWarm" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#F2CE84" stopOpacity="0.46" />
                  <stop offset="52%" stopColor="#7C633A" stopOpacity="0.42" />
                  <stop offset="100%" stopColor="#262528" stopOpacity="0.72" />
                </linearGradient>

                {/* Glass Inner Bevel Top Specular Highlight */}
                <linearGradient id="stbaBevelSpecular" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.36" />
                  <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.06" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.18" />
                </linearGradient>

                {/* Outer Faint Golden Halo Track */}
                <linearGradient id="stbaOuterHalo" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F5D782" stopOpacity="0.10" />
                  <stop offset="50%" stopColor="#F5D782" stopOpacity="0.48" />
                  <stop offset="100%" stopColor="#F5D782" stopOpacity="0.10" />
                </linearGradient>

                <filter id="stbaActiveGlow" x="-35%" y="-35%" width="170%" height="170%">
                  <feGaussianBlur stdDeviation="5.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>

                <filter id="stbaHubGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Delicate Outer Golden Halo Ring Framing the Wheel Arc */}
              <circle
                cx={wheelCx}
                cy={wheelCy}
                r={wheelOuterR + 12}
                fill="none"
                stroke="url(#stbaOuterHalo)"
                strokeWidth="1.4"
                style={{ pointerEvents: "none" }}
              />

              {/* Rotating Drum of Rounded Frosted-Glass Wedges */}
              <g
                style={{
                  transform: `rotate(${wheelRotation}deg)`,
                  transformOrigin: `${wheelCx}px ${wheelCy}px`,
                  transformBox: "view-box",
                  transition: isWheelDragging
                    ? "none"
                    : "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
              >
                {Array.from({ length: WHEEL_SLOTS }).map((_, slot) => {
                  const topic = TOPICS[slot % TOPICS.length];
                  const midAngle = 180 - slot * WHEEL_STEP;
                  const a1 = midAngle - WHEEL_STEP / 2 + 1.8;
                  const a2 = midAngle + WHEEL_STEP / 2 - 1.8;
                  const midRad = (midAngle * Math.PI) / 180;
                  const labelR = (wheelInnerR + wheelOuterR) / 2 + 5;
                  const lx = wheelCx + labelR * Math.cos(midRad);
                  const ly = wheelCy + labelR * Math.sin(midRad);
                  const textRot = midAngle - 180;
                  const isActive = slot === liveActiveSlot;
                  const isWarmTint = topic === "Faith" || topic === "Grace";

                  const screenAngle = ((((midAngle + wheelRotation) % 360) + 360) % 360);
                  const distFromFront = Math.abs(screenAngle - 180);
                  // Show ONLY the clean 7-wedge front crescent (Hope -> Peace -> Prayer) with zero ghostly duplicate wedges peeking at top/bottom
                  const depthOpacity = distFromFront > 88 ? 0 : Math.max(0, Math.min(1, 1 - (distFromFront - 78) / 10));
                  const isInteractive = depthOpacity > 0.2;

                  return (
                    <g
                      key={slot}
                      data-wheel-slot={slot}
                      role="option"
                      aria-selected={isActive}
                      tabIndex={isInteractive ? 0 : -1}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          rotateToWheelSlot(slot);
                        }
                      }}
                      className={
                        isInteractive
                          ? "cursor-pointer group outline-none focus:outline-none focus-visible:outline-none"
                          : "pointer-events-none outline-none"
                      }
                      filter={isActive ? "url(#stbaActiveGlow)" : undefined}
                      style={{
                        opacity: depthOpacity,
                        transition: isWheelDragging ? "none" : "opacity 260ms ease"
                      }}
                    >
                      <path
                        d={describeRoundedWedgePath(wheelCx, wheelCy, wheelInnerR, wheelOuterR, a1, a2, 11)}
                        fill={
                          isActive
                            ? "url(#stbaWedgeActive)"
                            : isWarmTint
                              ? "url(#stbaWedgeWarm)"
                              : "url(#stbaWedgeIdle)"
                        }
                        stroke={
                          isActive
                            ? "#FFF0B8"
                            : isWarmTint
                              ? "rgba(242, 206, 130, 0.78)"
                              : "rgba(182, 228, 255, 0.74)"
                        }
                        strokeWidth={isActive ? "2.4" : "1.6"}
                        className="transition-all duration-250 group-hover:brightness-125"
                      />
                      <path
                        d={describeRoundedWedgePath(
                          wheelCx,
                          wheelCy,
                          wheelInnerR + 4,
                          wheelOuterR - 4,
                          a1 + 0.9,
                          a2 - 0.9,
                          8
                        )}
                        fill="url(#stbaBevelSpecular)"
                        stroke="rgba(255, 255, 255, 0.24)"
                        strokeWidth="0.8"
                        style={{ pointerEvents: "none" }}
                      />
                      <text
                        x={lx}
                        y={ly}
                        textAnchor="middle"
                        dominantBaseline="central"
                        transform={`rotate(${textRot.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})`}
                        fill={isActive ? "#FFF7DC" : "#E8F3FF"}
                        fontSize={isActive ? "17.5" : "15.5"}
                        fontWeight={isActive ? "600" : "400"}
                        fontFamily="Inter, -apple-system, BlinkMacSystemFont, sans-serif"
                        letterSpacing="0.02em"
                        style={{
                          pointerEvents: "none",
                          textShadow: isActive
                            ? "0 0 12px rgba(255, 232, 160, 0.7)"
                            : "0 1px 4px rgba(0, 0, 0, 0.65)"
                        }}
                      >
                        {topic}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Glowing Multi-Ring Frosted Glass Center Hub */}
              <g filter="url(#stbaHubGlow)" style={{ pointerEvents: "none" }}>
                <circle
                  cx={wheelCx}
                  cy={wheelCy}
                  r={76}
                  fill="rgba(10, 24, 46, 0.88)"
                  stroke="#F7D982"
                  strokeWidth="2.8"
                />
                <circle
                  cx={wheelCx}
                  cy={wheelCy}
                  r={64}
                  fill="rgba(18, 42, 74, 0.82)"
                  stroke="rgba(168, 224, 255, 0.88)"
                  strokeWidth="2"
                />
                <circle
                  cx={wheelCx}
                  cy={wheelCy}
                  r={52}
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.22)"
                  strokeWidth="1"
                />
              </g>
            </svg>
          </div>
        </div>
      </div>

      {/* MOBILE BOTTOM LAYERED FROSTED SCRIPTURE CARDS (< lg only; taller cards layered cleanly left-to-right above bottom tray) */}
      <div
        onTouchStart={(e) => e.stopPropagation()}
        className="flex lg:hidden items-end w-full px-4 pt-3 pb-9 overflow-x-auto stba-no-scrollbar shrink-0 z-20"
        style={{ touchAction: "pan-x", overscrollBehaviorX: "contain" }}
      >
        {topicPassages.map((card, idx) => {
          const isSelected = idx === passageIdx;
          const tiltDeg = idx % 2 === 0 ? -1.8 : 1.5;
          return (
            <button
              key={`${selectedTopic}-mobile-${card.id}`}
              type="button"
              onClick={() => handleSelectCard(idx)}
              className={`shrink-0 w-[156px] min-h-[76px] text-left rounded-xl px-3.5 py-2.5 cursor-pointer transition-transform duration-200 relative flex flex-col justify-start ${
                idx > 0 ? "-ml-3.5" : ""
              }`}
              style={{
                zIndex: isSelected ? 40 : 10 + idx,
                transform: isSelected ? "translateY(-6px) rotate(0deg)" : `rotate(${tiltDeg}deg)`,
                background: isSelected
                  ? "linear-gradient(155deg, rgba(244, 242, 236, 0.96) 0%, rgba(214, 222, 234, 0.88) 100%)"
                  : "linear-gradient(155deg, rgba(226, 234, 244, 0.26) 0%, rgba(20, 42, 74, 0.72) 100%)",
                backdropFilter: "blur(10px)",
                WebkitBackdropFilter: "blur(10px)",
                border: isSelected
                  ? "1.5px solid #F6D782"
                  : "1px solid rgba(226, 198, 134, 0.48)",
                boxShadow: isSelected
                  ? "0 10px 22px rgba(0, 0, 0, 0.52), 0 0 16px rgba(243, 207, 101, 0.42)"
                  : "0 8px 18px rgba(0, 0, 0, 0.42)"
              }}
            >
              <div
                className="pointer-events-none absolute inset-[3.5px] rounded-[8px]"
                style={{
                  border: isSelected
                    ? "1px solid rgba(212, 168, 72, 0.72)"
                    : "1px solid rgba(226, 198, 134, 0.24)"
                }}
              />
              <p
                className={`relative z-10 font-serif font-bold text-[12px] truncate ${
                  isSelected ? "text-[#141820]" : "text-[#F6E2B0]"
                }`}
              >
                {card.shortTitle || card.reference}
              </p>
              <p
                className={`relative z-10 font-bible text-[10.5px] leading-[1.32] line-clamp-2 mt-1 ${
                  isSelected ? "text-[#222834]" : "text-[#DCEBFF]/85"
                }`}
              >
                {card.kjvText}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default VoiceCubeRecall;
