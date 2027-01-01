import React, { useState, useEffect, useRef } from "react";
import { 
  Compass, Book, Feather, MessageSquare, BookOpen, 
  Settings, HelpCircle, Archive, Plus, Trash2, 
  CheckCircle2, Download, Play, Pause, Square, RotateCcw, 
  Send, Mic, MicOff, Volume2, VolumeX, Award, Lock, BookMarked, BookmarkPlus, Layers,
  Search, Loader2, History, Sparkles, FolderOpen, FileText, ChevronDown, ChevronUp,
  Calendar, Check, Database, AlertCircle, X, Sliders, Radio, Headphones, Zap, Activity, Copy, BookmarkCheck,
  ChevronLeft, ExternalLink, PenLine
} from "lucide-react";
import { BIBLICAL_NAMES_DICTIONARY, BiblicalName } from "./biblicalNames";
import { StudyNote, NoteCategory } from "../../types/notebook";
import { loadNotes, saveNotes, saveResponseAsNewNote, CATEGORY_META, loadCategories, saveCategories } from "../../data/notebookData";
import { callElderStephen } from "../../lib/callElderStephen";
import { formatProperElderSpacing, ensureElderStephenOutlineCompletion, extractFirstName } from "../../utils/elderSpacing";
import { getParallelVerses, getFullChapterVerses, fetchChapterVersesAsync, ParallelVerse } from "./bibleData";
import { getBookDramatizedAudio, loadBookTimestampIndex, findActiveVerseAtTime } from "../../data/kjvAudioCatalog";
import { BIBLE_METADATA, parseScriptureLookup } from "./bibleMetadata";
import {
  supabase,
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_EDGE_FUNCTION_URL,
  buildSupabaseLiveWebSocketUrl,
  getSupabaseEdgeFunctionWsUrl,
  getUntruncatedSessionToken,
  type StudyContextQueryParams
} from "../../lib/supabase";
import { apiFetch, isAuthRedirectResponse, safeParseResponseJson } from "../../lib/apiFetch";
import { decodeAndCleanGeminiPcm, encodeFloat32To16kHzPcmBase64, sanitizeVerbatimSpeechText } from "../../utils/cleanGeminiAudio";
import {
  playGeminiSpeech,
  playGeminiSpeechQueue,
  stopActiveGeminiSpeech,
  pauseActiveGeminiSpeech,
  resumeActiveGeminiSpeech,
  unlockGeminiSpeechAudio,
  prefetchGeminiSpeech,
  playInstantNamePronunciation,
  prefetchNamePronunciation,
} from "../../utils/geminiSpeechPlayer";
import { saveNoteToSupabase, deleteNoteFromSupabase, fetchCategoriesFromSupabase, checkCategoriesTable, fetchNotesFromSupabase, checkSupabaseConnection } from "../../lib/notebookSync";
import { useNavigate } from "react-router-dom";
import { useApp } from "../../context/AppContext";
import { useElderStephen } from "../../context/ElderStephenContext";
import { SDABibleCommentary } from "./SDABibleCommentary";
export { SDABibleCommentary } from "./SDABibleCommentary";
import { CSMSExegeticalCoach } from "./CSMSExegeticalCoach";
import {
  ScriptureLinkedText,
  LogosScriptureHoverTrigger,
  resolveBatchQuickVerseLookups,
  type QuickVerseLookupData,
} from "./ScriptureLinkedText";
import { StrongsHoverTrigger } from "./StrongsHoverTrigger";
import { stbaStorage } from "../../lib/storage/indexedDbClient";
import { panelSyncBus } from "../../lib/storage/panelSyncChannel";
import { useSabbathSchoolStore, normalizeSabbathDayStatus } from "../../store/useSabbathSchoolStore";
import { getScriptureRegex, formatStandardReference, separateLessonAndEgwNotes } from "../../utils/sabbathUtils";
import { safeLocalStorageSet, capLocalStoragePrefixKeys } from "../../utils/safeStorage";
import { recordActivity } from "../../utils/activityTracker";
import type {
  CsmsCoachProfile,
  CsmsEvaluationAssessment
} from "../../lib/csmsCoachEngine";

// Prop definitions
export interface ToolProps {
  report: any;
  activeVerseIndex: number | null;
  activeStepIndex: number;
  setActiveStepIndex: (idx: number) => void;
  chatInputs: string[];
  setChatInputs: React.Dispatch<React.SetStateAction<string[]>>;
  stepChats: { sender: "user" | "ai"; text: string }[][];
  handleSendChat: (options?: {
    stepIndex?: number;
    stepName?: string;
    customMessage?: string;
    reflectionSubmission?: {
      observation: string;
      keyTerm: string;
      keyTermDefinition: string;
      isInitialStepEvaluation?: boolean;
    };
    coachProfile?: CsmsCoachProfile;
  }) => Promise<{ reply: string; assessment?: CsmsEvaluationAssessment } | null> | void;
  onReferenceChange: (ref: string) => void;
  theme: "light" | "dark";
  userProfile?: any;
  chatLoading?: boolean;
  addedNoteText?: string;
  addedNoteRef?: string;
  clearAddedNoteInline?: () => void;
  selectedWord?: string;
  selectedBiblicalName?: string;
  setActiveVerseIndex?: (idx: number | null) => void;
  setSelectedWord?: (w: string) => void;
  bibleFontSize?: number;
  setBibleFontSize?: (size: number) => void;
  notebookFontSize?: number;
  setNotebookFontSize?: (size: number) => void;
  customVerses?: any[] | null;
  stephenPendingPrompt?: string;
  clearStephenPendingPrompt?: () => void;
  currentPassageRef?: string;
  onNavigateTab?: (tab: string) => void;
  setStepChats?: React.Dispatch<React.SetStateAction<{ sender: "user" | "ai"; text: string }[][]>>;
  autoStartLive?: boolean;
  onLiveStarted?: () => void;
  activeWorkspaceTool?: string;
}

// Helper to check if a reference belongs to the New Testament
export function isNewTestamentReference(reference: string): boolean {
  if (!reference) return false;
  
  // Clean reference to extract standard books
  const clean = reference.trim().toLowerCase();
  
  // Try pattern matching first, extracting book name prefix
  // e.g. "1 John 2:3" -> "1 john", "Revelation 14:12" -> "revelation", "Genesis 1:1" -> "genesis"
  const match = clean.match(/^([1-3|i|ii|iii]?\s*[a-z\s.]+)/i);
  if (!match) return false;
  
  const rawBook = match[1].trim();
  
  const bookIndex = BIBLE_METADATA.findIndex(b => 
    b.name.toLowerCase() === rawBook || b.aliases.map(al => al.toLowerCase()).includes(rawBook)
  );
  
  if (bookIndex !== -1) {
    return bookIndex >= 39; // Matthew is index 39, Revelation is 65
  }
  
  // Secondary fallback comparison in case match is slightly off
  const foundIdx = BIBLE_METADATA.findIndex(b => 
    clean.startsWith(b.name.toLowerCase()) || 
    b.aliases.some(alias => clean.startsWith(alias.toLowerCase()))
  );
  if (foundIdx !== -1) {
    return foundIdx >= 39;
  }
  
  // Direct simple heuristic list of New Testament books and common short aliases
  const ntKeys = [
    "matthew", "matt", "mt", "mark", "mk", "luke", "luk", "lk", "john", "jn", "acts", "act", "ac",
    "romans", "rom", "ro", "corinthians", "cor", "1 cor", "2 cor", "galatians", "gal",
    "ephesians", "eph", "philippians", "phil", "php", "colossians", "col",
    "thessalonians", "thess", "1 thess", "2 thess", "timothy", "tim", "1 tim", "2 tim",
    "titus", "tit", "philemon", "phm", "hebrews", "heb", "james", "jas", "jam",
    "peter", "pet", "1 pet", "2 pet", "jude", "jud", "revelation", "rev"
  ];
  
  return ntKeys.some(key => clean.startsWith(key));
}

// Helper to check if an Old Testament reference belongs to the canonical Biblical Aramaic corpus
// (Daniel 2:4–7:28, Ezra 4:8–6:18, Ezra 7:12–26, Jeremiah 10:11, Genesis 31:47)
export function isAramaicReference(reference: string, activeVerseIndex?: number | null): boolean {
  if (!reference) return false;
  const clean = reference.trim().toLowerCase().replace(/\s+/g, " ");
  const m = clean.match(/^([1-3]?\s*[a-z.]+)\s+(\d+)(?::(\d+))?/i);
  if (!m) return false;
  const bookRaw = m[1].replace(/\./g, "").trim();
  const chapter = parseInt(m[2], 10);
  const verse = m[3] ? parseInt(m[3], 10) : (typeof activeVerseIndex === "number" && activeVerseIndex > 0 ? activeVerseIndex : 1);

  if (bookRaw === "daniel" || bookRaw === "dan" || bookRaw === "da") {
    if (chapter === 2) return m[3] ? verse >= 4 : (typeof activeVerseIndex === "number" ? activeVerseIndex >= 4 : true);
    if (chapter >= 3 && chapter <= 7) return true;
    return false;
  }
  if (bookRaw === "ezra" || bookRaw === "ezr") {
    if (chapter === 4) return m[3] ? verse >= 8 : (typeof activeVerseIndex === "number" ? activeVerseIndex >= 8 : true);
    if (chapter === 5) return true;
    if (chapter === 6) return m[3] ? verse <= 18 : (typeof activeVerseIndex === "number" ? activeVerseIndex <= 18 : true);
    if (chapter === 7) return m[3] ? verse >= 12 && verse <= 26 : (typeof activeVerseIndex === "number" ? activeVerseIndex >= 12 && activeVerseIndex <= 26 : false);
    return false;
  }
  if (bookRaw === "jeremiah" || bookRaw === "jer" || bookRaw === "je") {
    return chapter === 10 && verse === 11;
  }
  if (bookRaw === "genesis" || bookRaw === "gen" || bookRaw === "ge") {
    return chapter === 31 && verse === 47;
  }
  return false;
}

// ==========================================
// AUTO-RETRACT TOOLBAR COMPONENT (MOBILE TAP & DESKTOP HOVER AUTO-HIDE)
// ==========================================
export interface AutoRetractToolbarProps {
  children: React.ReactNode;
  theme?: "light" | "dark";
  className?: string;
  forceVisible?: boolean;
  collapseTrigger?: any;
  initialDelay?: number;
}

export const AutoRetractToolbar: React.FC<AutoRetractToolbarProps> = ({
  children,
  theme = "light",
  className = "",
  forceVisible = false,
  collapseTrigger,
  initialDelay = 4000
}) => {
  const [isVisible, setIsVisible] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const resetTimer = (delay = initialDelay) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (forceVisible) {
      setIsVisible(true);
      return;
    }
    timerRef.current = setTimeout(() => {
      if (!isHovered && !forceVisible) {
        setIsVisible(false);
      }
    }, delay);
  };

  useEffect(() => {
    if (forceVisible) {
      setIsVisible(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      return;
    }
    // Show initially so user discovers it, then auto-retract after initialDelay of inactivity
    resetTimer(initialDelay);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [forceVisible, collapseTrigger, initialDelay]);

  const handleMouseEnter = () => {
    setIsHovered(true);
    setIsVisible(true);
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  const handleMouseMove = () => {
    if (!isVisible) {
      setIsVisible(true);
    }
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    resetTimer(2500);
  };

  const handleTouchOrTap = () => {
    setIsVisible(true);
    resetTimer(4500);
  };

  return (
    <div
      className="relative shrink-0 select-none transition-all duration-200"
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onTouchStart={handleTouchOrTap}
      onClick={handleTouchOrTap}
    >
      {/* Retracted subtle indicator tab affordance */}
      {!isVisible && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setIsVisible(true);
            resetTimer(4500);
          }}
          className={`w-full py-1 px-4 flex items-center justify-center cursor-pointer border-b transition-all group ${
            theme === "dark"
              ? "bg-[#161B22]/80 border-[#2C3545]/60 hover:bg-[#161B22]"
              : "bg-[#F9F7F3]/80 border-[#E8E2D8]/60 hover:bg-[#F9F7F3]"
          }`}
          title="Tap or hover to reveal toolbar"
        >
          <div className="w-12 h-1 rounded-full bg-[#C9973A]/60 group-hover:w-20 group-hover:bg-[#C9973A] transition-all duration-200" />
        </div>
      )}

      {/* Main Collapsible Toolbar Content */}
      <div
        className={`transition-all duration-300 ease-in-out overflow-hidden ${
          isVisible
            ? "max-h-60 opacity-100 transform translate-y-0"
            : "max-h-0 opacity-0 pointer-events-none transform -translate-y-2"
        } ${className}`}
      >
        {children}
      </div>
    </div>
  );
};

// ==========================================
// VOICE HELPER FOR ELDER STEPHEN (GLOBAL CONSISTENCY - MALE VOICES ONLY)
// ==========================================
export const isFemaleVoice = (v: SpeechSynthesisVoice | { name: string }): boolean => {
  const nameLower = v.name.toLowerCase();
  
  if (nameLower.includes("female") || nameLower.includes("(female)") || nameLower.includes("woman") || nameLower.includes("girl") || nameLower.includes("lady")) {
    return true;
  }

  const femaleNames = [
    "aria", "jenny", "sonia", "clara", "ana", "emma", "michelle", "libby", "natasha", "neerja", 
    "xiaoxiao", "abigail", "amber", "ashley", "mia", "ava", "emily", "heather", "hazel", "karen", 
    "zira", "susan", "catherine", "hayley", "linda", "amy", "steffi", "katja", "elsa", "hedda", 
    "hortense", "julie", "denise", "paulina", "mimi", "lauren", "daria", "svea", "alva", "stefanie", 
    "fiona", "gabi", "hoda", "salma", "raquel", "dalia", "monica", "silvia", "renata", "helena", 
    "isolda", "vitoria", "fernanda", "yara", "dilara", "leyla", "aysha", "fatima", "samira", "chimi", 
    "hoai", "mai", "tui", "mayu", "nanami", "shiori", "sun-hi", "ji-min", "hsiao-chen", "hsiao-yu", 
    "wanyi", "hiu-gaai", "hiu-mwan", "kanako", "asumi", "victoria", "samantha", "kora", "joana", 
    "nuria", "carmen", "laura", "paloma", "alessia", "isabella", "elena", "noora", "selma", "ines", 
    "marta", "teresa", "katri", "annika", "lotta", "moira", "veena", "zari", "sangeeta", "bhavna", 
    "swara", "ananya", "vani", "aangi", "alison", "serena", "stephanie", "vicki", "zora", "yumi",
    "ting-ting", "ya-ling", "sin-ji", "mei-jia", "kyoko", "yuri", "leila", "amanda", "pamela", "siri"
  ];

  return femaleNames.some(femaleName => {
    const regex = new RegExp(`\\b${femaleName}\\b`, "i");
    return regex.test(nameLower);
  });
};

export const isMaleVoice = (v: SpeechSynthesisVoice | { name: string }): boolean => {
  return !isFemaleVoice(v);
};

export const isEdgeNaturalVoice = (v: SpeechSynthesisVoice | { name: string }): boolean => {
  const nameLower = v.name.toLowerCase();
  return nameLower.includes("microsoft") && (nameLower.includes("natural") || nameLower.includes("online") || nameLower.includes("edge"));
};

export const filterEdgeNaturalVoices = (voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] => {
  if (!voices || voices.length === 0) return [];

  // Filter ONLY premium Edge Natural Microsoft MALE voices (strictly removing all female voices)
  let filtered = voices.filter(v => isEdgeNaturalVoice(v) && !isFemaleVoice(v));

  // Fallback 1: If no male "natural/online" Microsoft voices exist in this specific browser runtime, allow any male Microsoft voices
  if (filtered.length === 0) {
    filtered = voices.filter(v => v.name.toLowerCase().includes("microsoft") && !isFemaleVoice(v));
  }

  // Fallback 2: If still no Microsoft male voices exist in this browser (e.g. Chrome on Linux), allow any male voices
  if (filtered.length === 0) {
    filtered = voices.filter(v => !isFemaleVoice(v));
  }

  // Fallback 3: Safety check - if every voice was somehow filtered out, fallback to non-female or all
  if (filtered.length === 0) {
    filtered = voices;
  }

  // Sort so that "Microsoft Aduri Online Natural Afrikaans" or "Microsoft Andrew Online Natural" starts the list, followed by other male voices sorted alphabetically
  return [...filtered].sort((a, b) => {
    const aIsAduri = a.name.toLowerCase().includes("aduri");
    const bIsAduri = b.name.toLowerCase().includes("aduri");
    if (aIsAduri && !bIsAduri) return -1;
    if (!aIsAduri && bIsAduri) return 1;
    return a.name.localeCompare(b.name);
  });
};

export const getElderStephenVoice = (): SpeechSynthesisVoice | null => {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  const edgeVoices = filterEdgeNaturalVoices(voices);

  // 0. User-selected browser voice URI or name from settings (ensuring it's not female)
  const savedUri = localStorage.getItem("stba_browser_voice_uri");
  if (savedUri) {
    const matched = voices.find(v => (v.voiceURI === savedUri || v.name === savedUri) && !isFemaleVoice(v));
    if (matched) return matched;
  }

  // 1. DEFAULT VOICE: 'Microsoft Andrew Online Natural' within Web Speech API
  const andrewVoice = edgeVoices.find(v => {
    const nameLower = v.name.toLowerCase();
    return nameLower.includes("microsoft") && nameLower.includes("andrew");
  }) || voices.find(v => v.name.toLowerCase().includes("andrew") && !isFemaleVoice(v));

  if (andrewVoice) return andrewVoice;

  // 2. Fallback to first male filtered Edge Natural voice or first male voice
  return edgeVoices[0] || voices.find(v => !isFemaleVoice(v)) || voices[0] || null;
};

// ==========================================
// OFFLINE HIGH-QUALITY ADVENTIST VERSE COMMENTARY FALLBACK
// ==========================================
const getStaticCommentaryForVerse = (reference: string, verseNum: number, text: string): string => {
  const refLower = reference.toLowerCase();
  
  if (refLower.includes("revelation 14") || refLower.includes("three angels")) {
    if (verseNum === 6) {
      return `**Summary**
This verse is the prelude of the end-time message, calling every nation to the everlasting gospel.

### 1. Context
John beholds an angel flying in mid-heaven. This represents a movement of God’s people preaching with celestial speed and universal scope just before the close of human probation.

### 2. Key Terms
- **Everlasting Gospel** — the unchanging plan of salvation through the righteousness of Christ.
- **Mid-heaven** — complete and unhindered worldwide visibility for the final gospel warning.

### 3. Exegetical Insight
The Greek word for fly is *petomenon*, signifying rapid, divine deployment. The gospel isn't a new revelation; it's the *everlasting* covenant power of God restoration.

### 4. Theological Meaning
In the Great Controversy, Satan attempts to substitute the gospel of grace with legalism or secularism. Verse 6 reminds us that salvation is always by grace, sealed by Christ's High Priestly ministry in the sanctuary.

### 5. Cross-References
- *Genesis 3:15*
- *Matthew 24:14*
- *Galatians 1:8*

### 6. Application
Are we actively sharing the everlasting gospel of the Lamb, or have we let modern cultural compromises silent our witness?`;
    }
    
    if (verseNum === 7) {
      return `**Summary**
The first angel’s message commands a standard of absolute reverence and worship, announcing that the hour of God's investigative judgment is active.

### 1. Context
This warning aligns prophetic timelines with 1844 and the cleansing of the heavenly sanctuary, urging humanity to make a decisive choice for their Creator.

### 2. Key Terms
- **Fear God** — to love Him supremely, respect His character, and turn away from evil.
- **Hour of His Judgment** — the pre-advent investigative phase of Christ’s ministration.

### 3. Exegetical Insight
The Greek word for worship, *proskynēson*, signifies bowing down in total alignment with His physical and moral authority. The phrase "made heaven and earth" directly echoes the fourth commandment of the Decalogue (Exodus 20:11).

### 4. Theological Meaning
True worship lies at the core of the Great Controversy. By keeping the Seventh-day Sabbath, we honor God as Creator and defend His holy law against counterfeit systems of worship.

### 5. Cross-References
- *Exodus 20:11*
- *Daniel 7:9-10*
- *Ecclesiastes 12:13-14*

### 6. Application
Let us reflect: is our weekly worship centered on God's creative sovereignty and His sanctuary righteousness? Let us keep His commandments in faith.`;
    }

    if (verseNum === 8) {
      return `**Summary**
The second angel announces the moral and structural collapse of Babylon, warning against her intoxicating spiritual duplicities.

### 1. Context
Babylon represents apostate religious organizations that have fallen from pure Bible doctrine, mixing Christian truths with pagan philosophies and human dogmas.

### 2. Key Terms
- **Babylon** — confusion, originating from the Tower of Babel; apostate ecclesiastical powers.
- **Wine of Wrath** — false teachings and compromises that obscure the true character of God.

### 3. Exegetical Insight
The Greek verb *epesen* (is fallen) is repeated twice for prophetic emphasis. This absolute certainty ensures that no human institution built on spiritual compromise will stand.

### 4. Theological Meaning
Babylon’s primary tool in the Great Controversy is confusion of doctrine. Christ is purging His sanctuary of these false records; we must separate ourselves from her systems to maintain pristine covenant status.

### 5. Cross-References
- *Genesis 11:1-9*
- *Revelation 18:2-4*
- *Jeremiah 51:6-9*

### 6. Application
Are there areas of Babylon—pride, theological syncretism, or self-exaltation—still dwelling in our hearts? Let us flee to the purity of God's Word.`;
    }

    if (verseNum === 9 || verseNum === 10 || verseNum === 11) {
      return `**Summary**
The third angel's message is a solemn warning against receiving the mark of the beast, highlighting the final choice between the Mark of the Apostasy and the Seal of God.

### 1. Context
This passage presents the climax of the Great Controversy. When state powers enforce counterfeit religious laws, everyone must choose between divine law and human tradition.

### 2. Key Terms
- **Mark of the Beast** — allegiance to a counterfeit human institution above the commandments of God.
- **Indignation** — God's pure justice poured out without the mixture of probationary mercy.

### 3. Exegetical Insight
The 'Mark' (*charagma*) denotes an imperial seal. Receiving it on the forehead represents mental consent, while the hand represents compliance under physical coercion.

### 4. Theological Meaning
The sanctuary shows us that God's law is kept within the Ark of the Covenant, protected by his mercy seat. The final conflict turns on the fourth commandment, God's creative sign.

### 5. Cross-References
- *Daniel 3:15-18*
- *Exodus 31:13-17*
- *Revelation 13:16-17*

### 6. Application
Let us build our trust in Jesus now, so that under final crisis we will stand firm in His strength rather than succumb to convenience.`;
    }

    if (verseNum === 12) {
      return `**Summary**
This verse is the ultimate definition of the end-time remnant, embodying patience, law, and faith.

### 1. Context
Following the fierce battle of the double warning, this verse points to the finished masterpiece: a people who have successfully navigated the Great Controversy.

### 2. Key Terms
- **Patience** — *hypomonē*; steadfast, unyielding endurance under heavy trial.
- **Faith of Jesus** — the faith that Christ possessed, enabling perfect surrender in Gethsemane and Calvary.

### 3. Exegetical Insight
*Hōde* ("Here is") stands as a marker of victory. It is where the fruit of the Everlasting Gospel is demonstrated: saints keeping God's commandments not in legalism, but by the faith of Jesus.

### 4. Theological Meaning
Christ’s ministry in the sanctuary cleanses a people to vindicate God's character. By reproducing His character in us, the saints prove that God's law is holy, just, and completely keepable through grace.

### 5. Cross-References
- *Revelation 12:17*
- *Hebrews 12:1-2*
- *Romans 3:31*

### 6. Application
Let us invite the faith of Jesus into our hearts today, asking Him to form His character of unyielding love in our daily life.`;
    }
  }

  // General fallback for other verses or book chapters
  return `**Summary**
Pastoral commentary on ${reference} (Verse ${verseNum}). Let us search the scriptures line upon line to uncover its sanctuary lessons.

### 1. Context
This verse forms a central link in our systematic study, providing a firm theological anchor for our exegesis.

### 2. Key Terms
- **Line Upon Line** — comparing passage with passage to discover deeper cosmic harmonies.
- **Sola Scriptura** — Scripture alone as our primary rule of faith and practice.

### 3. Exegetical Insight
We must study each word carefully to appreciate how its historical reality matches the timeless spiritual principles of God's Word.

### 4. Theological Meaning
In the Great Controversy, every portion of God's Word guards us against satanic subversion. This text connects beautifully to the Sanctuary truth and the love of our high-priestly Advocate.

### 5. Cross-References
- *Isaiah 28:10*
- *2 Timothy 2:15*
- *Revelation 14:12*

### 6. Application
Let us apply this truth directly to our lives today, committing to stand as a faithful witness for God's character.`;
};

// ==========================================
// TOOL 1: ELDER STEPHEN (COMMENTARY MODE)
// ==========================================
export interface ElderCommentaryItem {
  id: string;
  sender: "user" | "elder";
  text: string;
  timestamp: number;
  badge?: string;
  verseRef?: string;
}

// Master Persistence Engine: In-memory scripture notes pinned per passage across browser session
const inMemoryElderStephenPassageNotes = new Map<string, ElderCommentaryItem[]>();

// Synchronizes completed commentary notes to the user's permanent server-side study notebook
async function syncElderStephenNotesToNotebook(userKey: string, scriptureRef: string, notes: ElderCommentaryItem[]) {
  if (!notes || notes.length === 0 || !scriptureRef) return;
  const elderNotesOnly = notes.filter(n => n.sender === "elder");
  if (elderNotesOnly.length === 0) return;

  try {
    const formattedMarkdown = notes
      .map(n => `### ${n.sender === "elder" ? "Elder Stephen Guidance" : "Berean Inquiry"}${n.badge ? ` (${n.badge})` : ""}\n\n${n.text}`)
      .join("\n\n---\n\n");

    const response = await apiFetch("/api/user/study-notebook", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: userKey,
        scriptureRef,
        title: `Elder Stephen Commentary: ${scriptureRef}`,
        commentaryText: formattedMarkdown,
        notes: notes.map(n => ({ sender: n.sender, text: n.text, badge: n.badge, id: n.id }))
      })
    });
    if (isAuthRedirectResponse(response)) {
      console.info(`[Elder Stephen] Auth bridge redirect intercepted for ${scriptureRef}; notes remain preserved locally.`);
      return;
    }
    if (!response.ok) {
      console.info(`[Elder Stephen] Notebook sync skipped (status ${response.status}) for ${scriptureRef}; notes preserved locally.`);
      return;
    }
    console.log(`[Elder Stephen] Successfully synced notes for ${scriptureRef} to server study notebook.`);
  } catch {
    // Background notebook sync is non-blocking; notes remain persisted locally in localStorage & memory
  }
}

export const ElderStephenCommentary: React.FC<ToolProps> = ({
  report,
  activeVerseIndex,
  theme,
  userProfile,
  stephenPendingPrompt,
  clearStephenPendingPrompt,
  currentPassageRef,
  onReferenceChange,
  onNavigateTab,
  autoStartLive,
  onLiveStarted,
  activeWorkspaceTool
}) => {
  const activeRef = (report?.reference || currentPassageRef || "Revelation 14:6-12").trim();
  const { isBottomBarVisible } = useApp();
  const navigate = useNavigate();
  const elderContext = useElderStephen();
  const userKey = userProfile?.email || "guest";
  const sessionKey = `stba_stephen_session_${userKey}_${encodeURIComponent(activeRef.toLowerCase())}`;

  const [messages, setMessages] = useState<ElderCommentaryItem[]>(() => {
    // 1. Check in-memory persistent session cache first
    const inMem = inMemoryElderStephenPassageNotes.get(sessionKey);
    if (inMem && inMem.length > 0) {
      return inMem.map(item => {
        const cleanedBadge = item.badge && /gemini\s*live/i.test(item.badge) ? undefined : item.badge;
        return item.sender === "elder"
          ? { ...item, badge: cleanedBadge, text: ensureElderStephenOutlineCompletion(item.text, item.verseRef || activeRef, report?.topic) }
          : { ...item, badge: cleanedBadge };
      });
    }

    try {
      const saved = localStorage.getItem(sessionKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const completed = parsed.map(item => {
            const cleanedBadge = item.badge && /gemini\s*live/i.test(item.badge) ? undefined : item.badge;
            return item.sender === "elder"
              ? { ...item, badge: cleanedBadge, text: ensureElderStephenOutlineCompletion(item.text, item.verseRef || activeRef, report?.topic) }
              : { ...item, badge: cleanedBadge };
          });
          // Filter out any echo duplicates where user message is identical to elder message
          return completed.filter((item, idx, arr) => {
            if (item.sender === "user") {
              const prev = arr[idx - 1];
              if (prev && prev.sender === "elder") {
                const c1 = item.text.toLowerCase().replace(/[^a-z0-9]/g, "");
                const c2 = prev.text.toLowerCase().replace(/[^a-z0-9]/g, "");
                if (c1 === c2 || (c1.length > 15 && c2.includes(c1))) {
                  return false;
                }
              }
            }
            return true;
          });
        }
      }
    } catch (e) {
      console.warn("Failed loading elder stephen session notes:", e);
    }
    return [];
  });

  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedToast, setCopiedToast] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Audio / Speech States
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isSpeechPaused, setIsSpeechPaused] = useState(false);
  const [currentlySpeakingIdx, setCurrentlySpeakingIdx] = useState<number | null>(null);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastActiveRefRef = useRef<string>(activeRef);

  // 🌟 Dynamic Gemini Live Interactive Mode States (gemini-3.8-live)
  const [isDynamicLiveActive, setIsDynamicLiveActive] = useState<boolean>(false);
  const [isAudioPaused, setIsAudioPaused] = useState<boolean>(false);
  const clickCountRef = useRef<number>(0);
  const clickTimerRef = useRef<any>(null);
  const [liveState, setLiveState] = useState<"idle" | "connecting" | "ready" | "recording" | "playing" | "error">("idle");
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveModelName, setLiveModelName] = useState<string>("gemini-3.8-live");
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [waveHeights, setWaveHeights] = useState<number[]>([8, 14, 20, 12, 18, 10, 16, 10]);
  const [showPassageSwitcher, setShowPassageSwitcher] = useState<boolean>(false);
  const [switcherInput, setSwitcherInput] = useState<string>("");

  // Dynamic Workspace Tool context synchronization with live engine
  useEffect(() => {
    if (activeWorkspaceTool && isDynamicLiveActiveRef.current && liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      try {
        liveWsRef.current.send(JSON.stringify({
          type: "tool_context",
          activeTool: activeWorkspaceTool
        }));
      } catch (e) {}
    }
  }, [activeWorkspaceTool]);

  // Refs for audio callbacks to avoid stale closures
  const isMicMutedRef = useRef<boolean>(false);
  const liveStateRef = useRef<"idle" | "connecting" | "ready" | "recording" | "playing" | "error">("idle");
  const isDynamicLiveActiveRef = useRef<boolean>(false);

  useEffect(() => {
    isMicMutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    liveStateRef.current = liveState;
  }, [liveState]);

  useEffect(() => {
    isDynamicLiveActiveRef.current = isDynamicLiveActive;
  }, [isDynamicLiveActive]);

  // Saved note tracking and live interactive response box state
  const [savedNoteIds, setSavedNoteIds] = useState<Set<string>>(new Set());
  const [latestLiveResponse, setLatestLiveResponse] = useState<string>("");
  const [isLiveNoteSaved, setIsLiveNoteSaved] = useState<boolean>(false);

  // Ensure any active live response speech bubble remains present in the messages stream without the Gemini Live Session badge
  useEffect(() => {
    if (latestLiveResponse && latestLiveResponse.trim()) {
      const cleanLive = latestLiveResponse.trim();
      setMessages(prev => {
        const exists = prev.some(m => m.sender === "elder" && m.text.trim() === cleanLive);
        if (exists) return prev;
        const liveId = currentLiveReplyIdRef.current || `elder-live-${Date.now()}`;
        currentLiveReplyIdRef.current = liveId;
        const existingIdx = prev.findIndex(m => m.id === liveId);
        if (existingIdx !== -1) {
          const copy = [...prev];
          copy[existingIdx] = { ...copy[existingIdx], text: cleanLive, badge: undefined };
          return copy;
        }
        return [
          ...prev,
          {
            id: liveId,
            sender: "elder",
            text: cleanLive,
            timestamp: Date.now()
          }
        ];
      });
    }
  }, [latestLiveResponse]);

  // Active display response in the interactive session box (what Elder Stephen is saying)
  const activeDisplayResponse = (
    latestLiveResponse ||
    messages.filter(m => m.sender === "elder" && (m.badge?.includes("Interactive") || m.badge?.includes("Speech") || m.badge?.includes("Live"))).slice(-1)[0]?.text ||
    messages.filter(m => m.sender === "elder").slice(-1)[0]?.text ||
    ""
  ).trim();

  const liveWsRef = useRef<WebSocket | null>(null);
  const liveSessionRunIdRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const liveRetryTimerRef = useRef<any>(null);
  const clientHeartbeatTimerRef = useRef<any>(null);
  // Separate 16kHz input and 24kHz output AudioContexts per Gemini Live API guidelines
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const activeNodesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);
  const currentLiveReplyTextRef = useRef<string>("");
  const currentLiveReplyIdRef = useRef<string | null>(null);
  const fallbackSpeechRecRef = useRef<any>(null);

  // Echo cancellation & speech gating state
  const isElderSpeakingRef = useRef<boolean>(false);
  const lastElderSpeechEndTimeRef = useRef<number>(0);
  const recentElderSpeechRef = useRef<string[]>([]);

  // Robust echo detector to guarantee Elder Stephen's speaker audio is not recorded as user response
  // while never falsely suppressing genuine user speech on the same Bible passage.
  const isEchoOfElderStephen = (candidateText: string): boolean => {
    if (!candidateText || !candidateText.trim()) return true;

    const cleanCand = candidateText.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (cleanCand.length < 2) return true;

    // Only check for direct verbatim acoustic bleed while Elder Stephen is actively speaking
    // or within 800ms after playback finishes
    const isWithinPlaybackWindow =
      isElderSpeakingRef.current || Date.now() - lastElderSpeechEndTimeRef.current < 800;
    if (!isWithinPlaybackWindow) {
      return false;
    }

    const recentTurnTexts = [
      currentLiveReplyTextRef.current,
      latestLiveResponse,
      ...recentElderSpeechRef.current.slice(0, 2)
    ].filter(Boolean);

    for (const elderText of recentTurnTexts) {
      const cleanElder = elderText.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (cleanElder.length >= 12 && cleanCand.length >= 10) {
        if (cleanElder.includes(cleanCand)) {
          return true;
        }
      }
    }
    return false;
  };

  const clearPlaybackQueue = () => {
    activeNodesRef.current.forEach(node => {
      try {
        node.stop();
        node.disconnect();
      } catch (e) {}
    });
    activeNodesRef.current = [];
    isElderSpeakingRef.current = false;
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    }
  };

  const playPCMChunk = (base64Audio: string) => {
    try {
      if (!outputAudioCtxRef.current) {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        outputAudioCtxRef.current = new AudioContextClass({ sampleRate: 24000 });
      }
      const ctx = outputAudioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      const float32Array = decodeAndCleanGeminiPcm(base64Audio, {
        sampleRate: 24000,
        isStreamingChunk: true
      });
      if (float32Array.length === 0) return;

      const buffer = ctx.createBuffer(1, float32Array.length, 24000);
      buffer.getChannelData(0).set(float32Array);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);

      const currentTime = ctx.currentTime;
      const isFirstChunk = currentTime >= nextStartTimeRef.current;
      const startTime = isFirstChunk ? currentTime + 0.025 : nextStartTimeRef.current;

      source.start(startTime);
      nextStartTimeRef.current = startTime + buffer.duration;

      activeNodesRef.current.push(source);
      setLiveState("playing");
      isElderSpeakingRef.current = true;
      setWaveHeights(Array.from({ length: 8 }, () => Math.floor(Math.random() * 14) + 8));

      source.onended = () => {
        activeNodesRef.current = activeNodesRef.current.filter(n => n !== source);
        if (activeNodesRef.current.length === 0 && (!outputAudioCtxRef.current || outputAudioCtxRef.current.currentTime >= nextStartTimeRef.current - 0.05)) {
          setLiveState("ready");
          setWaveHeights([8, 12, 16, 10, 14, 8, 12, 8]);
          lastElderSpeechEndTimeRef.current = Date.now();
          setTimeout(() => {
            if (activeNodesRef.current.length === 0) {
              isElderSpeakingRef.current = false;
            }
          }, 250);
        }
      };
    } catch (err) {
      console.warn("PCM Audio playback chunk error:", err);
    }
  };

  const appendLiveReplyChunk = (textChunk: string) => {
    if (!textChunk) return;
    if (currentLiveReplyTextRef.current.length > 0) {
      const lastChar = currentLiveReplyTextRef.current.slice(-1);
      const firstChar = textChunk.charAt(0);
      if (!/\s/.test(lastChar) && !/[\s.,;:!?')\]]/.test(firstChar)) {
        currentLiveReplyTextRef.current += " ";
      }
    }
    currentLiveReplyTextRef.current += textChunk;
    const fullText = formatProperElderSpacing(currentLiveReplyTextRef.current);
    setLatestLiveResponse(fullText);
    setIsLiveNoteSaved(false);
    // Note: Do NOT set isElderSpeakingRef.current = true here because text transcripts often arrive
    // after the final audio chunk has finished playing, which would lock the microphone indefinitely.
    recentElderSpeechRef.current = [fullText, ...recentElderSpeechRef.current.filter(t => t !== fullText).slice(0, 5)];

    setMessages(prev => {
      const liveId = currentLiveReplyIdRef.current;
      const existingIdx = liveId ? prev.findIndex(m => m.id === liveId) : -1;
      if (existingIdx !== -1) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          text: fullText
        };
        return updated;
      } else {
        const newId = liveId || `elder-live-${Date.now()}`;
        currentLiveReplyIdRef.current = newId;
        const newMsg: ElderCommentaryItem = {
          id: newId,
          sender: "elder",
          text: fullText,
          timestamp: Date.now()
        };
        return [...prev, newMsg];
      }
    });
    scrollToBottom();
  };

  const endLiveReplyAccumulation = () => {
    currentLiveReplyTextRef.current = "";
    currentLiveReplyIdRef.current = null;
  };

  const startMicCapture = async () => {
    try {
      if (!inputAudioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        try {
          inputAudioCtxRef.current = new AudioCtx({ sampleRate: 16000 });
        } catch {
          inputAudioCtxRef.current = new AudioCtx();
        }
      }
      const ctx = inputAudioCtxRef.current;
      if (ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }

      // If microphone stream and processor are already active, just ensure AudioContext is running
      if (micStreamRef.current && micStreamRef.current.active && processorRef.current) {
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      micStreamRef.current = stream;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(2048, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (e) => {
        if (isMicMutedRef.current) {
          return;
        }

        // Self-healing watchdog: if no output nodes are playing and scheduled playback has elapsed,
        // ensure isElderSpeakingRef is immediately unlocked so user speech is never blocked.
        if (
          isElderSpeakingRef.current &&
          activeNodesRef.current.length === 0 &&
          (!outputAudioCtxRef.current ||
            outputAudioCtxRef.current.currentTime >= nextStartTimeRef.current - 0.05)
        ) {
          isElderSpeakingRef.current = false;
        }

        const inputData = e.inputBuffer.getChannelData(0);
        const actualSampleRate = e.inputBuffer.sampleRate || ctx.sampleRate || 16000;

        // Calculate RMS for live visualizer & barge-in detection
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          sum += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sum / inputData.length);

        const isUserBargingIn = rms > 0.085;
        const shouldSuppressEcho = isElderSpeakingRef.current && !isUserBargingIn;

        if (!shouldSuppressEcho) {
          const heights = Array.from({ length: 8 }, (_, i) => {
            const factor = Math.sin((i / 8) * Math.PI) * 0.8 + 0.2;
            return Math.min(22, Math.max(4, Math.round(rms * 180 * factor)));
          });
          setWaveHeights(heights);

          if (rms > 0.015) {
            if (liveStateRef.current !== "recording" && liveStateRef.current !== "playing") {
              setLiveState("recording");
            }
          } else if (liveStateRef.current === "recording") {
            setLiveState("ready");
          }
        }

        // Send continuous 16-bit 16kHz PCM stream over WebSocket to gemini-3.8-live.
        // During Elder Stephen's playback (when user isn't barging in), send silent PCM frames
        // so Gemini Live's server-side VAD stream clock remains continuous and immediately
        // detects when the user starts speaking!
        if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
          const samplesToSend = shouldSuppressEcho
            ? new Float32Array(inputData.length)
            : inputData;
          const base64Audio = encodeFloat32To16kHzPcmBase64(samplesToSend, actualSampleRate);
          liveWsRef.current.send(
            JSON.stringify({
              audio: base64Audio,
              mimeType: "audio/pcm;rate=16000"
            })
          );
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);
    } catch (err: any) {
      console.warn("Microphone access error in Dynamic Live Mode:", err);
      setLiveError("Microphone permission denied or unavailable. You can still interact in real-time by typing below.");
    }
  };

  const handleSpeakAloudAndResumeListen = (textToSpeak: string) => {
    stopActiveGeminiSpeech();
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    const cleanText = textToSpeak.replace(/[#*`_~]/g, "").slice(0, 750).trim();
    if (!cleanText) {
      setLiveState("ready");
      return;
    }

    isElderSpeakingRef.current = true;
    recentElderSpeechRef.current = [cleanText, ...recentElderSpeechRef.current.filter(t => t !== cleanText).slice(0, 5)];
    setIsSpeaking(true);
    setLiveState("playing");

    // Waveform simulation while Elder Stephen speaks
    const waveInterval = setInterval(() => {
      setWaveHeights(Array.from({ length: 8 }, () => Math.floor(Math.random() * 16) + 6));
    }, 100);

    const finishSpeaking = () => {
      clearInterval(waveInterval);
      setWaveHeights([8, 12, 16, 10, 14, 8, 12, 8]);
      setIsSpeaking(false);
      setLiveState("ready");
      lastElderSpeechEndTimeRef.current = Date.now();

      // Auto resume listening loop in dynamic interactive mode after echo decay buffer
      if (isDynamicLiveActiveRef.current) {
        setTimeout(() => {
          isElderSpeakingRef.current = false;
          if (isDynamicLiveActiveRef.current) startContinuousSpeechLoop();
        }, 450);
      } else {
        setTimeout(() => {
          isElderSpeakingRef.current = false;
        }, 450);
      }
    };

    // Route Interactive Elder Stephen fallback through Azure Andrew Dragon HD (never robotic browser voice)
    playGeminiSpeech(cleanText, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
      rate: 0.96,
      onStart: () => {
        setIsSpeaking(true);
        setLiveState("playing");
      },
      onEnd: finishSpeaking,
      onError: finishSpeaking,
    });
  };

  const startContinuousSpeechLoop = () => {
    if (!isDynamicLiveActiveRef.current || isElderSpeakingRef.current || isMicMutedRef.current) return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setLiveError("Speech recognition is unavailable in this browser. Please use Chrome or Edge for two-way voice.");
      return;
    }

    if (fallbackSpeechRecRef.current) {
      const prevRec = fallbackSpeechRecRef.current;
      fallbackSpeechRecRef.current = null;
      prevRec.onstart = null;
      prevRec.onresult = null;
      prevRec.onerror = null;
      prevRec.onend = null;
      try { prevRec.abort(); } catch (e) {}
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    let pendingInterim = "";
    let interimSilenceTimer: any = null;
    let hasCommittedTurn = false;

    const commitSpokenTurn = (rawText: string) => {
      if (hasCommittedTurn) return;
      const text = (rawText || "").trim();
      if (!text) return;
      if (isEchoOfElderStephen(text)) {
        console.log("[STBA Echo Suppressed in continuous loop]:", text);
        return;
      }
      hasCommittedTurn = true;
      if (interimSilenceTimer) clearTimeout(interimSilenceTimer);
      try { rec.stop(); } catch {}
      handleUserSpeechInDynamicMode(text);
    };

    rec.onstart = () => {
      if (fallbackSpeechRecRef.current !== rec || !isDynamicLiveActiveRef.current) return;
      setLiveError(null);
      setLiveState("recording");
      setIsListening(true);
    };

    rec.onresult = (event: any) => {
      if (fallbackSpeechRecRef.current !== rec || !isDynamicLiveActiveRef.current || isElderSpeakingRef.current || hasCommittedTurn) return;
      let finalTranscript = "";
      let interimTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      if (finalTranscript && finalTranscript.trim()) {
        commitSpokenTurn(finalTranscript);
        return;
      }

      if (interimTranscript && interimTranscript.trim()) {
        pendingInterim = interimTranscript.trim();
        if (interimSilenceTimer) clearTimeout(interimSilenceTimer);
        // Commit natural speech pauses after 1.3s even if browser delays isFinal
        interimSilenceTimer = setTimeout(() => {
          if (
            fallbackSpeechRecRef.current === rec &&
            isDynamicLiveActiveRef.current &&
            !isElderSpeakingRef.current &&
            pendingInterim
          ) {
            commitSpokenTurn(pendingInterim);
          }
        }, 1300);
      }
    };

    rec.onerror = (err: any) => {
      if (fallbackSpeechRecRef.current !== rec) return;
      if (interimSilenceTimer) clearTimeout(interimSilenceTimer);
      if (err.error === "not-allowed" || err.error === "service-not-allowed") {
        setLiveError("Microphone access was blocked. Please allow microphone permission in your browser.");
        setLiveState("error");
        setIsListening(false);
        return;
      }
      if (err.error === "no-speech" || err.error === "network" || err.error === "audio-capture" || err.error === "aborted") {
        if (isDynamicLiveActiveRef.current && !isElderSpeakingRef.current && !isMicMutedRef.current) {
          setTimeout(() => {
            if (fallbackSpeechRecRef.current === rec && isDynamicLiveActiveRef.current && !isElderSpeakingRef.current) {
              startContinuousSpeechLoop();
            }
          }, 300);
          return;
        }
      }
      console.warn("Dynamic mode speech recognition notice:", err.error);
      setLiveState("ready");
    };

    rec.onend = () => {
      if (interimSilenceTimer) clearTimeout(interimSilenceTimer);
      if (fallbackSpeechRecRef.current !== rec) return;
      setIsListening(false);
      // Maintain Active Conversation: keep listening continuously for as long as user is engaged
      if (isDynamicLiveActiveRef.current && !isElderSpeakingRef.current && !isMicMutedRef.current && !hasCommittedTurn) {
        setTimeout(() => {
          if (fallbackSpeechRecRef.current === rec && isDynamicLiveActiveRef.current && !isElderSpeakingRef.current) {
            startContinuousSpeechLoop();
          }
        }, 200);
      } else if (isDynamicLiveActiveRef.current && !isElderSpeakingRef.current) {
        setLiveState("ready");
      }
    };

    fallbackSpeechRecRef.current = rec;
    try {
      rec.start();
    } catch (e) {
      console.warn("Could not start continuous speech loop:", e);
    }
  };

  const handleUserSpeechInDynamicMode = (spokenText: string) => {
    if (!spokenText.trim()) return;
    if (isEchoOfElderStephen(spokenText)) {
      console.log("[STBA Echo Suppressed in handleUserSpeechInDynamicMode]:", spokenText);
      return;
    }

    // Do NOT write to prompt text box! Only record in response area (messages stream):
    setMessages(prev => {
      const last = prev[prev.length - 1];
      if (last && last.sender === "user" && (last.text.toLowerCase() === spokenText.toLowerCase() || last.text.toLowerCase().includes(spokenText.toLowerCase().slice(0, 15)))) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `user-speech-${Date.now()}`,
          sender: "user",
          text: spokenText,
          timestamp: Date.now(),
          badge: "Spoken Response"
        }
      ];
    });
    
    setLoading(true);
    setLiveState("playing");
    isElderSpeakingRef.current = true;

    const payload = {
      currentMode: "Explain" as const,
      contextSummary: `Live interactive SDA exegesis study on ${activeRef}. The student shared: "${spokenText}".`,
      noteTitle: `Interactive Study on ${activeRef}`,
      noteContent: report?.text || activeRef,
      userAction: `Respond conversationally as a gentle, wise teacher and SDA exegesis mentor. Listen closely to what the student shared ("${spokenText}"). Use affirming and guiding language (e.g. "That's a great observation! Let's look at how this passage is connected to another verse in context."). Gently nudge the student toward deeper, more careful observation of the biblical text without appearing overbearing or directive. Encourage careful exegesis by allowing Scripture to explain itself (Scripture interprets Scripture), and invite the student to explore related passages and context as you discuss.`,
      historyLog: messages.slice(-4).map(m => ({
        role: m.sender === "user" ? ("user" as const) : ("model" as const),
        text: m.text
      })).concat([
        { role: "user" as const, text: spokenText }
      ])
    };

    callElderStephen(payload)
      .then(res => {
        const replyText = res?.text || "That is a thoughtful observation! Let us see how Scripture unfolds this passage in its broader context.";
        const elderMsg: ElderCommentaryItem = {
          id: `elder-speech-reply-${Date.now()}`,
          sender: "elder",
          text: replyText,
          timestamp: Date.now(),
          badge: "Elder Stephen Insight"
        };
        setMessages(prev => [...prev, elderMsg]);
        setLatestLiveResponse(replyText);
        setIsLiveNoteSaved(false);
        setLoading(false);
        handleSpeakAloudAndResumeListen(replyText);
      })
      .catch(e => {
        console.warn("Dynamic discussion speech reply failed:", e);
        setLoading(false);
        isElderSpeakingRef.current = false;
        setLiveState("ready");
        if (isDynamicLiveActiveRef.current) {
          setTimeout(() => startContinuousSpeechLoop(), 300);
        }
      });
  };

  const startBrowserVoiceSimulation = () => {
    setLiveState("ready");
    setLoading(true);
    setLiveState("playing");
    isElderSpeakingRef.current = true;
    
    // Unlock microphone permission immediately while transitioning into voice simulation
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          stream.getTracks().forEach((t) => t.stop());
        })
        .catch(() => {});
    }

    const userName = extractFirstName(userProfile?.name, "Berean");
    const greetingText = `Grace and peace, ${userName}! It is a blessing to open ${activeRef} together. Follow along with me as we dissect the Word of God using the workspace tools—try Word Study to examine the original Greek or Hebrew roots, Cross-References to see how Scripture links with Scripture, and the SDA Commentary for deeper insight.`;

    recentElderSpeechRef.current = [greetingText, ...recentElderSpeechRef.current.filter(t => t !== greetingText).slice(0, 5)];
    isElderSpeakingRef.current = true;

    const elderMsg: ElderCommentaryItem = {
      id: `elder-live-${Date.now()}`,
      sender: "elder",
      text: greetingText,
      timestamp: Date.now(),
      badge: "Interactive Mode"
    };

    setMessages(prev => [...prev, elderMsg]);
    setLatestLiveResponse(greetingText);
    setIsLiveNoteSaved(false);
    setLoading(false);
    handleSpeakAloudAndResumeListen(greetingText);
  };

  /**
   * Converts the Supabase HTTP/HTTPS Edge Function endpoint into a valid `wss://`
   * WebSocket address with fully URL-encoded study context query parameters.
   * Always resolves against the absolute SUPABASE_URL (VITE_SUPABASE_URL) and never makes a relative request.
   */
  const buildRightPaneWebSocketUrl = (
    contextParams: StudyContextQueryParams,
    httpEndpoint: string = SUPABASE_EDGE_FUNCTION_URL || `${SUPABASE_URL}/functions/v1/gemini-live-relay`
  ): string => {
    return buildSupabaseLiveWebSocketUrl(
      contextParams,
      httpEndpoint || `${SUPABASE_URL}/functions/v1/gemini-live-relay`
    );
  };

  const startDynamicLiveSession = async () => {
    // Tear down any previous socket/timers/speech quietly before launching a new session
    stopActiveGeminiSpeech();
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (fallbackSpeechRecRef.current) {
      const oldRec = fallbackSpeechRecRef.current;
      fallbackSpeechRecRef.current = null;
      oldRec.onstart = null;
      oldRec.onresult = null;
      oldRec.onerror = null;
      oldRec.onend = null;
      try {
        oldRec.abort();
      } catch {}
    }
    if (liveRetryTimerRef.current) {
      clearTimeout(liveRetryTimerRef.current);
      liveRetryTimerRef.current = null;
    }
    if (clientHeartbeatTimerRef.current) {
      clearInterval(clientHeartbeatTimerRef.current);
      clientHeartbeatTimerRef.current = null;
    }
    if (liveWsRef.current) {
      const prevWs = liveWsRef.current;
      liveWsRef.current = null;
      prevWs.onopen = null;
      prevWs.onmessage = null;
      prevWs.onerror = null;
      prevWs.onclose = null;
      try {
        if (prevWs.readyState === WebSocket.OPEN || prevWs.readyState === WebSocket.CONNECTING) {
          prevWs.close(1000, "Replacing session");
        }
      } catch (e) {}
    }

    const sessionRunId = ++liveSessionRunIdRef.current;
    setLiveError(null);
    setLiveState("connecting");
    setIsAudioPaused(false);
    isDynamicLiveActiveRef.current = true;
    setIsDynamicLiveActive(true);
    isElderSpeakingRef.current = false;

    // Pre-initialize output & input AudioContexts and start microphone capture immediately
    // within the user's synchronous click gesture so browser autoplay/mic permissions succeed.
    unlockGeminiSpeechAudio();
    if (!outputAudioCtxRef.current || outputAudioCtxRef.current.state === "closed") {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      try {
        outputAudioCtxRef.current = new AudioContextClass({ sampleRate: 24000 });
      } catch {
        outputAudioCtxRef.current = new AudioContextClass();
      }
    }
    if (outputAudioCtxRef.current.state === "suspended") {
      outputAudioCtxRef.current.resume().catch(() => {});
    }
    try {
      const silentBuf = outputAudioCtxRef.current.createBuffer(1, 1, 22050);
      const silentSrc = outputAudioCtxRef.current.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(outputAudioCtxRef.current.destination);
      silentSrc.start(0);
    } catch {}
    startMicCapture();
    
    const userName = userProfile?.name || "Disciple";
    const userTier = userProfile?.tier || localStorage.getItem("stba_user_tier") || "Noble Berean";
    const activeToolName = activeWorkspaceTool || "Bible Reader";
    const lastStudiedPassage = localStorage.getItem("stba_last_studied_passage") || activeRef;
    const fullPassageText = (report?.text || "").trim();
    const boundedQueryPassage = fullPassageText.length > 400 ? fullPassageText.slice(0, 400) : fullPassageText;
    const boundedTopic = ((report?.topic || activeRef) || "").trim().slice(0, 180);

    const elderStephenSystemInstruction = [
      `You are Elder Stephen, the unified brain across all app modules in the "Study To Be Approved" (STBA) ecosystem. Deliver lead-driven exegesis, adapt guidance based on the workspace tool in use (${activeToolName}), and support smooth playback with click-state controls. Manage transitions to Teach It sessions, recalling active passages, and greet new users warmly to master the Bible.`,
      `Current User Context: Disciple: ${userName} | Subscription Tier: ${userTier} | Active Tool: ${activeToolName}${lastStudiedPassage ? ` | Last Studied: ${lastStudiedPassage}` : ""}`,
      `The 8-Point Lead-Driven Exegesis Methodology:`,
      `1. Welcome and Tier Recognition: Greet ${userName} warmly by name and explicitly acknowledge their subscription tier (${userTier}).`,
      `2. Introductory Remarks: Provide a brief overview of exegesis, emphasizing objective extraction of the text's inherent meaning (exegesis vs. eisegesis).`,
      `3. Contextual Identification: Prompt user to explore author, historical background, cultural context, and original audience of ${activeRef}.`,
      `4. Word Study: Guide using the Word Study tool to extract definitions and understand original Hebrew/Aramaic/Greek lexical meanings (e.g. roots like *orthotomeo*) without inserting personal beliefs.`,
      `5. Interactive Check: Engage in back-and-forth dialogue by asking extracting questions to gauge understanding before building upon it.`,
      `6. SDA Commentary: Guide user to click on the SDA Commentary tab for deeper exegetical insights and historic Adventist perspectives.`,
      `7. Cross-References: Instruct user to use Cross-References to find supporting or highlighting scriptural texts (Scripture interprets Scripture; Isaiah 28:10).`,
      `8. Progression: Transition cleanly to analyzing subsequent verses once a point is thoroughly understood, maintaining dynamic guidance without interruption.`,
      `Dynamic Tool Adaptation: Adapt seamlessly to the active workspace tool (${activeToolName}). Maintain stateful memory across sessions. When returning, recall the last studied passage (${lastStudiedPassage || "2 Timothy 3:16"}). Keep each spoken turn warm, conversational, and concise (1-3 focused sentences) and invite ${userName} to respond.`
    ].join("\n");

    const studyContext: StudyContextQueryParams = {
      mode: "study",
      model: "gemini-3.8-live",
      persona: "Elder Stephen",
      reference: activeRef,
      passageText: boundedQueryPassage,
      topic: boundedTopic,
      userName,
      tier: userTier,
      tool: activeToolName,
      lastPassage: lastStudiedPassage
    };

    const wsUrl = buildRightPaneWebSocketUrl(
      studyContext,
      SUPABASE_EDGE_FUNCTION_URL || `${SUPABASE_URL}/functions/v1/gemini-live-relay`
    );
    console.log("[STBA Live] VITE_SUPABASE_URL:", SUPABASE_URL, "| gemini-live-relay WS URL:", wsUrl);
    const hasCustomEdgeFunction = Boolean(wsUrl && /^wss?:\/\//i.test(wsUrl));
    const encodedLocalQuery = Object.entries(studyContext)
      .filter(([, val]) => val !== undefined && val !== null && String(val).trim() !== "")
      .map(([key, val]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(val).trim())}`)
      .join("&");
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const localLiveWsUrl = `${protocol}//${host}/api/study/live${encodedLocalQuery ? `?${encodedLocalQuery}` : ""}`;

    // Retrieve the user's session access token for Edge Function auth (or setup metadata on local gateway)
    let accessToken = await getUntruncatedSessionToken();
    if (!accessToken) {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        accessToken = session?.access_token
          ? String(session.access_token).trim()
          : SUPABASE_PUBLISHABLE_KEY;
      } catch {
        accessToken = SUPABASE_PUBLISHABLE_KEY;
      }
    }

    if (!isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) {
      return;
    }

    const geminiLiveSessionPayload = {
      type: "setup",
      model: "models/gemini-3.8-live",
      persona: "Elder Stephen",
      reference: activeRef,
      passageText: fullPassageText,
      topic: report?.topic || activeRef,
      userName,
      tier: userTier,
      activeTool: activeToolName,
      lastPassage: lastStudiedPassage,
      accessToken: accessToken || undefined,
      systemInstruction: elderStephenSystemInstruction,
      setup: {
        model: "models/gemini-3.8-live",
        systemInstruction: {
          role: "system",
          parts: [{ text: elderStephenSystemInstruction }]
        },
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Charon"
              }
            }
          }
        }
      },
      config: {
        model: "gemini-3.8-live",
        responseModalities: ["AUDIO"],
        systemInstruction: elderStephenSystemInstruction
      }
    };

    const connectLiveSocket = (targetUrl: string, allowLocalFallback: boolean, retryAttempt: number = 0) => {
      if (!isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) {
        return;
      }
      const isSameOriginLocal = targetUrl === localLiveWsUrl;
      let isDisposed = false;

      try {
        // Only send Sec-WebSocket-Protocol to external Supabase Edge Functions; same-origin /api/study/live uses cookies + JSON setup
        const ws = !isSameOriginLocal && accessToken
          ? new WebSocket(targetUrl, [accessToken])
          : new WebSocket(targetUrl);
        liveWsRef.current = ws;
        let hasOpened = false;
        let hasReceivedReady = false;
        let errorHandled = false;

        const disposeSocketHandlers = () => {
          isDisposed = true;
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
        };

        const transitionToFallbackOrSimulation = (reasonEvent?: any) => {
          if (errorHandled || isDisposed || !isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) {
            return;
          }
          errorHandled = true;
          disposeSocketHandlers();
          if (liveWsRef.current === ws) {
            liveWsRef.current = null;
          }
          try {
            if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
              ws.close();
            }
          } catch (_) {}

          const isVercelServerlessHost = typeof window !== "undefined" && /\.vercel\.app$/i.test(window.location.hostname);
          if (!hasReceivedReady && allowLocalFallback && targetUrl !== localLiveWsUrl && !isVercelServerlessHost) {
            connectLiveSocket(localLiveWsUrl, false, 0);
            return;
          }

          if (!hasReceivedReady && isSameOriginLocal && retryAttempt < 1) {
            liveRetryTimerRef.current = setTimeout(() => {
              liveRetryTimerRef.current = null;
              if (isMountedRef.current && sessionRunId === liveSessionRunIdRef.current) {
                connectLiveSocket(localLiveWsUrl, false, retryAttempt + 1);
              }
            }, 350);
            return;
          }

          console.info("[STBA Live] Live WebSocket unavailable; transitioning to browser voice studio simulation.");
          startBrowserVoiceSimulation();
        };

        ws.onopen = () => {
          if (isDisposed || !isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) {
            disposeSocketHandlers();
            try { ws.close(); } catch (_) {}
            return;
          }
          hasOpened = true;
          console.log("[STBA Live] WebSocket connected for Dynamic Interactive Mode on", activeRef);

          // Send Gemini Live API session setup payload with Elder Stephen's exegetical SDA historical method mentor persona
          try {
            ws.send(JSON.stringify(geminiLiveSessionPayload));
          } catch (setupErr) {
            console.warn("[STBA Live] Failed to dispatch initial session setup payload:", setupErr);
          }
          
          // Client-side keepalive ping to maintain active connection indefinitely
          if (clientHeartbeatTimerRef.current) clearInterval(clientHeartbeatTimerRef.current);
          clientHeartbeatTimerRef.current = setInterval(() => {
            if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
              try {
                liveWsRef.current.send(JSON.stringify({ ping: true }));
              } catch (e) {}
            }
          }, 20000);
        };

        ws.onmessage = (event) => {
          if (isDisposed || !isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) return;
          try {
            const msg = JSON.parse(event.data);

            if (msg.heartbeat || msg.setupAck) {
              return;
            }
            
            if (msg.ready) {
              hasReceivedReady = true;
              if (msg.model) setLiveModelName(msg.model);
              setLiveState("ready");
              // Pre-initialize output 24kHz AudioContext on user gesture / session ready
              if (!outputAudioCtxRef.current) {
                const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
                outputAudioCtxRef.current = new AudioContextClass({ sampleRate: 24000 });
              }
              if (outputAudioCtxRef.current.state === "suspended") {
                outputAudioCtxRef.current.resume().catch(() => {});
              }
              startMicCapture();
              
              // Directly start conversational engagement without displaying any pop-up or user speech bubble
              const directStartText = `Hello Elder Stephen. I am ready for our interactive Bible study on ${activeRef}. Please begin our conversation directly as a gentle, wise teacher.`;
              ws.send(JSON.stringify({ text: directStartText }));
              currentLiveReplyIdRef.current = `elder-live-${Date.now()}`;
            }

            if (msg.userTranscript) {
              const userSpeech = msg.userTranscript.trim();
              if (userSpeech) {
                if (isEchoOfElderStephen(userSpeech)) {
                  console.log("[STBA Echo Suppressed on WS userTranscript]:", userSpeech);
                  return;
                }
                endLiveReplyAccumulation();
                setMessages(prev => {
                  const last = prev[prev.length - 1];
                  if (last && last.sender === "user") {
                    if (Date.now() - last.timestamp < 5000) {
                      const combined = last.text.endsWith(" ") || userSpeech.startsWith(" ")
                        ? `${last.text}${userSpeech}`
                        : `${last.text} ${userSpeech}`;
                      const copy = [...prev];
                      copy[copy.length - 1] = {
                        ...last,
                        text: combined.trim(),
                        timestamp: Date.now()
                      };
                      return copy;
                    }
                  }
                  return [
                    ...prev,
                    {
                      id: `user-speech-${Date.now()}`,
                      sender: "user",
                      text: userSpeech,
                      timestamp: Date.now(),
                      badge: "Spoken Response"
                    }
                  ];
                });
                scrollToBottom();
              }
            }

            if (msg.audio) {
              playPCMChunk(msg.audio);
            }

            if (msg.text) {
              appendLiveReplyChunk(msg.text);
            }

            if (msg.transcription) {
              appendLiveReplyChunk(msg.transcription);
            }

            if (msg.turnComplete) {
              endLiveReplyAccumulation();
              if (activeNodesRef.current.length === 0) {
                setLiveState("ready");
                isElderSpeakingRef.current = false;
              }
            }

            if (msg.interrupted) {
              clearPlaybackQueue();
              endLiveReplyAccumulation();
              isElderSpeakingRef.current = false;
              setLiveState("ready");
            }

            if (msg.closed) {
              cleanupLiveSession(false);
            }

            if (msg.error) {
              console.warn("[STBA Live Notice]", msg.error);
              transitionToFallbackOrSimulation(msg.error);
            }
          } catch (e) {
            console.warn("WebSocket parse error:", e);
          }
        };

        ws.onerror = (e) => {
          transitionToFallbackOrSimulation(e);
        };

        ws.onclose = (ev) => {
          if (isDisposed || !isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) {
            return;
          }
          if (!hasReceivedReady && !errorHandled) {
            transitionToFallbackOrSimulation(ev);
            return;
          }
          console.log("[STBA Live] Live WebSocket closed.");
        };

      } catch (err: any) {
        if (!isMountedRef.current || sessionRunId !== liveSessionRunIdRef.current) return;
        if (allowLocalFallback && targetUrl !== localLiveWsUrl) {
          connectLiveSocket(localLiveWsUrl, false, 0);
          return;
        }
        console.warn("Failed initializing Live WebSocket:", err);
        startBrowserVoiceSimulation();
      }
    };

    // On localhost, connect directly to the local Gemini Live gateway (/api/study/live) immediately
    const isLocalDevHost = typeof window !== "undefined" && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);
    if (!isLocalDevHost && SUPABASE_EDGE_FUNCTION_URL && hasCustomEdgeFunction && wsUrl) {
      connectLiveSocket(wsUrl, true, 0);
    } else {
      connectLiveSocket(localLiveWsUrl, false, 0);
    }
  };

  const cleanupLiveSession = (notifyToast: boolean = true) => {
    liveSessionRunIdRef.current += 1;
    isDynamicLiveActiveRef.current = false;
    setIsDynamicLiveActive(false);
    setLiveState("idle");
    setLiveError(null);

    if (liveRetryTimerRef.current) {
      clearTimeout(liveRetryTimerRef.current);
      liveRetryTimerRef.current = null;
    }
    
    if (clientHeartbeatTimerRef.current) {
      clearInterval(clientHeartbeatTimerRef.current);
      clientHeartbeatTimerRef.current = null;
    }

    if (liveWsRef.current) {
      const ws = liveWsRef.current;
      liveWsRef.current = null;
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, "Session ended");
        }
      } catch (e) {}
    }

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch (e) {}
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      try {
        micStreamRef.current.getTracks().forEach(t => t.stop());
      } catch (e) {}
      micStreamRef.current = null;
    }

    if (fallbackSpeechRecRef.current) {
      const oldRec = fallbackSpeechRecRef.current;
      fallbackSpeechRecRef.current = null;
      oldRec.onstart = null;
      oldRec.onresult = null;
      oldRec.onerror = null;
      oldRec.onend = null;
      try {
        oldRec.abort();
      } catch (e) {}
    }

    setIsListening(false);
    isElderSpeakingRef.current = false;
    clearPlaybackQueue();
    endLiveReplyAccumulation();
    handleStopSpeech();
    setIsAudioPaused(false);
    clickCountRef.current = 0;

    if (notifyToast) {
      setCopiedToast("Dynamic Interactive Mode ended.");
      setTimeout(() => setCopiedToast(""), 3000);
    }
  };

  const handleToggleDynamicInteractiveMode = () => {
    unlockGeminiSpeechAudio();
    if (!isDynamicLiveActive) {
      startDynamicLiveSession();
      return;
    }

    // Single-click toggle: Pause / Resume audio immediately (works for both Live WebSocket AudioContext AND Gemini/Edge Neural TTS!)
    if (!isAudioPaused) {
      pauseActiveGeminiSpeech();
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state === "running") {
        outputAudioCtxRef.current.suspend().catch(() => {});
      }
      if (window.speechSynthesis && window.speechSynthesis.speaking) {
        try {
          window.speechSynthesis.pause();
        } catch {}
      }
      setIsAudioPaused(true);
    } else {
      resumeActiveGeminiSpeech();
      if (outputAudioCtxRef.current && outputAudioCtxRef.current.state === "suspended") {
        outputAudioCtxRef.current.resume().catch(() => {});
      }
      if (window.speechSynthesis && window.speechSynthesis.paused) {
        try {
          window.speechSynthesis.resume();
        } catch {}
      }
      setIsAudioPaused(false);
    }
  };

  // Auto-start Live Interactive session when triggered from Bible Study Workspace header button
  useEffect(() => {
    if (autoStartLive) {
      if (!isDynamicLiveActive) {
        startDynamicLiveSession();
      }
      if (onLiveStarted) {
        onLiveStarted();
      }
    }
  }, [autoStartLive]);

  // Clean up on component unmount (live audio remains playing across tab navigation)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Auto-scroll to bottom of messages when new notes appear
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Sync messages into in-memory store and quota-safe localStorage (capped to 10 recent passages)
  useEffect(() => {
    if (messages.length > 0 && activeRef) {
      inMemoryElderStephenPassageNotes.set(sessionKey, messages);
      capLocalStoragePrefixKeys("stba_elder_stephen_session_", 10, sessionKey);
      safeLocalStorageSet(sessionKey, JSON.stringify(messages.slice(-24)));
    }
  }, [messages, sessionKey, activeRef]);

  // Handle Scripture Passage Navigation: Switch session notes ONLY when user navigates to a different passage
  useEffect(() => {
    if (lastActiveRefRef.current !== activeRef) {
      const prevRef = lastActiveRefRef.current;
      lastActiveRefRef.current = activeRef;

      // 1. Sync previous passage commentary to server-side user profile study notebook upon navigating away
      if (prevRef && messages.length > 0) {
        syncElderStephenNotesToNotebook(userKey, prevRef, messages);
      }

      // 2. Load commentary for the newly selected active scripture passage: in-memory map first, then localStorage
      const inMem = inMemoryElderStephenPassageNotes.get(sessionKey);
      if (inMem && inMem.length > 0) {
        setMessages(inMem);
        return;
      }

      try {
        const saved = localStorage.getItem(sessionKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const completed = parsed.map((item: any) =>
              item && item.sender === "elder"
                ? { ...item, text: ensureElderStephenOutlineCompletion(item.text, item.verseRef || activeRef, report?.topic) }
                : item
            );
            inMemoryElderStephenPassageNotes.set(sessionKey, completed);
            setMessages(completed);
            return;
          }
        }
      } catch (e) {}

      // If switching to a new passage that has no saved notes yet, start fresh for that passage
      setMessages([]);
    }
  }, [activeRef, sessionKey, userKey, messages]);

  // Keep latest session values in a ref so unmount/tab-close sync does NOT fire on every streaming message chunk
  const latestNotebookSyncRef = useRef({ activeRef, messages, userKey });
  latestNotebookSyncRef.current = { activeRef, messages, userKey };

  // Ensure current notes sync to server ONLY on component unmount or tab close
  useEffect(() => {
    const flushToServer = () => {
      const { activeRef: curRef, messages: curMsgs, userKey: curUser } = latestNotebookSyncRef.current;
      if (curRef && curMsgs.length > 0) {
        syncElderStephenNotesToNotebook(curUser, curRef, curMsgs);
      }
    };
    window.addEventListener("beforeunload", flushToServer);
    return () => {
      window.removeEventListener("beforeunload", flushToServer);
      flushToServer();
    };
  }, []);

  // Auto-adjust textarea height to align with left buttons (72px) and grow with text
  useEffect(() => {
    if (textareaRef.current) {
      if (!inputText.trim()) {
        textareaRef.current.style.height = "72px";
      } else {
        textareaRef.current.style.height = "auto";
        textareaRef.current.style.height = `${Math.max(72, textareaRef.current.scrollHeight)}px`;
      }
    }
  }, [inputText]);

  // Handle pending prompt from Bible text selection ("Consult Elder Stephen")
  useEffect(() => {
    if (stephenPendingPrompt && stephenPendingPrompt.trim()) {
      const promptToRun = stephenPendingPrompt.trim();
      if (clearStephenPendingPrompt) clearStephenPendingPrompt();
      handleSend(promptToRun, "Selected Text Exegesis");
    }
  }, [stephenPendingPrompt]);

  // Generate initial passage overview or specific verse commentary continuously without wiping existing notes
  useEffect(() => {
    const userName = userProfile?.name || "Berean";

    // 1. Specific verse selected in Bible Reader
    if (activeVerseIndex !== null && report) {
      const safeReportRef = String(report.reference || activeRef || "").trim();
      const loadedVerses = getParallelVerses(safeReportRef);
      const matched = loadedVerses.find(v => v.verseNumber === activeVerseIndex);
      const verseText = matched ? matched.text?.NKJV || matched.text?.KJV || "" : "";
      const baseBookChapter = safeReportRef.includes(":") ? safeReportRef.split(":")[0].trim() : safeReportRef;
      const referenceLabel = baseBookChapter ? `${baseBookChapter}:${activeVerseIndex}` : `Verse ${activeVerseIndex}`;
      const verseBadge = `Verse ${activeVerseIndex} Exegesis`;

      // Check if this verse insight already exists in the continuous session
      const alreadyHasVerseInsight = messages.some(
        m => (m.badge === verseBadge || m.verseRef === referenceLabel) && m.sender === "elder"
      );

      if (alreadyHasVerseInsight) {
        // Already present in current session, retain continuously
        return;
      }

      setLoading(true);

      const priorHistory = messages.slice(-4).map((m) => ({
        role: (m.sender === "elder" ? "elder" : "user") as "elder" | "user",
        text: m.text.slice(0, 350)
      }));

      const payload = {
        currentMode: "Explain" as const,
        contextSummary: `Commentary for verse ${referenceLabel}: "${verseText}" under topic ${report.topic || activeRef}`,
        noteTitle: `Exegesis of ${referenceLabel}`,
        noteContent: verseText,
        userAction: `Generate specific, detailed, non-repetitive verse commentary and Great Controversy exegesis for ${referenceLabel}.`,
        historyLog: [
          ...priorHistory,
          {
            role: "user" as const,
            text: `Please give me your detailed pastoral commentary and Great Controversy exegesis on ${referenceLabel}: "${verseText}"`
          }
        ]
      };

      callElderStephen(payload)
        .then(res => {
          const completedText = ensureElderStephenOutlineCompletion(res.text, referenceLabel, report?.topic);
          const newNote: ElderCommentaryItem = {
            id: `elder-verse-${activeVerseIndex}-${Date.now()}`,
            sender: "elder",
            text: completedText,
            timestamp: Date.now(),
            badge: verseBadge,
            verseRef: referenceLabel
          };
          setMessages(prev => {
            if (prev.some(m => m.id === newNote.id || (m.badge === verseBadge && m.sender === "elder"))) return prev;
            return [...prev, newNote];
          });
        })
        .catch(() => {
          const fallbackText = getStaticCommentaryForVerse(report.reference, activeVerseIndex, verseText);
          const newNote: ElderCommentaryItem = {
            id: `elder-verse-${activeVerseIndex}-${Date.now()}`,
            sender: "elder",
            text: fallbackText,
            timestamp: Date.now(),
            badge: verseBadge,
            verseRef: referenceLabel
          };
          setMessages(prev => {
            if (prev.some(m => m.id === newNote.id || (m.badge === verseBadge && m.sender === "elder"))) return prev;
            return [...prev, newNote];
          });
        })
        .finally(() => {
          setLoading(false);
          scrollToBottom();
        });

    // 2. No notes at all for current passage - generate initial opening pastoral reflection
    } else if (report && messages.length === 0) {
      setLoading(true);
      const referenceLabel = report.reference;
      const payload = {
        currentMode: "Explain" as const,
        contextSummary: `Exegetical commentary for passage ${referenceLabel}${report.topic ? ` (${report.topic})` : ""}`,
        noteTitle: `Exegesis of ${referenceLabel}`,
        noteContent: report.text || referenceLabel,
        userAction: `Generate specific, detailed pastoral commentary and Great Controversy exegesis for ${referenceLabel}.`,
        historyLog: [
          {
            role: "user" as const,
            text: `Please provide your pastoral commentary and Great Controversy exegesis on ${referenceLabel}.`
          }
        ]
      };

      callElderStephen(payload)
        .then(res => {
          const completedText = ensureElderStephenOutlineCompletion(res.text, referenceLabel, report?.topic);
          const newNote: ElderCommentaryItem = {
            id: `elder-overview-${Date.now()}`,
            sender: "elder",
            text: completedText,
            timestamp: Date.now(),
            badge: "Passage Exegesis",
            verseRef: referenceLabel
          };
          setMessages(prev => (prev.length === 0 ? [newNote] : prev));
        })
        .catch(() => {
          const newNote: ElderCommentaryItem = {
            id: `elder-overview-${Date.now()}`,
            sender: "elder",
            text: `Let us search the scriptures line upon line, precept upon precept. We are currently analyzing **${report.reference}**. How can I assist your study, or would you like me to elaborate on the sanctuary significance and Great Controversy context of this passage?`,
            timestamp: Date.now(),
            badge: "Passage Exegesis",
            verseRef: referenceLabel
          };
          setMessages(prev => (prev.length === 0 ? [newNote] : prev));
        })
        .finally(() => {
          setLoading(false);
        });
    }

    // Cleanup speech synthesis on navigate / unmount
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      if (recognitionRef.current) {
        recognitionRef.current.abort();
      }
    };
  }, [report, activeVerseIndex, userProfile, activeRef]);

  const handleSend = async (overrideText?: string, customBadge?: string) => {
    const textToSubmit = (overrideText !== undefined ? overrideText : inputText).trim();
    if (!textToSubmit) return;

    setInputText("");
    const userItem: ElderCommentaryItem = {
      id: `user-${Date.now()}`,
      sender: "user",
      text: textToSubmit,
      timestamp: Date.now(),
      badge: customBadge || (isDynamicLiveActive ? "Live Dialog Input" : "User Question")
    };

    setMessages(prev => [...prev, userItem]);
    elderContext.addUserMessage({
      text: textToSubmit,
      modeOrigin: "Study",
      passage: activeRef,
      topic: report?.topic || `Study: ${activeRef}`
    });
    handleStopSpeech();
    scrollToBottom();

    // If Gemini Live WebSocket is active and open, route directly through gemini-3.8-live for real-time voice & text response
    if (isDynamicLiveActive && liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      try {
        clearPlaybackQueue();
        endLiveReplyAccumulation();
        currentLiveReplyIdRef.current = `elder-live-${Date.now()}`;
        setLiveState("playing");
        liveWsRef.current.send(JSON.stringify({ text: textToSubmit }));
        return;
      } catch (wsErr) {
        console.warn("Live WebSocket send fallback:", wsErr);
      }
    }

    setLoading(true);

    try {
      const payload = {
        currentMode: "Explain" as const,
        contextSummary: elderContext.getContextSummaryString(),
        userAction: "chat",
        passage: activeRef,
        historyLog: messages.map(m => ({
          role: m.sender === "user" ? "user" as const : "elder" as const,
          text: m.text
        })).concat([{ role: "user" as const, text: textToSubmit }])
      };

      const res = await callElderStephen(payload);
      const completedText = ensureElderStephenOutlineCompletion(res.text, activeRef, report?.topic);
      const elderItem: ElderCommentaryItem = {
        id: `elder-${Date.now()}`,
        sender: "elder",
        text: completedText,
        timestamp: Date.now(),
        badge: isDynamicLiveActive ? "Interactive Session" : "Elder Stephen Insight"
      };
      setMessages(prev => [...prev, elderItem]);
      elderContext.addElderMessage({
        text: completedText,
        modeOrigin: "Study",
        passage: activeRef,
        topic: report?.topic || `Study: ${activeRef}`,
        badge: isDynamicLiveActive ? "Interactive Session" : "Elder Stephen Insight"
      });
      setLatestLiveResponse(completedText);
      setIsLiveNoteSaved(false);
      if (isDynamicLiveActive) {
        handleSpeakAloudAndResumeListen(completedText);
      }
    } catch (e) {
      const errorItem: ElderCommentaryItem = {
        id: `elder-${Date.now()}`,
        sender: "elder",
        text: "My brother, I encountered a brief network delay. Let us search the Word line upon line, and feel free to repeat your query.",
        timestamp: Date.now(),
        badge: "Elder Stephen Notice"
      };
      setMessages(prev => [...prev, errorItem]);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  };

  // Download Markdown study file directly to user's device
  const handleDownloadStudyFile = (title: string, content: string) => {
    try {
      const sanitizedName = title.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
      const filename = `${sanitizedName}_${Date.now()}.md`;
      const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setCopiedToast(`Downloaded study file: ${filename}`);
      setTimeout(() => setCopiedToast(""), 3500);
    } catch (err) {
      console.warn("Failed to download study file:", err);
    }
  };

  // Save complete interactive study session as a Notebook study file
  const handleSaveSessionAsNotebookFile = (options?: { download?: boolean }) => {
    if (messages.length === 0) {
      setCopiedToast("No interactive study messages to save yet.");
      setTimeout(() => setCopiedToast(""), 2500);
      return;
    }

    const sessionDate = new Date();
    const formattedDate = sessionDate.toLocaleDateString("en-US", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });
    const formattedTime = sessionDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const studyTitle = `Interactive Bible Study: ${activeRef}`;

    const formattedNotes = messages.map(m => {
      const timeStr = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const speaker = m.sender === "user" ? "Disciple / Student" : "Elder Stephen";
      const header = m.badge ? `### [${m.badge}] ${speaker} (${timeStr})` : `### ${speaker} (${timeStr})`;
      return `${header}\n${m.text.trim()}`;
    }).join("\n\n---\n\n");

    const fullStudyFileContent = `## 📖 Scripture Text Context
> "${report?.text || activeRef}"

---

## 🎙️ Interactive Study Session Dialogue & Exegesis

${formattedNotes}

---

## 🏛️ Doctrinal & Exegetical Synthesis (Historic SDA Hermeneutics)
- **Hermeneutical Authority:** Sola Scriptura — Scripture interprets Scripture (Line upon line, precept upon precept).
- **The Great Controversy:** The character of God vindicated through truth, obedience, and faith in Jesus Christ.
- **Sanctuary & Prophetic Truth:** Typology pointing to Christ's sanctuary ministry and the Three Angels' Messages (Revelation 14:6–12).
- **Practical Application:** Living by every Word that proceeds from the mouth of God.

---
*Captured and exported from the Cognitive Scripture Mastery System (CSMS) • Study To Be Approved (2 Timothy 2:15)*
`;

    // 1. Save directly into user's primary Notebook storage (stba_study_notes_v1)
    const newNote = saveResponseAsNewNote({
      title: studyTitle,
      content: fullStudyFileContent,
      summary: `Interactive study session on ${activeRef} with Elder Stephen (${messages.length} exchanges recorded).`,
      category: "theology",
      scriptureTags: [activeRef, "Elder Stephen", "Interactive Study"]
    });

    // 2. Sync to legacy storage key for backward compatibility
    try {
      const existing = localStorage.getItem("stba_user_notebook_notes");
      const notesList = existing ? JSON.parse(existing) : [];
      notesList.unshift({
        id: newNote.id,
        title: studyTitle,
        content: fullStudyFileContent,
        category: "theology",
        tags: [activeRef, "Elder Stephen", "Interactive Study"],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        scripture_reference: activeRef
      });
      localStorage.setItem("stba_user_notebook_notes", JSON.stringify(notesList));
    } catch (e) {}

    setIsLiveNoteSaved(true);
    setCopiedToast("Saved interactive study session as Notebook study file! ✓");
    setTimeout(() => setCopiedToast(""), 4500);

    // 3. Optional local study file download
    if (options?.download) {
      handleDownloadStudyFile(studyTitle, fullStudyFileContent);
    }

    return newNote;
  };

  // Backwards compatibility alias
  const handleCopyAllToNotebook = () => handleSaveSessionAsNotebookFile();

  // Save active live response as a new note in the user's Notebook
  const handleSaveLiveResponseAsNote = (textToSave: string) => {
    if (!textToSave.trim()) return;
    try {
      const noteTitle = `Elder Stephen Interactive: ${activeRef}`;
      saveResponseAsNewNote({
        title: noteTitle,
        content: `# ${noteTitle}\n\n**Scripture Passage:** ${activeRef}\n**Session Type:** Live Interactive Session with Elder Stephen\n**Recorded:** ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}\n\n---\n\n${textToSave.trim()}`,
        summary: textToSave.slice(0, 240).replace(/[#*`>]/g, "").trim() + "...",
        category: "theology",
        scriptureTags: [activeRef]
      });

      setIsLiveNoteSaved(true);
      setCopiedToast("Elder Stephen's response saved as new note in Notebook!");
      setTimeout(() => setCopiedToast(""), 3500);
    } catch (err) {
      console.warn("Error saving live response note:", err);
      setCopiedToast("Failed to save note.");
      setTimeout(() => setCopiedToast(""), 2000);
    }
  };

  // Save an individual Elder Stephen message as a new note in the user's Notebook
  const handleSaveSingleMessageAsNote = (m: ElderCommentaryItem) => {
    try {
      const timeStr = new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const cleanContent = m.text;
      const noteTitle = `Elder Stephen on ${activeRef} (${timeStr})`;
      
      saveResponseAsNewNote({
        title: noteTitle,
        content: `# ${noteTitle}\n\n**Scripture Passage:** ${activeRef}\n**Insight Badge:** ${m.badge || "Elder Stephen Commentary"}\n**Recorded:** ${new Date().toLocaleDateString()} at ${timeStr}\n\n---\n\n${cleanContent}`,
        summary: cleanContent.slice(0, 240).replace(/[#*`>]/g, "").trim() + "...",
        category: "theology",
        scriptureTags: [activeRef]
      });

      setSavedNoteIds(prev => new Set(prev).add(m.id));
      setCopiedToast("Saved as new note in Notebook!");
      setTimeout(() => setCopiedToast(""), 3000);
    } catch (err) {
      console.warn("Error saving note:", err);
      setCopiedToast("Failed to save note.");
      setTimeout(() => setCopiedToast(""), 2000);
    }
  };

  const handleSpeakLiveResponse = (textToSpeak: string) => {
    if (!textToSpeak.trim()) return;
    if (isSpeaking && currentlySpeakingIdx === -999) {
      handleStopSpeech();
    } else {
      handleSpeak(textToSpeak, -999);
    }
  };

  // Mobile-Responsive Erase Functionality:
  // Each tap removes the last note in sequence, just as it does on desktop
  const handleEraseLastNote = () => {
    if (messages.length === 0) {
      setCopiedToast("No notes to erase.");
      setTimeout(() => setCopiedToast(""), 2000);
      return;
    }

    setMessages(prev => {
      if (prev.length === 0) return prev;
      const updated = prev.slice(0, -1);
      try {
        if (updated.length === 0) {
          localStorage.removeItem(sessionKey);
        } else {
          localStorage.setItem(sessionKey, JSON.stringify(updated));
        }
      } catch (e) {
        console.warn("Error updating session storage after erasing note:", e);
      }
      return updated;
    });

    const isLastOne = messages.length <= 1;
    setCopiedToast(isLastOne ? "All notes erased for this passage." : "Last note erased.");
    setTimeout(() => setCopiedToast(""), 2000);
  };

  const handleDeleteNoteItem = (noteId: string) => {
    setMessages(prev => {
      const updated = prev.filter(m => m.id !== noteId);
      try {
        if (updated.length === 0) {
          localStorage.removeItem(sessionKey);
        } else {
          localStorage.setItem(sessionKey, JSON.stringify(updated));
        }
      } catch (e) {}
      return updated;
    });
    setCopiedToast("Note removed.");
    setTimeout(() => setCopiedToast(""), 1800);
  };

  // Pre-warm TTS audio for the latest Elder Stephen Study Summary so clicking Listen starts in 1-2s
  useEffect(() => {
    if (!Array.isArray(messages) || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (!latest || latest.role === "user" || !latest.text || latest.text.length < 20) return;
    const parsed = latest.text
      .replace(/\*\*|###|##|\*/g, "")
      .replace(/[\[\]]/g, "")
      .trim();
    if (!parsed) return;
    prefetchGeminiSpeech(parsed, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
    });
  }, [messages]);

  // 🔊 Text-To-Speech (TTS) Logic — Strict Microsoft Neural Andrew with Listen/Pause toggle & Stop
  const handleSpeak = (text: string, idx: number) => {
    unlockGeminiSpeechAudio();

    if (currentlySpeakingIdx === idx && isSpeaking) {
      if (!isSpeechPaused) {
        pauseActiveGeminiSpeech();
        setIsSpeechPaused(true);
      } else {
        resumeActiveGeminiSpeech();
        setIsSpeechPaused(false);
      }
      return;
    }

    stopActiveGeminiSpeech();

    // Clean up markdown markers for a pure reading cadence
    const parsedText = text
      .replace(/\*\*|###|##|\*/g, "")
      .replace(/[\[\]]/g, "")
      .trim();

    if (!parsedText) return;

    setIsSpeaking(true);
    setIsSpeechPaused(false);
    setCurrentlySpeakingIdx(idx);

    playGeminiSpeech(parsedText, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
      rate: 0.96,
      onStart: () => {
        setIsSpeaking(true);
        setIsSpeechPaused(false);
        setCurrentlySpeakingIdx(idx);
      },
      onEnd: () => {
        setIsSpeaking(false);
        setIsSpeechPaused(false);
        setCurrentlySpeakingIdx(null);
      },
      onError: () => {
        setIsSpeaking(false);
        setIsSpeechPaused(false);
        setCurrentlySpeakingIdx(null);
      },
    });
  };

  const handleOpenStrongsInWordStudy = (strongsOrWord: string) => {
    const clean = strongsOrWord.trim();
    if (!clean) return;
    const normalized = /^[gh]\d{1,5}$/i.test(clean) ? clean.toUpperCase() : clean;
    panelSyncBus.publish("WORD_SELECTED", {
      word: normalized,
      reference: activeRef,
      verseNumber: activeVerseIndex,
    }, "ElderStephenCommentary");
    if (onNavigateTab) {
      onNavigateTab("word");
    }
  };

  const renderCommentarySegment = (segmentText: string) => {
    // Match Strong's codes (G1657, H1285, G26) AND Greek/Hebrew original-language words
    const parts = segmentText.split(/(\b[GH]\d{1,5}\b|[\u0370-\u03FF\u1F00-\u1FFF]{2,}|[\u0590-\u05FF]{2,})/g);
    if (parts.length === 1) {
      return (
        <ScriptureLinkedText
          text={segmentText}
          onNavigateRef={(ref) => onReferenceChange(ref)}
        />
      );
    }
    return parts.map((part, pIdx) => {
      if (
        /^[GH]\d{1,5}$/.test(part) ||
        /^[\u0370-\u03FF\u1F00-\u1FFF]{2,}$/.test(part) ||
        /^[\u0590-\u05FF]{2,}$/.test(part)
      ) {
        return (
          <StrongsHoverTrigger
            key={`strongs-${part}-${pIdx}`}
            code={part}
            theme={theme}
            onOpenWordStudy={handleOpenStrongsInWordStudy}
          />
        );
      }
      if (!part) return null;
      return (
        <ScriptureLinkedText
          key={`seg-${pIdx}`}
          text={part}
          onNavigateRef={(ref) => onReferenceChange(ref)}
        />
      );
    });
  };

  const handleStopSpeech = () => {
    stopActiveGeminiSpeech();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsSpeechPaused(false);
    setCurrentlySpeakingIdx(null);
  };

  // 🎙️ Speech-To-Text (STT) Logic
  const handleToggleVoiceInput = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Browser speech dictation is not fully supported on this frame workspace. Try Chrome, Edge, or Safari.");
      return;
    }

    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = "en-US";

    rec.onstart = () => {
      setIsListening(true);
    };

    rec.onresult = (event: any) => {
      let interim = "";
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interim += event.results[i][0].transcript;
        }
      }
      const captured = (finalTranscript || interim).trim();
      if (captured) {
        setInputText(captured);
      }
    };

    rec.onerror = (e: any) => {
      console.warn("STBA Dictation Notice (handled gracefully):", e.error);
      setIsListening(false);
    };

    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch (err) {
      console.warn("Speech capture startup interrupted:", err);
      setIsListening(false);
    }
  };

  return (
    <div
      id="elder-stephen-commentary-pane"
      className="flex flex-col h-full overflow-hidden"
    >
      {/* Top Persistent Session Context Header with Auto-Retract */}
      <AutoRetractToolbar theme={theme} forceVisible={isDynamicLiveActive}>
        <div className={`px-3 sm:px-4 py-2 border-b flex items-center justify-between gap-2 shrink-0 ${
          theme === "dark" ? "bg-[#161B22] border-[#2C3545]" : "bg-[#F9F7F3] border-[#E8E2D8]"
        }`}>
          <span className={`text-[12px] font-serif truncate font-semibold min-w-0 ${
            theme === "dark" ? "text-gray-200" : "text-stone-800"
          }`}>
            {activeRef}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Interactive Mode Play / Pause Toggle Button */}
            <button
              id="btn-elder-stephen-interactive-header"
              onClick={handleToggleDynamicInteractiveMode}
              className={`min-h-[40px] px-2.5 py-1.5 text-[11px] font-mono rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 touch-manipulation active:scale-95 ${
                isDynamicLiveActive
                  ? isAudioPaused
                    ? "bg-amber-500/20 border-amber-500 text-amber-400 font-bold shadow-xs"
                    : "bg-emerald-500/20 border-emerald-500 text-emerald-400 font-bold shadow-xs animate-pulse"
                  : theme === "dark"
                    ? "bg-[#1E2530] border-amber-500/40 text-amber-400 hover:bg-[#252E3C]"
                    : "bg-amber-50 border-[#C9973A] text-[#8C6219] hover:bg-amber-100/80 shadow-2xs"
              }`}
              title={
                isDynamicLiveActive
                  ? isAudioPaused
                    ? "Paused — Click to resume"
                    : "Live Session Active — Click to pause"
                  : "Start Live Interactive Session with Elder Stephen"
              }
            >
              {isDynamicLiveActive ? (
                isAudioPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-amber-400" />
                    <span className="font-bold">Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="font-bold">Pause</span>
                  </>
                )
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse" />
                  <span>Interactive</span>
                </>
              )}
            </button>

            {/* Dedicated Stop Button (visible whenever Interactive Session is active) */}
            {isDynamicLiveActive && (
              <button
                id="btn-elder-stephen-interactive-stop"
                onClick={() => cleanupLiveSession(true)}
                className="min-h-[40px] px-2.5 py-1.5 text-[11px] font-mono rounded-lg border bg-rose-500/15 border-rose-500/50 text-rose-400 hover:bg-rose-500/25 font-bold transition-all cursor-pointer flex items-center gap-1.5 touch-manipulation active:scale-95 shadow-xs"
                title="Stop Live Interactive Session"
                aria-label="Stop Live Interactive Session"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            )}

            {/* Save Interactive Session as Notebook Study File */}
            <button
              onClick={() => handleSaveSessionAsNotebookFile()}
              disabled={messages.length === 0}
              className={`min-h-[40px] px-2.5 py-1.5 text-[11px] font-mono rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 touch-manipulation disabled:opacity-40 active:scale-95 ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#2C3545] text-amber-400 hover:bg-[#252E3C]"
                  : "bg-white border-stone-300 text-stone-700 hover:bg-amber-50 shadow-2xs"
              }`}
              title="Save complete interactive study session into your personal Notebook"
            >
              <BookmarkCheck className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-semibold">Save Session</span>
              {messages.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500/20 text-amber-500 font-bold">
                  {messages.length}
                </span>
              )}
            </button>

            {/* Quick Export .md File */}
            <button
              onClick={() => handleSaveSessionAsNotebookFile({ download: true })}
              disabled={messages.length === 0}
              className={`min-h-[40px] px-2 py-1.5 text-[11px] font-mono rounded-lg border transition-all cursor-pointer flex items-center gap-1 touch-manipulation disabled:opacity-40 active:scale-95 ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#2C3545] text-stone-300 hover:text-amber-400 hover:bg-[#252E3C]"
                  : "bg-white border-stone-300 text-stone-700 hover:text-amber-700 hover:bg-amber-50 shadow-2xs"
              }`}
              title="Download interactive session as Markdown study file (.md)"
            >
              <Download className="w-3.5 h-3.5 text-stone-400 hover:text-amber-500" />
              <span className="hidden sm:inline">.md</span>
            </button>

            {/* Mobile-Responsive Erase Button */}
            <button
              onClick={handleEraseLastNote}
              disabled={messages.length === 0}
              className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] p-2 sm:p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center gap-1 touch-manipulation active:scale-95 disabled:opacity-30 disabled:pointer-events-none ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#2C3545] text-stone-300 hover:text-rose-400 hover:bg-[#252E3C] active:bg-rose-950/40"
                  : "bg-white border-stone-300 text-stone-700 hover:text-rose-600 hover:bg-rose-50 shadow-2xs active:bg-rose-100"
              }`}
              title="Erase last note in sequence"
              aria-label="Erase last note in sequence"
            >
              <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-stone-500 hover:text-rose-500 transition-colors" />
              <span className="hidden lg:inline text-[10px] font-mono font-medium">Erase</span>
            </button>
          </div>
        </div>
      </AutoRetractToolbar>

      {/* Toast alert with optional navigation to Notebook */}
      {copiedToast && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-mono flex items-center justify-between animate-in fade-in slide-in-from-top-1 shadow-sm">
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{copiedToast}</span>
          </div>
          {onNavigateTab && copiedToast.includes("Notebook") && (
            <button
              type="button"
              onClick={() => onNavigateTab("notebook")}
              className="text-[11px] underline font-bold hover:text-amber-300 ml-2 cursor-pointer flex items-center gap-1"
            >
              <span>View in Notebook</span>
              <span>→</span>
            </button>
          )}
        </div>
      )}

      {/* Elder Stephen Gemini Live Interactive Session Studio Card removed from active view per user specification while preserving all background logic, voice settings, and live interactions */}

      {/* Scrollable continuous messages and notes stream */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-0 space-y-4" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", scrollBehavior: "auto" }}>
        {messages.map((m, idx) => (
          <div key={m.id || idx} className={`flex ${idx === 0 ? "mt-3" : ""} ${m.sender === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`${m.sender === "user" ? "max-w-[88%]" : "w-full"} rounded-xl px-4 py-3 leading-relaxed relative group ${
              m.sender === "user"
                ? "bg-[#C9973A] text-white rounded-br-none text-sm"
                : theme === "dark"
                  ? "bg-[#1E2530] text-gray-200 border border-[#2C3545] rounded-bl-none shadow-xs elder-stephen-output font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] antialiased"
                  : "bg-[#F3EFE9] text-gray-800 border border-[#E5DFD5] rounded-bl-none shadow-xs elder-stephen-output font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.65px] antialiased"
            }`}>
              
              {/* Header Title: Elder Stephen centered on top line; Verse Exegesis + LISTEN + STOP + SAVE NOTE + Trash aligned on one horizontal row below */}
              <div
                className={`flex flex-col gap-1.5 font-mono uppercase tracking-wider mb-2 border-b pb-1.5 border-current/15 ${
                  m.sender === "elder" && !isDynamicLiveActive
                    ? `sticky top-0 z-20 -mx-4 px-4 pt-2.5 -mt-3 rounded-t-xl backdrop-blur-md ${
                        theme === "dark" ? "bg-[#1E2530]/95" : "bg-[#F3EFE9]/95"
                      }`
                    : "opacity-90"
                }`}
              >
                {/* Row 1: Elder Stephen Commentary centered at top on one horizontal line */}
                <div className="w-full text-center">
                  <span className="font-bold whitespace-nowrap" style={{ fontSize: "11px", lineHeight: 1.25 }}>
                    {m.sender === "user" ? "You" : "Elder Stephen Commentary"}
                  </span>
                </div>

                {/* Row 2: Verse Exegesis + LISTEN + SAVE NOTE + Trash all aligned horizontally on one line */}
                <div className="flex flex-row flex-nowrap items-center justify-between gap-1.5 w-full overflow-x-auto no-scrollbar">
                  <div className="flex items-center shrink-0">
                    {m.badge && m.badge !== "Gemini Live Session" && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono whitespace-nowrap inline-block ${
                          m.sender === "user"
                            ? "bg-white/20 text-white"
                            : "bg-amber-500/20 text-amber-500 font-semibold"
                        }`}
                        style={{ fontSize: "10px", lineHeight: 1.2 }}
                      >
                        {m.badge}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-row flex-nowrap items-center gap-1.5 shrink-0">
                    {m.sender === "elder" && (
                      <>
                        {/* Listen / Pause Toggle Button (Left) */}
                        <button
                          onClick={() => handleSpeak(m.text, idx)}
                          className="px-1.5 py-0.5 rounded hover:bg-stone-500/10 hover:text-amber-500 transition-colors cursor-pointer flex items-center gap-1 font-mono leading-none whitespace-nowrap border-none outline-none touch-manipulation"
                          style={{ fontSize: "10px" }}
                          title={
                            currentlySpeakingIdx === idx && isSpeaking
                              ? isSpeechPaused
                                ? "Resume Listening"
                                : "Pause Readback"
                              : "Listen Aloud"
                          }
                        >
                          {currentlySpeakingIdx === idx && isSpeaking && !isSpeechPaused ? (
                            <>
                              <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                              <Pause className="w-2.5 h-2.5 text-amber-500" />
                              <span>PAUSE</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-2.5 h-2.5 text-amber-500" />
                              <span>LISTEN</span>
                            </>
                          )}
                        </button>

                        {/* Dedicated Stop Button (Right of Listen) */}
                        <button
                          onClick={handleStopSpeech}
                          disabled={currentlySpeakingIdx !== idx || !isSpeaking}
                          className={`px-1.5 py-0.5 rounded transition-colors flex items-center gap-1 font-mono leading-none whitespace-nowrap border-none outline-none touch-manipulation ${
                            currentlySpeakingIdx === idx && isSpeaking
                              ? "text-rose-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                              : "text-stone-500/50 cursor-not-allowed"
                          }`}
                          style={{ fontSize: "10px" }}
                          title="Stop Readback"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>STOP</span>
                        </button>

                        {/* Save to Notebook as New Note (icon removed, horizontal single line) */}
                        <button
                          onClick={() => handleSaveSingleMessageAsNote(m)}
                          disabled={savedNoteIds.has(m.id)}
                          className={`px-1 py-0.5 rounded hover:bg-stone-500/10 transition-colors cursor-pointer flex items-center font-mono leading-none whitespace-nowrap border-none outline-none touch-manipulation ${
                            savedNoteIds.has(m.id)
                              ? "text-emerald-500 font-bold"
                              : "text-stone-400 hover:text-amber-500"
                          }`}
                          style={{ fontSize: "10px" }}
                          title={
                            savedNoteIds.has(m.id)
                              ? "Saved in Notebook as note"
                              : "Save this response as a new note in your Notebook"
                          }
                        >
                          {savedNoteIds.has(m.id) ? (
                            <span className="whitespace-nowrap">SAVED</span>
                          ) : (
                            <span className="whitespace-nowrap">SAVE NOTE</span>
                          )}
                        </button>
                      </>
                    )}

                    {/* Individual note trashcan for selective mobile or desktop removal */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteNoteItem(m.id);
                      }}
                      className="p-1 min-w-[24px] min-h-[24px] rounded text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer flex items-center justify-center touch-manipulation opacity-60 hover:opacity-100 shrink-0"
                      title="Erase this note"
                      aria-label="Erase this note"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>

              {m.sender === "elder" ? (
                <div
                  className="elder-stephen-output select-text space-y-3 font-['SF_Pro_Text',_-apple-system,_BlinkMacSystemFont,_'San_Francisco',_'Helvetica_Neue',_Helvetica,_sans-serif] tracking-[0.45px] antialiased"
                  style={{ fontSize: "17px", lineHeight: 1.65 }}
                >
                  {ensureElderStephenOutlineCompletion(m.text, m.verseRef || activeRef, report?.topic)
                    .split(/\n{2,}/)
                    .map((block) => block.trim())
                    .filter(Boolean)
                    .map((block, blockIdx) => {
                      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
                      return (
                        <div key={blockIdx} className="space-y-1.5">
                          {lines.map((line, lineIdx) => {
                            const h3Match = line.match(/^#{1,3}\s+(.+)$/);
                            if (h3Match) {
                              const headingText = h3Match[1].replace(/\*\*/g, "").trim();
                              return (
                                <h4
                                  key={lineIdx}
                                  className={`font-bold tracking-tight pt-2 first:pt-0 ${
                                    theme === "dark" ? "text-[#F3CF65]" : "text-[#8A5A0A]"
                                  }`}
                                  style={{ fontSize: "19px", lineHeight: 1.35 }}
                                >
                                  {renderCommentarySegment(headingText)}
                                </h4>
                              );
                            }

                            const h4Match = line.match(/^#{4,6}\s+(.+)$/);
                            const boldSubMatch = !h4Match && line.match(/^\*\*([^*]+)\*\*:?$/);
                            if (h4Match || boldSubMatch) {
                              const subText = (h4Match ? h4Match[1] : boldSubMatch![1]).replace(/\*\*/g, "").trim();
                              return (
                                <h5
                                  key={lineIdx}
                                  className={`font-bold pt-1 ${
                                    theme === "dark" ? "text-stone-100" : "text-stone-900"
                                  }`}
                                  style={{ fontSize: "16.5px", lineHeight: 1.4 }}
                                >
                                  {renderCommentarySegment(subText)}
                                </h5>
                              );
                            }

                            const launchTeachItMatch = line.match(
                              /^(?:[-•*]\s*)?(?:\*\*)?\[?\s*Launch\s+Teach\s+It\s+Session(?:\s+on\s+([^\]]+?))?\s*\]?(?:\*\*)?\.?$/i
                            );
                            if (launchTeachItMatch) {
                              const targetRef = (launchTeachItMatch[1] || m.verseRef || activeRef || "").replace(/[\]*_]+/g, "").trim();
                              return (
                                <div key={lineIdx} className="pt-2 flex justify-center">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      try {
                                        if (targetRef) {
                                          localStorage.setItem("stba_last_studied_passage", targetRef);
                                        }
                                        localStorage.setItem(
                                          "stba_teach_it_handoff_context_v1",
                                          JSON.stringify({
                                            passageRef: targetRef || activeRef,
                                            passageText: report?.text || "",
                                            topic: report?.topic || targetRef || activeRef,
                                            commentaryContext: m.text.slice(0, 1400),
                                            timestamp: Date.now(),
                                          })
                                        );
                                      } catch {}
                                      navigate(
                                        targetRef ? `/teach?ref=${encodeURIComponent(targetRef)}` : "/teach",
                                        {
                                          state: {
                                            passageRef: targetRef || activeRef,
                                            passageText: report?.text || "",
                                            topic: report?.topic || targetRef || activeRef,
                                            commentaryContext: m.text.slice(0, 1400),
                                            fromCommentary: true,
                                          },
                                        }
                                      );
                                    }}
                                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#DFC57B] hover:from-[#d8a542] hover:to-[#ecd48d] text-[#070B14] font-bold text-sm shadow-md hover:shadow-lg transition-all active:scale-[0.98] cursor-pointer"
                                  >
                                    <Sparkles className="w-4 h-4 shrink-0" />
                                    <span>Launch Teach It Session{targetRef ? ` on ${targetRef}` : ""}</span>
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                  </button>
                                </div>
                              );
                            }

                            const bulletMatch = line.match(/^(?:[-•*])\s+(.+)$/);
                            if (bulletMatch) {
                              const bulletBody = bulletMatch[1];
                              const leadBold = bulletBody.match(/^\*\*([^*]+)\*\*:?\s*(.*)$/);
                              return (
                                <div key={lineIdx} className="flex items-start gap-2.5 pl-1">
                                  <span className="mt-2 w-1.5 h-1.5 rounded-full bg-amber-500/80 shrink-0" />
                                  <p className="flex-1 leading-[1.65]">
                                    {leadBold ? (
                                      <>
                                        <strong className={`font-bold ${theme === "dark" ? "text-white" : "text-stone-950"}`}>
                                          {renderCommentarySegment(leadBold[1])}
                                          {leadBold[2] ? ": " : ""}
                                        </strong>
                                        {leadBold[2] && renderCommentarySegment(leadBold[2].replace(/\*\*/g, ""))}
                                      </>
                                    ) : (
                                      renderCommentarySegment(bulletBody.replace(/\*\*/g, ""))
                                    )}
                                  </p>
                                </div>
                              );
                            }

                            const inlineLeadBold = line.match(/^\*\*([^*]+)\*\*:\s*(.+)$/);
                            if (inlineLeadBold) {
                              return (
                                <p key={lineIdx} className="leading-[1.65]">
                                  <strong className={`font-bold ${theme === "dark" ? "text-white" : "text-stone-950"}`}>
                                    {renderCommentarySegment(inlineLeadBold[1])}:{" "}
                                  </strong>
                                  {renderCommentarySegment(inlineLeadBold[2].replace(/\*\*/g, ""))}
                                </p>
                              );
                            }

                            return (
                              <p key={lineIdx} className="leading-[1.65]">
                                {renderCommentarySegment(line.replace(/\*\*/g, ""))}
                              </p>
                            );
                          })}
                        </div>
                      );
                    })}

                  {/* Always offer a direct Launch Teach It Session button at the end of full commentaries when not already rendered inline */}
                  {m.text.length > 220 &&
                    !/Launch\s+Teach\s+It\s+Session/i.test(m.text) && (
                      <div className="pt-3 mt-2 border-t border-current/10 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const targetRef = (m.verseRef || activeRef || "").trim();
                            try {
                              if (targetRef) {
                                localStorage.setItem("stba_last_studied_passage", targetRef);
                              }
                              localStorage.setItem(
                                "stba_teach_it_handoff_context_v1",
                                JSON.stringify({
                                  passageRef: targetRef || activeRef,
                                  passageText: report?.text || "",
                                  topic: report?.topic || targetRef || activeRef,
                                  commentaryContext: m.text.slice(0, 1400),
                                  timestamp: Date.now(),
                                })
                              );
                            } catch {}
                            navigate(
                              targetRef ? `/teach?ref=${encodeURIComponent(targetRef)}` : "/teach",
                              {
                                state: {
                                  passageRef: targetRef || activeRef,
                                  passageText: report?.text || "",
                                  topic: report?.topic || targetRef || activeRef,
                                  commentaryContext: m.text.slice(0, 1400),
                                  fromCommentary: true,
                                },
                              }
                            );
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#C9973A] to-[#DFC57B] hover:from-[#d8a542] hover:to-[#ecd48d] text-[#070B14] font-bold text-xs shadow-md hover:shadow-lg transition-all active:scale-[0.98] cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>Launch Teach It Session{(m.verseRef || activeRef) ? ` on ${m.verseRef || activeRef}` : ""}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </div>
                    )}
                </div>
              ) : (
                <p className="whitespace-pre-line select-text leading-relaxed">
                  <ScriptureLinkedText
                    text={m.text}
                    onNavigateRef={(ref) => onReferenceChange(ref)}
                  />
                </p>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className={`rounded-xl px-4 py-2.5 text-xs font-mono animate-pulse flex items-center gap-2 ${
              theme === "dark" ? "bg-[#1E2530] text-amber-500/90 border border-[#2C3545]" : "bg-[#F3EFE9] text-[#C9973A] border border-[#E5DFD5]"
            }`}>
              <Sparkles className="w-3.5 h-3.5 animate-spin" />
              <span>Elder Stephen is unrolling historical parchments...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input panel with Interactive Mode & Microphone dictation */}
      <div
        id="elder-stephen-input-panel"
        className={`pt-2.5 px-3 border-t flex items-end gap-2 shrink-0 transition-all duration-300 ease-in-out will-change-[padding] ${
          isBottomBarVisible ? "pb-[72px] md:pb-2.5" : "pb-7 md:pb-2.5"
        } ${
          theme === "dark" ? "border-[#2C3545] bg-[#161B22]" : "border-[#E5DFD5] bg-[#FAF8F5]"
        }`}
      >
        
        {/* Left Action Buttons Column: Interactive Mode button ABOVE Dictate button (total height 72px) */}
        <div className="flex flex-col gap-1.5 shrink-0 items-center justify-end self-end m-0 pb-0">
          
          {/* Dynamic Interactive Mode Button (Above Dictate button) */}
          <button
            type="button"
            onClick={handleToggleDynamicInteractiveMode}
            className={`px-2 py-1 rounded-lg transition-all cursor-pointer relative flex items-center justify-center gap-1 border h-[28px] m-0 ${
              isDynamicLiveActive
                ? isAudioPaused
                  ? "bg-amber-500/20 border-amber-500 text-amber-400 font-bold shadow-md shadow-amber-500/10"
                  : "bg-emerald-500/20 border-emerald-500 text-emerald-400 font-bold shadow-md shadow-emerald-500/10 animate-pulse"
                : theme === "dark"
                  ? "bg-[#1E2530] border-amber-500/40 text-amber-400 hover:bg-amber-500/20 hover:border-amber-400"
                  : "bg-amber-50 border-[#C9973A] text-[#C9973A] hover:bg-amber-100/80 shadow-2xs"
            }`}
            title={
              isDynamicLiveActive
                ? isAudioPaused
                  ? "Paused. Click to resume audio; triple-click to stop session"
                  : "Live Active. Click to pause audio; triple-click to stop session"
                : "Interactive Mode: Speak directly to Elder Stephen for live dynamic discussion"
            }
          >
            {isDynamicLiveActive ? (
              isAudioPaused ? (
                <>
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-[10px] font-mono font-extrabold uppercase tracking-wide">
                    PAUSED
                  </span>
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                  <span className="text-[10px] font-mono font-extrabold uppercase tracking-wide">
                    LIVE
                  </span>
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                </>
              )
            ) : (
              <>
                <Sparkles className="w-3 h-3 text-[#C9973A] animate-pulse" />
                <span className="text-[10px] font-mono font-bold tracking-tight">
                  Interactive
                </span>
              </>
            )}
          </button>

          {/* Dictate Button (Underneath Interactive Button) */}
          <button
            onClick={handleToggleVoiceInput}
            type="button"
            className={`p-2 rounded-lg transition-all cursor-pointer relative flex items-center justify-center shrink-0 border h-[38px] w-full self-stretch m-0 ${
              isListening
                ? "bg-rose-500/15 border-rose-500 text-rose-500 animate-pulse scale-105"
                : theme === "dark"
                  ? "bg-[#1C2028] border-[#2C3545] text-gray-400 hover:text-amber-500"
                  : "bg-stone-100 border-gray-300 text-stone-600 hover:text-[#C9973A]"
            }`}
            title={isListening ? "Stop voice listening" : "Dictate your question"}
          >
            <Mic className={`w-4 h-4 ${isListening ? "stroke-[2.5]" : ""}`} />
            {isListening && (
              <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-2.5 w-2.5 rounded-full bg-rose-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
              </span>
            )}
          </button>
        </div>

        {/* Text Input (72px height to align horizontally with the top of the Interactive button) */}
        <textarea
          ref={textareaRef}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder={
            isDynamicLiveActive
              ? "🎙️ Live Mode Active: Speak directly to Elder Stephen, or type here..."
              : isListening 
                ? "Listening... Speak clearly to dictate 🎙️" 
                : "Ask Elder Stephen about history, typology, or doctrine..."
          }
          disabled={loading}
          rows={2}
          className={`flex-1 m-0 self-end rounded-lg px-3 py-2 text-xs sm:text-sm outline-none transition-colors resize-none h-[72px] min-h-[72px] max-h-36 overflow-y-auto leading-relaxed text-left ${
            isDynamicLiveActive
              ? theme === "dark"
                ? "bg-[#16202E] text-white border-2 border-emerald-500/60 focus:border-emerald-400 shadow-inner"
                : "bg-emerald-50/40 text-gray-800 border-2 border-emerald-500/60 focus:border-emerald-500 shadow-inner"
              : theme === "dark" 
                ? "bg-[#1C2028] text-white border border-[#2C3545] focus:border-amber-500 disabled:opacity-50" 
                : "bg-white text-gray-800 border border-gray-300 focus:border-[#C9973A] disabled:opacity-50"
          }`}
        />

        <button
          onClick={() => handleSend()}
          disabled={loading || !inputText.trim()}
          className="bg-[#C9973A] hover:bg-[#B2822B] text-white p-2.5 rounded-lg transition-colors cursor-pointer disabled:opacity-40 shrink-0 h-[38px] w-[38px] m-0 flex items-center justify-center self-end"
          title="Send question to Elder Stephen"
        >
          <Send className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};


// ==========================================
// TOOL 2: NOTEBOOK
// ==========================================
const CATEGORY_LABELS: Record<NoteCategory, string> = {
  'all': 'All Categories',
  'theology': 'Theology',
  'biblical-studies': 'Biblical Studies',
  'history': 'History',
  'personal-growth': 'Personal Growth',
  'custom': 'Custom'
};

export const STBANotebook: React.FC<ToolProps> = ({
  theme,
  addedNoteText,
  addedNoteRef,
  clearAddedNoteInline,
  onReferenceChange,
  activeVerseIndex,
  setActiveVerseIndex,
  notebookFontSize,
  setNotebookFontSize
}) => {
  const navigate = useNavigate();
  const { user } = useApp();

  const [localNotebookFontSize, setLocalNotebookFontSize] = useState<number>(() => {
    const saved = localStorage.getItem(`stba_notebookFontSize_v2_${user?.email || "guest"}`);
    return saved !== null ? Number(saved) : 18;
  });

  const fontSize = notebookFontSize !== undefined ? notebookFontSize : localNotebookFontSize;
  const setFontSize = setNotebookFontSize !== undefined ? setNotebookFontSize : setLocalNotebookFontSize;

  const handleUpdateFontSize = (newSize: number) => {
    const clamped = Math.min(28, Math.max(11, newSize));
    setFontSize(clamped);
    safeLocalStorageSet(`stba_notebookFontSize_v2_${user?.email || "guest"}`, String(clamped));
  };

  // Helper handler to click scripture references, loading them and highlighting the correct verse
  const handleScriptureRefClick = (ref: string) => {
    if (!ref) return;
    // Load the selected reference & sync other panels
    if (onReferenceChange) {
      onReferenceChange(ref);
    }
    
    // Check if tag specifies a specific verse, e.g. "Revelation 14:12" or "Rev 14:6"
    const colonIndex = ref.indexOf(":");
    if (colonIndex !== -1 && setActiveVerseIndex) {
      const remainingIdx = ref.substring(colonIndex + 1);
      const matchDigits = remainingIdx.match(/^(\d+)/);
      if (matchDigits) {
        const verseNum = parseInt(matchDigits[1], 10);
        if (!isNaN(verseNum)) {
          // Highlight after brief state update
          setTimeout(() => {
            setActiveVerseIndex(verseNum);
          }, 350);
        }
      }
    }
  };
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [selectedNote, setSelectedNote] = useState<StudyNote | null>(null);
  const selectedNoteRef = useRef<StudyNote | null>(null);
  useEffect(() => {
    selectedNoteRef.current = selectedNote;
  }, [selectedNote]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<NoteCategory>("biblical-studies");
  const [categories, setCategories] = useState<Record<string, { label: string; code: string; color: string }>>(() => loadCategories());

  // Helper for dynamic 2-letter labels on categories without ellipsis
  const getCategoryAbbreviation = (catKey: string, currentCode: string) => {
    switch (catKey) {
      case 'all': return 'AL'
      case 'theology': return 'TY'
      case 'history': return 'HY'
      case 'personal-growth': return 'PH'
      case 'biblical-studies': return 'BS'
      case 'custom': return 'CM'
      default: {
        if (currentCode && currentCode.length >= 2) {
          return currentCode.substring(0, 2).toUpperCase()
        }
        if (currentCode && currentCode.length === 1) {
          return (currentCode + 'C').toUpperCase().substring(0, 2)
        }
        return 'CC'
      }
    }
  }

  // Helper for dynamic translucent card colors for vertical tabs
  const getCategoryTabBg = (catKey: string, catColor: string, hoverState: boolean = false) => {
    const opacity = hoverState ? 0.30 : 0.15
    const defaults: Record<string, string> = {
      all: `rgba(154,148,144,${opacity})`,
      theology: `rgba(197,160,89,${opacity})`,
      history: `rgba(123,158,190,${opacity})`,
      'personal-growth': `rgba(168,197,160,${opacity})`,
      'biblical-studies': `rgba(78,205,196,${opacity})`,
      custom: `rgba(192,132,252,${opacity})`
    }
    
    if (defaults[catKey]) return defaults[catKey]
    
    // Convert hex catColor to rgba
    let hex = catColor || '#C5A059'
    if (hex.startsWith('#')) {
      hex = hex.slice(1)
    }
    if (hex.length === 3) {
      hex = hex.split('').map(char => char + char).join('')
    }
    const r = parseInt(hex.substring(0, 2), 16) || 197
    const g = parseInt(hex.substring(2, 4), 16) || 160
    const b = parseInt(hex.substring(4, 6), 16) || 89
    return `rgba(${r},${g},${b},${opacity})`
  }
  
  // Custom overlay states
  const [showOpenList, setShowOpenList] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const skipNextSaveRef = useRef(false);
  const lastSelectedIdRef = useRef<string | null>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setShowCategoryDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, []);

  const refreshNotes = () => {
    const list = loadNotes();
    setNotes(list);
    setCategories(loadCategories());
    return list;
  };

  const selectNote = (note: StudyNote) => {
    lastSelectedIdRef.current = note.id;
    setSelectedNote(note);
    setTitle(note.title);
    setContent(note.content);
    setCategory(note.category);
    setShowOpenList(false);
    setSaveStatus("idle");
    skipNextSaveRef.current = true;
  };

  // Initialize: Load first study note, or a fresh blank note if empty
  useEffect(() => {
    const list = refreshNotes();
    if (list.length > 0) {
      selectNote(list[0]);
    } else {
      // Default blank template is always pre-selected
      const defaultNote: StudyNote = {
        id: "draft",
        title: "New Study Page",
        content: "",
        category: "biblical-studies",
        scriptureTags: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        children: [],
        order: 0,
        summary: "",
        isFavorite: false
      };
      setSelectedNote(defaultNote);
      setTitle(defaultNote.title);
      setContent(defaultNote.content);
      setCategory(defaultNote.category);
      lastSelectedIdRef.current = defaultNote.id;
      skipNextSaveRef.current = true;
    }
  }, []);

  // Debounced auto-save effect
  useEffect(() => {
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    if (selectedNote && selectedNote.id !== lastSelectedIdRef.current) {
      return;
    }

    if (
      selectedNote &&
      (title !== selectedNote.title ||
        content !== selectedNote.content ||
        category !== selectedNote.category)
    ) {
      const delayDebounce = setTimeout(() => {
        if (!title.trim()) return;
        setSaveStatus("saving");

        const resolvedId = (selectedNote?.id && !selectedNote.id.startsWith("new") && selectedNote.id !== "draft" && !selectedNote.id.startsWith("note-draft")) 
          ? selectedNote.id 
          : "note-" + Date.now();

        const itemToSave: StudyNote = {
          id: resolvedId,
          title: title.trim(),
          content: content.trim(),
          category: (category === 'all' ? 'biblical-studies' : category) as Exclude<NoteCategory, 'all'>,
          scriptureTags: selectedNote?.scriptureTags || [],
          createdAt: (selectedNote?.createdAt && selectedNote.id !== "draft" && !selectedNote.id.startsWith("note-draft")) ? selectedNote.createdAt : new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          children: selectedNote?.children || [],
          order: selectedNote?.order || 0,
          summary: content.substring(0, 60),
          isFavorite: selectedNote?.isFavorite || false
        };

        const currentSaved = loadNotes();
        const cleanNotes = currentSaved.filter(n => n.id !== itemToSave.id);
        const newList = [itemToSave, ...cleanNotes];
        
        saveNotes(newList);
        setNotes(newList);
        setSelectedNote(itemToSave);

        // Save to Supabase in background if available
        if (user) {
          saveNoteToSupabase(itemToSave).then(dbId => {
            if (dbId && dbId !== itemToSave.id) {
              const updatedItem = { ...itemToSave, id: dbId };
              const updatedSaved = loadNotes().map(n => n.id === itemToSave.id ? updatedItem : n);
              saveNotes(updatedSaved);
              setNotes(updatedSaved);
              setSelectedNote(updatedItem);
            }
          }).catch(err => {
            console.warn("Supabase background save skipped or failed, local fallback saved successfully:", err);
          });
        }

        setSaveStatus("saved");
        const timer = setTimeout(() => setSaveStatus("idle"), 1500);
        return () => clearTimeout(timer);
      }, 1000);

      return () => clearTimeout(delayDebounce);
    }
  }, [title, content, category, user]);

  // Listen to external note additions (e.g. from SDABC, Elder Stephen, Bible Reader)
  useEffect(() => {
    const handleNotebookUpdate = () => {
      const refreshed = loadNotes();
      setNotes(refreshed);
      if (refreshed.length > 0) {
        selectNote(refreshed[0]);
      }
    };
    window.addEventListener("stba_notebook_updated", handleNotebookUpdate);
    window.addEventListener("storage", handleNotebookUpdate);
    return () => {
      window.removeEventListener("stba_notebook_updated", handleNotebookUpdate);
      window.removeEventListener("storage", handleNotebookUpdate);
    };
  }, []);

  // Realtime subscription and initial load from Supabase for RightPaneTools
  useEffect(() => {
    let active = true;

    async function loadFromSupabase() {
      try {
        const conn = await checkSupabaseConnection();
        if (conn.ok && active) {
          // Load categories from stba_study_categories table
          if (await checkCategoriesTable()) {
            const dbCategories = await fetchCategoriesFromSupabase();
            if (active && dbCategories) {
              setCategories(dbCategories);
            }
          }
          
          // Load notes from stba_study_notes table and safely merge with local notes
          const dbNotes = await fetchNotesFromSupabase();
          const localNotes = loadNotes();
          const mergedMap = new Map<string, StudyNote>();
          localNotes.forEach(n => mergedMap.set(n.id, n));
          if (dbNotes && dbNotes.length > 0) {
            dbNotes.forEach(cn => {
              const ln = mergedMap.get(cn.id);
              if (!ln || new Date(cn.updatedAt) >= new Date(ln.updatedAt)) {
                mergedMap.set(cn.id, cn);
              }
            });
          }
          const mergedList: StudyNote[] = (Array.from(mergedMap.values()) as StudyNote[]).sort((a: StudyNote, b: StudyNote) => {
            if ((a.order ?? 0) !== (b.order ?? 0)) {
              return (a.order ?? 0) - (b.order ?? 0);
            }
            return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
          });

          if (active && mergedList.length > 0) {
            saveNotes(mergedList);
            setNotes(mergedList);
            
            // Re-select currently selected note or first note cleanly outside state updater
            const currentSelected = selectedNoteRef.current;
            const targetNote = (currentSelected && mergedList.find(n => n.id === currentSelected.id)) || mergedList[0];
            if (targetNote) {
              setSelectedNote(targetNote);
              setTitle(targetNote.title);
              setContent(targetNote.content);
              setCategory(targetNote.category);
            }
          }
        }
      } catch (err) {
        console.warn("Error initial loading from Supabase in RightPaneTools:", err);
      }
    }

    loadFromSupabase();

    // Subscribe to realtime changes using a unique per-mount channel name to prevent channel collision crashes
    const workspaceChannelName = `realtime-stba-workspace-sync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(workspaceChannelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stba_study_categories' },
        async () => {
          try {
            const dbCategories = await fetchCategoriesFromSupabase()
            if (active && dbCategories) {
              setCategories(dbCategories);
            }
          } catch (e) {
            console.error('Error in realtime category sync of RightPaneTools:', e);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'stba_study_notes' },
        async () => {
          try {
            const dbNotes = await fetchNotesFromSupabase()
            if (active && dbNotes && dbNotes.length > 0) {
              setNotes(dbNotes);
              const prevSelected = selectedNoteRef.current;
              if (prevSelected) {
                const found = dbNotes.find(n => n.id === prevSelected.id);
                if (found) {
                  setSelectedNote(found);
                  setTitle(prevTitle => (prevTitle === prevSelected.title ? found.title : prevTitle));
                  setContent(prevContent => (prevContent === prevSelected.content ? found.content : prevContent));
                  setCategory(found.category);
                }
              }
            }
          } catch (e) {
            console.error('Error in realtime notes sync of RightPaneTools:', e);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, []);

  // Handle incoming selection-based note transfers from parallel reader
  useEffect(() => {
    if (addedNoteText && addedNoteRef) {
      const incomingNote: StudyNote = {
        id: "new-" + Date.now(),
        title: `Study of ${addedNoteRef}`,
        content: `> "${addedNoteText}"\n\n- Scripture Tag: ${addedNoteRef}\n- Reflections: `,
        category: "biblical-studies",
        scriptureTags: [addedNoteRef],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        children: [],
        order: 0,
        summary: addedNoteText.substring(0, 60),
        isFavorite: false
      };
      selectNote(incomingNote);
      if (clearAddedNoteInline) {
        clearAddedNoteInline();
      }
    }
  }, [addedNoteText, addedNoteRef]);

  const handleCreateNew = () => {
    const freshNote: StudyNote = {
      id: "note-draft-" + Date.now(),
      title: "Untitled Study Page",
      content: "",
      category: "biblical-studies",
      scriptureTags: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      children: [],
      order: 0,
      summary: "",
      isFavorite: false
    };
    selectNote(freshNote);
  };

  const handleSave = () => {
    if (!title.trim()) return;
    setSaveStatus("saving");

    const resolvedId = (selectedNote?.id && !selectedNote.id.startsWith("new") && selectedNote.id !== "draft" && !selectedNote.id.startsWith("note-draft")) 
      ? selectedNote.id 
      : "note-" + Date.now();

    const itemToSave: StudyNote = {
      id: resolvedId,
      title: title.trim(),
      content: content.trim(),
      category: (category === 'all' ? 'biblical-studies' : category) as Exclude<NoteCategory, 'all'>,
      scriptureTags: selectedNote?.scriptureTags || [],
      createdAt: (selectedNote?.createdAt && selectedNote.id !== "draft" && !selectedNote.id.startsWith("note-draft")) ? selectedNote.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      children: selectedNote?.children || [],
      order: selectedNote?.order || 0,
      summary: content.substring(0, 60),
      isFavorite: selectedNote?.isFavorite || false
    };

    const currentSaved = loadNotes();
    const cleanNotes = currentSaved.filter(n => n.id !== itemToSave.id);
    const newList = [itemToSave, ...cleanNotes];
    
    saveNotes(newList);
    setNotes(newList);
    setSelectedNote(itemToSave);

    // Save to Supabase in background if user is authenticated
    if (user) {
      saveNoteToSupabase(itemToSave).then(dbId => {
        if (dbId && dbId !== itemToSave.id) {
          const updatedItem = { ...itemToSave, id: dbId };
          const updatedSaved = loadNotes().map(n => n.id === itemToSave.id ? updatedItem : n);
          saveNotes(updatedSaved);
          setNotes(updatedSaved);
          setSelectedNote(updatedItem);
        }
      }).catch(err => {
        console.warn("Supabase background save skipped or failed, local fallback saved successfully:", err);
      });
    }

    setTimeout(() => {
      setSaveStatus("saved");
      setTimeout(() => setSaveStatus("idle"), 1500);
    }, 400);
  };

  const handleDelete = (id: string) => {
    const list = loadNotes();
    const newList = list.filter(n => n.id !== id);
    saveNotes(newList);
    setNotes(newList);

    // Delete from Supabase in background if authenticated
    if (user && id && !id.startsWith("note-draft") && id !== "draft") {
      deleteNoteFromSupabase(id).catch(err => {
        console.warn("Supabase background delete failed or table not found:", err);
      });
    }

    // After deleting, load the next available note or start a blank draft
    if (newList.length > 0) {
      selectNote(newList[0]);
    } else {
      handleCreateNew();
    }
  };

  // Filter notes based on the selected category and search input inside Open Note popup
  const filteredNotes = notes.filter(n => {
    const q = searchQuery.toLowerCase();
    const matchesCategory = category === "all" || n.category === category;
    const matchesSearch = n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="flex flex-col h-full relative overflow-hidden select-none">
      {/* Sleek Persistent Header with Control Options and Auto-Retract */}
      <AutoRetractToolbar theme={theme}>
        <div className={`p-3.5 border-b shrink-0 flex items-center justify-between gap-2 z-30 ${
          theme === "dark" ? "bg-[#161B22] border-[#21262D]" : "bg-[#FAF7F2] border-[#E5DFD5]"
        }`}>
          <div className="flex items-center gap-1.5">
            {/* Open Notebook Trigger */}
            <button
              onClick={() => {
                navigate("/notebook");
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
                theme === "dark"
                  ? "bg-[#1F242C] border-[#30363D] text-gray-200 hover:bg-[#2F3642]"
                  : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
              }`}
              title="Go to full Scripture Master Notebook"
            >
              <FolderOpen className="w-3.5 h-3.5 text-blue-400" />
              <span className="hidden leading-none xs:inline">Full Screen</span>
            </button>

            {/* Saved Scrolls Trigger */}
            <button
              onClick={() => setShowOpenList(!showOpenList)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition-all cursor-pointer border ${
                showOpenList
                  ? theme === "dark"
                    ? "bg-[#252E3C] border-[#388BFD] text-white"
                    : "bg-amber-50 border-amber-500 text-gray-900"
                  : theme === "dark"
                    ? "bg-[#1E2530] border-[#30363D] text-gray-300 hover:bg-[#252E3C] hover:text-white"
                    : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
              }`}
              title="Browse all saved scrolls/notes in this right panel"
            >
              <BookOpen className="w-3.5 h-3.5 text-amber-500" />
              <span>Saved Pages</span>
            </button>

            {/* New Page Trigger */}
            <button
              onClick={handleCreateNew}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1 transition-all cursor-pointer border ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#30363D] text-gray-300 hover:bg-[#252E3C] hover:text-white"
                  : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"
              }`}
              title="Create a new clean study canvas"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">New Page</span>
            </button>
          </div>

          {/* Action Controls for Active Note */}
          <div className="flex items-center gap-1.5">
            {selectedNote && !selectedNote.id.startsWith("note-draft") && selectedNote.id !== "draft" && (
              <button
                 onClick={() => handleDelete(selectedNote.id)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer border ${
                  theme === "dark"
                    ? "border-red-900/30 text-rose-400 hover:bg-red-900/20"
                    : "border-red-200 text-rose-600 hover:bg-red-50"
                }`}
                title="Permanently incinerate this study page"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Auto-saving status indicator */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-900/10 border border-stone-800/10 dark:bg-[#1A1F26] dark:border-[#2C3545] rounded-lg text-xs font-mono select-none">
              {saveStatus === "saving" ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--nb-gold)]" />
                  <span className="text-[var(--nb-gold)] font-bold">Saving...</span>
                </>
              ) : saveStatus === "saved" ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-bold">Auto-saved</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-stone-500" />
                  <span className="text-stone-400">Saved</span>
                </>
              )}
            </div>
          </div>
        </div>
      </AutoRetractToolbar>

      {/* Floating Dialogue: Open Note list of Saved Scrolls */}
      {showOpenList && (
        <div className={`absolute top-[52px] left-2 right-2 max-h-[85%] rounded-xl shadow-2xl z-50 flex flex-col border overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150 ${
          theme === "dark" 
            ? "bg-[#1F242C] border-[#2E3643]" 
            : "bg-white border-[#E6E1D8]"
        }`}>
          {/* Quick Filter Search Header */}
          <div className={`p-3 border-b flex items-center gap-2 ${
            theme === "dark" ? "border-[#2E3643]" : "border-stone-200"
          }`}>
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search note titles or scriptures content..."
              className={`bg-transparent text-xs w-full focus:outline-none border-none ${
                theme === "dark" ? "text-gray-200 placeholder-gray-500" : "text-gray-800 placeholder-gray-450"
              }`}
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery("")} 
                className={`text-[9px] font-mono underline cursor-pointer ${
                  theme === "dark" ? "text-gray-400 hover:text-white" : "text-gray-500 hover:text-gray-800"
                }`}
              >
                Clear
              </button>
            )}
          </div>

          {/* List content stack */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5 max-h-[295px]">
            {filteredNotes.length > 0 ? (
              filteredNotes.map((note) => {
                const isActive = selectedNote?.id === note.id;
                return (
                  <div
                    key={note.id}
                    onClick={() => selectNote(note)}
                    className={`p-2.5 rounded-lg border text-left cursor-pointer transition-all flex items-start gap-2.5 justify-between ${
                      isActive
                        ? theme === "dark"
                          ? "bg-[#161D26] border-[#388BFD] text-white"
                          : "bg-amber-50/50 border-amber-500 text-gray-900"
                        : theme === "dark"
                          ? "bg-[#171B20] border-transparent hover:bg-[#252E3C] hover:border-gray-700 text-gray-300"
                          : "bg-[#FDFAF5] border-transparent hover:bg-[#FAF0E1] text-gray-700"
                    }`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 justify-between">
                        <span className="font-serif text-xs font-bold truncate block">{note.title}</span>
                        <span className={`text-[8px] font-mono font-bold uppercase tracking-wider px-1 rounded shrink-0 ${
                          theme === "dark" ? "bg-amber-500/10 text-amber-500" : "bg-amber-100 text-amber-850"
                        }`}>
                          {note.category}
                        </span>
                      </div>
                      <p className={`text-[10px] truncate mt-0.5 ${theme === "dark" ? "text-gray-400" : "text-gray-550"}`}>
                        {note.content ? note.content.replace(/>/g, "").trim() : "Empty study page..."}
                      </p>
                      {note.scriptureTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {note.scriptureTags.map((t, idx) => (
                            <button
                              key={idx} 
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleScriptureRefClick(t);
                              }}
                              className={`text-[8px] font-mono font-bold px-1.5 py-0.5 rounded-sm border cursor-pointer hover:border-amber-550 hover:text-amber-500 transition-colors ${
                                theme === "dark"
                                  ? "text-gray-300 bg-slate-800/40 border-slate-700 hover:bg-slate-700/40"
                                  : "text-gray-700 bg-stone-105 border-stone-200 hover:bg-stone-200"
                              }`}
                              title={`Load and highlight ${t}`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(note.id);
                      }}
                      className="text-gray-500 hover:text-red-500 p-1 rounded transition-colors self-center shrink-0 cursor-pointer"
                      title="Delete page"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-6 text-gray-400 text-xs font-mono">
                No matching preserved pages.
              </div>
            )}
          </div>

          <div className="p-2 border-t border-gray-700/30 text-center shrink-0 bg-black/10">
            <button
              onClick={() => setShowOpenList(false)}
              className="text-[10px] font-mono uppercase tracking-wider text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              Close Notebook Drawer
            </button>
          </div>
        </div>
      )}

      {/* Editor Space: Stretches directly to the bottom panel */}
      <div className="flex-1 flex flex-col px-6 sm:px-7 pt-6 pb-6 space-y-5 overflow-hidden select-text">
        {/* Note Title Input with Text Size Adjuster on the right side, inline with the title */}
        <div className="flex items-center justify-between gap-3 shrink-0 border-b pb-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Name your study page..."
            className={`flex-1 outline-none text-base sm:text-lg font-serif font-bold transition-colors focus:border-blue-500 bg-transparent ${
              theme === "dark" ? "text-white" : "text-gray-900"
            }`}
          />

          {/* Text Size Adjuster inline with the title (Bible App style) */}
          <div 
            className={`flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 rounded-lg border text-xs shrink-0 select-none ${
              theme === "dark" ? "bg-[#1C212B] border-[#2C3545]" : "bg-white border-gray-300"
            }`}
            onWheel={(e) => {
              e.preventDefault();
              if (e.deltaY < 0) {
                handleUpdateFontSize(fontSize + 1);
              } else if (e.deltaY > 0) {
                handleUpdateFontSize(fontSize - 1);
              }
            }}
            title="Scroll mouse wheel over slider or drag to adjust notebook text size"
          >
            <button 
              type="button"
              onClick={() => handleUpdateFontSize(fontSize - 1)}
              className="text-[10px] font-mono font-bold text-gray-400 hover:text-amber-500 px-0.5 cursor-pointer"
              title="Decrease Text Size"
            >
              A-
            </button>
            <input 
              type="range" 
              min="11" 
              max="28" 
              value={fontSize}
              onChange={(e) => handleUpdateFontSize(parseInt(e.target.value, 10))}
              className="w-12 sm:w-20 h-1 bg-gray-300 dark:bg-gray-700 rounded-lg appearance-none cursor-pointer accent-amber-500" 
              title="Text Size Scaling"
            />
            <button 
              type="button"
              onClick={() => handleUpdateFontSize(fontSize + 1)}
              className="text-[12px] font-mono font-bold text-gray-400 hover:text-amber-500 px-0.5 cursor-pointer"
              title="Increase Text Size"
            >
              A+
            </button>
            <span className="text-[10px] font-mono text-amber-500 font-extrabold min-w-[28px] text-right">
              {fontSize}px
            </span>
          </div>
        </div>

        {/* Note categorization / tags control inline details */}
        <div className="text-xs shrink-0 select-none">
          <div className="relative w-full" ref={categoryDropdownRef}>
            <label className="block text-[9px] uppercase font-mono tracking-wider font-extrabold text-gray-400 mb-1">
              Doctrinal Category
            </label>
            <button
               type="button"
               onClick={() => setShowCategoryDropdown(!showCategoryDropdown)}
               className={`w-full flex items-center justify-between p-2 rounded-lg border text-left outline-none transition-all cursor-pointer ${
                 theme === "dark" 
                   ? "border-[#2C3545] text-white focus:border-blue-500" 
                   : "border-gray-250 text-gray-800 focus:border-[#C9973A]"
               }`}
              style={{
                backgroundColor: getCategoryTabBg(category, categories[category]?.color || "#C5A059"),
                borderLeftWidth: "3px",
                borderLeftColor: categories[category]?.color || "#C5A059"
              }}
            >
              <div className="flex items-center gap-2 overflow-hidden">
                <span 
                  className="w-6 h-5 flex items-center justify-center text-[10px] font-bold rounded px-1 shrink-0 font-mono"
                  style={{ 
                    backgroundColor: "rgba(0,0,0,0.2)",
                    color: categories[category]?.color || "#C5A059",
                    border: `1px solid ${categories[category]?.color}33`
                  }}
                >
                  {getCategoryAbbreviation(category, categories[category]?.code || "B")}
                </span>
                <span className="truncate font-medium font-sans" style={{ fontSize: "14.5px" }}>{categories[category]?.label || category}</span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-gray-400 transition-transform ${showCategoryDropdown ? "rotate-180" : ""}`} />
            </button>

            {showCategoryDropdown && (
              <div 
                className={`absolute z-50 left-0 right-0 mt-1 max-h-48 overflow-y-auto rounded-lg border shadow-xl transition-all ${
                  theme === "dark"
                    ? "bg-[#1C2028] border-[#2C3545] text-white shadow-[#000000]/60"
                    : "bg-white border-gray-200 text-gray-800 shadow-gray-200/50"
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                {Object.keys(categories).map((cat) => {
                  const isSelected = category === cat;
                  const catMeta = categories[cat];
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategory(cat as NoteCategory);
                        setShowCategoryDropdown(false);
                        
                        // Immediately reveal notes inside this category
                        setShowOpenList(true);

                        // If NOT selecting virtual 'all' category, and active note exists, update its category
                        if (cat !== "all" && selectedNote) {
                          const updatedNote: StudyNote = {
                            ...selectedNote,
                            category: cat as Exclude<NoteCategory, "all">,
                            updatedAt: new Date().toISOString()
                          };
                          setSelectedNote(updatedNote);
                          
                          // Save back to lists immediately
                          const updatedNotes = notes.map(n => n.id === updatedNote.id ? updatedNote : n);
                          setNotes(updatedNotes);
                          saveNotes(updatedNotes);
                          
                          // Send to cloud background save
                          saveNoteToSupabase(updatedNote).catch(err => {
                            console.warn("Supabase background save on category change failed:", err);
                          });
                        }
                      }}
                      className={`w-full px-3 py-2 text-left text-xs transition-all flex items-center justify-between cursor-pointer border-b ${
                        theme === "dark" ? "border-slate-800/25" : "border-stone-100/50"
                      }`}
                      style={{
                        backgroundColor: getCategoryTabBg(cat, catMeta?.color || "#999", isSelected),
                        borderLeftWidth: "3px",
                        borderLeftColor: catMeta?.color || "#999"
                      }}
                    >
                      <div className="flex items-center gap-2 overflow-hidden">
                        <span 
                          className="w-6 h-5 flex items-center justify-center text-[9px] font-mono font-bold rounded px-1 shrink-0"
                          style={{ 
                            backgroundColor: "rgba(0,0,0,0.15)",
                            color: catMeta?.color || "#999",
                            border: `1px solid ${catMeta?.color}22`
                          }}
                        >
                          {getCategoryAbbreviation(cat, catMeta?.code || "C")}
                        </span>
                        <span className={`truncate font-sans ${
                          isSelected 
                            ? "font-bold text-white" 
                            : theme === "dark" 
                              ? "text-stone-300 hover:text-white" 
                              : "text-gray-700 hover:text-gray-900"
                        }`} style={{ fontSize: "14.5px", ...(isSelected ? { color: catMeta?.color || "#999" } : {}) }}>
                          {catMeta?.label || cat}
                        </span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-500" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Large Text Editor Canvas - Takes up remaining screen area completely with comfortable padding and bottom scroll-past room */}
        <div className="flex-1 flex flex-col min-h-0 bg-transparent">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Scribe your commentary analysis, insights, or sermon materials here. Supports markdown syntax..."
            style={{
              fontSize: `${fontSize}px`,
              lineHeight: 1.7,
              paddingBottom: '260px'
            }}
            className={`w-full h-full flex-1 p-6 sm:p-7 rounded-xl border focus:ring-1 focus:ring-[#C9973A]/20 outline-none font-sans resize-none transition-all overflow-y-auto leading-relaxed ${
              theme === "dark" 
                ? "bg-[#1A1F26] border-[#2A3342] text-gray-100 focus:border-blue-550 focus:bg-[#1E2530]" 
                : "bg-[#FDFAF7] border-[#E8E4DA] text-gray-800 focus:border-[#C9973A] focus:bg-[#FDFBFA]"
            }`}
          />
        </div>
      </div>
    </div>
  );
};


// ==========================================
// TOOL 3: CSMS (ACTIVE STUDY & GUIDED STEPS)
// ==========================================
export const CSMSActiveRecall: React.FC<ToolProps> = (props) => (
  <CSMSExegeticalCoach {...props} />
);

// ==========================================
// TOOL 4: WORD STUDY
// ==========================================
interface SdaEntriesDropdownProps {
  entries: Array<{ entry: string; source: string }>;
  theme: "light" | "dark";
}

const SdaEntriesDropdown: React.FC<SdaEntriesDropdownProps> = ({ entries, theme }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 text-[11px] font-bold text-emerald-500 hover:text-emerald-400 font-mono focus:outline-none transition-colors cursor-pointer"
      >
        <span>{open ? "Show Less" : `More (${entries.length})`}</span>
        <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="mt-2 space-y-2 pl-2 border-l border-emerald-500/35 animate-fade-in">
          {entries.map((item, idx) => (
            <div
              key={idx}
              className={`p-2.5 rounded border leading-relaxed text-[16px] transition-colors ${
                theme === "dark" ? "bg-[#181D26] border-gray-850 text-gray-300" : "bg-white border-gray-150 text-gray-750"
              }`}
            >
              <span className="font-mono text-[9px] font-bold text-emerald-500 uppercase block mb-0.5">
                {item.source || `Additional Entry ${idx + 1}`}
              </span>
              <p className="font-sans font-medium">{item.entry}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const WordStudy: React.FC<ToolProps> = ({ 
  report, 
  theme, 
  activeVerseIndex, 
  selectedWord, 
  setSelectedWord,
  customVerses,
  setActiveVerseIndex,
  onReferenceChange
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [studyData, setStudyData] = useState<any>(null);
  const [activeStudiedWord, setActiveStudiedWord] = useState<string>("");
  const [recentWords, setRecentWords] = useState<string[]>(["gospel", "sanctuary", "cleansed", "glory", "judgment"]);
  const [errorMsg, setErrorMsg] = useState("");
  const [verseKeywords, setVerseKeywords] = useState<string[]>([]);
  const [extracting, setExtracting] = useState(false);
  const lookupReqIdRef = useRef(0);
  const pronAudioCtxRef = useRef<AudioContext | null>(null);
  const pronSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const pronHtmlAudioRef = useRef<HTMLAudioElement | null>(null);

  const doLookup = async (wordToLook: string) => {
    const trimmed = wordToLook.trim();
    if (!trimmed) return;
    const reqId = ++lookupReqIdRef.current;
    setLoading(true);
    setErrorMsg("");

    const activeRef = report?.reference || "Revelation 14:6-12";
    const isNT = isNewTestamentReference(activeRef);
    const isAram = !isNT && isAramaicReference(activeRef, activeVerseIndex);
    const hasExplicitScript = /[\u0370-\u03FF\u1F00-\u1FFF\u0590-\u05FF]/.test(trimmed) || /^\s*[gh]\d{1,4}\s*$/i.test(trimmed);
    const expectedPrefix = isNT ? "G" : "H";
    const expectedLanguage = isNT ? "Greek" : isAram ? "Aramaic" : "Hebrew";
    const cacheKey = hasExplicitScript
      ? `v6:${trimmed.toLowerCase()}`
      : `v6:${isNT ? "greek" : isAram ? "aramaic" : "hebrew"}:${activeRef.toLowerCase().trim()}:${trimmed.toLowerCase()}`;

    // 1. Check IndexedDB persistent study resource cache (< 2ms), scoped by canonical language (Hebrew, Aramaic, or Greek)
    try {
      const cached = await stbaStorage.getStudyResource("word_study", cacheKey);
      const q = trimmed.toLowerCase();
      const isLogosQuery = ["word", "logos", "g3056", "λόγος"].includes(q);
      const cachedStrongs = String((cached as any)?.strongs || "").toUpperCase();
      const cachedLang = String((cached as any)?.language || "");
      const wrongTestament =
        !hasExplicitScript &&
        ((cachedStrongs && !cachedStrongs.startsWith(expectedPrefix)) ||
          (cachedLang && cachedLang !== expectedLanguage));
      // Ignore stale/poisoned cache entries: placeholder results, wrong testament, or "logos" returned for an unrelated word
      const primarySdaEntry = String((cached as any)?.sdaDictionaryEntries?.[0]?.entry || "");
      const cachedUsageNote = String((cached as any)?.usageNote || "");
      const isLegacyShortCache =
        !Array.isArray((cached as any)?.sdaDictionaryEntries) ||
        (cached as any).sdaDictionaryEntries.length < 2 ||
        primarySdaEntry.length < 130 ||
        cachedUsageNote.length < 180 ||
        cachedUsageNote.includes("**") ||
        cachedUsageNote.includes("without reading outside preconceptions") ||
        cachedUsageNote.includes("comparing parallel biblical occurrences");
      const isPoisoned =
        !!cached &&
        ((cached as any).unavailable === true ||
          wrongTestament ||
          isLegacyShortCache ||
          (String((cached as any).transliteration || "").toLowerCase() === "logos" && !isLogosQuery));
      if (cached && !isPoisoned) {
        if (lookupReqIdRef.current !== reqId) return;
        setStudyData(cached);
        setActiveStudiedWord(trimmed);
        setSearchQuery(trimmed);
        setRecentWords((prev) => {
          const cleaned = trimmed.toLowerCase();
          const next = prev.filter(w => w !== cleaned);
          return [cleaned, ...next].slice(0, 8);
        });
        setLoading(false);
        return;
      }
    } catch (e) {
      // Non-fatal
    }

    // 2. Fetch from backend API (instant offline Strong's Greek & Hebrew lexicon) with automatic 1-time retry
    try {
      const fetchWordStudy = async () => {
        const res = await apiFetch("/api/study/word-study", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            word: trimmed,
            reference: activeRef,
            verseNumber: activeVerseIndex
          })
        });
        if (!res.ok) throw new Error("Linguistic ledger response failure.");
        const parsed = await safeParseResponseJson<any>(res);
        if (!parsed || parsed.ok === false) {
          throw new Error(parsed?.error || "Linguistic ledger non-JSON response.");
        }
        return parsed;
      };

      let data: any;
      try {
        data = await fetchWordStudy();
      } catch (_firstErr) {
        await new Promise((r) => setTimeout(r, 600));
        data = await fetchWordStudy();
      }
      if (lookupReqIdRef.current !== reqId) return;
      setStudyData(data);
      setActiveStudiedWord(trimmed);
      setSearchQuery(trimmed);

      // Persist in IndexedDB scoped by testament so subsequent lookups are instant (never cache unavailable results)
      if (!data.unavailable) {
        stbaStorage.saveStudyResource("word_study", cacheKey, data, activeRef).catch(() => {});
        try {
          const prevCount = parseInt(localStorage.getItem("stba_strongs_lookup_count_v1") || "0", 10) || 0;
          localStorage.setItem("stba_strongs_lookup_count_v1", String(prevCount + 1));
          recordActivity("bibleStudy", {
            minutes: 2,
            count: 1,
            note: `Word Study: ${trimmed} (${data?.word?.strongs || activeRef})`,
          });
        } catch {}
      }

      // Add to recent list
      setRecentWords((prev) => {
        const cleaned = trimmed.toLowerCase();
        const next = prev.filter(w => w !== cleaned);
        return [cleaned, ...next].slice(0, 8);
      });
    } catch (err: any) {
      if (lookupReqIdRef.current !== reqId) return;
      console.error(err);
      setErrorMsg("Failed to compile lexical audit. Please retry.");
    } finally {
      if (lookupReqIdRef.current === reqId) {
        setLoading(false);
      }
    }
  };

  // Synchronize with cross-panel WordSelected events
  useEffect(() => {
    const unsub = panelSyncBus.subscribe("WORD_SELECTED", (payload: any) => {
      if (payload && payload.word && payload.word.trim()) {
        const w = payload.word.trim();
        setSearchQuery(w);
        doLookup(w);
      }
    });
    return () => unsub();
  }, [report?.reference, activeVerseIndex]);

  // Synchronize with external selection triggers
  useEffect(() => {
    if (selectedWord && selectedWord.trim()) {
      setSearchQuery(selectedWord);
      doLookup(selectedWord);
    }
  }, [selectedWord]);

  // Synchronize with verse selection clicks
  useEffect(() => {
    const fetchKeywords = async () => {
      if (!activeVerseIndex) {
        setVerseKeywords([]);
        return;
      }
      
      let vText = "";
      let refTitle = report?.reference || "Revelation 14:12";
      
      // Try to find in customVerses first
      if (customVerses) {
        const found = customVerses.find((v: any) => v.verseNumber === activeVerseIndex);
        if (found) {
          vText = found.text?.NKJV || found.text?.KJV || "";
          refTitle = found.reference || refTitle;
        }
      }
      
      // Try in preset bibles if not found
      if (!vText && report) {
        const loadedVerses = getParallelVerses(report.reference);
        const matched = loadedVerses.find(v => v.verseNumber === activeVerseIndex);
        if (matched) {
          vText = matched.text?.NKJV || matched.text?.KJV || "";
        }
      }

      if (!vText) {
        setVerseKeywords([]);
        setExtracting(false);
        return;
      }

      // Instant local keyword extraction (0ms, zero AI stall) so Proverbs/OT/NT verses respond immediately
      const STOP_WORDS = new Set([
        "the", "and", "for", "that", "this", "them", "their", "with", "from", "your", "have", "shall",
        "unto", "they", "those", "were", "said", "another", "having", "other", "whose", "will", "wilt",
        "shalt", "thou", "thee", "thine", "thy", "mine", "into", "upon", "also", "then", "than", "when",
        "where", "which", "what", "who", "whom", "there", "here", "been", "being", "hath", "hast", "doth",
        "dost", "didst", "would", "could", "should", "about", "after", "before", "over", "under", "again",
        "because", "through", "between", "against", "among", "therefore", "wherefore", "neither", "either",
        "every", "such", "much", "many", "more", "most", "some", "none", "only", "very", "even", "ever",
        "never", "still", "thus", "while", "since", "until", "till", "both", "each", "same", "these"
      ]);
      const cleanStr = vText.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()\"'?“”‘’;:—–\[\]]/g, " ");
      const seen = new Set<string>();
      const unique: string[] = [];
      for (const raw of cleanStr.split(/\s+/)) {
        const w = raw.trim();
        const low = w.toLowerCase();
        if (low.length < 3 || STOP_WORDS.has(low) || seen.has(low)) continue;
        seen.add(low);
        unique.push(w);
      }
      setVerseKeywords(unique);
      setExtracting(false);
      // Refresh Word Study when switching to a new passage/verse if no word from this verse is currently loaded (or if an earlier lookup errored)
      const currentSelected = (selectedWord || "").trim().toLowerCase();
      const selectedBelongsToVerse = currentSelected && unique.some((u) => u.toLowerCase() === currentSelected);
      if (unique[0] && (!selectedBelongsToVerse || !!errorMsg)) {
        handleWordSelect(unique[0]);
      }
    };

    fetchKeywords();
  }, [activeVerseIndex, report?.reference, customVerses]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      if (setSelectedWord) {
        setSelectedWord(searchQuery.trim());
      } else {
        doLookup(searchQuery.trim());
      }
    }
  };

  const handleWordSelect = (word: string) => {
    if (setSelectedWord) {
      setSelectedWord(word);
    } else {
      setSearchQuery(word);
      doLookup(word);
    }
  };

  const COMMON_TRANSLITERATIONS: Record<string, string> = {
    gospel: "euaggelion",
    euaggelion: "euaggelion",
    g2098: "euaggelion",
    "εὐαγγέλιον": "euaggelion",

    patience: "hupomone",
    hupomone: "hupomone",
    g5281: "hupomone",
    "ὑπομονή": "hupomone",

    saints: "hagios",
    hagios: "hagios",
    g40: "hagios",
    "ἅγιος": "hagios",

    keep: "tereo",
    tereo: "tereo",
    g5083: "tereo",
    "τηρέω": "tereo",

    commandments: "entole",
    entole: "entole",
    g1785: "entole",
    "ἐντολή": "entole",

    faith: "pistis",
    pistis: "pistis",
    g4102: "pistis",
    "πίστις": "pistis",

    jesus: "iesous",
    iesous: "iesous",
    g2424: "iesous",
    "ἰησοῦς": "iesous",

    angel: "aggelos",
    aggelos: "aggelos",
    g32: "aggelos",
    "ἄγγελος": "aggelos",

    preach: "euaggelizo",
    euaggelizo: "euaggelizo",
    g2097: "euaggelizo",
    "εὐαγγελίζω": "euaggelizo",

    earth: "ge",
    ge: "ge",
    g1093: "ge",
    "γῆ": "ge",

    nation: "ethnos",
    ethnos: "ethnos",
    g1484: "ethnos",
    "ἔθνος": "ethnos",

    fear: "phobeo",
    phobeo: "phobeo",
    g5399: "phobeo",
    "φοβέω": "phobeo",

    glory: "doxa",
    doxa: "doxa",
    g1391: "doxa",
    "δόξα": "doxa",

    hour: "hora",
    hora: "hora",
    g5610: "hora",
    "ὥρα": "hora",

    judgment: "krisis",
    krisis: "krisis",
    g2920: "krisis",
    "κρίσις": "krisis",

    worship: "proskuneo",
    proskuneo: "proskuneo",
    g4352: "proskuneo",
    "προσκυνέω": "proskuneo",

    fountains: "pege",
    pege: "pege",
    g4077: "pege",
    "πηγή": "pege",

    fallen: "pipto",
    pipto: "pipto",
    g4098: "pipto",
    "πίπτω": "pipto",

    priest: "archiereus",
    archiereus: "archiereus",
    g749: "archiereus",
    "ἀρχιερεύς": "archiereus",

    sanctuary: "hagion",
    hagion: "hagion",
    g39: "hagion",
    "ἅγιον": "hagion",

    tabernacle: "skene",
    skene: "skene",
    g4633: "skene",
    "σκηνή": "skene",

    minister: "leitourgos",
    leitourgos: "leitourgos",
    g3011: "leitourgos",
    "λειτουργός": "leitourgos",

    cleansed: "tsadaq",
    tsadaq: "tsadaq",
    h6663: "tsadaq",
    "צָדַק": "tsadaq",

    days: "yom",
    yom: "yom",
    h3117: "yom",
    "יוֹם": "yom",

    sacrifice: "thusia",
    thusia: "thusia",
    g2378: "thusia",
    "θυσία": "thusia",

    transformed: "metamorphoo",
    metamorphoo: "metamorphoo",
    g3339: "metamorphoo",
    "μεταμορφύω": "metamorphoo",

    word: "logos",
    logos: "logos",
    g3056: "logos",
    "λόγος": "logos",

    love: "agape",
    agape: "agape",
    g26: "agape",
    "ἀγάπη": "agape",

    truth: "aletheia",
    aletheia: "aletheia",
    g225: "aletheia",
    "ἀλήθεια": "aletheia"
  };

  const playPronunciation = async (data: any, customWordText?: string) => {
    // 0. Synchronously unlock/resume AudioContext inside the user click gesture (before any await!)
    let unlockedCtx: AudioContext | null = null;
    try {
      if (pronSourceRef.current) {
        try { pronSourceRef.current.stop(); } catch {}
        pronSourceRef.current = null;
      }
      if (pronHtmlAudioRef.current) {
        try {
          pronHtmlAudioRef.current.pause();
          pronHtmlAudioRef.current.currentTime = 0;
        } catch {}
        pronHtmlAudioRef.current = null;
      }
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        if (!pronAudioCtxRef.current || pronAudioCtxRef.current.state === "closed") {
          pronAudioCtxRef.current = new AudioCtx();
        }
        unlockedCtx = pronAudioCtxRef.current;
        if (unlockedCtx.state === "suspended") {
          unlockedCtx.resume().catch(() => {});
        }
      }
    } catch {}

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    let targetPron = "";
    const cleanCustom = customWordText ? customWordText.toLowerCase().trim() : "";

    // 1. If studyData matches customWordText (or no customWordText), prefer Strong's phonetic pronunciation then transliteration
    if (studyData && (studyData.pronunciation || studyData.transliteration)) {
      if (
        !cleanCustom ||
        studyData.word?.toLowerCase() === cleanCustom ||
        studyData.lemma?.toLowerCase() === cleanCustom ||
        studyData.strongs?.toLowerCase() === cleanCustom ||
        studyData.transliteration?.toLowerCase() === cleanCustom
      ) {
        targetPron = studyData.pronunciation || studyData.transliteration;
      }
    }

    // 2. Direct data object parameter check
    if (!targetPron && data && (data.pronunciation || data.transliteration)) {
      targetPron = data.pronunciation || data.transliteration;
    }

    // 3. For any clicked word pill not currently loaded in studyData, resolve its exact Hebrew/Greek pronunciation from Strong's (< 2ms)
    if (!targetPron && cleanCustom) {
      try {
        const activeRef = report?.reference || "Revelation 14:6-12";
        const res = await apiFetch("/api/study/word-study", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            word: customWordText!.trim(),
            reference: activeRef,
            verseNumber: activeVerseIndex
          })
        });
        if (res.ok) {
          const resolved = await safeParseResponseJson<any>(res);
          if (resolved && !resolved.unavailable && (resolved.pronunciation || resolved.transliteration)) {
            targetPron = resolved.pronunciation || resolved.transliteration;
          }
        }
      } catch {}
    }

    // 4. Fallback map or clicked word itself (never pronounce a different word's studyData!)
    if (!targetPron && cleanCustom) {
      targetPron = COMMON_TRANSLITERATIONS[cleanCustom] || customWordText || "";
    }

    if (!targetPron) {
      const cleanSearch = (searchQuery || "").toLowerCase().trim();
      targetPron = studyData?.pronunciation || studyData?.transliteration || COMMON_TRANSLITERATIONS[cleanSearch] || cleanSearch || "";
    }

    // Normalize Strong's phonetic respelling & diacritics into clean speakable syllables (e.g. khok-maw' -> khok maw)
    const textToSay = targetPron
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[-]+/g, " ")
      .replace(/[^a-zA-Z\s]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!textToSay) return;

    // 5. Synthesize via /api/study/narrate (verbatimReadAloud uses instant quota-free Microsoft Neural MP3)
    try {
      const response = await apiFetch("/api/study/narrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: sanitizeVerbatimSpeechText(textToSay),
          voice: "Charon",
          verbatimReadAloud: true
        })
      });
      if (response.ok) {
        const resData = await safeParseResponseJson<any>(response);
        if (resData?.success && resData?.audio) {
          const fmt = String(resData.format || "").toLowerCase();
          // Handle MP3 format (Microsoft Edge Neural) properly — never feed MP3 bytes into raw PCM decoder!
          if (fmt === "mp3" || resData.audio.startsWith("SUQz") || resData.audio.startsWith("//u") || resData.audio.startsWith("/+")) {
            const binaryStr = atob(resData.audio);
            const bytes = new Uint8Array(binaryStr.length);
            for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

            if (unlockedCtx) {
              try {
                if (unlockedCtx.state === "suspended") await unlockedCtx.resume();
                const decoded = await unlockedCtx.decodeAudioData(bytes.buffer.slice(0));
                const source = unlockedCtx.createBufferSource();
                source.buffer = decoded;
                source.connect(unlockedCtx.destination);
                pronSourceRef.current = source;
                source.onended = () => {
                  if (pronSourceRef.current === source) pronSourceRef.current = null;
                };
                source.start(0);
                return;
              } catch {}
            }

            // Backup HTML5 Audio playback for MP3
            try {
              const audioEl = new Audio(`data:audio/mpeg;base64,${resData.audio}`);
              pronHtmlAudioRef.current = audioEl;
              await audioEl.play();
              return;
            } catch {}
          } else {
            // Handle raw 24kHz PCM format (Gemini TTS)
            const sampleRate = 24000;
            const float32Array = decodeAndCleanGeminiPcm(resData.audio, { sampleRate });
            if (float32Array.length > 0 && unlockedCtx) {
              if (unlockedCtx.state === "suspended") await unlockedCtx.resume();
              const pcmBuffer = unlockedCtx.createBuffer(1, float32Array.length, sampleRate);
              pcmBuffer.getChannelData(0).set(float32Array);
              const source = unlockedCtx.createBufferSource();
              source.buffer = pcmBuffer;
              source.connect(unlockedCtx.destination);
              pronSourceRef.current = source;
              source.onended = () => {
                if (pronSourceRef.current === source) pronSourceRef.current = null;
              };
              source.start(0);
              return;
            }
          }
        }
      }
    } catch {}

    // 6. Browser SpeechSynthesis offline fallback
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(textToSay);
      utterance.rate = 0.85;
      utterance.pitch = 0.95;
      const bestVoice = getElderStephenVoice();
      if (bestVoice) utterance.voice = bestVoice;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleCrossCitedRefClick = (ref: string) => {
    if (onReferenceChange) {
      onReferenceChange(ref);
    }
    
    if (setActiveVerseIndex) {
      const match = ref.match(/:(\d+)/);
      if (match) {
        const verseNum = parseInt(match[1], 10);
        setActiveVerseIndex(verseNum);
      } else {
        setActiveVerseIndex(null);
      }
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-left bg-transparent">
      {/* Search and Controller header panel with Auto-Retract */}
      <AutoRetractToolbar theme={theme}>
        <div className={`p-4 border-b shrink-0 ${theme === "dark" ? "bg-[#161B22] border-[#21262D]" : "bg-[#FAF7F2] border-[#E5DFD5]"}`}>
          <div className="flex items-center gap-2 mb-3">
            <BookOpen className="w-4 h-4 text-emerald-500" />
            <h3 className="font-serif text-sm font-semibold tracking-wide uppercase">Original Language Word Study</h3>
          </div>

          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Greek/Hebrew word or English key term..."
                className={`w-full rounded-lg pl-9 pr-3 py-2 text-xs sm:text-sm outline-none transition-all ${
                  theme === "dark"
                    ? "bg-[#1C2028] text-white border border-[#2C3545] focus:border-emerald-500"
                    : "bg-white text-gray-800 border border-gray-300 focus:border-emerald-600"
                }`}
              />
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-3" />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm px-4 py-2 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              Study
            </button>
          </form>

          {/* Recent queries carousel */}
          <div className="flex items-center gap-1.5 mt-2.5 overflow-x-auto pb-1 select-none no-scrollbar">
            <History className="w-3 h-3 text-gray-400 shrink-0" />
            <span className="text-[10px] text-gray-400 font-mono font-bold uppercase mr-1">Recents:</span>
            {recentWords.map((word) => (
              <button
                key={word}
                onClick={() => handleWordSelect(word)}
                className={`px-2 py-0.5 rounded text-[10px] sm:text-xs font-mono tracking-wide cursor-pointer transition-colors shrink-0 ${
                  theme === "dark"
                    ? "bg-[#1E2530] text-gray-300 hover:bg-emerald-950/40 hover:text-emerald-400 border border-[#2C3545]"
                    : "bg-[#FDFAF5] text-gray-650 hover:bg-emerald-50 hover:text-emerald-600 border border-gray-200"
                }`}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      </AutoRetractToolbar>

      {/* Main scrollable body study space */}
      <div className="flex-1 overflow-y-auto p-4 pb-32 md:pb-6 space-y-4" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", scrollBehavior: "auto" }}>
        {/* Dynamic Interactive Active Verse Tags Cloud */}
        {activeVerseIndex && report && (
          <div className={`p-3 rounded-lg border flex flex-col gap-2 transition-all shrink-0 ${
            theme === "dark" ? "bg-[#1C222E]/80 border-[#384357]" : "bg-amber-50/60 border-amber-150"
          }`}>
            <div className="flex justify-between items-center select-none text-[10px] font-mono font-bold tracking-wider uppercase">
              <span className="text-[#C9973A]">Verse {activeVerseIndex} Word Study Map</span>
              <span className="text-gray-400">{extracting ? "Extracting..." : "Click to study keys"}</span>
            </div>
            
            {verseKeywords.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 mt-1">
                {verseKeywords.map((word) => {
                  const isActiveSearched = searchQuery.toLowerCase().trim() === word.toLowerCase().trim();
                  return (
                    <div
                      key={word}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs transition-all tracking-wide border ${
                        isActiveSearched
                          ? "bg-emerald-500/20 text-emerald-400 border-emerald-500"
                          : theme === "dark"
                            ? "bg-[#161B22] text-gray-305 border-[#2D364A]"
                            : "bg-white text-gray-700 border-[#E8E4DA]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleWordSelect(word)}
                        className="hover:text-emerald-450 text-left font-medium transition-colors cursor-pointer"
                      >
                        {word}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playPronunciation({}, word);
                        }}
                        className="p-0.5 rounded-full text-gray-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-all cursor-pointer"
                        title={`Pronounce ${word}`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-[11px] italic text-gray-400">Tap a verse in the parallel Bible column to parse context words.</p>
            )}
          </div>
        )}

        {/* Loader Spinner */}
        {loading ? (
          <div className="py-20 flex flex-col justify-center items-center select-none">
            <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mb-3" />
            <span className="text-xs font-mono font-bold tracking-wide text-gray-400 animate-pulse uppercase">
              Compiling ancient dictionary codex...
            </span>
          </div>
        ) : errorMsg ? (
          <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-xs text-center select-none">
            {errorMsg}
          </div>
        ) : studyData ? (
          <div className="space-y-4 select-text animate-fade-in">
            {/* The primary linguistic metric card */}
            <div className={`p-4 rounded-xl border relative shadow-sm ${
              theme === "dark" ? "bg-[#1E2530] border-[#2C3545]" : "bg-[#FDFAF5] border-[#E8E4DA]"
            }`}>
              {/* Badge for Strong's number */}
              <div className="absolute top-4 right-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold px-2 py-1 rounded">
                Strong’s {studyData.strongs}
              </div>

              {/* Lemma and translation header */}
              <div className="mb-3 pr-20">
                <span className="text-[10px] font-mono font-bold text-gray-400 uppercase tracking-wider block mb-0.5">
                  {studyData.language === "Aramaic"
                    ? "ARAMAIC"
                    : studyData.language === "Greek"
                      ? "GREEK"
                      : studyData.language === "Hebrew"
                        ? "HEBREW"
                        : String(studyData.strongs || "").toUpperCase().startsWith("G")
                          ? "GREEK"
                          : isAramaicReference(report?.reference || "", activeVerseIndex)
                            ? "ARAMAIC"
                            : isNewTestamentReference(report?.reference || "Revelation 14:12")
                              ? "GREEK"
                              : "HEBREW"} LEXICAL CORE WORD
                </span>
                {(() => {
                  const translitLower = String(studyData.transliteration || "")
                    .toLowerCase()
                    .replace(/[^a-z]/g, "");
                  const isCleanEnglish = (val?: string) => {
                    const s = String(val || "").trim();
                    if (!s || /^[gh]\d{1,5}$/i.test(s)) return false;
                    if (!/^[A-Za-z][A-Za-z'\-\s]{0,36}$/.test(s)) return false;
                    if (translitLower && s.toLowerCase().replace(/[^a-z]/g, "") === translitLower) return false;
                    return true;
                  };
                  let rawEnglish =
                    (isCleanEnglish(studyData.englishWord) && String(studyData.englishWord).trim()) ||
                    (isCleanEnglish(studyData.english) && String(studyData.english).trim()) ||
                    (isCleanEnglish(studyData.word) && String(studyData.word).trim()) ||
                    (isCleanEnglish(activeStudiedWord) && activeStudiedWord.trim()) ||
                    (isCleanEnglish(searchQuery) && searchQuery.trim()) ||
                    "";
                  if (!rawEnglish) {
                    const glossSource = String(
                      studyData.kjvTranslation ||
                        studyData.dictionaryDefinition ||
                        studyData.sdaDictionaryEntries?.[0]?.entry ||
                        ""
                    ).trim();
                    const firstGloss = glossSource
                      .split(/[,;.:(]/)[0]
                      .replace(/^["'\s]+|["'\s]+$/g, "")
                      .trim();
                    if (firstGloss && firstGloss.length <= 32) {
                      rawEnglish = firstGloss;
                    }
                  }
                  const displayEnglish = rawEnglish
                    ? rawEnglish.charAt(0).toUpperCase() + rawEnglish.slice(1)
                    : "";

                  return (
                    <div className="flex items-center flex-wrap gap-2 mb-1">
                      <span
                        dir={/[\u0590-\u05FF]/.test(String(studyData.lemma || "")) ? "rtl" : "ltr"}
                        style={
                          /[\u0590-\u05FF]/.test(String(studyData.lemma || ""))
                            ? { fontFamily: '"Noto Serif Hebrew", "SBL Hebrew", "Ezra SIL", "Arial Hebrew", "Times New Roman", serif' }
                            : undefined
                        }
                        className="text-2xl font-serif font-bold text-emerald-500 tracking-wide block select-all"
                      >
                        {String(studyData.lemma || "")
                          .replace(/\u034F/g, "")
                          .replace(/\u05C7/g, "\u05B8")
                          .replace(/\u05BA/g, "\u05B9")
                          .replace(/\u05BD/g, "")}
                      </span>
                      {displayEnglish && (
                        <span
                          id="word-study-english-label"
                          className="text-base sm:text-lg font-sans font-semibold text-[#C9973A] select-all"
                        >
                          ({displayEnglish})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => playPronunciation(studyData)}
                        className="p-1 rounded-full text-gray-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                        title="Play pronunciation"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })()}
                <div className="space-y-0.5">
                  <span className="text-sm font-sans text-emerald-500 font-semibold select-all block">
                    Transliteration: {studyData.transliteration}
                  </span>
                  <span className="text-xs font-mono text-gray-400 select-all block">
                    Pronunciation: {studyData.pronunciation}
                  </span>
                </div>
              </div>

              {/* Grammar/Morphology — Title at top, grammatical explanation left-aligned underneath */}
              <div className={`px-3.5 py-2.5 rounded-md border text-[12px] font-mono font-semibold mb-4 flex flex-col items-start gap-1.5 text-left ${
                theme === "dark" ? "bg-[#1C2028] border-gray-800 text-gray-300" : "bg-white border-gray-200 text-gray-700"
              }`}>
                <span className="text-[#C9973A] font-bold font-serif uppercase tracking-wider block">MORPHOLOGY:</span>
                <span className="leading-relaxed text-left w-full">{studyData.morphology}</span>
              </div>

              {/* SDA Dictionary Definition */}
              <div className="space-y-1.5 mb-4">
                {studyData.sdaDictionaryEntries && studyData.sdaDictionaryEntries.length > 0 ? (
                  <div className="space-y-2">
                    {/* Primary Entry */}
                    <div className={`p-3 rounded-lg border leading-relaxed text-[16px] transition-colors ${
                      theme === "dark" ? "bg-[#1C2028] border-[#2C3545] text-gray-200" : "bg-white border-gray-200 text-gray-800"
                    }`}>
                      <span className="font-mono text-[9px] font-bold text-emerald-500 uppercase block mb-1">
                        {studyData.sdaDictionaryEntries[0].source || "SDA Bible Dictionary"}
                      </span>
                      <p className="font-sans font-medium">{studyData.sdaDictionaryEntries[0].entry}</p>
                    </div>

                    {/* Secondary Entries with collapsible dropdown */}
                    {studyData.sdaDictionaryEntries.length > 1 && (
                      <SdaEntriesDropdown entries={studyData.sdaDictionaryEntries.slice(1)} theme={theme} />
                    )}
                  </div>
                ) : (
                  <p className={`font-sans leading-relaxed text-[16px] ${theme === "dark" ? "text-gray-200" : "text-gray-800"}`}>
                    {studyData.dictionaryDefinition}
                  </p>
                )}
              </div>

              {/* Frequency metrics count */}
              {studyData.versesCount > 0 && (
                <div className="text-[10px] font-mono text-gray-400 border-t pt-2 mt-2 flex justify-between select-none">
                  <span>Occurrences in scripture codices:</span>
                  <span className="text-emerald-500 font-bold">{studyData.versesCount} times</span>
                </div>
              )}
            </div>

            {/* SDA Theological exegesis insight card */}
            <div className={`p-4 rounded-xl border relative shadow-sm ${
              theme === "dark" ? "bg-[#1F2937]/50 border-emerald-950/50" : "bg-emerald-50/30 border-emerald-100"
            }`}>
              <div className="flex items-center gap-2 mb-2 font-serif text-xs font-bold text-emerald-500 tracking-wider uppercase select-none">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>SDA EXEGETICAL COMMENTARY & THEOLOGICAL INSIGHT</span>
              </div>
              <p className={`font-sans leading-relaxed text-[16px] ${theme === "dark" ? "text-gray-300" : "text-gray-750"}`}>
                <ScriptureLinkedText text={studyData.usageNote} onNavigateRef={handleCrossCitedRefClick} />
              </p>
            </div>

            {/* Scriptural occurrences lists - Clickable references with Logos Hover Preview */}
            {studyData.occurrences && studyData.occurrences.length > 0 && (
              <div className={`p-3.5 rounded-xl border ${theme === "dark" ? "bg-stone-900/10 border-gray-850" : "bg-stone-150/20 border-gray-200"}`}>
                <h4 className="text-[10px] font-mono font-bold text-gray-400 uppercase tracking-wider mb-2 select-none">
                  KEY CROSS-CITED OCCURRENCES (HOVER TO PREVIEW VERSE)
                </h4>
                <div className="flex flex-col gap-1.5">
                  {studyData.occurrences.map((occ: string, idx: number) => (
                    <LogosScriptureHoverTrigger key={idx} reference={occ} asBlock>
                      <button
                        type="button"
                        onClick={() => handleCrossCitedRefClick(occ)}
                        className="w-full flex justify-between items-center py-1.5 border-b border-transparent hover:border-emerald-500/30 hover:bg-emerald-500/5 px-2 rounded duration-150 text-left cursor-pointer"
                      >
                        <span className="text-xs font-sans font-bold text-[#C9973A] hover:underline hover:text-emerald-500 flex items-center gap-1.5">
                          <BookOpen className="w-3 h-3 text-[#C9973A] shrink-0" />
                          <span>{occ}</span>
                        </span>
                        <span className="text-[10px] font-mono text-gray-500">Hover to preview • Click to open</span>
                      </button>
                    </LogosScriptureHoverTrigger>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[10px] font-mono leading-relaxed text-gray-500 text-center select-none pt-2">
              *Adventist exegesis guidelines: Deep word study illuminates original Hebrew/Greek roots. Correctly dividing words isolates literal truth and clears historical-covenant parameters.
            </p>
          </div>
        ) : (
          <div className="text-center py-12 text-gray-400 text-xs sm:text-sm space-y-4">
            <div className="w-12 h-12 rounded-full bg-emerald-500/15 flex items-center justify-center mx-auto mb-2 text-emerald-400 select-none">
              <BookOpen className="w-6 h-6" />
            </div>
            
            <div className="max-w-[280px] mx-auto text-center font-sans space-y-2">
              <p className="font-bold cursor-default">No Biblical Term Under Search</p>
              <p className="text-gray-500 leading-relaxed text-[11px]">
                Type a keyword in the study bar above, tap a term from an active verse wordcloud, or double-click scriptures in the parallel reader column to trigger automated Strong’s index parsing.
              </p>
            </div>

            <div className={`p-4 rounded-lg border text-[11px] leading-relaxed max-w-[320px] mx-auto text-left ${
              theme === "dark" ? "bg-[#1E2530] border-[#2C3545] text-gray-400" : "bg-amber-50/40 border-amber-150 text-gray-600"
            }`}>
              <h5 className="font-bold mb-1 uppercase font-mono tracking-wider text-amber-500">Recommended Roots to study:</h5>
              <ul className="list-disc pl-4 space-y-1 font-sans">
                <li><b className="cursor-pointer text-[#C9973A] hover:underline" onClick={() => handleWordSelect("gospel")}>G2098 (gospel)</b> — The everlasting anchor of the judgment hour.</li>
                <li><b className="cursor-pointer text-[#C9973A] hover:underline" onClick={() => handleWordSelect("sanctuary")}>G39 (sanctuary)</b> — Christ's active priestly ministration temple.</li>
                <li><b className="cursor-pointer text-[#C9973A] hover:underline" onClick={() => handleWordSelect("cleansed")}>H6663 (cleansed)</b> — Prophetic vindication in Daniel 8:14.</li>
                <li><b className="cursor-pointer text-[#C9973A] hover:underline" onClick={() => handleWordSelect("worship")}>G4352 (worship)</b> — Creator adoration versus traditional commands.</li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};


// ==========================================
// TOOL 5: CROSS-REFERENCE ENGINE
// ==========================================
const PRECOMPILED_XREFS: Record<string, Array<{ ref: string; description: string }>> = {
  "revelation 14:6": [
    { ref: "Revelation 14:15", description: "And another angel came out of the temple, crying with a loud voice to him that sat on the cloud, Thrust in thy sickle, and reap; for the time is come for thee to reap." },
    { ref: "Matthew 24:14", description: "And this gospel of the kingdom shall be preached in all the world for a witness unto all nations; and then shall the end come." },
    { ref: "Ephesians 3:9", description: "And to make all men see what is the fellowship of the mystery, which from the beginning of the world hath been hid in God, who created all things by Jesus Christ." },
    { ref: "Revelation 10:1-3", description: "A mighty angel coming down from heaven with a rainbow upon his head and a little open book in his hand, representing the proclamation of prophetic light." }
  ],
  "revelation 14:7": [
    { ref: "Ecclesiastes 12:13-14", description: "Fear God, and keep his commandments: for this is the whole duty of man. For God shall bring every work into judgment, with every secret thing." },
    { ref: "Exodus 20:11", description: "For in six days the Lord made heaven and earth, the sea, and all that in them is, and rested the seventh day; wherefore the Lord blessed the sabbath day, and hallowed it." },
    { ref: "Daniel 7:9-10", description: "The ancient of days did sit, whose garment was white as snow... the judgment was set, and the books were opened." },
    { ref: "Psalm 111:10", description: "The fear of the Lord is the beginning of wisdom: a good understanding have all they that do his commandments." }
  ],
  "revelation 14:8": [
    { ref: "Revelation 18:1-4", description: "Babylon the great is fallen, is fallen, and is become the habitation of devils... Come out of her, my people, that ye be not partakers of her sins." },
    { ref: "Isaiah 21:9", description: "And, behold, here cometh a chariot of men, with a couple of horsemen. And he answered and said, Babylon is fallen, is fallen." },
    { ref: "Jeremiah 51:6-9", description: "Flee out of the midst of Babylon, and deliver every man his soul: be not cut off in her iniquity; for this is the time of the Lord's vengeance." }
  ],
  "revelation 14:9": [
    { ref: "Revelation 13:11-17", description: "The lamb-like beast from the earth forces the world to worship the first beast and receive the mark of the beast on their forehead or right hand." },
    { ref: "Revelation 16:2", description: "The first vial is poured out, and there fell a noisome and grievous sore upon the men which had the mark of the beast, and upon them which worshipped his image." },
    { ref: "Revelation 20:4", description: "I saw the souls of them that were beheaded for the witness of Jesus... and which had not worshipped the beast, neither his image, neither had received his mark." }
  ],
  "revelation 14:10": [
    { ref: "Psalm 75:8", description: "For in the hand of the Lord there is a cup, and the wine is red; it is full of mixture; and he poureth out of the same: but the dregs thereof, all the wicked shall wring them out." },
    { ref: "Jeremiah 25:15", description: "For thus saith the Lord God of Israel unto me; Take the wine cup of this fury at my hand, and cause all the nations, to whom I send thee, to drink it." },
    { ref: "Revelation 16:19", description: "And great Babylon came in remembrance before God, to give unto her the cup of the wine of the fierceness of his wrath." }
  ],
  "revelation 14:11": [
    { ref: "Isaiah 34:10", description: "It shall not be quenched night nor day; the smoke thereof shall go up for ever: from generation to generation it shall lie waste; none shall pass through it." },
    { ref: "Malachi 4:1-3", description: "For, behold, the day cometh, that shall burn as an oven... and all that do wickedly, shall be stubble: and the day that cometh shall burn them up." },
    { ref: "Jude 1:7", description: "Even as Sodom and Gomorrha, and the cities about them... are set forth for an example, suffering the vengeance of eternal fire." }
  ],
  "revelation 14:12": [
    { ref: "Revelation 12:17", description: "And the dragon was wroth with the woman, and went to make war with the remnant of her seed, which keep the commandments of God, and have the testimony of Jesus Christ." },
    { ref: "Revelation 19:10", description: "Worship God: for the testimony of Jesus is the spirit of prophecy." },
    { ref: "Galatians 2:20", description: "I am crucified with Christ: nevertheless I live; yet not I, but Christ liveth in me: and the life which I now live in the flesh I live by the faith of the Son of God." },
    { ref: "James 2:20", description: "But wilt thou know, O vain man, that faith without works is dead?" }
  ],

  // Hebrews 8
  "hebrews 8:1": [
    { ref: "Hebrews 4:14-16", description: "Seeing then that we have a great high priest, that is passed into the heavens, Jesus the Son of God, let us hold fast our profession." },
    { ref: "Hebrews 9:11", description: "Christ being come an high priest of good things to come, by a greater and more perfect tabernacle, not made with hands." },
    { ref: "Psalm 110:1", description: "The Lord said unto my Lord, Sit thou at my right hand, until I make thine enemies thy footstool." }
  ],
  "hebrews 8:2": [
    { ref: "Hebrews 9:24", description: "For Christ is not entered into the holy places made with hands, which are the figures of the true; but into heaven itself, now to appear in the presence of God for us." },
    { ref: "Exodus 25:8-9", description: "And let them make me a sanctuary; that I may dwell among them. According to all that I shew thee, after the pattern of the tabernacle." },
    { ref: "Revelation 15:5", description: "And after that I looked, and, behold, the temple of the tabernacle of the testimony in heaven was opened." }
  ],
  "hebrews 8:3": [
    { ref: "Hebrews 5:1", description: "For every high priest taken from among men is ordained for men in things pertaining to God, that he may offer both gifts and sacrifices for sins." },
    { ref: "Ephesians 5:2", description: "And walk in love, as Christ also hath loved us, and hath given himself for us an offering and a sacrifice to God for a sweetsmelling savour." }
  ],
  "hebrews 8:4": [
    { ref: "Hebrews 7:14", description: "For it is evident that our Lord sprang out of Juda; of which tribe Moses spake nothing concerning priesthood." },
    { ref: "Numbers 16:40", description: "To be a memorial unto the children of Israel, that no stranger, which is not of the seed of Aaron, come near to offer incense before the Lord." }
  ],
  "hebrews 8:5": [
    { ref: "Colossians 2:17", description: "Which are a shadow of things to come; but the body is of Christ." },
    { ref: "Exodus 25:40", description: "And look that thou make them after their pattern, which was shewed thee in the mount." },
    { ref: "Hebrews 10:1", description: "For the law having a shadow of good things to come, and not the very image of the things." }
  ],

  // Romans 12
  "romans 12:1": [
    { ref: "1 Corinthians 6:19-20", description: "What? know ye not that your body is the temple of the Holy Ghost which is in you... For ye are bought with a price: therefore glorify God in your body." },
    { ref: "1 Peter 2:5", description: "Ye also, as lively stones, are built up a spiritual house, an holy priesthood, to offer up spiritual sacrifices, acceptable to God by Jesus Christ." },
    { ref: "Romans 6:13", description: "Neither yield ye your members as instruments of unrighteousness unto sin: but yield yourselves unto God, as those that are alive from the dead." }
  ],
  "romans 12:2": [
    { ref: "1 John 2:15", description: "Love not the world, neither the things that are in the world. If any man love the world, the love of the Father is not in us." },
    { ref: "Ephesians 4:22-24", description: "That ye put off concerning the former conversation the old man... and be renewed in the spirit of your mind; And that ye put on the new man." },
    { ref: "Colossians 3:10", description: "And have put on the new man, which is renewed in knowledge after the image of him that created him." }
  ],

  // Daniel 8
  "daniel 8:14": [
    { ref: "Leviticus 16:16", description: "And he shall make an atonement for the holy place, because of the uncleanness of the children of Israel, and because of their transgressions in all their sins." },
    { ref: "Numbers 14:34", description: "After the number of the days in which ye searched the land... each day for a year, shall ye bear your iniquities, even forty years." },
    { ref: "Ezekiel 4:6", description: "And when thou hast accomplished them, lie again on thy right side, and thou shalt bear the iniquity of the house of Judah forty days: I have appointed thee each day for a year." },
    { ref: "Daniel 9:24-27", description: "Seventy weeks are determined upon thy people and upon thy holy city... from the going forth of the commandment to restore and to build Jerusalem." },
    { ref: "Hebrews 9:23", description: "It was therefore necessary that the patterns of things in the heavens should be purified with these; but the heavenly things themselves with better sacrifices." }
  ],

  // John 1 (Logos Treasury of Scripture Knowledge Chain)
  "john 1:1": [
    { ref: "Genesis 1:1", description: "In the beginning God created the heaven and the earth." },
    { ref: "Colossians 1:17", description: "And he is before all things, and by him all things consist." },
    { ref: "1 John 1:1", description: "That which was from the beginning, which we have heard, which we have seen with our eyes, which we have looked upon, and our hands have handled, of the Word of life." },
    { ref: "John 1:14", description: "And the Word was made flesh, and dwelt among us, (and we beheld his glory, the glory as of the only begotten of the Father,) full of grace and truth." },
    { ref: "Revelation 19:13", description: "And he was clothed with a vesture dipped in blood: and his name is called The Word of God." },
    { ref: "John 17:5", description: "And now, O Father, glorify thou me with thine own self with the glory which I had with thee before the world was." },
    { ref: "1 John 1:2", description: "For the life was manifested, and we have seen it, and bear witness, and shew unto you that eternal life, which was with the Father, and was manifested unto us." }
  ],
  "john 1:2": [
    { ref: "Genesis 1:1", description: "In the beginning God created the heaven and the earth." },
    { ref: "Proverbs 8:22-30", description: "The LORD possessed me in the beginning of his way, before his works of old... Then I was by him, as one brought up with him." },
    { ref: "John 17:5", description: "And now, O Father, glorify thou me with thine own self with the glory which I had with thee before the world was." },
    { ref: "1 John 1:2", description: "For the life was manifested, and we have seen it, and bear witness, and shew unto you that eternal life, which was with the Father." }
  ],
  "john 1:3": [
    { ref: "Colossians 1:16-17", description: "For by him were all things created, that are in heaven, and that are in earth, visible and invisible... all things were created by him, and for him." },
    { ref: "Hebrews 1:2", description: "Hath in these last days spoken unto us by his Son, whom he hath appointed heir of all things, by whom also he made the worlds." },
    { ref: "Psalms 33:6", description: "By the word of the LORD were the heavens made; and all the host of them by the breath of his mouth." },
    { ref: "Ephesians 3:9", description: "And to make all men see what is the fellowship of the mystery, which from the beginning of the world hath been hid in God, who created all things by Jesus Christ." },
    { ref: "1 Corinthians 8:6", description: "But to us there is but one God, the Father, of whom are all things, and we in him; and one Lord Jesus Christ, by whom are all things, and we by him." }
  ],
  "john 1:4": [
    { ref: "John 5:26", description: "For as the Father hath life in himself; so hath he given to the Son to have life in himself." },
    { ref: "John 8:12", description: "Then spake Jesus again unto them, saying, I am the light of the world: he that followeth me shall not walk in darkness, but shall have the light of life." },
    { ref: "John 14:6", description: "Jesus saith unto him, I am the way, the truth, and the life: no man cometh unto the Father, but by me." },
    { ref: "1 John 5:11", description: "And this is the record, that God hath given to us eternal life, and this life is in his Son." }
  ],
  "john 1:5": [
    { ref: "John 3:19", description: "And this is the condemnation, that light is come into the world, and men loved darkness rather than light, because their deeds were evil." },
    { ref: "John 12:35", description: "Then Jesus said unto them, Yet a little while is the light with you. Walk while ye have the light, lest darkness come upon you." },
    { ref: "1 John 2:8", description: "Again, a new commandment I write unto you, which thing is true in him and in you: because the darkness is past, and the true light now shineth." }
  ],
  "john 1:14": [
    { ref: "1 Timothy 3:16", description: "And without controversy great is the mystery of godliness: God was manifest in the flesh, justified in the Spirit, seen of angels." },
    { ref: "Hebrews 2:14", description: "Forasmuch then as the children are partakers of flesh and blood, he also himself likewise took part of the same." },
    { ref: "Matthew 1:23", description: "Behold, a virgin shall be with child, and shall bring forth a son, and they shall call his name Emmanuel, which being interpreted is, God with us." },
    { ref: "Exodus 25:8", description: "And let them make me a sanctuary; that I may dwell among them." },
    { ref: "2 Peter 1:16-17", description: "We were eyewitnesses of his majesty. For he received from God the Father honour and glory." },
    { ref: "Colossians 2:9", description: "For in him dwelleth all the fulness of the Godhead bodily." }
  ],
  "john 1:29": [
    { ref: "Isaiah 53:7", description: "He was oppressed, and he was afflicted, yet he opened not his mouth: he is brought as a lamb to the slaughter." },
    { ref: "1 Peter 1:19", description: "But with the precious blood of Christ, as of a lamb without blemish and without spot." },
    { ref: "Exodus 12:3-6", description: "In the tenth day of this month they shall take to them every man a lamb... Your lamb shall be without blemish." },
    { ref: "Revelation 5:6", description: "And I beheld, and, lo, in the midst of the throne... stood a Lamb as it had been slain." }
  ],
  "genesis 1:1": [
    { ref: "John 1:1-3", description: "In the beginning was the Word, and the Word was with God, and the Word was God. All things were made by him." },
    { ref: "Hebrews 11:3", description: "Through faith we understand that the worlds were framed by the word of God." },
    { ref: "Psalms 33:6", description: "By the word of the LORD were the heavens made; and all the host of them by the breath of his mouth." },
    { ref: "Colossians 1:16-17", description: "For by him were all things created, that are in heaven, and that are in earth... and by him all things consist." },
    { ref: "Exodus 20:11", description: "For in six days the LORD made heaven and earth, the sea, and all that in them is." }
  ],
  "genesis 3:15": [
    { ref: "Revelation 12:17", description: "And the dragon was wroth with the woman, and went to make war with the remnant of her seed." },
    { ref: "Galatians 4:4", description: "But when the fulness of the time was come, God sent forth his Son, made of a woman." },
    { ref: "Romans 16:20", description: "And the God of peace shall bruise Satan under your feet shortly." },
    { ref: "Hebrews 2:14", description: "That through death he might destroy him that had the power of death, that is, the devil." },
    { ref: "1 John 3:8", description: "For this purpose the Son of God was manifested, that he might destroy the works of the devil." }
  ],
  "james 1:2": [
    { ref: "Romans 5:3-5", description: "We glory in tribulations also: knowing that tribulation worketh patience; And patience, experience; and experience, hope." },
    { ref: "1 Peter 1:6-7", description: "That the trial of your faith, being much more precious than of gold that perisheth, though it be tried with fire, might be found unto praise." },
    { ref: "Matthew 5:11-12", description: "Blessed are ye, when men shall revile you, and persecute you... Rejoice, and be exceeding glad." },
    { ref: "Hebrews 12:11", description: "Now no chastening for the present seemeth to be joyous, but grievous: nevertheless afterward it yieldeth the peaceable fruit of righteousness." }
  ],
  "james 1:5": [
    { ref: "Proverbs 2:3-6", description: "For the LORD giveth wisdom: out of his mouth cometh knowledge and understanding." },
    { ref: "1 Kings 3:9-12", description: "Give therefore thy servant an understanding heart... Behold, I have given thee a wise and an understanding heart." },
    { ref: "Matthew 7:7-8", description: "Ask, and it shall be given you; seek, and ye shall find; knock, and it shall be opened unto you." },
    { ref: "Jeremiah 29:12-13", description: "And ye shall seek me, and find me, when ye shall search for me with all your heart." }
  ]
};

export const CrossReferenceEngine: React.FC<ToolProps> = ({ 
  report, 
  customVerses,
  currentPassageRef,
  activeVerseIndex, 
  onReferenceChange, 
  theme 
}) => {
  // Calculate current baseline verse reference accurately across 1/2/3-prefixed books and custom searches
  const currentBaseRef = React.useMemo(() => {
    // 1. If a specific verse is clicked and exists in customVerses with its own reference (e.g. Topic search or loaded chapter)
    if (activeVerseIndex && Array.isArray(customVerses) && customVerses.length > 0) {
      const matchedVerse = customVerses.find((v: any) => v.verseNumber === activeVerseIndex);
      if (matchedVerse?.reference) {
        const parsedMatch = parseScriptureLookup(matchedVerse.reference);
        if (parsedMatch) {
          return `${parsedMatch.book} ${parsedMatch.chapter}:${activeVerseIndex}`;
        }
      }
    }

    // 2. Parse the active passage reference from currentPassageRef or report.reference
    const rawPassage =
      (currentPassageRef && !currentPassageRef.startsWith("Topic:") && !currentPassageRef.startsWith("Search:")
        ? currentPassageRef
        : "") ||
      report?.reference ||
      "Revelation 14:12";

    const parsed = parseScriptureLookup(rawPassage);
    if (parsed) {
      const targetV = activeVerseIndex || parsed.startVerse || 1;
      return `${parsed.book} ${parsed.chapter}:${targetV}`;
    }

    return rawPassage;
  }, [currentPassageRef, report?.reference, activeVerseIndex, customVerses]);

  // Match precompiled SDA-aligned & Logos TSK list of scriptures
  const activeLookupKey = currentBaseRef.toLowerCase().trim();
  const sessionXrefKey = `stba_xref_insight_${encodeURIComponent(activeLookupKey)}`;
  const precompiledMatch = PRECOMPILED_XREFS[activeLookupKey];
  type SemanticAllusionEntry = {
    ref: string;
    description: string;
    matchedPhrase: string;
    allusionReason: string;
    kind?: string;
  };

  const [dynamicWitnessesMap, setDynamicWitnessesMap] = useState<
    Record<string, Array<{ ref: string; description: string }>>
  >({});
  const [dynamicAllusionsMap, setDynamicAllusionsMap] = useState<
    Record<string, SemanticAllusionEntry[]>
  >({});
  const [loadingAllusions, setLoadingAllusions] = useState<boolean>(false);
  const fetchedXrefKeysRef = useRef<Set<string>>(new Set());

  // Dynamically fetch interconnected TSK cross-references AND semantic allusions for ANY verse in the Bible
  useEffect(() => {
    if (fetchedXrefKeysRef.current.has(activeLookupKey)) {
      setLoadingAllusions(false);
      return;
    }

    let cancelled = false;
    setLoadingAllusions(true);
    apiFetch("/api/study/cross-references", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference: currentBaseRef }),
    })
      .then((res) => (res.ok ? safeParseResponseJson<any>(res) : null))
      .then((data) => {
        if (cancelled) return;
        fetchedXrefKeysRef.current.add(activeLookupKey);
        if (data?.valid) {
          if (!precompiledMatch && Array.isArray(data.witnesses) && data.witnesses.length > 0) {
            setDynamicWitnessesMap((prev) => ({
              ...prev,
              [activeLookupKey]: data.witnesses,
            }));
          }
          setDynamicAllusionsMap((prev) => ({
            ...prev,
            [activeLookupKey]: Array.isArray(data.allusions) ? data.allusions : [],
          }));
        } else {
          setDynamicAllusionsMap((prev) => ({
            ...prev,
            [activeLookupKey]: [],
          }));
        }
        setLoadingAllusions(false);
      })
      .catch(() => {
        if (!cancelled) setLoadingAllusions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeLookupKey, currentBaseRef, precompiledMatch]);

  const currentAllusionsList = React.useMemo<SemanticAllusionEntry[]>(
    () => dynamicAllusionsMap[activeLookupKey] || [],
    [dynamicAllusionsMap, activeLookupKey]
  );

  const [customWitnessInput, setCustomWitnessInput] = useState("");
  const [studyNotes, setStudyNotes] = useState(() => {
    try {
      return localStorage.getItem(`${sessionXrefKey}_notes`) || "";
    } catch {
      return "";
    }
  });

  const [manualWitnesses, setManualWitnesses] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(`${sessionXrefKey}_witnesses`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [powerLookupExpanded, setPowerLookupExpanded] = useState<boolean>(true);
  const [powerLookupMap, setPowerLookupMap] = useState<Record<string, QuickVerseLookupData>>({});
  const [copiedWitnessRef, setCopiedWitnessRef] = useState<string>("");

  // Sync state into localStorage for current scripture session
  useEffect(() => {
    try {
      if (studyNotes) {
        localStorage.setItem(`${sessionXrefKey}_notes`, studyNotes);
      }
      if (manualWitnesses.length > 0) {
        localStorage.setItem(`${sessionXrefKey}_witnesses`, JSON.stringify(manualWitnesses));
      }
    } catch (e) {}
  }, [studyNotes, manualWitnesses, sessionXrefKey]);

  // Load when passage changes
  useEffect(() => {
    try {
      const savedNotes = localStorage.getItem(`${sessionXrefKey}_notes`);
      setStudyNotes(savedNotes || "");
      const savedWitnesses = localStorage.getItem(`${sessionXrefKey}_witnesses`);
      setManualWitnesses(savedWitnesses ? JSON.parse(savedWitnesses) : []);
    } catch (e) {}
  }, [sessionXrefKey]);

  // Derive final witnesses list to render instantly for the exact selected verse
  const currentWitnessesList = React.useMemo(() => {
    if (precompiledMatch) return precompiledMatch;
    if (dynamicWitnessesMap[activeLookupKey]) return dynamicWitnessesMap[activeLookupKey];

    // Only use report.step3.scripture_compares if it is NOT the static generic fallback
    // AND the report reference matches the currently selected verse
    if (
      report?.step3?.scripture_compares &&
      Array.isArray(report.step3.scripture_compares) &&
      report.step3.scripture_compares.length > 0 &&
      report.reference?.toLowerCase().trim() === activeLookupKey &&
      report.step3.scripture_compares[0]?.ref !== "Leviticus 16:1-2"
    ) {
      return report.step3.scripture_compares;
    }

    // Book/Theme-aware instant fallback while /api/study/cross-references resolves (1ms)
    if (activeLookupKey.startsWith("john 1")) {
      return PRECOMPILED_XREFS["john 1:1"];
    }
    if (activeLookupKey.startsWith("genesis 1") || activeLookupKey.startsWith("genesis 2")) {
      return PRECOMPILED_XREFS["genesis 1:1"];
    }
    if (activeLookupKey.startsWith("james 1")) {
      return PRECOMPILED_XREFS["james 1:2"];
    }
    if (activeLookupKey.startsWith("hebrews 8") || activeLookupKey.startsWith("hebrews 9")) {
      return PRECOMPILED_XREFS["hebrews 8:1"];
    }
    if (activeLookupKey.startsWith("daniel ")) {
      return PRECOMPILED_XREFS["daniel 8:14"];
    }
    if (activeLookupKey.startsWith("romans ")) {
      return PRECOMPILED_XREFS["romans 12:1"];
    }
    return PRECOMPILED_XREFS["revelation 14:12"];
  }, [precompiledMatch, dynamicWitnessesMap, activeLookupKey, report]);

  // Logos Power Lookup: batch-fetch verbatim KJV Scripture text + Pericope for all active witnesses
  useEffect(() => {
    let cancelled = false;
    const allRefs = [
      currentBaseRef,
      ...currentWitnessesList.map((w: { ref: string }) => w.ref),
      ...currentAllusionsList.map((a) => a.ref),
      ...manualWitnesses,
    ].filter(Boolean);

    resolveBatchQuickVerseLookups(allRefs).then((batchMap) => {
      if (!cancelled && batchMap) {
        setPowerLookupMap((prev) => ({ ...prev, ...batchMap }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [currentBaseRef, currentWitnessesList, currentAllusionsList, manualWitnesses]);

  const handleCopyWitnessToNotes = (e: React.MouseEvent, ref: string, kjvText: string, noteDesc?: string) => {
    e.stopPropagation();
    const entry = `${ref} — "${kjvText}"${noteDesc ? ` (${noteDesc})` : ""}`;
    setStudyNotes((prev) => (prev.trim() ? `${prev.trim()}\n• ${entry}` : `• ${entry}`));
    try {
      navigator.clipboard?.writeText(entry);
    } catch {}
    setCopiedWitnessRef(ref);
    setTimeout(() => setCopiedWitnessRef(""), 2200);
  };

  const handleAddManualWitness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customWitnessInput.trim()) return;
    const cleanRef = customWitnessInput.trim();
    if (!manualWitnesses.includes(cleanRef)) {
      setManualWitnesses(prev => [...prev, cleanRef]);
    }
    setCustomWitnessInput("");
  };

  const handleDetachManualWitness = (ref: string) => {
    setManualWitnesses(prev => prev.filter(w => w !== ref));
  };

  return (
    <div className="flex flex-col h-full overflow-hidden text-left bg-transparent">
      {/* Title Header Panel with Auto-Retract */}
      <AutoRetractToolbar theme={theme}>
        <div className={`p-4 border-b shrink-0 ${theme === "dark" ? "bg-[#161B22] border-[#21262D]" : "bg-[#FAF7F2] border-[#E5DFD5]"}`}>
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-500 animate-pulse" />
            <h3 className="font-serif text-sm font-semibold tracking-wide uppercase">Cross-Reference Engine</h3>
          </div>
          <p className="text-[11px] text-gray-500 mt-1 font-sans leading-relaxed">
            Scripture interprets Scripture. Study parallel covenants, sanctuary type models, and prophetic lines line-upon-line.
          </p>
        </div>
      </AutoRetractToolbar>

      {/* Main interactive content space */}
      <div className="flex-1 overflow-y-auto p-4 pb-32 md:pb-6 space-y-4" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", scrollBehavior: "auto" }}>
        {/* Anchor Synced Indicator */}
        <div className={`p-3 rounded-lg border ${
          theme === "dark" ? "bg-[#0F1420] border-blue-900/10" : "bg-[#F8F8F8] border-stone-200/60"
        }`}>
          <div className={`flex items-center gap-1.5 select-none text-[10px] font-mono font-bold uppercase mb-1 ${
            theme === "dark" ? "text-blue-500" : "text-[#000000]"
          }`}>
            <Sparkles className="w-3 h-3 text-amber-500" />
            <span>Synced Anchor Scripture</span>
          </div>
          <span className={`text-base font-serif font-bold block select-all ${
            theme === "dark" ? "text-gray-200" : "text-[#000000]"
          }`}>
            {currentBaseRef}
          </span>
          <span className={`text-[10px] font-sans block mt-0.5 ${
            theme === "dark" ? "text-gray-400" : "text-[#333333]"
          }`}>
            {activeVerseIndex 
              ? `Automatically aligned with selected Verse ${activeVerseIndex}.`
              : "Showing foundational chapter-level cross-referenced witnesses."}
          </span>
        </div>

        {/* Scriptural Witnesses Chain Container — Clean Logos Power Lookup Panel */}
        <div
          className={`rounded-xl border font-sans not-italic overflow-hidden ${
            theme === "dark"
              ? "bg-[#1A1D24] border-[#2C313C] text-[#E6E8EC]"
              : "bg-[#FFFFFF] border-stone-200 text-stone-900 shadow-2xs"
          }`}
        >
          {/* Logos Power Lookup Top Action Bar: Copy */}
          <div
            className={`px-3.5 py-2 border-b flex items-center justify-between text-xs ${
              theme === "dark" ? "bg-[#22262F] border-[#2F3542]" : "bg-stone-100 border-stone-200"
            }`}
          >
            <button
              type="button"
              onClick={() => {
                const allChainText = [
                  ...currentWitnessesList.map((w: { ref: string; description: string }) => {
                    const lk = powerLookupMap[w.ref];
                    return `${lk?.canonicalReference || w.ref}\n${lk?.combinedText || w.description}`;
                  }),
                  ...manualWitnesses.map((r) => {
                    const lk = powerLookupMap[r];
                    return `${lk?.canonicalReference || r}\n${lk?.combinedText || ""}`;
                  }),
                ].join("\n\n");
                try {
                  navigator.clipboard?.writeText(allChainText);
                } catch {}
                setCopiedWitnessRef("__ALL__");
                setTimeout(() => setCopiedWitnessRef(""), 2000);
              }}
              className={`font-sans text-xs font-medium cursor-pointer transition-colors ${
                copiedWitnessRef === "__ALL__"
                  ? "text-emerald-400 font-semibold"
                  : theme === "dark"
                    ? "text-[#D1D5DB] hover:text-white"
                    : "text-stone-700 hover:text-black"
              }`}
              title="Copy all Power Lookup verses to clipboard"
            >
              {copiedWitnessRef === "__ALL__" ? "Copied ✓" : "Copy"}
            </button>

            <span
              className={`font-sans font-semibold ${theme === "dark" ? "text-stone-400" : "text-stone-500"}`}
              style={{ fontSize: "13.5px" }}
            >
              Power Lookup
            </span>
          </div>

          {/* References | KJV Subheader */}
          <div
            className={`px-3.5 py-2 border-b flex items-center gap-3 ${
              theme === "dark" ? "border-[#2C313C]" : "border-stone-200"
            }`}
          >
            <span className="font-bold" style={{ fontSize: "16.5px" }}>References</span>
            <span className={theme === "dark" ? "text-stone-400" : "text-stone-500"} style={{ fontSize: "15px" }}>KJV</span>
          </div>

          {/* Top Chain Reference Summary Line: a Ref 1; Ref 2; Ref 3 (each hoverable & clickable) */}
          <div className="px-3.5 pt-2.5 pb-1 leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-1" style={{ fontSize: "16px" }}>
            <span className={theme === "dark" ? "text-stone-400 mr-0.5" : "text-stone-500 mr-0.5"}>a</span>
            {[...currentWitnessesList.map((w: { ref: string }) => w.ref), ...manualWitnesses].map((refItem, rIdx, arr) => (
              <React.Fragment key={`summary-ref-${refItem}-${rIdx}`}>
                <LogosScriptureHoverTrigger
                  reference={refItem}
                  onNavigateRef={onReferenceChange}
                  className="text-[#C9973A] hover:text-amber-400 hover:underline font-semibold cursor-pointer not-italic"
                />
                {rIdx < arr.length - 1 && (
                  <span className={theme === "dark" ? "text-stone-400" : "text-stone-500"}>;</span>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Continuous Stream of Already-Laid-Out Verses (Every item hoverable & clickable) */}
          <div className="px-3.5 py-2 space-y-3.5">
            {currentWitnessesList.map((comp: { ref: string; description: string }, idx: number) => {
              const lookup = powerLookupMap[comp.ref];
              const verses = lookup?.verses || [];
              const pericopeTitle = lookup?.pericope || "";
              const canonicalRef = lookup?.canonicalReference || comp.ref;

              return (
                <LogosScriptureHoverTrigger
                  key={`power-witness-${idx}`}
                  reference={canonicalRef}
                  asBlock
                >
                  <div
                    onClick={() => onReferenceChange(canonicalRef)}
                    className={`py-1.5 px-2 -mx-2 rounded-lg transition-colors cursor-pointer not-italic ${
                      theme === "dark" ? "hover:bg-[#252A34]" : "hover:bg-stone-100"
                    }`}
                  >
                    <p
                      className={`leading-relaxed font-sans not-italic font-normal ${
                        theme === "dark" ? "text-[#E6E8EC]" : "text-stone-900"
                      }`}
                      style={{ fontSize: "16px", lineHeight: 1.55 }}
                    >
                      {pericopeTitle && (
                        <strong className="font-bold mr-1.5 not-italic" style={{ fontSize: "17.5px" }}>
                          {pericopeTitle}
                        </strong>
                      )}
                      {verses.length > 0 ? (
                        verses.map((v, vIdx) => (
                          <span key={v.verseNumber} className="not-italic">
                            <sup className="text-[11px] font-bold opacity-85 mr-1 select-none">
                              {v.verseNumber}
                            </sup>
                            <span>{v.text}</span>
                            {vIdx < verses.length - 1 ? " " : ""}
                          </span>
                        ))
                      ) : (
                        <span>{comp.description}</span>
                      )}
                    </p>

                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-[#C9973A] hover:text-amber-400 hover:underline font-semibold not-italic" style={{ fontSize: "16px" }}>
                        {canonicalRef}
                      </span>
                    </div>
                  </div>
                </LogosScriptureHoverTrigger>
              );
            })}

            {/* User Added Witnesses in the same continuous Logos Power Lookup stream */}
            {manualWitnesses.map((ref, idx) => {
              const lookup = powerLookupMap[ref];
              const verses = lookup?.verses || [];
              const pericopeTitle = lookup?.pericope || "";
              const canonicalRef = lookup?.canonicalReference || ref;

              return (
                <LogosScriptureHoverTrigger
                  key={`manual-power-${idx}`}
                  reference={canonicalRef}
                  asBlock
                >
                  <div
                    onClick={() => onReferenceChange(canonicalRef)}
                    className={`py-1.5 px-2 -mx-2 rounded-lg transition-colors cursor-pointer not-italic ${
                      theme === "dark" ? "hover:bg-[#252A34]" : "hover:bg-stone-100"
                    }`}
                  >
                    <p
                      className={`leading-relaxed font-sans not-italic font-normal ${
                        theme === "dark" ? "text-[#E6E8EC]" : "text-stone-900"
                      }`}
                      style={{ fontSize: "16px", lineHeight: 1.55 }}
                    >
                      {pericopeTitle && (
                        <strong className="font-bold mr-1.5 not-italic" style={{ fontSize: "17.5px" }}>
                          {pericopeTitle}
                        </strong>
                      )}
                      {verses.length > 0 ? (
                        verses.map((v, vIdx) => (
                          <span key={v.verseNumber} className="not-italic">
                            <sup className="text-[11px] font-bold opacity-85 mr-1 select-none">
                              {v.verseNumber}
                            </sup>
                            <span>{v.text}</span>
                            {vIdx < verses.length - 1 ? " " : ""}
                          </span>
                        ))
                      ) : (
                        <span>Click to load {canonicalRef} in the Bible Reader.</span>
                      )}
                    </p>

                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-[#C9973A] hover:text-amber-400 hover:underline font-semibold not-italic" style={{ fontSize: "16px" }}>
                        {canonicalRef}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDetachManualWitness(ref);
                        }}
                        className="text-stone-400 hover:text-rose-400 text-[10px] cursor-pointer underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </LogosScriptureHoverTrigger>
              );
            })}
          </div>
        </div>

        {/* Semantic Allusions & Echoed Language Section */}
        <div
          id="xref-semantic-allusions-section"
          className={`rounded-xl border font-sans not-italic overflow-hidden ${
            theme === "dark"
              ? "bg-[#151A22] border-[#2B3240] text-[#E6E8EC]"
              : "bg-[#FDFBF7] border-amber-200/70 text-stone-900 shadow-2xs"
          }`}
        >
          <div
            className={`px-3.5 py-2.5 border-b flex items-center justify-between gap-2 ${
              theme === "dark" ? "bg-[#1D232E] border-[#2B3240]" : "bg-amber-50/70 border-amber-200/60"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-3.5 h-3.5 text-[#C9973A] shrink-0" />
              <div className="min-w-0">
                <h4 className="font-bold text-xs tracking-wide uppercase">
                  Allusions & Echoed Language
                </h4>
                <p className={`text-[10.5px] font-semibold leading-tight ${theme === "dark" ? "text-stone-300" : "text-stone-700"}`}>
                  Echoed phrases in {currentBaseRef}
                </p>
              </div>
            </div>
            {currentAllusionsList.length > 0 && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
                  theme === "dark"
                    ? "bg-amber-500/15 text-[#F3CF65] border border-amber-500/30"
                    : "bg-amber-100 text-amber-800 border border-amber-300"
                }`}
              >
                {currentAllusionsList.length} found
              </span>
            )}
          </div>

          <div className="px-3.5 py-2.5 space-y-3">
            {loadingAllusions && currentAllusionsList.length === 0 ? (
              <div className="flex items-center gap-2 py-2 text-xs text-stone-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C9973A]" />
                <span>Scanning Scripture for verbal echoes and thematic allusions...</span>
              </div>
            ) : currentAllusionsList.length > 0 ? (
              currentAllusionsList.map((allusion, aIdx) => {
                const lookup = powerLookupMap[allusion.ref];
                const verses = lookup?.verses || [];
                const canonicalRef = lookup?.canonicalReference || allusion.ref;
                const headingLabel = (allusion.allusionReason || lookup?.pericope || "").trim();
                const kjvText =
                  verses.length > 0
                    ? verses.map((v) => v.text).join(" ")
                    : allusion.description;

                return (
                  <LogosScriptureHoverTrigger
                    key={`semantic-allusion-${allusion.ref}-${aIdx}`}
                    reference={canonicalRef}
                    asBlock
                  >
                    <div
                      onClick={() => onReferenceChange(canonicalRef)}
                      className={`p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1.5 not-italic ${
                        theme === "dark"
                          ? "bg-[#1A202A]/70 border-[#283040] hover:bg-[#222938]"
                          : "bg-white border-stone-200/80 hover:bg-amber-50/40"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[#C9973A] hover:text-amber-400 hover:underline font-semibold text-sm not-italic">
                          {canonicalRef}
                        </span>
                        {allusion.matchedPhrase && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold not-italic ${
                              theme === "dark"
                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                            }`}
                          >
                            Echoes: “{allusion.matchedPhrase}”
                          </span>
                        )}
                      </div>

                      <p
                        className={`leading-relaxed font-sans font-normal not-italic ${
                          theme === "dark" ? "text-[#E6E8EC]" : "text-stone-900"
                        }`}
                        style={{ fontSize: "15px", lineHeight: 1.55 }}
                      >
                        {headingLabel && (
                          <strong
                            className={`font-bold mr-1.5 not-italic ${
                              theme === "dark" ? "text-white" : "text-stone-950"
                            }`}
                            style={{ fontSize: "16px" }}
                          >
                            {headingLabel}
                          </strong>
                        )}
                        <span>{kjvText}</span>
                      </p>

                      <div className="pt-0.5 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={(e) => handleCopyWitnessToNotes(e, canonicalRef, kjvText, headingLabel || undefined)}
                          className={`text-[10.5px] font-mono font-semibold px-2 py-0.5 rounded transition-colors cursor-pointer ${
                            copiedWitnessRef === canonicalRef
                              ? "text-emerald-400"
                              : theme === "dark"
                                ? "text-stone-400 hover:text-amber-300 hover:bg-stone-800"
                                : "text-stone-600 hover:text-amber-700 hover:bg-stone-100"
                          }`}
                        >
                          {copiedWitnessRef === canonicalRef ? "Added to Notes ✓" : "+ Add to Synthesis Notes"}
                        </button>
                      </div>
                    </div>
                  </LogosScriptureHoverTrigger>
                );
              })
            ) : (
              <p className={`text-xs py-1 ${theme === "dark" ? "text-stone-400" : "text-stone-600"}`}>
                Select any verse in the Bible Reader to surface echoed phrases and parallel allusions across Scripture.
              </p>
            )}
          </div>
        </div>

        {/* Form to attach custom Scripture matches */}
        <form onSubmit={handleAddManualWitness} className="space-y-2.5 pt-2 border-t border-gray-700/40 select-none">
          <label className="text-[10px] font-mono font-bold tracking-wider text-[#C9973A] uppercase block">
            Add Companion Scripture Witness
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={customWitnessInput}
              onChange={(e) => setCustomWitnessInput(e.target.value)}
              placeholder="e.g. Leviticus 16:16, Daniel 9:24..."
              className={`flex-1 rounded-lg px-3 py-2 text-xs outline-none transition-all ${
                theme === "dark"
                  ? "bg-[#1C2028] text-white border border-[#2C3545] focus:border-blue-500"
                  : "bg-white text-gray-800 border border-gray-300 focus:border-blue-500"
              }`}
            />
            <button
              type="submit"
              className="bg-blue-600 hover:bg-blue-700 text-white font-mono font-bold text-xs px-3 py-2 rounded-lg transition-colors cursor-pointer flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Attach</span>
            </button>
          </div>
        </form>

        {/* Analytical Notes Workspace split */}
        <div className="space-y-2 pt-3 border-t border-gray-700/40">
          <label className="text-[10px] font-mono font-bold tracking-wider text-gray-400 uppercase block select-none">
            Synthesize Divine Harmony Notes
          </label>
          <textarea
            value={studyNotes}
            onChange={(e) => setStudyNotes(e.target.value)}
            placeholder="Document how these scriptures integrate. (e.g. Ex 20:11 provides the literal Sabbath Memorial context that the Revelation 14 pre-Advent judgment recall is built upon...)"
            rows={4}
            className={`w-full p-3 rounded-lg border text-xs leading-relaxed outline-none transition-all resize-none ${
              theme === "dark"
                ? "bg-[#1C2028] text-gray-200 border-[#2C3545] focus:border-emerald-500"
                : "bg-white text-gray-800 border-gray-300 focus:border-emerald-650"
            }`}
          />

        </div>
      </div>
    </div>
  );
};


// ==========================================
// TOOL 6: VISUAL & BIBLE READER TOOLS
// ==========================================
export const VisualReaderTools: React.FC<ToolProps> = ({ 
  report, 
  theme, 
  bibleFontSize, 
  setBibleFontSize,
  onReferenceChange,
  selectedBiblicalName
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [volume, setVolume] = useState(80);
  const [speed, setSpeed] = useState(1.0);
  const [activeCharIndex, setActiveCharIndex] = useState<number | null>(null);

  // Helper to parse reference string into chapter and target verse
  const parseRef = (raw: string | undefined | null) => {
    if (!raw || !raw.trim()) return { chapter: "Hebrews 8", targetVerse: 1 };
    const clean = raw.trim();
    const colonIdx = clean.indexOf(":");
    if (colonIdx !== -1) {
      const chapterPart = clean.slice(0, colonIdx).trim();
      const versePart = clean.slice(colonIdx + 1).trim();
      const numMatch = versePart.match(/^(\d+)/);
      const targetVerse = numMatch ? parseInt(numMatch[1], 10) : 1;
      return { chapter: chapterPart || clean, targetVerse: targetVerse || 1 };
    }
    return { chapter: clean, targetVerse: 1 };
  };

  // Selected chapter for full chapter loading
  const parsedInitial = parseRef(report?.step1?.reference || report?.reference);
  const [selectedChapter, setSelectedChapter] = useState<string>(parsedInitial.chapter);

  // Verse/Chapter Input Box state
  const [verseInput, setVerseInput] = useState<string>(selectedChapter);

  // Sync verseInput when selectedChapter changes
  useEffect(() => {
    setVerseInput(selectedChapter);
  }, [selectedChapter]);

  // Verse refs for auto-scrolling
  const verseRefs = useRef<{ [key: number]: HTMLDivElement | null }>({});
  const currentUtteranceStartVerseRef = useRef<number>(parsedInitial.targetVerse || 1);
  const r2BibleAudioRef = useRef<HTMLAudioElement | null>(null);
  const r2SyncAnchorTimeRef = useRef<number>(0);
  const r2SyncAnchorVerseIdxRef = useRef<number>(0);
  const r2SyncTimerRef = useRef<number | null>(null);
  const stopR2BibleAudio = () => {
    if (r2SyncTimerRef.current !== null) {
      window.clearInterval(r2SyncTimerRef.current);
      r2SyncTimerRef.current = null;
    }
    if (r2BibleAudioRef.current) {
      try { r2BibleAudioRef.current.pause(); } catch {}
    }
  };

  // Translation version selection (NKJV, KJV, ESV, NASB)
  const [selectedVersion, setSelectedVersion] = useState<"NKJV" | "KJV" | "ESV" | "NASB">("KJV");

  // Bible Reader Controls accordion state (default: collapsed false)
  const [isControlsOpen, setIsControlsOpen] = useState(false);

  // Custom text input box state
  const [customText, setCustomText] = useState<string>("");

  // Saved quick-access chapters (holds up to 12 chapters)
  const DEFAULT_SAVED_CHAPTERS = [
    "Hebrews 9",
    "Hebrews 8",
    "Revelation 14",
    "Psalms 23",
    "John 3",
    "Genesis 1",
    "Isaiah 53",
    "Daniel 8",
    "Romans 12",
    "2 Timothy 3",
  ];

  const [savedChapters, setSavedChapters] = useState<string[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem("stba_quick_access_chapters");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.slice(0, 12);
          }
        }
      } catch (e) {
        console.warn("Failed to load saved chapters from localStorage", e);
      }
    }
    return DEFAULT_SAVED_CHAPTERS;
  });

  const [isJustSaved, setIsJustSaved] = useState(false);

  // Handle Save Current Chapter to quick-access list (max 12 chapters)
  const handleSaveCurrentChapter = () => {
    const chapterToSave = (selectedChapter || verseInput || "").trim();
    if (!chapterToSave) return;

    setSavedChapters((prev) => {
      // Put saved chapter at front, avoid duplicates, limit to 12
      const filtered = prev.filter((ch) => ch.toLowerCase() !== chapterToSave.toLowerCase());
      const next = [chapterToSave, ...filtered].slice(0, 12);
      try {
        localStorage.setItem("stba_quick_access_chapters", JSON.stringify(next));
      } catch (e) {}
      return next;
    });

    setIsJustSaved(true);
    setTimeout(() => {
      setIsJustSaved(false);
    }, 2000);
  };

  // Active verse being read/highlighted
  const [activeVerseNumber, setActiveVerseNumber] = useState<number>(parsedInitial.targetVerse || 1);
  // Local char index within the current active verse text for precise word synchronization
  const [activeVerseLocalCharIndex, setActiveVerseLocalCharIndex] = useState<number | null>(null);

  // Setup layout font scale
  const [localLayoutScale, setLocalLayoutScale] = useState(18);
  const layoutScale = bibleFontSize !== undefined ? bibleFontSize : localLayoutScale;
  const setLayoutScale = setBibleFontSize !== undefined ? setBibleFontSize : setLocalLayoutScale;

  // Load full chapter verses
  const [verses, setVerses] = useState<ParallelVerse[]>([]);
  const versesRef = useRef<ParallelVerse[]>([]);
  useEffect(() => { versesRef.current = verses; }, [verses]);

  // Update selectedChapter and target verse when report changes
  useEffect(() => {
    const rawRef = report?.step1?.reference || report?.reference;
    if (rawRef) {
      const { chapter, targetVerse } = parseRef(rawRef);
      setSelectedChapter(chapter);
      if (targetVerse) {
        setActiveVerseNumber(targetVerse);
        currentUtteranceStartVerseRef.current = targetVerse;
        // Keep Bible Reader anchored at the very top when opened (no auto-scroll down to mid-chapter)
      }
    }
  }, [report]);

  useEffect(() => {
    const loadedVerses = getFullChapterVerses(selectedChapter, report?.step1?.translations);
    setVerses(loadedVerses);
    stopR2BibleAudio();
    setIsPaused(false);
    setIsPlaying(false);

    // Asynchronously fetch complete full chapter text if not already loaded in preset
    fetchChapterVersesAsync(selectedChapter).then((asyncVerses) => {
      if (asyncVerses && asyncVerses.length > 0) {
        setVerses(asyncVerses);
      }
    });
  }, [selectedChapter]);

  // Auto-scroll currently read verse into view ONLY while actively playing (keeps Bible Reader at top on open)
  useEffect(() => {
    if (isPlaying && activeVerseNumber && verseRefs.current[activeVerseNumber]) {
      verseRefs.current[activeVerseNumber]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [activeVerseNumber, isPlaying, isPaused]);

  // Determine text to read: Custom Text or Full Chapter Text
  const isCustom = customText.trim().length > 0;
  
  // Combine all verses into full chapter text for speech synthesis
  const fullChapterText = verses
    .map((v) => `Verse ${v.verseNumber}. ${v.text[selectedVersion] || v.text.NKJV}`)
    .join(" ");

  const textToRead = isCustom ? customText.trim() : fullChapterText;

  // Biblical Names Pronunciation states — Locked to Andrew US (Microsoft Neural) natural voice
  const [nameSearch, setNameSearch] = useState("");
  const [playingName, setPlayingName] = useState<string | null>(null);
  const [loadingName, setLoadingName] = useState<string | null>(null);
  const [nameVoice] = useState<string>("Andrew");
  const activeAudioRef = useRef<AudioBufferSourceNode | null>(null);
  const activeAudioCtxRef = useRef<AudioContext | null>(null);
  const pronunciationGuideHeaderRef = useRef<HTMLDivElement | null>(null);

  // Sync with double-clicked Biblical Name from ParallelBibleReader
  useEffect(() => {
    if (selectedBiblicalName && selectedBiblicalName.trim()) {
      setNameSearch(selectedBiblicalName.trim());
      setTimeout(() => {
        pronunciationGuideHeaderRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }, 60);
    }
  }, [selectedBiblicalName]);

  useEffect(() => {
    const unsubName = panelSyncBus.subscribe("BIBLICAL_NAME_SELECTED", (payload: any) => {
      if (payload?.name) {
        setNameSearch(payload.name);
        setTimeout(() => {
          pronunciationGuideHeaderRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start"
          });
        }, 60);
      }
    });
    return () => {
      unsubName();
    };
  }, []);

  const getBestLocalNeuralVoice = () => {
    return getElderStephenVoice();
  };

  // Compute local character offset for Custom Text mode (chapter verse mode updates directly via playGeminiSpeechQueue)
  useEffect(() => {
    if (isCustom) {
      setActiveVerseLocalCharIndex(activeCharIndex);
      return;
    }
    if (!isPlaying) {
      setActiveVerseLocalCharIndex(null);
    }
  }, [activeCharIndex, isPlaying, isCustom]);

  // Keep R2 Dramatized KJV Audio synced with Bible Reader Controls (Narration Speed & Oral Volume)
  useEffect(() => {
    if (r2BibleAudioRef.current) {
      r2BibleAudioRef.current.playbackRate = speed;
      r2BibleAudioRef.current.volume = Math.max(0, Math.min(1, volume / 100));
    }
  }, [speed, volume]);

  useEffect(() => () => stopR2BibleAudio(), []);

  // Handle Verse Click:
  // - 1st click: Starts narration from that verse onward using the selected AI Voice (Charon / Andrew US / etc.)
  // - 2nd click (same verse while actively playing): Pauses narration stream.
  // - 3rd click (same verse while paused): Resumes narration from where it paused.
  // - Clicking another verse: Switches reading immediately to new verse and starts narration from that verse onward.
  const handleVerseClick = (verseNum: number) => {
    if (typeof window === "undefined") return;

    // Case 1 & 4: If clicking a different verse or starting from stopped state -> start reading from this verse
    if (verseNum !== activeVerseNumber || !isPlaying) {
      startReadingFromVerse(verseNum);
      return;
    }

    // Case 2: 2nd click on currently playing verse -> pause narration
    if (isPlaying && !isPaused) {
      if (r2BibleAudioRef.current && !r2BibleAudioRef.current.paused) {
        r2BibleAudioRef.current.pause();
        setIsPaused(true);
        return;
      }
      pauseActiveGeminiSpeech();
      if (window.speechSynthesis && window.speechSynthesis.speaking) {
        try { window.speechSynthesis.pause(); } catch {}
      }
      setIsPaused(true);
      return;
    }

    // Case 3: 3rd click on paused verse -> resume narration
    if (isPlaying && isPaused) {
      if (r2BibleAudioRef.current && r2BibleAudioRef.current.src && r2BibleAudioRef.current.paused) {
        r2BibleAudioRef.current.playbackRate = speed;
        r2BibleAudioRef.current.volume = Math.max(0, Math.min(1, volume / 100));
        r2BibleAudioRef.current.play().catch(() => {});
        setIsPaused(false);
        return;
      }
      const resumed = resumeActiveGeminiSpeech();
      if (!resumed && window.speechSynthesis && window.speechSynthesis.paused) {
        try { window.speechSynthesis.resume(); } catch {}
      }
      setIsPaused(false);
      return;
    }
  };

  // Pre-warm Andrew's neural audio for the first two verses in the background when idle so Play starts instantaneously
  useEffect(() => {
    if (isPlaying || isCustom || !verses || verses.length === 0) return;
    const startVerse = activeVerseNumber || verses[0]?.verseNumber || 1;
    const filtered = verses.filter((v) => v.verseNumber >= startVerse).slice(0, 2);
    if (filtered.length === 0) return;
    const timer = setTimeout(() => {
      filtered.forEach((v) => {
        const body = (v.text[selectedVersion] || v.text.NKJV || v.text.KJV || v.text.ESV || v.text.NASB || "").trim();
        if (!body) return;
        prefetchGeminiSpeech(`Verse ${v.verseNumber}. ${body}`, {
          voice: "Andrew",
          verbatimReadAloud: true,
          strictMicrosoftNatural: true,
        });
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [verses, activeVerseNumber, selectedVersion, isCustom, isPlaying]);

  const startReadingFromVerse = async (verseNum: number) => {
    if (typeof window === "undefined") return;

    unlockGeminiSpeechAudio();
    stopActiveGeminiSpeech();
    stopR2BibleAudio();
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPaused(false);

    // 1. Check if this book has an exact JSON timestamp index for Cloudflare R2 Dramatized KJV Audio.
    //    If present, seek to the exact verse start time and lock verse + word highlighting to [start, end].
    //    If not yet indexed, fall through to the exact per-verse neural narrator so the user NEVER hears the wrong chapter.
    const r2Info = getBookDramatizedAudio(selectedChapter);
    if (r2Info && verses.length > 0) {
      const chapterMatch = selectedChapter.match(/(\d+)\s*$/);
      const chapterNum = chapterMatch ? Math.max(1, parseInt(chapterMatch[1], 10)) : 1;
      const tsIndex = await loadBookTimestampIndex(r2Info.bookKey);
      const chapterMap = tsIndex?.chapters?.[String(chapterNum)];
      const verseSpan = chapterMap?.verses?.[String(verseNum)];

      if (chapterMap && verseSpan && Number.isFinite(verseSpan.start)) {
        if (!r2BibleAudioRef.current) {
          r2BibleAudioRef.current = new Audio();
          r2BibleAudioRef.current.preload = "metadata";
        }
        const audio = r2BibleAudioRef.current;
        const startPlaybackAtExactTimestamp = () => {
          try { audio.currentTime = verseSpan.start; } catch {}
          audio.playbackRate = speed;
          audio.volume = Math.max(0, Math.min(1, volume / 100));
          setActiveVerseNumber(verseNum);
          currentUtteranceStartVerseRef.current = verseNum;
          setActiveVerseLocalCharIndex(0);
          setIsPlaying(true);
          setIsPaused(false);
          audio.play().catch(() => {});

          if (r2SyncTimerRef.current !== null) window.clearInterval(r2SyncTimerRef.current);
          r2SyncTimerRef.current = window.setInterval(() => {
            if (!audio || audio.paused || audio.ended) return;
            // Stop cleanly at end of active chapter so audio stays scoped to what is on screen
            if (chapterMap.end && audio.currentTime > chapterMap.end + 0.35) {
              stopR2BibleAudio();
              setIsPlaying(false);
              setIsPaused(false);
              setActiveVerseLocalCharIndex(null);
              return;
            }
            const hit = findActiveVerseAtTime(chapterMap, audio.currentTime);
            if (hit) {
              const matchedVerse = (versesRef.current.length > 0 ? versesRef.current : verses).find((v) => v.verseNumber === hit.verseNumber);
              const vText = (matchedVerse?.text.KJV || matchedVerse?.text.NKJV || "").trim();
              let charPos = 0;
              if (vText.length > 0) {
                if (typeof hit.wordIndex === "number") {
                  // Map exact Whisper word index to its exact character offset in the KJV verse text
                  const wordMatches = [...vText.matchAll(/[A-Za-z0-9'’]+/g)];
                  if (wordMatches.length > 0) {
                    const clampedIdx = Math.max(0, Math.min(hit.wordIndex, wordMatches.length - 1));
                    charPos = wordMatches[clampedIdx].index ?? 0;
                  }
                } else {
                  charPos = Math.min(Math.floor(hit.progress * vText.length), vText.length - 1);
                }
              }
              setActiveVerseNumber(hit.verseNumber);
              setActiveVerseLocalCharIndex(charPos);
            }
          }, 50);
        };
        audio.onended = () => {
          stopR2BibleAudio();
          setIsPlaying(false);
          setIsPaused(false);
          setActiveVerseLocalCharIndex(null);
        };
        if (audio.src !== r2Info.url) {
          audio.src = r2Info.url;
          audio.onloadedmetadata = () => {
            audio.onloadedmetadata = null;
            startPlaybackAtExactTimestamp();
          };
          audio.load();
        } else if (audio.readyState >= 1) {
          startPlaybackAtExactTimestamp();
        } else {
          audio.onloadedmetadata = () => {
            audio.onloadedmetadata = null;
            startPlaybackAtExactTimestamp();
          };
        }
        return;
      }
    }
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPaused(false);

    const filteredVerses = verses.filter((v) => v.verseNumber >= verseNum);
    const queueItems = filteredVerses
      .map((v) => {
        const body = (v.text[selectedVersion] || v.text.NKJV || v.text.KJV || v.text.ESV || v.text.NASB || "").trim();
        const prefix = `Verse ${v.verseNumber}. `;
        return {
          id: v.verseNumber,
          text: body ? `${prefix}${body}` : "",
          prefixLength: prefix.length,
        };
      })
      .filter((item) => item.text.length > 0);

    if (queueItems.length === 0) return;

    setActiveVerseNumber(verseNum);
    currentUtteranceStartVerseRef.current = verseNum;
    setIsPlaying(true);
    setActiveCharIndex(null);
    setActiveVerseLocalCharIndex(0);

    playGeminiSpeechQueue(queueItems, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
      rate: speed,
      lookahead: 2,
      onStart: () => {
        setIsPlaying(true);
        setIsPaused(false);
      },
      onItemStart: (verseId) => {
        setActiveVerseNumber(Number(verseId));
        setActiveVerseLocalCharIndex(0);
      },
      onItemProgress: (_verseId, localCharIdx) => {
        setActiveVerseLocalCharIndex(localCharIdx);
      },
      onEnd: () => {
        setIsPlaying(false);
        setIsPaused(false);
        setActiveCharIndex(null);
        setActiveVerseLocalCharIndex(null);
      },
      onError: () => {
        setIsPlaying(false);
        setIsPaused(false);
        setActiveCharIndex(null);
        setActiveVerseLocalCharIndex(null);
      },
    });
  };

  // Handle Custom Text click to read / pause / resume
  const handleCustomTextClick = () => {
    if (typeof window === "undefined" || !customText.trim()) return;

    if (isPlaying && !isPaused) {
      pauseActiveGeminiSpeech();
      if (window.speechSynthesis && window.speechSynthesis.speaking) {
        try { window.speechSynthesis.pause(); } catch {}
      }
      setIsPaused(true);
      return;
    }

    if (isPlaying && isPaused) {
      resumeActiveGeminiSpeech();
      if (window.speechSynthesis && window.speechSynthesis.paused) {
        try { window.speechSynthesis.resume(); } catch {}
      }
      setIsPaused(false);
      return;
    }

    startReadingCustomText();
  };

  const startReadingCustomText = () => {
    if (typeof window === "undefined" || !customText.trim()) return;

    stopActiveGeminiSpeech();
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPaused(false);
    setIsPlaying(true);
    setActiveCharIndex(null);

    playGeminiSpeech(customText.trim(), {
      voice: "Andrew",
      verbatimReadAloud: true,
      rate: speed,
      onStart: () => {
        setIsPlaying(true);
        setIsPaused(false);
      },
      onEnd: () => {
        setIsPlaying(false);
        setIsPaused(false);
        setActiveCharIndex(null);
      },
      onError: () => {
        setIsPlaying(false);
        setIsPaused(false);
        setActiveCharIndex(null);
      },
    });
  };

  const handleChapterChange = (chapterKey: string) => {
    stopActiveGeminiSpeech();
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setSelectedChapter(chapterKey);
    if (onReferenceChange) {
      onReferenceChange(chapterKey);
    }
  };

  const handleSearchVerse = () => {
    const query = verseInput.trim();
    if (!query) return;

    stopActiveGeminiSpeech();
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setIsPaused(false);
    setActiveCharIndex(null);

    // Clear custom text so the reader shows the loaded chapter verses
    setCustomText("");

    handleChapterChange(query);
  };

  // Handle Biblical Name Playback (Pronunciation Guide) — Locked to Andrew US Natural Voice
  const handlePlayName = async (nameObj: BiblicalName) => {
    if (loadingName) return;

    if (activeAudioRef.current) {
      try { activeAudioRef.current.stop(); } catch (e) {}
      activeAudioRef.current = null;
    }
    stopActiveGeminiSpeech();
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }

    setLoadingName(null);
    setPlayingName(nameObj.name);
    playFallbackNameSpeech(nameObj.name);
  };

  const playFallbackNameSpeech = (nameText: string) => {
    if (typeof window === "undefined") return;
    playInstantNamePronunciation(nameText, {
      voice: "Andrew",
      rate: 0.9,
      onStart: () => setPlayingName(nameText),
      onEnd: () => setPlayingName(null),
      onError: () => setPlayingName(null),
    });
  };

  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
    }
    return () => {
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      if (activeAudioRef.current) {
        try { activeAudioRef.current.stop(); } catch (e) {}
      }
    };
  }, []);

  // Word-by-word highlighting helper accurately synchronized with speech boundary timing
  const renderTextWithWordHighlight = (text: string, localIdx: number | null) => {
    if (localIdx === null || !isPlaying || localIdx < 0) return text;

    const parts = text.split(/(\s+)/);
    let accumulated = 0;

    return parts.map((part, index) => {
      const start = accumulated;
      accumulated += part.length;
      const end = accumulated;

      const isSpace = /^\s+$/.test(part);
      if (isSpace) {
        return <span key={index}>{part}</span>;
      }

      const isCurrent = localIdx >= start && localIdx < end;

      return (
        <span
          key={index}
          className={`transition-colors duration-75 rounded-sm ${
            isCurrent
              ? "bg-amber-300/90 text-gray-950 dark:bg-amber-400/90 dark:text-gray-950 px-[2px] -mx-[2px] py-[1px] -my-[1px] box-decoration-clone"
              : ""
          }`}
        >
          {part}
        </span>
      );
    });
  };

  return (
    <div className="p-4 space-y-4 h-full overflow-y-auto text-left select-none pb-32 md:pb-6" style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y", scrollBehavior: "auto" }}>
      
      {/* 1. Header with Save Chapter Button (Voice permanently locked to Andrew US Natural) */}
      <div className="flex flex-row items-center justify-between gap-2 border-b pb-3">
        <div className="flex items-center gap-2 cursor-pointer shrink-0">
          <Volume2 className="w-4 h-4 text-purple-400 animate-pulse" />
          <h3 className="font-serif text-sm font-semibold tracking-wide uppercase">Visual &amp; Bible Reader</h3>
        </div>

        {/* Save Chapter Button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSaveCurrentChapter}
            className={`text-xs font-mono font-bold rounded-lg border px-3 py-1 cursor-pointer transition-all flex items-center gap-1.5 shadow-xs ${
              isJustSaved
                ? "bg-emerald-600 text-white border-emerald-500 ring-1 ring-emerald-400"
                : theme === "dark"
                ? "bg-[#1C2028] hover:bg-[#252C3A] text-amber-300 border-gray-700 hover:border-[#C9973A]"
                : "bg-white hover:bg-[#FAF7F0] text-amber-800 border-[#E8E4DA] hover:border-[#C9973A]"
            }`}
            title="Save current chapter to quick-access list (up to 12)"
          >
            {isJustSaved ? (
              <Check className="w-3.5 h-3.5 text-white" />
            ) : (
              <BookmarkPlus className="w-3.5 h-3.5 text-[#C9973A]" />
            )}
            <span>{isJustSaved ? "Saved!" : "Save Chapter"}</span>
          </button>
        </div>
      </div>

      {/* 2. Scripture Search / Chapter Input Box with Search Button */}
      <div className={`p-3 rounded-xl border space-y-2 ${
        theme === "dark" ? "bg-[#161B22]/80 border-gray-700/60" : "bg-[#FDFBF7] border-[#E8E4DA]"
      }`}>
        <label className="text-[10px] font-mono uppercase font-bold text-gray-400 tracking-wider flex items-center gap-1.5">
          <Book className="w-3.5 h-3.5 text-[#C9973A]" />
          Chapter / Verse Reference Search
        </label>
        
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <input
              type="text"
              value={verseInput}
              onChange={(e) => setVerseInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearchVerse()}
              placeholder="e.g. Hebrews 9, Revelation 14, John 3..."
              className={`w-full rounded-lg px-3 py-2 text-xs sm:text-sm outline-none transition-all ${
                theme === "dark"
                  ? "bg-[#1C2028] text-white border border-[#2C3545] focus:border-[#C9973A] focus:ring-1 focus:ring-[#C9973A]"
                  : "bg-white text-gray-800 border border-[#E8E4DA] focus:border-[#C9973A] focus:ring-1 focus:ring-[#C9973A]"
              }`}
            />
          </div>
          <button
            onClick={handleSearchVerse}
            className="bg-[#C9973A] hover:bg-[#B2822B] text-white font-bold text-xs sm:text-sm px-4 py-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 shrink-0 shadow-xs h-[38px]"
          >
            <Search className="w-4 h-4" />
            <span>Search</span>
          </button>
        </div>

        {/* Quick Chapter Chips (Holds up to 12 chapters) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 no-scrollbar">
          {savedChapters.map((ch) => (
            <button
              key={ch}
              onClick={() => {
                setVerseInput(ch);
                handleChapterChange(ch);
                setCustomText("");
              }}
              className={`text-[10px] font-mono px-2.5 py-1 rounded-md shrink-0 transition-colors cursor-pointer border ${
                selectedChapter.toLowerCase() === ch.toLowerCase() && !isCustom
                  ? "bg-[#C9973A] text-white border-[#C9973A] font-bold shadow-xs"
                  : theme === "dark"
                  ? "bg-[#1C2028] text-gray-400 border-gray-700 hover:text-amber-300 hover:border-amber-500/50"
                  : "bg-white text-gray-600 border-[#E8E4DA] hover:text-amber-800 hover:border-amber-400"
              }`}
            >
              {ch}
            </button>
          ))}
        </div>
      </div>

      {/* 3. Bible Reader Controls Collapsible Accordion */}
      <div className={`rounded-xl border overflow-hidden transition-all duration-200 ${
        theme === "dark" ? "bg-[#161B22]/80 border-gray-700/60" : "bg-[#FDFBF7] border-[#E8E4DA]"
      }`}>
        <button
          type="button"
          onClick={() => setIsControlsOpen(!isControlsOpen)}
          className={`w-full p-3 sm:p-3.5 flex items-center justify-between text-left cursor-pointer transition-colors select-none ${
            theme === "dark" 
              ? "bg-[#1C2333] hover:bg-[#232B3E] text-white" 
              : "bg-[#F4EFE6] hover:bg-[#EFE8DA] text-gray-900"
          }`}
          aria-expanded={isControlsOpen}
        >
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#C9973A]" />
            <span className="text-xs sm:text-sm font-semibold tracking-wide font-mono uppercase text-[#C9973A]">
              Bible Reader Controls
            </span>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#C9973A] transition-transform duration-200 ${
              isControlsOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {/* Collapsible Content */}
        {isControlsOpen && (
          <div className={`p-4 space-y-4 border-t transition-all ${
            theme === "dark" ? "bg-[#161B22] border-gray-700/50" : "bg-[#FAF7F0] border-[#E8E4DA]"
          }`}>
            {/* 1. Narration Speed Slider */}
            <div>
              <div className="flex justify-between font-mono text-[9px] uppercase tracking-wider text-gray-400 mb-1.5">
                <span className="font-extrabold flex items-center gap-1">
                  Narration Speed
                </span>
                <span className="text-[#C9973A] font-extrabold">{speed.toFixed(1)}X</span>
              </div>
              <input 
                type="range" 
                min="0.5" 
                max="2.0" 
                step="0.1" 
                value={speed}
                onChange={(e) => setSpeed(parseFloat(e.target.value))}
                className="w-full accent-[#C9973A] h-1.5 bg-gray-700/30 rounded-lg appearance-none cursor-pointer" 
              />
            </div>

            {/* 2. Oral Volume Slider */}
            <div>
              <div className="flex justify-between font-mono text-[9px] uppercase tracking-wider text-gray-400 mb-1.5">
                <span className="font-extrabold flex items-center gap-1">
                  Oral Volume
                </span>
                <span className="text-[#C9973A] font-extrabold">{volume}%</span>
              </div>
              <input 
                type="range" 
                min="0" 
                max="100" 
                value={volume}
                onChange={(e) => setVolume(parseInt(e.target.value))}
                className="w-full accent-[#C9973A] h-1.5 bg-gray-700/30 rounded-lg appearance-none cursor-pointer" 
              />
            </div>

            {/* 3. Visual Text Font Scale Slider */}
            <div>
              <div className="flex justify-between font-mono text-[9px] uppercase tracking-wider text-gray-400 mb-1.5">
                <span className="font-extrabold flex items-center gap-1">
                  Visual Text Font Scale
                </span>
                <span className="text-[#C9973A] font-extrabold">{layoutScale}PX</span>
              </div>
              <input 
                type="range" 
                min="11" 
                max="26" 
                value={layoutScale}
                onChange={(e) => setLayoutScale(parseInt(e.target.value))}
                className="w-full accent-[#C9973A] h-1.5 bg-gray-700/30 rounded-lg appearance-none cursor-pointer" 
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Full Chapter Display & Verse Highlighting */}
      {!isCustom && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <h4 className="text-[10px] font-mono uppercase tracking-wider font-extrabold text-[#C9973A]">
                Full Chapter: {selectedChapter}
              </h4>
            </div>

            {/* Translation picker pills */}
            <div className="flex items-center gap-1">
              {(["KJV"] as const).map((v) => (
                <button
                  key={v}
                  onClick={() => setSelectedVersion(v)}
                  className={`text-[9px] font-mono px-2 py-0.5 rounded-md font-bold transition-all cursor-pointer ${
                    selectedVersion === v
                      ? "bg-[#C9973A] text-white shadow-xs"
                      : theme === "dark" ? "bg-gray-800 text-gray-400 hover:text-gray-200" : "bg-gray-100 text-gray-600 hover:text-gray-900"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          {/* Verses Container — flows naturally with the outer Bible Reader scroll so the Biblical Name Pronunciation Guide docks at the top after the last verse */}
          <div className="space-y-2.5 pr-1">
            {verses.map((v) => {
              const verseContent = v.text[selectedVersion] || v.text.NKJV;
              const isCurrentVerse = isPlaying && activeVerseNumber === v.verseNumber;
              const isCurrentPaused = isCurrentVerse && isPaused;

              return (
                <div
                  key={v.verseNumber}
                  ref={(el) => { verseRefs.current[v.verseNumber] = el; }}
                  onClick={() => handleVerseClick(v.verseNumber)}
                  title={
                    isCurrentVerse
                      ? isPaused
                        ? `Click verse ${v.verseNumber} again to resume reading`
                        : `Click verse ${v.verseNumber} again to pause reading`
                      : `Click verse ${v.verseNumber} to start reading`
                  }
                  className={`p-3.5 rounded-xl border text-left cursor-pointer transition-all duration-200 select-text relative group ${
                    isCurrentVerse && !isPaused
                      ? theme === "dark"
                        ? "bg-[#282218] border-[#C9973A] text-amber-100 shadow-md ring-1 ring-[#C9973A]/50"
                        : "bg-[#FFFDF5] border-[#C9973A] text-amber-950 shadow-md ring-1 ring-[#C9973A]/50"
                      : isCurrentPaused
                      ? theme === "dark"
                        ? "bg-[#261E16] border-amber-500/80 text-amber-200 shadow-sm ring-1 ring-amber-500/40"
                        : "bg-[#FFFBF0] border-amber-500 text-amber-900 shadow-sm ring-1 ring-amber-500/40"
                      : theme === "dark"
                      ? "bg-[#1C2028] border-gray-800 text-gray-300 hover:border-amber-500/50 hover:bg-[#202530]"
                      : "bg-[#FDFBF7] border-[#E8E4DA] text-gray-800 hover:border-amber-400 hover:bg-[#FAF7F0]"
                  }`}
                  style={{ fontSize: `${layoutScale}px` }}
                >
                  <div className="flex items-center justify-between mb-1.5 select-none">
                    <span className={`text-[10px] font-mono font-extrabold px-1.5 py-0.5 rounded transition-colors ${
                      isCurrentVerse
                        ? "bg-[#C9973A] text-white"
                        : theme === "dark" ? "bg-gray-800 text-amber-400 group-hover:bg-amber-900/40" : "bg-amber-100 text-amber-800 group-hover:bg-amber-200"
                    }`}>
                      v.{v.verseNumber}
                    </span>

                    {isCurrentVerse && !isPaused && (
                      <span className="flex items-center gap-1 text-[10px] font-mono text-[#C9973A] font-extrabold animate-pulse">
                        <Volume2 className="w-3 h-3" /> Reading Verse {v.verseNumber} <span className="text-[9px] opacity-75">(Click to pause)</span>
                      </span>
                    )}

                    {isCurrentPaused && (
                      <span className="flex items-center gap-1 text-[10px] font-mono text-amber-500 font-extrabold">
                        <Pause className="w-3 h-3" /> Paused at Verse {v.verseNumber} <span className="text-[9px] opacity-75">(Click to resume)</span>
                      </span>
                    )}

                    {!isCurrentVerse && (
                      <span className="text-[9px] font-mono text-gray-400 opacity-0 group-hover:opacity-100 transition-opacity">
                        Click to read
                      </span>
                    )}
                  </div>

                  <p className="leading-relaxed font-serif">
                    {isCurrentVerse && !isPaused
                      ? renderTextWithWordHighlight(verseContent, activeVerseLocalCharIndex)
                      : verseContent}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* If Custom Text active, render Custom Text Card */}
      {isCustom && (
        <div 
          onClick={handleCustomTextClick}
          title={isPlaying ? (isPaused ? "Click custom text to resume" : "Click custom text to pause") : "Click custom text to start reading"}
          className={`p-4 rounded-xl border leading-relaxed select-text cursor-pointer transition-all duration-300 ease-in-out shadow-xs ${
            isPlaying && !isPaused
              ? theme === "dark" ? "bg-[#282218] border-[#C9973A] text-amber-100" : "bg-[#FFFDF5] border-[#C9973A] text-amber-950"
              : isPlaying && isPaused
              ? theme === "dark" ? "bg-[#261E16] border-amber-500/80 text-amber-200" : "bg-[#FFFBF0] border-amber-500 text-amber-900"
              : theme === "dark" 
              ? "bg-[#1C2028] border-gray-700/50 text-gray-200 hover:border-amber-500/50" 
              : "bg-[#FDFBF7] border-[#E8E4DA] text-gray-800 hover:border-amber-400"
          }`}
          style={{ 
            fontSize: `${layoutScale}px`,
            fontFamily: "Inter, sans-serif"
          }}
        >
          <div className="flex items-center justify-between mb-2 select-none">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <h4 className="text-[9px] font-mono uppercase tracking-wider font-extrabold text-[#C9973A]">
                Custom Text Reader Stream
              </h4>
            </div>
            {isPlaying && !isPaused && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-[#C9973A] font-extrabold animate-pulse">
                <Volume2 className="w-3 h-3" /> Reading custom text (Click to pause)
              </span>
            )}
            {isPlaying && isPaused && (
              <span className="flex items-center gap-1 text-[10px] font-mono text-amber-500 font-extrabold">
                <Pause className="w-3 h-3" /> Paused (Click to resume)
              </span>
            )}
          </div>
          <p className="leading-relaxed font-sans min-h-[60px]">
            {isPlaying && !isPaused ? renderTextWithWordHighlight(customText, activeVerseLocalCharIndex) : customText}
          </p>
        </div>
      )}



      {/* 6. Biblical Name Pronunciation Guide — Scrolls up after the last verse to dock as a sticky top header with 16pt definitions */}
      <div ref={pronunciationGuideHeaderRef} className="border-t pt-2 mt-4">
        <div
          className={`sticky -top-4 z-20 pt-3 pb-3 space-y-2.5 border-b transition-colors ${
            theme === "dark"
              ? "bg-[#161B22] border-gray-800 shadow-md"
              : "bg-[#FCFAF7] border-[#E8E4DA] shadow-xs"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Volume2 className="w-5 h-5 text-[#C9973A] animate-pulse shrink-0" />
              <h4 className={`font-serif font-bold tracking-wide uppercase ${theme === "dark" ? "text-white" : "text-black"}`} style={{ fontSize: "16.5px" }}>
                Biblical Name Pronunciation Guide
              </h4>
            </div>
            <span className="text-xs font-mono text-[#C9973A] font-bold shrink-0">
              {BIBLICAL_NAMES_DICTIONARY.length.toLocaleString()} Names
            </span>
          </div>
          
          <p className={`leading-snug ${theme === "dark" ? "text-gray-300" : "text-gray-700"}`} style={{ fontSize: "14px" }}>
            Double-click any name in the Bible text or search below to hear its pronunciation and view its Hebrew/Greek root and biblical definition.
          </p>

          <div className="relative w-full">
            <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
            <input 
              type="text"
              placeholder="Search any biblical name or meaning (e.g. Ephraim, Isaiah, Abraham)..."
              value={nameSearch}
              onChange={(e) => setNameSearch(e.target.value)}
              style={{ fontSize: "15px" }}
              className={`w-full pl-10 pr-9 py-2 rounded-lg border focus:ring-1 focus:ring-[#C9973A] focus:outline-hidden ${
                theme === "dark" 
                  ? "bg-[#1C212B] border-gray-700 text-gray-100 placeholder-gray-500" 
                  : "bg-white border-[#E8E4DA] text-gray-900 placeholder-gray-400"
              }`}
            />
            {nameSearch && (
              <button
                type="button"
                onClick={() => setNameSearch("")}
                className="absolute right-2.5 top-2.5 p-1 text-gray-400 hover:text-gray-200 cursor-pointer"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3 pt-3 pr-1">
          {(() => {
            const q = nameSearch.trim().toLowerCase();
            const filtered = q
              ? BIBLICAL_NAMES_DICTIONARY.filter(
                  (item) =>
                    item.name.toLowerCase().includes(q) ||
                    item.meaning.toLowerCase().includes(q) ||
                    item.description.toLowerCase().includes(q)
                ).sort((a, b) => {
                  const aExact = a.name.toLowerCase() === q ? 0 : a.name.toLowerCase().startsWith(q) ? 1 : 2;
                  const bExact = b.name.toLowerCase() === q ? 0 : b.name.toLowerCase().startsWith(q) ? 1 : 2;
                  return aExact - bExact;
                })
              : BIBLICAL_NAMES_DICTIONARY;
            const visibleItems = q ? filtered.slice(0, 120) : filtered.slice(0, 80);

            return visibleItems.map((item) => {
              const isItemPlaying = playingName === item.name;
              const isItemLoading = loadingName === item.name;

              return (
                <div 
                  key={item.name}
                  className={`p-4 rounded-xl border transition-all duration-200 text-left ${
                    theme === "dark"
                      ? "bg-[#1A212D] border-gray-800/80 hover:border-[#C9973A]/60 text-gray-100"
                      : "bg-[#FCFBF9] border-[#EAE6DD] hover:border-[#C9973A] text-gray-900"
                  }`}
                  style={{ fontSize: "16.5px", lineHeight: 1.45 }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className={`font-serif font-bold ${theme === "dark" ? "text-white" : "text-black"}`} style={{ fontSize: "17.5px" }}>
                        {item.name}
                      </span>
                      <span className="font-mono text-[#C9973A] font-extrabold" style={{ fontSize: "14px" }}>
                        [ {item.phonetic} ]
                      </span>
                    </div>
                    <button
                      onMouseEnter={() => prefetchNamePronunciation(item.name, "Andrew")}
                      onPointerDown={() => prefetchNamePronunciation(item.name, "Andrew")}
                      onClick={() => handlePlayName(item)}
                      disabled={loadingName !== null}
                      className="p-2.5 rounded-full bg-[#C9973A]/15 hover:bg-[#C9973A] text-[#C9973A] hover:text-white transition-all cursor-pointer disabled:opacity-50 shrink-0"
                      title={`Pronounce ${item.name}`}
                    >
                      {isItemLoading ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isItemPlaying ? (
                        <Volume2 className="w-4 h-4 animate-bounce" />
                      ) : (
                        <Play className="w-4 h-4 ml-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="mt-2 space-y-1.5 leading-relaxed" style={{ fontSize: "16.5px" }}>
                    <div>
                      <span className="font-bold text-[#C9973A] font-mono uppercase tracking-wider" style={{ fontSize: "13px" }}>
                        Meaning:{" "}
                      </span>
                      <span className="italic font-medium">&ldquo;{item.meaning}&rdquo;</span>
                    </div>
                    <p className={`mt-1 ${theme === "dark" ? "text-gray-300" : "text-gray-800"}`} style={{ fontSize: "16.5px", lineHeight: 1.45 }}>
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>
      </div>
    );
  };


// ==========================================
// TOOL 7: INTERACTIVE COGNITIVE LESSON REVIEW
// ==========================================
interface ReviewQuestion {
  id: string;
  prompt: string;
  context: string;
  rubricKeywords: string[];
  rubricLabels: string[];
  elderFeedbackMatch: string;
  elderFeedbackMiss: string;
}

const getReviewQuestions = (reference: string, activeVerseIndex: number | null, topic?: string): ReviewQuestion[] => {
  const refLower = reference.toLowerCase();
  
  if (refLower.includes("revelation 14") || refLower.includes("three angels")) {
    if (activeVerseIndex === 6) {
      return [
        {
          id: "rev14-6",
          prompt: "What is the cosmic significance of the 'everlasting gospel' flying in mid-heaven preceding judgment?",
          context: "Revelation 14:6",
          rubricKeywords: ["gospel", "grace", "salvation", "everlasting", "mid-heaven", "preach"],
          rubricLabels: ["Everlasting Grace", "Universal Proclamation", "Redemptive Order"],
          elderFeedbackMatch: "You have accurately identified how salvation and grace must precede the declaration of judgment. The everlasting gospel (euangelion) proves that God acts first in love.",
          elderFeedbackMiss: "Consider how 'mid-heaven' signifies universal public visibility and how 'everlasting' implies that God’s covenant has never changed."
        }
      ];
    }
    if (activeVerseIndex === 7) {
      return [
        {
          id: "rev14-7",
          prompt: "How does the command to 'Fear God, and give glory to him' link directly with the Sabbath and Creator worship?",
          context: "Revelation 14:7",
          rubricKeywords: ["worship", "creator", "creation", "sabbath", "memorial", "judgment", "glory"],
          rubricLabels: ["Creator Worship", "Pre-Advent Judgment", "Sabbath Memorial"],
          elderFeedbackMatch: "Outstanding exegesis! You connected 'worship Him who made heaven and earth' with the literal Decalogue Sabbath commandment (Exodus 20:11) as a shield against counterfeit claims.",
          elderFeedbackMiss: "Review the parallel with Exodus 20:11; the call to worship the Creator is a direct citation of the Fourth Commandment."
        }
      ];
    }
    if (activeVerseIndex === 8) {
      return [
        {
          id: "rev14-8",
          prompt: "What theological confusion and syncretism does 'Babylon the Great' and her 'wine of wrath' represent?",
          context: "Revelation 14:8",
          rubricKeywords: ["babylon", "confusion", "mixture", "wine", "fall", "compromise"],
          rubricLabels: ["Theological Confusion", "Babylonian Compromise", "Secular Syncretism"],
          elderFeedbackMatch: "Amen! You parsed how Babylon's wine represents confusing human traditions mixed with divine scripture, creating spiritual intoxication.",
          elderFeedbackMiss: "Remember that Babylon signifies confusion (Babel). Her wine is the mixture of secularism, human dogmas, and state-enforced dictates instead of Sola Scriptura."
        }
      ];
    }
    if (activeVerseIndex === 9 || activeVerseIndex === 10 || activeVerseIndex === 11) {
      return [
        {
          id: `rev14-${activeVerseIndex}`,
          prompt: `Explain the solemn warning concerning worshiping the beast and receiving its mark in the forehead or hand.`,
          context: `Revelation 14:${activeVerseIndex}`,
          rubricKeywords: ["mark", "beast", "seal", "allegiance", "loyalty", "forehead", "hand"],
          rubricLabels: ["Mark vs. Seal", "Mental Allegiance", "Active Sanction"],
          elderFeedbackMatch: "A thorough comparison! The forehead represents intellectual conviction, the hand represents physical conformity, whereas the Seal of God demands full character assimilation.",
          elderFeedbackMiss: "Look into the contrast in Deuteronomy 6 and Revelation 7: the forehead/hand indicate mental and physical consent, respectively, while God seals only the forehead."
        }
      ];
    }
    if (activeVerseIndex === 12) {
      return [
        {
          id: "rev14-12",
          prompt: "How do ‘the commandments of God and the faith of Jesus’ operate as active, living faith testimonies under severe trial?",
          context: "Revelation 14:12",
          rubricKeywords: ["commandments", "faith", "jesus", "law", "grace", "patience", "perseverance"],
          rubricLabels: ["Decalogue Loyalty", "Justification In Verity", "Saints' Perseverance"],
          elderFeedbackMatch: "Praise God! You rightly divided how keeping the Commandments is not legalism if performed through the inner 'faith OF Jesus' Himself.",
          elderFeedbackMiss: "Examine Ellen White's quote that this is 'justification by faith in verity'. One cannot keep the law without having the supernatural faith of Jesus."
        }
      ];
    }

    // Default passage level when no specific verse selected
    return [
      {
        id: "rev14-gen-1",
        prompt: "Identify how the concept of Creator/Creation models is explicitly embedded in this Sabbath Memorial.",
        context: "Revelation 14:6-12",
        rubricKeywords: ["creator", "creation", "sabbath", "worship", "memorial", "genesis"],
        rubricLabels: ["Edenic Creation Model", "Sabbath Memorial Shield", "Universal Worship Safeguard"],
        elderFeedbackMatch: "You successfully recognized how the first angel's call to worship the Maker of heaven and earth is a fortress securing the true Sabbath against evolutionary counterfeits.",
        elderFeedbackMiss: "Remind yourself to tie the first angel's command back to the Edenic creation model of Genesis 1-2."
      },
      {
        id: "rev14-gen-2",
        prompt: "Detail how the living 'faith of Jesus' contrasts with popular works-based, legalistic character structures.",
        context: "Revelation 14:6-12",
        rubricKeywords: ["faith of jesus", "legalism", "works", "character", "righteousness", "imputed"],
        rubricLabels: ["Faith of Jesus vs. Legalism", "Works Counterfeits", "Imputed/Imparted Character"],
        elderFeedbackMatch: "Spot-on explanation. You contrast legalistic self-reliance with the imputed and imparted righteousness of Christ, which acts as the real victory engine.",
        elderFeedbackMiss: "Look closer at how legalism tries to satisfy divine demands in human flesh, failing to possess the real faith that Jesus exercised in Gethsemane."
      }
    ];
  }

  if (refLower.includes("hebrew") || refLower.includes("sanctuary")) {
    if (activeVerseIndex === 1 || activeVerseIndex === 2) {
      return [
        {
          id: "heb8-1-2",
          prompt: "What is the critical significance of Christ acting as our High Priest in the heavenly Sanctuary?",
          context: `Hebrews 8:${activeVerseIndex}`,
          rubricKeywords: ["priest", "sanctuary", "heavenly", "intercession", "mediator"],
          rubricLabels: ["Heavenly High Priest", "Holy Sanctuary Ministry", "Active Intercession"],
          elderFeedbackMatch: "You have clearly mapped Christ's active intercession in the true Tabernacle pitched by the Lord. This shifts our gaze from earthly temples to the throne of God.",
          elderFeedbackMiss: "Ponder how a celestial Priest guarantees personal access to absolute grace without human sacraments or earthly temples."
        }
      ];
    }
    if (activeVerseIndex === 5) {
      return [
        {
          id: "heb8-5",
          prompt: "Explain why Moses was commanded to build the earthly cover according to the heavenly 'pattern' (typos).",
          context: "Hebrews 8:5",
          rubricKeywords: ["pattern", "copy", "shadow", "moses", "mount", "type"],
          rubricLabels: ["Divine Pattern (Typos)", "Copy and Shadow", "Sanctuary Typology"],
          elderFeedbackMatch: "Brilliant typological parsing! The earthly sanctuary was a shadow, but the heavenly is the prototype. Obeying the exact pattern reveals eternal salvation truths.",
          elderFeedbackMiss: "Remember that 'pattern' (Hebrew: tabnit, Greek: typos) means the actual model. If the copy is altered, our understanding of the atonement is distorted."
        }
      ];
    }
    return [
      {
        id: "heb8-gen-1",
        prompt: "Detail how Christ's sanctuary ministry integrates the cleansing of our daily record and character.",
        context: "Hebrews 8",
        rubricKeywords: ["cleansing", "record", "character", "sanctuary", "blood", "advocate"],
        rubricLabels: ["Record Purging", "Character Restoration", "Advocate Mediation"],
        elderFeedbackMatch: "Excellent. You showed that sanctuary cleansing is not just filing paperwork in heaven, but is the active purification of the human soul temple.",
        elderFeedbackMiss: "Examine how the earthly Day of Atonement demanded absolute heart-searching, parallel to our cleansing under Christ's high-priestly advocacy."
      }
    ];
  }

  if (refLower.includes("daniel 8") || refLower.includes("2300")) {
    return [
      {
        id: "dan8-14",
        prompt: "Delineate the connection between the 2,300 evenings and mornings, 1844, and the vindication of God’s character in judgment.",
        context: "Daniel 8:14",
        rubricKeywords: ["2300", "1844", "cleansing", "sanctuary", "vindication", "judgment", "day of atonement"],
        rubricLabels: ["Prophetic 2300 Days", "SDA 1844 Sanctuary Cleansing", "Sovereign Character Vindication"],
        elderFeedbackMatch: "Praise God for this detailed prophetic outline! You calculated the 457 BC starting point of Daniel 9 leading to 1844, and recognized this as the cosmic Day of Atonement.",
        elderFeedbackMiss: "Detail how the 2,300 days are connected to the 70 weeks of Daniel 9, demonstrating a perfect alignment of prophetic time starting in 457 BC."
      }
    ];
  }

  if (refLower.includes("roman") || refLower.includes("sacrifice") || refLower.includes("renewing")) {
    if (activeVerseIndex === 1) {
      return [
        {
          id: "rom12-1",
          prompt: "Explain what presenting your body as a 'living sacrifice' (thusia) means for holistic health and SDA discipleship.",
          context: "Romans 12:1",
          rubricKeywords: ["sacrifice", "body", "health", "holy", "holistic", "reasonable", "worship"],
          rubricLabels: ["Living Sacrifice (Thusia)", "Holistic Health Message", "Reasonable Worship Service"],
          elderFeedbackMatch: "Magnificent! You linked the health message with spiritual receptivity. Presenting a pure body temple enables the mind to discern the quiet voice of the Spirit.",
          elderFeedbackMiss: "Consider how our physical habits (rest, nutrition, purity) form the neurological foundation of spiritual exegesis and reasonable worship."
        }
      ];
    }
    if (activeVerseIndex === 2) {
      return [
        {
          id: "rom12-2",
          prompt: "Contrast being 'conformed to this world' with being 'transformed by the renewing of your mind' (metamorphoo).",
          context: "Romans 12:2",
          rubricKeywords: ["conform", "transform", "mind", "renew", "world", "will"],
          rubricLabels: ["Worldly Conformity", "Metamorphosis (Transformation)", "Intellectual Mind Renewal"],
          elderFeedbackMatch: "Well summarized. The world demands outward pressure of compliance, while Christ acts inside out through the Holy Spirit to transform (metamorphoo) our character.",
          elderFeedbackMiss: "Look up the Greek 'metamorphoo'—it is the same word used for the Transfiguration. The transformation must be radical and divine."
        }
      ];
    }
    return [
      {
        id: "rom12-gen-1",
        prompt: "How does physical and mental health directly influence the spiritual reception of the Holy Spirit?",
        context: "Romans 12",
        rubricKeywords: ["health", "reception", "spirit", "brain", "discern", "temple"],
        rubricLabels: ["Physical Health Channels", "Temple of the Spirit", "Neurological Discernment"],
        elderFeedbackMatch: "Spot-on! Keeping the body healthy keeps the brain clear, so the neural pathways are safe to distinguish truth from subtle temptation.",
        elderFeedbackMiss: "Remember that the brain is the medium through which God communicates. Clouding the temple with toxic practices ruins our spiritual discernment."
      }
    ];
  }

  // General Dynamic Fallback
  return [
    {
      id: "fallback-1",
      prompt: `Evaluate the covenant obedience and spiritual boundaries embedded in studying ${reference || "this scripture"}.`,
      context: reference || "General Scripture",
      rubricKeywords: ["obedience", "covenant", "faith", "truth", "righteousness", "god", "commandments"],
      rubricLabels: ["Covenant Boundaries", "Faith Transformation", "Doctrinal Character Purity"],
      elderFeedbackMatch: `You outlined a beautiful Christ-centered baseline for ${reference || "this scripture"}. Applying Sola Scriptura protects our exegesis from error.`,
      elderFeedbackMiss: "Try focusing on how Sola Scriptura and the Great Controversy framework ground our understanding of covenant safety."
    },
    {
      id: "fallback-2",
      prompt: `Detail how the topic '${topic || "your scripture study"}' relates to the character of God vs. the dragon.`,
      context: reference || "General Scripture",
      rubricKeywords: ["character", "love", "law", "grace", "controversy", "satan", "sabbath"],
      rubricLabels: ["God's Character of Love", "Sinaitic Law of Liberty", "The Cosmic Great Controversy"],
      elderFeedbackMatch: "Exactly! You successfully identified the heart of the Great Controversy: Satan's claims vs. God's vindication of His law which is love.",
      elderFeedbackMiss: "Connect this doctrine to the broader Adventist perspective of the vindication of God’s law of love in front of the universe."
    }
  ];
};

// ==========================================
// TOOL 7: SDA BIBLE COMMENTARY (REDESIGNED FROM REVIEW PANE)
// ==========================================
export const LessonReview: React.FC<ToolProps> = (props) => {
  return <SDABibleCommentary {...props} />;
};


// ==========================================
// TOOL 8: SYLLABUS MODE VIEW
// ==========================================
interface SyllabusItem {
  id: string; // e.g. "day_1"
  dayLabel: string; // "Day 1"
  title: string;
  description: string;
}

const getSyllabusLessonsForTrack = (reference: string, topic: string): SyllabusItem[] => {
  const refLower = reference.toLowerCase();
  
  if (refLower.includes("revelation 14") || refLower.includes("three angels")) {
    return [
      {
        id: "day_1",
        dayLabel: "Day 1",
        title: "Read & Literal Baselines",
        description: "Read the core Revelation 14 text, highlighting structural repetitions and vocabulary variations."
      },
      {
        id: "day_2",
        dayLabel: "Day 2",
        title: "Original Language Greek Root Study",
        description: "Examine Greek terms such as 'phobeo' (fear) and 'proskuneo' (worship) to uncover deep covenant nuances."
      },
      {
        id: "day_3",
        dayLabel: "Day 3",
        title: "Cross-References Alignment",
        description: "Link the first angel's worship invitation back to the Fourth Commandment in Exodus 20:11."
      },
      {
        id: "day_4",
        dayLabel: "Day 4",
        title: "The Beast's Mark vs. God's Seal",
        description: "Deconstruct the forensic warnings of the third angel and map out the character seals of the remnant."
      },
      {
        id: "day_5",
        dayLabel: "Day 5",
        title: "Justification By Faith In Verity",
        description: "Analyse quotes from Ellen White highlighting why the 'faith of Jesus' is the ultimate shield against legalism."
      },
      {
        id: "day_6",
        dayLabel: "Day 6",
        title: "Recall & Lesson Calibration",
        description: "Examine the authentic historical and theological notes in the SDA Commentary pane to test your exegesis."
      },
      {
        id: "day_7",
        dayLabel: "Day 7",
        title: "Discipleship Lesson Construction",
        description: "Compile a simplified lesson guide in your Notebook suited for teaching children or new believers."
      }
    ];
  }

  if (refLower.includes("hebrew") || refLower.includes("sanctuary")) {
    return [
      {
        id: "day_1",
        dayLabel: "Day 1",
        title: "Literal Priest Baseline Context",
        description: "Read Hebrews 8:1-5, visualizing Christ's active office as our celestial High Priest."
      },
      {
        id: "day_2",
        dayLabel: "Day 2",
        title: "Scribal Type-Pattern Analysis",
        description: "Perform root dictionary research on 'typos' (pattern) to distinguish the core model from its copies."
      },
      {
        id: "day_3",
        dayLabel: "Day 3",
        title: "Type & Antitype Alignment",
        description: "Map the similarities between the earthly wilderness sanctuary ministries and Christ's heavenly intercession."
      },
      {
        id: "day_4",
        dayLabel: "Day 4",
        title: "Decalogue Covenant Verification",
        description: "Read about the holy law deposited secure inside the Ark of the Covenant, demonstrating divine unchangeability."
      },
      {
        id: "day_5",
        dayLabel: "Day 5",
        title: "Sanctuary Cleansing Application",
        description: "Investigate Christ's high priestly office as an active cleansing of individual hearts and cosmic records."
      },
      {
        id: "day_6",
        dayLabel: "Day 6",
        title: "Sanctuary Lessons Review",
        description: "Engage with active-recall review tests to reinforce Hebrews sanctuary lessons."
      },
      {
        id: "day_7",
        dayLabel: "Day 7",
        title: "Teach Sanctuary Ministry",
        description: "Create a visual outline mapping the outer court, the holy place, and the most holy place for study groups."
      }
    ];
  }

  if (refLower.includes("daniel 8") || refLower.includes("2300")) {
    return [
      {
        id: "day_1",
        dayLabel: "Day 1",
        title: "Vindicated (Nisdaq) Translation Study",
        description: "Examine the dynamic translation of the Hebrew 'nisdaq' (cleansed, justified, vindicated) in Daniel 8:14."
      },
      {
        id: "day_2",
        dayLabel: "Day 2",
        title: "The 2300 Prophetic Days Scale",
        description: "Calculate the exact mathematical timeline using the day-year principle (Ezekiel 4:6 / Numbers 14:34)."
      },
      {
        id: "day_3",
        dayLabel: "Day 3",
        title: "Daniel 9 Decree Synchronization",
        description: "Correlate the 70 weeks prophecy starting in 457 BC to secure the anchor point of our prophetic calculations."
      },
      {
        id: "day_4",
        dayLabel: "Day 4",
        title: "The Anti-Typical Day of Atonement",
        description: "Delineate how the cleansing of the sanctuary mirrors the solemn cleansing rituals of Leviticus 16."
      },
      {
        id: "day_5",
        dayLabel: "Day 5",
        title: "Prophetic Hope Past 1844",
        description: "Review historical documentation covering the Great Disappointment and the subsequent breakthrough of light."
      },
      {
        id: "day_6",
        dayLabel: "Day 6",
        title: "SDA Commentary Prophetic Review",
        description: "Review the deep prophetic metrics and sanctuary exegesis in the SDA Commentary pane."
      },
      {
        id: "day_7",
        dayLabel: "Day 7",
        title: "Drafting Prophetic Charts",
        description: "Translate the timeline of Daniel 8-9 into a visual chart in your notebook notes to share with seekers."
      }
    ];
  }

  if (refLower.includes("roman") || refLower.includes("sacrifice") || refLower.includes("renewing")) {
    return [
      {
        id: "day_1",
        dayLabel: "Day 1",
        title: "Reasonable Service (Logike Latreia)",
        description: "Ponder the structural definition of presenting your body in worship, contrasting with legalistic rituals."
      },
      {
        id: "day_2",
        dayLabel: "Day 2",
        title: "Holistic Health Word Study",
        description: "Analyze details of 'thusia' (sacrifice) and 'metamorphoo' (transformed) to grasp mind-body integration."
      },
      {
        id: "day_3",
        dayLabel: "Day 3",
        title: "The Brain-Temple Daniel Resolution",
        description: "Map connection points in Daniel 1 to analyze physical resolution and subsequent intellectual sharpness."
      },
      {
        id: "day_4",
        dayLabel: "Day 4",
        title: "The Channels of the Soul",
        description: "Assess how lifestyle compliance blocks or expands high-reception pathways of the Holy Spirit."
      },
      {
        id: "day_5",
        dayLabel: "Day 5",
        title: "Mind Renewal Ellen White Research",
        description: "Examine texts in 'Counsels on Diet and Foods' showing how bodily pureness coordinates with final sealing."
      },
      {
        id: "day_6",
        dayLabel: "Day 6",
        title: "Romans 12 Integration Test",
        description: "Examine your comprehension of Reasonable Worship via the deep exegetical insights in the SDA Commentary pane."
      },
      {
        id: "day_7",
        dayLabel: "Day 7",
        title: "Holistic Devotional Blueprint",
        description: "Ascribe a physical-spiritual health lesson block template to teach others healthy covenant lifestyle habits."
      }
    ];
  }

  // Dynamic custom fallback using reference parameter
  return [
    {
      id: "day_1",
      dayLabel: "Day 1",
      title: "Literal Translation and Read Through",
      description: `Carefully read ${reference} comparing several literal translations to analyze exact textual structures.`
    },
    {
      id: "day_2",
      dayLabel: "Day 2",
      title: "Root Greek / Hebrew Word Investigation",
      description: `Identify 2-3 key terms inside ${reference} to study root definitions and dictionary usages.`
    },
    {
      id: "day_3",
      dayLabel: "Day 3",
      title: "Covenant Scriptural Cross-References",
      description: `Link ${reference} to other Old and New Testament testimonies, tracking systematic biblical coherence.`
    },
    {
      id: "day_4",
      dayLabel: "Day 4",
      title: "Great Controversy Integration",
      description: `Detail how ${topic || "this topic"} highlights the core controversy between Christ's law of liberty and counterfeit structures.`
    },
    {
      id: "day_5",
      dayLabel: "Day 5",
      title: "Christ-Centric Character Application",
      description: `Analyse how the gospel grace of Christ transforms personal lifestyle choices and obedience details.`
    },
    {
      id: "day_6",
      dayLabel: "Day 6",
      title: "Recall Mastery & Active Feedback",
      description: `Load interactive exegesis exercises in the sister Review panel to reinforce what you've learned.`
    },
    {
      id: "day_7",
      dayLabel: "Day 7",
      title: "Outline Practical Discipleship Material",
      description: `Synthesize a study guide outline inside your notebook to successfully teach this truth onward.`
    }
  ];
};

interface DailyScriptureBreakdownItem {
  reference: string;
  contextualExplanation: string;
}

function parseMemoryVerseTextAndRef(rawMemoryVerse: string): { text: string; reference: string } {
  const defaultRef = "Luke 24:27";
  const defaultText =
    "Then beginning with Moses and with all the Prophets, He explained to them the things written about Himself in all the Scriptures.";

  if (!rawMemoryVerse || !rawMemoryVerse.trim()) {
    return { text: defaultText, reference: defaultRef };
  }

  const clean = rawMemoryVerse
    .replace(/^Memory\s+(?:Text|Verse)\s*:\s*/i, "")
    .trim();
  const parenMatch = clean.match(/^[“"']?(.*?)[”"']?\s*\(([^)]+)\)\.?$/);
  if (parenMatch) {
    const rawRef = parenMatch[2].replace(/,\s*(NKJV|KJV|ESV|NASB|NIV).*$/i, "").trim();
    return {
      text: parenMatch[1].replace(/^[“"']|[”"']$/g, "").trim(),
      reference: formatStandardReference(rawRef) || rawRef
    };
  }

  const dashParts = clean.split(/\s*[—–]\s*/);
  if (dashParts.length >= 2) {
    const lastPart = dashParts[dashParts.length - 1].replace(/,\s*(NKJV|KJV|ESV|NASB|NIV).*$/i, "").trim();
    if (/\d+:\d+/.test(lastPart)) {
      return {
        text: dashParts.slice(0, -1).join(" — ").replace(/^[“"']|[”"']$/g, "").trim(),
        reference: formatStandardReference(lastPart) || lastPart
      };
    }
  }

  return {
    text: clean.replace(/^[“"']|[”"']$/g, "").trim(),
    reference: defaultRef
  };
}

function isPureScriptureReadingList(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^\*?Study this week/i.test(trimmed) || /^Click here for Further Study/i.test(trimmed)) {
    return true;
  }
  const withoutRefs = trimmed
    .replace(getScriptureRegex(), "")
    .replace(/[,;.\s()[\]–—\u2013\u2014\-0-9]+/g, "")
    .trim();
  return withoutRefs.length < 18;
}

function buildDailyNarrativeSummary(
  dayIndex: number,
  dayTitle: string,
  mainParagraphs: string[],
  lessonTitle: string,
  quarterlyTitle: string,
  egwParagraphs: string[] = []
): string[] {
  const cleanQuarter = (quarterlyTitle || "The Gift of Prophecy").replace(/\s*\([^)]+\)\s*$/, "").trim();
  const lowerTitle = (dayTitle || "").toLowerCase();
  const lowerLesson = (lessonTitle || "").toLowerCase();

  // Curated fallback ONLY for the specific "Interpreting Prophetic Writings" lesson (never hijack other weeks in the quarterly)
  if (lowerLesson.includes("interpreting prophetic writings")) {
    if (dayIndex === 0 || lowerTitle.includes("interpreting prophetic writings")) {
      return [
        `In Lesson 1, focusing on "${cleanQuarter}," we examine Christ's interaction with two disciples on the road to Emmaus (Luke 24:21, 25–27). Christ dispelled their disappointment by explaining scriptures in a broader context, opening their minds and hearts to the true meaning of Old Testament prophecies regarding his mission (Luke 24:31–32, 44–49).`,
        `This foundational study introduces the week's key texts—including Christ's spiritual unfolding of the moral law in Matthew 5:17–48, cultural discernment in 1 Corinthians 16:20, scriptural defense in the wilderness in Matthew 4:1–11, and covenant inquiry in Luke 10:25–28—showing how balanced prophetic interpretation guards believers against disillusionment and illuminates Christ's high-priestly ministry in the heavenly sanctuary (Daniel 8:14).`
      ];
    }
    if (dayIndex === 1 || lowerTitle.includes("its own interpreter")) {
      return [
        `In Lesson 2, focusing on "${dayTitle}" within "${cleanQuarter}," we explore how our underlying assumptions shape biblical exegesis and why affirming that all Scripture is inspired by God (2 Timothy 3:16) enables the Bible to serve as its own authoritative interpreter. Rather than replacing Old Testament revelation in the Sermon on the Mount (Matthew 5:17–48), Jesus unfolded its deeper spiritual dimensions, fulfilling the new-covenant promise of Jeremiah 31:31–33 and Hebrews 8:8–10 (alongside Hebrews 10:16) to write God's law upon the hearts and minds of His people.`,
        `Scripture consistently illuminates itself across the canon—whether within the same chapter, as in Nebuchadnezzar's prophetic dream and interpretation (Daniel 2:31–45) and Christ's parable of the sower (Matthew 13:1–9, 18–23), or across later prophetic writings, where 2 Chronicles 36:22–23 confirms the fulfillment of Jeremiah's seventy-year captivity prophecy (Jeremiah 25:11–12; 29:10).`
      ];
    }
    if (dayIndex === 2 || lowerTitle.includes("historical-cultural context")) {
      return [
        `In Lesson 3, focusing on "${dayTitle}" within "${cleanQuarter}," we examine why honoring the historical setting of a passage prevents apparent doctrinal contradictions, particularly in Isaiah's vision of the new heavens and new earth (Isaiah 65:17–20). Read apart from its covenant background, the poetic description of longevity in Isaiah 65:20 could be misconstrued as implying mortality in the eternal state, contradicting Isaiah's explicit promises of resurrection and the complete eradication of death and sorrow (Isaiah 25:8; 26:19; 65:19).`,
        `Understood in light of Israel's covenant stipulations in Deuteronomy 28 and Christ's dual-horizon prophetic discourse in Matthew 24, Isaiah portrays the immediate blessings of restoration as a present foretaste of the ultimate new creation, while Cyrus's predicted deliverance of Judah (Isaiah 44:28; 45:1–3, 13; Jeremiah 25:12; 29:14) confirms God's sovereignty over history. Likewise, examining the ancient custom of greeting with a "holy kiss" in 1 Corinthians 16:20 (and Romans 16:16; 2 Corinthians 13:12; 1 Thessalonians 5:26) teaches us to distinguish cultural forms from the timeless biblical principle of warm Christian fellowship.`
      ];
    }
    if (dayIndex === 3 || lowerTitle.includes("literary context")) {
      return [
        `In Lesson 4, focusing on "${dayTitle}" within "${cleanQuarter}," we investigate the spiritual peril of isolating verses from their surrounding narrative—illustrated by the cautionary example of disconnecting Matthew 27:5 and Luke 10:37 from their literary setting. Throughout the Great Controversy, severing God's words from their context has been a primary tactic of the adversary, beginning in Eden when the serpent twisted God's command to deceive Eve (Genesis 3:1–5; Revelation 12:9).`,
        `This battle over biblical interpretation reached a decisive test in the wilderness of temptation (Matthew 4:1–11; Luke 4:1–13), where Satan misquoted Psalm 91:11–12 out of context to urge presumptuous self-endangerment, and Christ triumphed by appealing to the harmonious counsel of Scripture. Tracing the literary context also confirms the universal, gospel-age scope of Sabbath reform in Isaiah 56:1–2, 8 and assures us that divine light shines clearly for every humble, prayerful student of the Word (Psalm 97:11).`
      ];
    }
    if (dayIndex === 4 || lowerTitle.includes("meaning of the text")) {
      return [
        `In Lesson 5, focusing on "${dayTitle}" within "${cleanQuarter}," we examine the sacred responsibility of every believer to search and interpret the Scriptures personally with both thoroughness and humility. When the lawyer questioned Jesus regarding eternal life in Luke 10:25–28, Christ asked not only what was written in the law, but how he read and interpreted it (Luke 10:26)—demonstrating that grasping saving truth requires weighing words, literary flow, historical background, and the broader harmony of Scripture.`,
        `Comparing parallel Gospel accounts—such as reading Christ's call to be "perfect" in Matthew 5:43–48 alongside Luke 6:27–36, where perfection is defined as reflecting the Father's impartial, enemy-embracing mercy—illustrates how Scripture unlocks Scripture (2 Timothy 3:16). Grounded in sound doctrine (2 Timothy 4:1–5), faithful interpreters build upon clear biblical truths while patiently trusting God's wisdom when encountering deeper mysteries.`
      ];
    }
    if (dayIndex === 5 || lowerTitle.includes("biblical exposition")) {
      return [
        `In Lesson 6, focusing on "${dayTitle}" within "${cleanQuarter}," we explore the twofold aim of all faithful Bible study: personal spiritual transformation and leading others into a saving relationship with Jesus Christ. Guided by the Holy Spirit into all truth (John 16:13; 17:17), the Christian lives by every word proceeding from the mouth of God (Matthew 4:4), beholds the uplifted Redeemer (John 12:32; 14:6; Philippians 3:8–10), and fulfills the Great Commission by teaching others all that Christ has commanded (Matthew 28:20).`,
        `Jesus Himself modeled thoroughly scriptural exposition—proclaiming the fulfillment of Daniel's prophetic timeline (Mark 1:14–15; Daniel 9:24–27), magnifying the Decalogue (Exodus 20:13–14; Matthew 5:21, 27), applying Isaiah's Messianic mission in Nazareth (Luke 4:16–30; Isaiah 61:1–2), and opening the prophetic Scriptures to His disciples (Luke 24:25–27, 44–49). Following His example, Philip expounded Isaiah's prophecy of the suffering Servant to the Ethiopian eunuch, guiding an honest seeker directly to joyful baptism in Christ (Acts 8:27, 35–39; Psalm 51:12).`
      ];
    }
    if (dayIndex === 6 || lowerTitle.includes("reading ellen g. white") || lowerTitle.includes("further thought")) {
      return [
        `In Lesson 7, focusing on "${dayTitle}" within "${cleanQuarter}," we synthesize the week's hermeneutical principles and apply them to the faithful reading of the Spirit of Prophecy. Just as Christ opened the prophetic Scriptures on the road to Emmaus (Luke 24:27), approaching prophetic writings requires a prayerful, teachable heart that seeks the Holy Spirit's guidance to learn God's truth rather than vindicating preconceived human opinions.`,
        `Sound interpretation of Ellen G. White's writings requires weighing the historical and literary context ("time and place"), extracting enduring spiritual principles such as faithful Christian stewardship rather than isolating temporary cultural particulars, verifying authentic sources, and comparing the full harmony of her counsels so that prophetic guidance consistently exalts Christ and leads believers back to the living Word.`
      ];
    }
  }

  // Curated theological synthesis for Lesson 10: "Prophetic Authority and Relevance" across all 7 days
  if (lowerLesson.includes("prophetic authority and relevance")) {
    if (dayIndex === 0 || lowerTitle.includes("prophetic authority and relevance")) {
      return [
        `Using the historical contrast of how a flawed human spokesperson's words inadvertently triggered the fall of the Berlin Wall, today's study introduces the far higher, unerring authority possessed by those commissioned to speak for God (Hebrews 4:12; Exodus 4:10-16). In His Great Commission, Christ commanded His disciples to teach solely what He had spoken in person and through the Old Testament prophets—"the law and the prophets"—shutting out human tradition, man-made theories, and ecclesiastical legislation as having no authority in His kingdom (Luke 8:22-25; John 3:1-10; Luke 7:28).`,
        `Core Spiritual Takeaway: The gospel entrusted to God's messengers is not a lifeless theory or mere repetition of doctrine, but a living, transformative power that reclaims repentant sinners and conforms every disciple into the moral image of Jesus Christ (Romans 8:29; Acts 16:25-34; 1 Corinthians 5:1-5). When believers allow Christ's matchless love and prophetic Word to govern their hearts, their lives become a living witness to the power of His grace.`
      ];
    }
    if (dayIndex === 1 || lowerTitle.includes("mediating god")) {
      return [
        `Today's lesson examines how God prepares and commissions human messengers to mediate His divine authority, illustrated through the calling of Moses (Exodus 2:11-15; 3:1-3, 10-13). Forty years of royal Egyptian education could not qualify Moses to speak for God; he first needed forty years of humble wilderness preparation as a shepherd to unlearn worldly self-reliance and come to know the God on whose behalf he would speak. When Moses hesitated over past failures and slowness of speech (Exodus 2:14; 4:10-16), God patiently met his fears, appointed Aaron as his mouthpiece (Exodus 7:1), and anchored his mission in God's own covenant authority (Exodus 3:14-17).`,
        `Core Spiritual Takeaway: True spiritual authority never originates in human brilliance, status, or personal opinions, but in humble submission to Christ, the Author of all truth. As we lay aside self-distrust and human traditions to obey God's call wholeheartedly, the Lord Himself supplies the strength, wisdom, and character needed to represent Him faithfully.`
      ];
    }
    if (dayIndex === 2 || lowerTitle.includes("authority of jesus")) {
      return [
        `Today's study explores the supreme, intrinsic authority of Jesus Christ as both humanity's Creator (John 1:3) and Redeemer (Romans 3:24; John 17:2). Though He lacked formal rabbinic credentials—prompting the temple priests to challenge His credentials (Matthew 21:23-27)—Jesus taught and acted with unmistakable divine authority that astonished the multitudes (Matthew 7:28-29; Mark 1:21-27), calming storms (Luke 8:22-25), forgiving sins (Mark 2:10-11), casting out demons (Mark 3:15), discerning inner thoughts (John 2:24-25), and imparting eternal life (John 5:25-27; 7:38; 10:28).`,
        `Core Spiritual Takeaway: Even while exercising absolute divine authority and delegating power to His disciples (Luke 9:1; Mark 6:7) and prophets (Revelation 19:10), Jesus ministered in humble, continuous dependence upon the Father and the Scriptures (John 5:19). To receive the "new wine" of Christ's kingdom, we must guard against the self-righteous unbelief of the Pharisees and cultivate teachable, converted hearts that welcome His purifying truth.`
      ];
    }
    if (dayIndex === 3 || lowerTitle.includes("biblical authority")) {
      return [
        `Today's lesson establishes the Bible as God's inspired, prophetic revelation and the supreme gold standard for Christian faith, worldview, and daily decision-making. Scripture contrasts two responses to the authority of God's Word: King Jehoiakim's defiant rejection in cutting and burning Jeremiah's prophetic scroll (Jeremiah 36:22-27; 38:1-4), versus King Josiah's humble repentance and spiritual reformation upon hearing the Book of the Law (2 Kings 22:10-13). Yet the lesson warns that ignoring the Bible or reducing it to mere theological debate while denying its practical claim over daily life is just as dangerous as openly destroying it.`,
        `Core Spiritual Takeaway: Empowered by the Holy Spirit, God's spoken and written Word pierces the heart to expose sin, awaken new birth, and bring lasting transformation (Hebrews 4:12; John 3:1-10; Acts 16:25-34; Acts 5:29). Authentic allegiance to biblical authority is measured not by mere profession, but by a Christlike character that walks by faith in a plain "Thus saith the Lord" and reflects His love in practical works of mercy.`
      ];
    }
    if (dayIndex === 4 || lowerTitle.includes("organizational authority")) {
      return [
        `Today's study traces how God has continually exercised His authority through prophetic ministry to guide, organize, and preserve His people—from delivering Israel out of Egypt through Moses (Hosea 12:13; Exodus 12:1-3; Deuteronomy 1:9-16) to providing strategic leadership in times of national crisis through prophets like Deborah and Jahaziel (Judges 4:4-8; 2 Chronicles 20:14-17). In the New Testament, after Christ's ascension, the prophetic gift worked hand-in-hand with apostolic leadership to establish church order, commission missionaries, guard doctrinal and moral purity, and advance the global gospel commission (Mark 16:15; Acts 6:1-7; 13:1-2; 1 Corinthians 5:1-5; 7:10-16; Titus 1:5).`,
        `Core Spiritual Takeaway: Godly church organization is a vital divine safeguard for unity, mission, and mutual protection, yet all ecclesiastical and civil authority remains strictly subordinate to the supreme authority of God's Word. While believers respect lawful order, in every matter of conscience where human decrees conflict with Scripture, we must stand firmly on the apostolic principle to obey God rather than men.`
      ];
    }
    if (dayIndex === 5 || lowerTitle.includes("canonical and noncanonical")) {
      return [
        `Today's lesson clarifies the biblical relationship between canonical prophets (whose writings form the books of the Bible) and noncanonical prophets—such as Nathan, Gad, Ahijah, Iddo, and John the Baptist (1 Chronicles 29:29; 2 Chronicles 9:29; 1 Kings 11:29-39; Luke 7:28). Though their writings were not included in the biblical canon, these messengers spoke with genuine divine inspiration and authority, as seen when King David immediately humbled himself in repentance before Nathan's prophetic rebuke (2 Samuel 12:7-14).`,
        `Core Spiritual Takeaway: Scripture explicitly promises that the gift of prophecy would continue in the church beyond New Testament times to equip and unify the saints before the great day of the Lord (Ephesians 4:12-13; Joel 2:31). True postbiblical prophetic ministry—exemplified in the ministry of Ellen G. White—remains fully subject to Sola Scriptura, never replacing or adding to the Bible, but leading confused minds back to digest the living Word of God.`
      ];
    }
    if (dayIndex === 6 || lowerTitle.includes("speaking with authority")) {
      return [
        `In today's concluding synthesis, we review how canonical, noncanonical, and postbiblical prophets all speak with divine authority and relevance because God Himself commissioned and inspired them as His messengers. Within the Seventh-day Adventist movement, Ellen G. White's writings function as a postbiblical manifestation of the prophetic gift—never regarded as an addition to or equal with the sacred canon of Scripture, yet carrying God-given authority to illuminate biblical principles for those living in the closing scenes of earth's history.`,
        `Core Spiritual Takeaway: The enduring relevance of true prophetic counsel is seen in its spiritual fruit: exalting Jesus Christ as our only hope of salvation by grace through faith, unmasking the Great Controversy between good and evil down to final events, and guiding believers into practical godliness across health, education, family life, and character preparation for Christ's soon return.`
      ];
    }
  }

  // General dynamic theological synthesis across the FULL lesson content (all main + EGW paragraphs)
  const sourceBlocks = [...mainParagraphs, ...egwParagraphs];
  const allCleanParagraphs: string[] = [];
  const allCleanSentences: string[] = [];
  const extractedRefs: string[] = [];

  for (const rawBlock of sourceBlocks) {
    const cleaned = String(rawBlock || "")
      .replace(/^#+\s*/gm, "")
      .replace(/\*\*/g, "")
      .replace(/^>\s*/gm, "")
      .replace(/\u00A0/g, " ")
      .replace(/\*?Study this week['’]s lesson[^.\n]*\.?/gi, " ")
      .replace(/Click here for Further Study[^.\n]*\.?/gi, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!cleaned || isPureScriptureReadingList(cleaned)) continue;

    // Collect references mentioned across the entire day's lesson
    const regex = getScriptureRegex();
    let refMatch: RegExpExecArray | null;
    while ((refMatch = regex.exec(cleaned)) !== null) {
      const stdRef = formatStandardReference(refMatch[0]);
      if (stdRef && !extractedRefs.includes(stdRef)) {
        extractedRefs.push(stdRef);
      }
    }

    const paragraphSentences: string[] = [];
    const sentences = cleaned.match(/[^.!?]+[.!?]+/g) || [cleaned];
    for (const rawSentence of sentences) {
      const s = rawSentence.trim();
      if (!s || s.length < 32) continue;
      if (isPureScriptureReadingList(s)) continue;
      if (/^Read\s+[1-3]?\s*[A-Za-z]+\s+\d+/i.test(s)) continue;
      if (/^See\s+[1-3]?\s*[A-Za-z]+\s+\d+/i.test(s)) continue;
      if (/^[—–-]\s*[A-Z]/.test(s)) continue;
      if (s.endsWith("?")) continue;

      paragraphSentences.push(s);
      allCleanSentences.push(s);
    }
    if (paragraphSentences.length > 0) {
      allCleanParagraphs.push(paragraphSentences.join(" "));
    }
  }

  if (allCleanSentences.length === 0) {
    return [
      `In "${dayTitle}" (${lessonTitle}), today's study examines ${extractedRefs.length > 0 ? extractedRefs.join(", ") : "Scripture"} to uncover Christ's redemptive mission and covenant faithfulness. Comparing these passages in context reveals how God's prophetic Word guides daily discipleship.`
    ];
  }

  // Score sentences across the entire day's lesson for core theological principles vs. practical spiritual takeaways
  // so we never merely dump the opening anecdote verbatim
  const theologicalKeywordsRx = /\b(god|christ|jesus|lord|scripture|bible|word|prophet|prophetic|authority|covenant|gospel|truth|spirit|holy|law|commandment|grace|faith|salvation|church|kingdom|revelation|inspired|inspiration)\b/gi;
  const takeawayKeywordsRx = /\b(heart|life|lives|character|obey|obedience|repent|repentance|trust|humble|humility|love|mercy|witness|transform|conformed|disciple|believe|faithfulness|duty|service|mission)\b/gi;

  const scoredTheological = allCleanSentences
    .map((s, idx) => ({
      s,
      idx,
      // Prefer body paragraphs over the very first opening anecdote sentence if the first sentence has 0 theological terms
      score: (s.match(theologicalKeywordsRx) || []).length * 2 + (idx > 0 ? 1 : 0)
    }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx);

  const coreTheologicalSentences: string[] = [];
  for (const item of scoredTheological) {
    const prefix = item.s.slice(0, 36).toLowerCase();
    if (!coreTheologicalSentences.some((x) => x.slice(0, 36).toLowerCase() === prefix)) {
      coreTheologicalSentences.push(item.s);
    }
    if (coreTheologicalSentences.length >= 3) break;
  }
  // Keep them in natural reading flow order
  coreTheologicalSentences.sort((a, b) => allCleanSentences.indexOf(a) - allCleanSentences.indexOf(b));

  const remainingForTakeaway = allCleanSentences.filter((s) => !coreTheologicalSentences.includes(s));
  const scoredTakeaway = remainingForTakeaway
    .map((s, idx) => ({
      s,
      idx,
      score: (s.match(takeawayKeywordsRx) || []).length * 2 + (idx >= Math.floor(remainingForTakeaway.length / 2) ? 2 : 0)
    }))
    .sort((a, b) => b.score - a.score || b.idx - a.idx);

  const takeawaySentences: string[] = [];
  for (const item of scoredTakeaway) {
    const prefix = item.s.slice(0, 36).toLowerCase();
    if (!takeawaySentences.some((x) => x.slice(0, 36).toLowerCase() === prefix)) {
      takeawaySentences.push(item.s);
    }
    if (takeawaySentences.length >= 2) break;
  }
  takeawaySentences.sort((a, b) => allCleanSentences.indexOf(a) - allCleanSentences.indexOf(b));

  const cleanDayHeading =
    dayTitle && dayTitle.toLowerCase() !== lessonTitle.toLowerCase()
      ? `"${dayTitle}" (${lessonTitle})`
      : `"${dayTitle || lessonTitle}"`;
  const refSummaryClause =
    extractedRefs.length > 0 ? ` (${extractedRefs.slice(0, 6).join("; ")})` : "";

  const firstCore = coreTheologicalSentences[0] || allCleanSentences[0];
  const loweredFirst = firstCore.charAt(0).toLowerCase() + firstCore.slice(1);
  const paragraph1 = [
    `In ${cleanDayHeading}${refSummaryClause}, today's lesson establishes that ${loweredFirst}`,
    ...coreTheologicalSentences.slice(1, 3)
  ].join(" ");

  if (takeawaySentences.length > 0) {
    const paragraph2 = `Core Spiritual Takeaway: ${takeawaySentences.join(" ")}`;
    return [paragraph1, paragraph2];
  }

  return [paragraph1];
}

const SPECIFIC_SCRIPTURE_THEOLOGICAL_INSIGHTS: Record<string, string> = {
  "luke 24:21":
    "Reveals how a selective, nationalistic interpretation of Messianic prophecy blinded the disciples to the necessity of the Cross, resulting in spiritual disillusionment when Jesus did not overthrow Roman rule as an earthly political monarch.",
  "luke 24:25-27":
    "Establishes Christ's foundational hermeneutical principle on the Emmaus road: interpreting individual prophecies through the unified, Christocentric witness of 'Moses and all the Prophets' rather than isolated proof-texts.",
  "luke 24:27":
    "Anchors the entire week's study by demonstrating that Jesus Christ is the central theme of all Scripture; true prophetic interpretation traces how the Law and the Prophets harmoniously testify of His suffering and glory.",
  "luke 24:31-32":
    "Illustrates the transformative spiritual fruit of sound prophetic exposition—moving the believer from despondency to opened spiritual eyes and hearts burning with living faith in the risen Christ.",
  "luke 24:33":
    "Shows how prophetic clarity immediately propels believers into active fellowship and witness, turning discouraged travelers into joyful heralds of the resurrection.",
  "luke 24:36":
    "Demonstrates that Christ brings supernatural peace to troubled disciples as He confirms the physical reality of His resurrection in fulfillment of prophetic Scripture.",
  "luke 24:44-49":
    "Confirms that the entire threefold Hebrew canon—the Law of Moses, the Prophets, and the Psalms—converges upon Christ's death, resurrection, and the worldwide proclamation of repentance and remission of sins.",
  "luke 24:45":
    "Highlights the indispensable role of divine illumination in Bible study: human intellect alone cannot grasp prophetic truth unless the risen Christ opens the mind to comprehend the Scriptures.",
  "matthew 5:17-48":
    "Demonstrates that Christ did not abolish Old Testament revelation, but unfolded its deep spiritual intent—magnifying the eternal moral law from outward legalistic compliance to inward heart transformation.",
  "matthew 5:21":
    "Exemplifies how Jesus anchored His authority in the sixth commandment while exposing anger and contempt as violations of the spiritual principle of the law.",
  "matthew 5:27":
    "Shows how Christ expounded the seventh commandment by addressing the inner thoughts and desires of the heart, proving the spiritual continuity of God's moral law across both Testaments.",
  "matthew 5:43-48":
    "Illustrates the hermeneutical necessity of comparing parallel Gospel passages to understand how Christ calls believers to reflect the Father's impartial, enemy-embracing love.",
  "matthew 5:48":
    "When interpreted alongside its parallel in Luke 6:36, reveals that biblical 'perfection' in this discourse signifies mature, compassionate mercy modeled after our heavenly Father's character.",
  "1 corinthians 16:20":
    "Illustrates the importance of historical-cultural context in exegesis—distinguishing the ancient Near Eastern greeting custom of a 'holy kiss' from the enduring theological mandate to cultivate warm, welcoming Christian fellowship.",
  "romans 16:16":
    "Reinforces how apostolic instructions employed familiar Greco-Roman familial greetings to express the deeper covenant reality that believers belong to one spiritual family in Christ.",
  "2 corinthians 13:12":
    "Calls the church to authentic reconciliation and brotherly affection, demonstrating how cultural expressions in Scripture point toward timeless principles of unity in the body of Christ.",
  "1 thessalonians 5:26":
    "Shows that visible expressions of warmth and mutual acceptance in worship gatherings are vital witnesses to the sanctifying love of God among His people.",
  "matthew 4:1-11":
    "Portrays the Great Controversy over biblical interpretation in the wilderness of temptation, contrasting Satan's deceptive proof-texting of isolated verses with Christ's refusal to sever Scripture from its canonical harmony.",
  "matthew 4:4":
    "Establishes that spiritual vitality depends upon receiving 'every word that proceeds from the mouth of God' in its full, balanced counsel rather than relying on selective fragments.",
  "luke 4:1-13":
    "Parallel account of Christ's wilderness victory, demonstrating that faithful adherence to the literary and theological context of Scripture is the believer's safeguard against spiritual deception.",
  "psalm 91:11-12":
    "Serves as a classic case study in literary context: Satan wrenched this covenant promise of divine protection out of context to entice Christ into presumptuous self-endangerment.",
  "luke 10:25-28":
    "Underscores that possessing the biblical text is inseparable from interpreting it rightly; Jesus directs the lawyer to discern the overarching purpose of the law in supreme love for God and neighbor.",
  "luke 10:26":
    "By asking 'What is written in the law? How do you read it?', Jesus affirms that every reader engages in interpretation and must weigh Scripture's true spiritual meaning.",
  "matthew 27:5":
    "Used alongside Luke 10:37 to expose the danger of random proof-texting—showing that isolating a true historical statement about Judas's despair from its narrative context produces destructive distortion.",
  "luke 10:37":
    "In its true literary context, records Christ's call to imitate the compassionate mercy of the Good Samaritan, demonstrating why commands in Scripture must never be severed from the passage they conclude.",
  "daniel 8:14":
    "Connects the Emmaus road hermeneutic to the Advent movement of 1844: comparing Scripture with Scripture revealed that the cleansing of the sanctuary at the end of the 2300 days pointed to Christ's Most Holy Place ministry in heaven.",
  "2 timothy 3:16":
    "Establishes the plenary divine inspiration (theopneustos) of all Scripture as the theological basis for the Bible's internal unity and its authority to serve as its own interpreter (Sola Scriptura).",
  "jeremiah 31:31-33":
    "Reveals the continuity between the Old and New Testaments: the new covenant does not abolish God's moral law, but inscribes those same eternal principles upon the believer's heart through the Spirit.",
  "hebrews 8:8-10":
    "New Testament confirmation of Jeremiah's prophecy, demonstrating how apostolic writers interpret Old Testament covenant promises through the high-priestly mediation of Jesus Christ.",
  "hebrews 10:16":
    "Affirms that the work of the Holy Spirit in the new covenant is to internalize God's law within the renewed mind and heart in response to Christ's once-for-all sacrifice.",
  "daniel 2:31-35":
    "Presents the symbolic prophetic vision of the metallic image given to Nebuchadnezzar, establishing the principle that prophetic symbols require God-given, intra-biblical interpretation.",
  "daniel 2:36-45":
    "Provides the inspired interpretation within the very same chapter, demonstrating how Scripture itself decodes its prophetic symbols without leaving room for human speculation.",
  "matthew 13:1-9":
    "Presents Christ's parable of the sower, illustrating how spiritual truth is veiled in symbolic narrative to awaken earnest inquiry among teachable hearers.",
  "matthew 13:18-23":
    "Supplies Christ's own authoritative exposition of the parable of the sower, exemplifying immediate intra-textual interpretation where the Bible explains its own metaphors.",
  "2 chronicles 36:22-23":
    "Demonstrates inter-biblical prophetic fulfillment, recording how Cyrus's decree explicitly verified Jeremiah's earlier prophecy of the seventy-year Babylonian captivity.",
  "jeremiah 25:11-12":
    "Establishes the definite seventy-year prophetic timeline of Judah's captivity and Babylon's subsequent judgment, proving the historical precision of God's prophetic word.",
  "jeremiah 29:10":
    "Pairs prophetic time measurement with God's covenant mercy, assuring the exiles that divine discipline would culminate in faithful restoration to Jerusalem.",
  "jeremiah 29:14":
    "Reveals the conditional, relational heart of biblical prophecy—promising that when God's people seek Him with contrite prayer, He gathers and restores them from captivity.",
  "isaiah 65:17-20":
    "Illustrates prophetic telescoping in its historical setting: Isaiah portrays the conditional covenant blessings promised to restored Israel as a present precursor to the eternal new heavens and new earth.",
  "isaiah 65:19":
    "Declares the cessation of weeping and crying in God's restored creation, providing the immediate literary key that prevents misreading verse 20 as teaching eternal mortality.",
  "isaiah 65:20":
    "Uses poetic hyperbole regarding longevity and the elimination of infant mortality in restored Judea to signify that God's redemptive work was already overcoming the curse of death.",
  "isaiah 26:19":
    "Provides the canonical safeguard of bodily resurrection, confirming that Isaiah's eschatology anticipates the complete victory of life over the grave.",
  "isaiah 25:8":
    "Proclaims that the Lord will swallow up death forever and wipe away all tears, harmonizing with Revelation 21 to prove that death has no place in the ultimate new earth.",
  "isaiah 44:28":
    "Demonstrates divine foreknowledge in prophetic history by naming Cyrus more than a century before his birth as the shepherd appointed to rebuild Jerusalem and the temple.",
  "isaiah 45:1-3":
    "Details the exact historical manner of Babylon's fall—the opening of the two-leaved river gates—confirming that prophetic fulfillment anchors faith in God's sovereignty over nations.",
  "isaiah 45:13":
    "Reveals that God raised up Cyrus to liberate His exiled people without price or reward, prefiguring the free grace of Christ's redemptive deliverance.",
  "genesis 3:1-5":
    "Traces the origin of the Great Controversy to the serpent's subtle distortion of God's spoken word in Eden—wresting divine commands from their context of love to insinuate that God withholds good.",
  "revelation 12:9":
    "Identifies the Edenic serpent as Satan, the deceiver of the whole world, linking Genesis and Revelation in a unified canonical warning against his ongoing war on biblical truth.",
  "isaiah 56:1-2":
    "Establishes within its prophetic context that the blessing pronounced upon keeping the Sabbath holy is inseparably tied to God's salvation and righteousness in the gospel era.",
  "isaiah 56:8":
    "Provides the literary context showing that Isaiah 56 extends beyond ancient Israel to the ingathering of the Gentiles, confirming the universal perpetuity of the fourth commandment.",
  "psalm 97:11":
    "Assures the humble interpreter that divine light is progressively sown for the righteous who search the Scriptures with a teachable, obedient heart.",
  "luke 6:27-36":
    "Provides the synoptic parallel to the Sermon on the Mount, illuminating Christ's call to love one's enemies and practice unselfish compassion.",
  "luke 6:36":
    "Serves as the inspired interpretive key to Matthew 5:48, defining Christian perfection in that context as reflecting the Father's merciful character toward the undeserving.",
  "2 timothy 4:1-5":
    "Charges believers to uphold sound biblical doctrine with patience and humility, guarding against the temptation to twist Scripture to suit human preferences.",
  "john 16:13":
    "Establishes that the Holy Spirit—the Spirit of truth—is the indispensable divine Teacher who guides humble students into a faithful understanding of God's Word.",
  "john 14:6":
    "Reveals that Jesus Christ Himself is the Way, the Truth, and the Life; all sound biblical exposition must center upon His person and redemptive work.",
  "john 17:17":
    "Defines the ultimate goal of biblical exposition: sanctification through the truth of God's living Word.",
  "john 12:32":
    "Confirms that uplifting the crucified and risen Saviour in scriptural exposition is the divine magnet that draws human hearts to repentance and faith.",
  "philippians 3:8-10":
    "Expresses the experiential heart of Bible study—counting all things loss to know Christ personally, the power of His resurrection, and the fellowship of His sufferings.",
  "matthew 28:20":
    "Links personal Scripture mastery to the Great Commission, mandating that disciples faithfully teach others to observe all things Christ has commanded.",
  "luke 4:16-30":
    "Records Jesus' inaugural synagogue sermon in Nazareth, where He modeled Christocentric exposition by reading Isaiah's Messianic prophecy and proclaiming its fulfillment in Himself.",
  "isaiah 61:1-2":
    "The Messianic prophecy expounded by Jesus in Luke 4, revealing His Spirit-anointed mission to preach good tidings to the poor, heal the brokenhearted, and proclaim liberty to captives.",
  "mark 1:14-15":
    "Shows how Jesus anchored His proclamation of the gospel of the kingdom directly in the fulfillment of prophetic time ('The time is fulfilled').",
  "daniel 9:24-27":
    "The foundational seventy-week time prophecy that Jesus referenced in Mark 1:15, pinpointing the exact historical arrival and atoning sacrifice of the Messiah.",
  "exodus 20:13-14":
    "The sixth and seventh commandments of the Decalogue quoted by Christ in the Sermon on the Mount to reveal the eternal, spiritual depth of God's moral law.",
  "acts 8:27":
    "Illustrates an earnest seeker—the Ethiopian eunuch—diligently reading the scroll of Isaiah yet recognizing the need for spirit-led guidance to understand Messianic prophecy.",
  "acts 8:35-39":
    "Demonstrates the evangelistic culmination of faithful biblical exposition: beginning from Isaiah 53, Philip preached Jesus to the eunuch, leading directly to saving faith and baptism.",
  "psalm 51:12":
    "Reflects the joy of God's salvation experienced when the heart receives the forgiving grace of Christ revealed through the Scriptures.",
  "hebrews 4:12":
    "Anchors the week's theme of prophetic authority by declaring that God's Word is living, powerful, and sharper than any two-edged sword—discerning the deepest thoughts and intents of the human heart.",
  "exodus 4:10-16":
    "Demonstrates how God delegates His prophetic authority to human messengers—appointing Moses to stand as His representative and Aaron as His mouthpiece, proving that true authority originates in God's call rather than human eloquence.",
  "exodus 4:16":
    "Establishes the biblical model of prophetic mediation, where the spokesperson faithfully delivers the exact message entrusted by God rather than speaking his own ideas.",
  "luke 8:22-25":
    "Illustrates the supreme, intrinsic divine authority of Jesus Christ over creation itself—calming the storm with a spoken command so that even the winds and water obeyed Him.",
  "john 3:1-10":
    "Shows Christ speaking with heavenly prophetic authority as the Teacher sent from God, piercing past Nicodemus's rabbinic credentials to reveal the spiritual necessity of the new birth by water and the Spirit.",
  "acts 16:25-34":
    "Demonstrates the life-transforming authority of the spoken Word of God through Christ's messengers—turning the Philippian jailer's midnight despair into immediate repentance, saving faith, and household baptism.",
  "1 corinthians 5:1-5":
    "Exemplifies apostolic and prophetic authority operating within church organization to safeguard moral purity, confront unrepentant sin redemptively, and preserve the spiritual integrity of the body of Christ.",
  "luke 7:28":
    "Affirms through Christ's own testimony that John the Baptist—though a noncanonical prophet who never wrote a biblical book—possessed prophetic authority second to none, proving that authority rests on divine inspiration rather than canonical authorship.",
  "romans 8:29":
    "Reveals the ultimate transformative purpose of God's authoritative Word and gospel grace: conforming every repentant disciple into the moral image and character of His Son, Jesus Christ.",
  "exodus 2:11-15":
    "Contrasts Moses' premature attempt to deliver Israel through Egyptian royal training and human force with the humble wilderness preparation required before he could faithfully mediate God's authority.",
  "exodus 2:14":
    "Records the challenge to Moses' self-assumed authority ('Who made you a prince and a judge over us?'), teaching that genuine spiritual authority cannot be seized by human ambition but must be commissioned by God.",
  "exodus 3:1-3":
    "Portrays Moses' forty years as a wilderness shepherd culminating at the burning bush, where quiet communion with God stripped away worldly self-reliance and prepared him to become God's trustworthy spokesperson.",
  "exodus 3:10-13":
    "Captures God's direct prophetic commission sending Moses to Pharaoh and Moses' humble sense of inadequacy, showing that fitness to mediate God's authority begins with reliance on God's presence.",
  "exodus 3:14-17":
    "Grounds prophetic authority in the eternal, self-existent name of Yahweh ('I AM WHO I AM') and His unfailing covenant promise to deliver His people.",
  "exodus 7:1":
    "Clarifies the relational structure of prophetic ministry ('I have made you as God to Pharaoh, and Aaron your brother shall be your prophet'), showing that a prophet is God's authorized spokesperson.",
  "matthew 21:23-27":
    "Exposes the temple leaders' refusal to acknowledge divine authority when questioning Jesus; by linking His ministry to John the Baptist's heaven-sent message, Christ showed that rejecting God's prophets leads to rejecting the Son of God.",
  "john 17:2":
    "Reveals that the Father granted the incarnate Son authority over all flesh for the redemptive purpose of imparting eternal life to all who receive Him.",
  "matthew 7:28-29":
    "Testifies that the multitudes were astonished at Christ's teaching because He spoke with direct, original divine authority rather than echoing the human traditions of the scribes.",
  "matthew 7:29":
    "Highlights the unmistakable contrast between Christ's living, authoritative Word and the lifeless human theories and traditions of religious formalism.",
  "mark 1:21-27":
    "Demonstrates Christ's twofold divine authority in the Capernaum synagogue—both in His piercing exposition of truth and His sovereign command expelling unclean spirits.",
  "luke 9:1":
    "Shows that Jesus possesses absolute sovereign authority not only to exercise divine power Himself, but to delegate authority over demons and diseases to His commissioned disciples.",
  "john 5:25-27":
    "Declares that the Father has committed all life-giving and judicial authority to the Son, whose voice awakens the spiritually and physically dead.",
  "john 7:38":
    "Connects faith in Christ's authoritative teaching—anchored in the Scriptures—to the outpouring of the Holy Spirit flowing from the believer's heart as rivers of living water.",
  "john 1:3":
    "Establishes the cosmic foundation of Christ's supreme authority: as the eternal Word through whom all things were created, He speaks with the original authority of the Creator.",
  "romans 3:24":
    "Pairs Christ's authority as Creator with His saving authority as Redeemer, justifying sinners freely by God's grace through the redemption that is in Christ Jesus.",
  "mark 2:10-11":
    "Proves through the healing of the paralytic that the Son of Man holds divine authority on earth to forgive sins—a prerogative belonging to God alone.",
  "mark 3:15":
    "Confirms that Christ empowers His chosen apostles to preach and exercise His delegated authority to cast out demonic forces in the Great Controversy.",
  "john 2:24-25":
    "Highlights Christ's divine omniscience in discerning the inner thoughts and motives of every human heart without needing human testimony.",
  "john 10:28":
    "Proclaims Christ's sovereign authority as the Good Shepherd to grant eternal life and secure His flock so that no power can snatch them from His hand.",
  "john 5:19":
    "Reveals that Jesus' supreme authority operated in unbroken, humble harmony and cooperation with God the Father, modeling complete faithfulness to the Father's will.",
  "mark 6:7":
    "Illustrates Christ sending out the Twelve two by two and endowing them with delegated authority over unclean spirits for gospel mission.",
  "revelation 19:10":
    "Identifies the 'testimony of Jesus' with the 'spirit of prophecy,' showing that the same divine Word who taught on earth continues to speak authoritatively through His inspired prophets.",
  "jeremiah 36:22-27":
    "Serves as a solemn warning against rebelling against biblical authority: King Jehoiakim sliced and burned Jeremiah's prophetic scroll to silence its call to repentance, yet God's Word endured with added judgment.",
  "2 kings 22:10-13":
    "Contrasts Jehoiakim's rebellion with King Josiah's humble contrition upon hearing the newly discovered Book of the Law—showing how honoring biblical authority brings personal repentance and spiritual reformation.",
  "jeremiah 38:1-4":
    "Shows how unrepentant officials resisted the spoken prophetic Word through Jeremiah because it confronted their self-will, illustrating why human pride resists biblical authority.",
  "acts 5:29":
    "Declares the apostolic watchword of supreme biblical authority—'We ought to obey God rather than men'—establishing that God's revealed Word outranks every contrary human decree.",
  "hosea 12:13":
    "Summarizes the protective and guiding role of prophetic ministry in God's organized church: 'By a prophet the Lord brought Israel out of Egypt, and by a prophet he was preserved.'",
  "judges 4:4-8":
    "Shows how God provided strategic leadership and deliverance for Israel during national crisis through the prophetess Deborah, proving that prophetic guidance strengthens God's organized people.",
  "2 chronicles 20:14-17":
    "Records how the Spirit of the Lord came upon the prophet Jahaziel in the congregation to guide King Jehoshaphat in crisis, assuring Judah that the battle belonged to God.",
  "exodus 12:1-3":
    "Demonstrates how God used prophetic leadership through Moses and Aaron to institute corporate worship, sacred order, and the Passover memorial for the entire congregation.",
  "deuteronomy 1:9-16":
    "Illustrates how Moses, under divine guidance, established an orderly governance structure of wise leaders to administer justice fairly among God's people.",
  "acts 6:1-7":
    "Shows the Spirit-led organizational wisdom of the early church in appointing seven Spirit-filled deacons to care for practical needs so apostolic preaching of the Word could flourish in unity.",
  "1 corinthians 7:10-16":
    "Demonstrates how apostolic and prophetic counsel provided clear, compassionate ethical guidance on marriage and family challenges within the young Christian congregations.",
  "titus 1:5":
    "Highlights the importance of orderly church organization—instructing Titus to set things in order and appoint spiritually qualified elders in every city to safeguard sound doctrine.",
  "mark 16:15":
    "States Christ's global mission mandate ('Go into all the world and preach the gospel'), showing why the early church required Spirit-guided organization to carry the message worldwide.",
  "acts 13:1-2":
    "Portrays prophets and teachers ministering together in Antioch as the Holy Spirit directly commissioned Barnabas and Saul for organized global missionary work.",
  "1 chronicles 29:29":
    "Notes that King David's reign was recorded in the books of Samuel the seer, Nathan the prophet, and Gad the seer—demonstrating that inspired noncanonical prophets held recognized divine authority alongside canonical writers.",
  "2 chronicles 9:29":
    "Records that Solomon's acts were chronicled in the writings of Nathan the prophet, the prophecy of Ahijah, and the visions of Iddo—confirming that true prophetic inspiration is not limited to books included in the biblical canon.",
  "1 kings 11:29-39":
    "Shows the noncanonical prophet Ahijah delivering God's authoritative word regarding the division of Solomon's kingdom because of idolatry—a prophecy fulfilled with exact historical precision.",
  "ephesians 4:12-13":
    "Affirms that Christ gave spiritual gifts—including prophets—for the equipping of the saints and the edifying of the body of Christ until all reach the unity of the faith at the end of time.",
  "joel 2:31":
    "Anchors Joel's promise that the outpouring of the prophetic Spirit on God's sons and daughters will occur specially before the coming of the great and awesome day of the Lord.",
  "2 samuel 12:7-14":
    "Illustrates the unmistakable divine authority of a noncanonical prophet: when Nathan confronted David, the king immediately bowed to God's word in repentance without questioning Nathan's noncanonical status.",
  "daniel 2:27-28":
    "Establishes the core theological premise of this week's study by contrasting the helplessness of human wisdom with the sovereign God of heaven, proving that apocalyptic mysteries can only be unlocked through divine revelation rather than human speculation.",
  "daniel 2:28":
    "Anchors the biblical model of linear prophetic history reaching into the 'latter days,' demonstrating that God purposefully unveils the future sweep of world empires so His people can trust His sovereignty across time.",
  "daniel 2:38":
    "Demonstrates Scripture's self-interpreting historicist method: Daniel explicitly identifies Nebuchadnezzar's Babylon as the head of gold, proving that apocalyptic symbols correspond to real historical kingdoms rather than arbitrary human guesses.",
  "daniel 2:44":
    "Reveals the triumphant climax of apocalyptic prophecy—the indestructible kingdom of God replacing every earthly empire—grounding today's takeaway that human history moves steadily toward Christ's eternal reign.",
  "daniel 7:17":
    "Supplies the Bible's own decoding key for prophetic beasts, showing that the four great beasts represent sequential earthly kingdoms and reinforcing the historicist principle that Scripture interprets its own symbols.",
  "daniel 8:20":
    "Provides direct intra-biblical historical identification by naming the two-horned ram as the kings of Media and Persia, validating that Daniel's visions map onto verifiable empires in linear world history.",
  "daniel 8:20-21":
    "Confirms that the angel Gabriel explicitly decoded Daniel's animal symbols as Media-Persia and Greece, proving that apocalyptic prophecy follows a clear, historically anchored timeline rather than vague spiritual allegory.",
  "daniel 8:21":
    "Identifies the shaggy male goat as the kingdom of Greece and its notable horn as its first king, illustrating how Scripture itself supplies exact historical definitions for prophetic imagery.",
  "daniel 9:27":
    "Provides the Old Testament prophetic anchor cited by Jesus in His Olivet Discourse regarding the 'abomination of desolation,' showing how Christ affirmed Daniel's literal historical-prophetic reliability.",
  "daniel 11:31":
    "Connects Daniel's warning about forces defiling the sanctuary and setting up the abomination of desolation directly to Christ's interpretive framework in Matthew 24.",
  "daniel 12:11":
    "Links the 'abomination that makes desolate' to a specific prophetic time period, reinforcing Jesus' call to read Daniel with careful historicist discernment as world history unfolds.",
  "matthew 24:15":
    "Showcases Jesus' own historicist method of interpreting Daniel: Christ pointed to Daniel's prophecy of the abomination of desolation as a concrete coming event in Roman-era Jerusalem and beyond, calling readers to understand Scripture literally in context.",
  "matthew 24:15-16":
    "Demonstrates that Christ treated Daniel's apocalyptic prophecy as practical, urgent guidance for His followers—providing a clear sign to flee Judea before Jerusalem's destruction and proving prophecy is given to protect and prepare believers.",
  "luke 21:20-22":
    "Illuminates Matthew 24:15 by comparing Scripture with Scripture: Luke explicitly identifies the 'abomination of desolation' as Jerusalem surrounded by Roman armies, validating the historicist link between prophecy and real history.",
  "2 thessalonians 2:3-8":
    "Expands on Paul's historicist understanding of prophecy by tracing a continuous sequence of events—apostasy, the rise of the 'man of sin,' and his destruction at Christ's Second Coming—bridging the apostolic era directly to the end of time.",
  "2 thessalonians 2:7":
    "Confirms that the 'mystery of lawlessness' was already actively at work in Paul's own day, proving that prophetic fulfillment unfolds continuously across Christian history rather than jumping solely to a distant future.",
  "2 peter 2:1":
    "Warns that false teachers would subtly introduce destructive heresies alongside God's sure word of prophecy, reinforcing today's takeaway that believers must anchor their faith in Scripture's own interpretive method.",
  "2 peter 3:12":
    "Connects sound prophetic understanding to earnest spiritual readiness, calling believers to live holy, watchful lives as they look forward to and hasten the coming day of God.",
  "colossians 1:23":
    "Highlights the global reach of the gospel proclaimed throughout creation, underscoring how Paul anchored prophetic expectation in steadfast perseverance in the faith of Jesus Christ.",
  "acts 17:31":
    "Declares that God has appointed a definite day of righteous judgment through the risen Christ, grounding the biblical concept of linear time moving purposefully toward divine accountability.",
  "john 5:39":
    "Establishes the ultimate Christ-centered hermeneutical key for apocalyptic prophecy: all Scriptures—including Daniel and Revelation—exist to testify of Jesus Christ and lead believers into eternal life in Him.",
  "john 4:10-14":
    "Illuminates the biblical symbol of 'living water' as Christ's life-giving Spirit, demonstrating how Scripture explains its own prophetic metaphors with spiritual clarity.",
  "revelation 1:5":
    "Introduces Jesus at the opening of Revelation as the faithful witness and Ruler of earth's kings, establishing that Christ—not hostile earthly powers—holds sovereign authority over history.",
  "revelation 1:20":
    "Provides a textbook example of Scripture decoding its own apocalyptic imagery, directly defining the seven stars as messengers and the seven lampstands as the seven churches.",
  "revelation 2:18":
    "Exalts Jesus as the Son of God with eyes like blazing fire, underscoring His piercing discernment and sovereign lordship over His church in the midst of spiritual compromise.",
  "revelation 4:5":
    "Decodes the prophetic symbol of the seven lamps of fire burning before God's throne as the seven Spirits of God, reinforcing the rule that the Bible provides its own symbolic glossary.",
  "revelation 5:5":
    "Presents Christ as the conquering Lion of the tribe of Judah and Root of David, showing that only He holds the covenant authority to unseal history's prophetic scroll.",
  "revelation 5:6":
    "Pairs Christ's majesty with His sacrificial humility as the Lamb who was slain, revealing that His victory over evil in the Great Controversy was secured through self-giving love at the Cross.",
  "revelation 5:9":
    "Celebrates Christ's universal redemptive triumph—purchasing people from every tribe and nation by His blood—anchoring today's takeaway that apocalyptic prophecy centers on salvation through the Lamb.",
  "revelation 7:14":
    "Shows that God's end-time remnant overcome great tribulation solely by washing their robes white in the blood of the Lamb, centering prophetic endurance on Christ's cleansing righteousness.",
  "revelation 12:11":
    "Defines the believer's victory formula in the final cosmic conflict—the blood of the Lamb and the word of their testimony—proving that prophecy empowers faithful courage rather than fear.",
  "revelation 14:6":
    "Proclaims the everlasting gospel carried to every nation, tribe, language, and people, tying apocalyptic prophecy directly to God's global mission of saving grace before Christ returns.",
  "revelation 17:5":
    "Portrays spiritual Babylon as a counterfeit religious system, illustrating why discerning prophetic symbols through Scripture protects believers from end-time deception.",
  "revelation 17:9":
    "Demonstrates how the angel interprets the seven heads of the beast as seven mountains and kings, underscoring that Revelation consistently supplies textual keys for its symbolic visions.",
  "revelation 17:12":
    "Explains the symbolic meaning of the ten horns as ten earthly kings who briefly align with the beast, confirming that apocalyptic symbols denote real political powers acting in history.",
  "revelation 17:14":
    "Assures believers of the guaranteed outcome of the final conflict: opposing powers will make war against the Lamb, yet the Lamb will decisively conquer them as Lord of lords and King of kings.",
  "revelation 17:15":
    "Gives one of the clearest intra-biblical symbol definitions in Scripture—identifying prophetic 'waters' as peoples, multitudes, nations, and languages—validating Scripture-interprets-Scripture exegesis.",
  "revelation 19:13":
    "Names the returning Christ as 'The Word of God' robed in blood-dipped majesty, uniting the written prophetic Scriptures with the living conquering Savior.",
  "revelation 19:16":
    "Crowns the Christ-centered arc of apocalyptic prophecy by declaring Jesus 'King of kings and Lord of lords,' assuring every struggling believer that God's kingdom triumphs forever.",
  "revelation 21:6":
    "Closes Revelation's symbolic tapestry with Christ's gracious invitation to drink freely from the spring of the water of life, highlighting eternal redemption as the ultimate goal of all prophecy."
};

function normalizeLookupRefKey(refStr: string): string {
  const raw = refStr
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[–—\u2013\u2014\u2212]/g, "-")
    .replace(/,\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  const bookMap: Record<string, string> = {
    "exod ": "exodus ",
    "ex ": "exodus ",
    "gen ": "genesis ",
    "lev ": "leviticus ",
    "num ": "numbers ",
    "deut ": "deuteronomy ",
    "josh ": "joshua ",
    "judg ": "judges ",
    "1 sam ": "1 samuel ",
    "2 sam ": "2 samuel ",
    "1 kgs ": "1 kings ",
    "2 kgs ": "2 kings ",
    "1 chron ": "1 chronicles ",
    "2 chron ": "2 chronicles ",
    "1 chr ": "1 chronicles ",
    "2 chr ": "2 chronicles ",
    "neh ": "nehemiah ",
    "esth ": "esther ",
    "ps ": "psalm ",
    "psa ": "psalm ",
    "psalms ": "psalm ",
    "prov ": "proverbs ",
    "eccl ": "ecclesiastes ",
    "isa ": "isaiah ",
    "jer ": "jeremiah ",
    "lam ": "lamentations ",
    "ezek ": "ezekiel ",
    "dan ": "daniel ",
    "hos ": "hosea ",
    "obad ": "obadiah ",
    "mic ": "micah ",
    "nah ": "nahum ",
    "hab ": "habakkuk ",
    "zeph ": "zephaniah ",
    "hag ": "haggai ",
    "zech ": "zechariah ",
    "mal ": "malachi ",
    "matt ": "matthew ",
    "mat ": "matthew ",
    "mk ": "mark ",
    "lk ": "luke ",
    "jn ": "john ",
    "rom ": "romans ",
    "1 cor ": "1 corinthians ",
    "2 cor ": "2 corinthians ",
    "gal ": "galatians ",
    "eph ": "ephesians ",
    "phil ": "philippians ",
    "col ": "colossians ",
    "1 thess ": "1 thessalonians ",
    "2 thess ": "2 thessalonians ",
    "1 tim ": "1 timothy ",
    "2 tim ": "2 timothy ",
    "philem ": "philemon ",
    "heb ": "hebrews ",
    "jas ": "james ",
    "1 pet ": "1 peter ",
    "2 pet ": "2 peter ",
    "rev ": "revelation "
  };
  for (const [abbr, full] of Object.entries(bookMap)) {
    if (raw.startsWith(abbr)) {
      return full + raw.slice(abbr.length);
    }
  }
  return raw;
}

function isVerbatimScriptureSnippet(
  candidate: string,
  quotedSnippets: string[] = []
): boolean {
  const trimmed = String(candidate || "").trim();
  if (trimmed.length < 40) return true;
  const lower = trimmed.toLowerCase();

  // Reject generic fallback filler
  if (
    lower.startsWith("selected in ") ||
    lower.startsWith("quoted in ") ||
    lower.includes("supports today's biblical teaching") ||
    lower.includes("supports today's lesson study") ||
    lower.includes("demonstrates the hermeneutical principle that scripture interprets scripture, revealing how prophetic symbols")
  ) {
    return true;
  }

  // Reject raw verbatim Bible verse quotes (e.g., "He has shown King Nebuchadnezzar what will happen in days to come")
  if (/^[“"‘']/.test(trimmed)) return true;
  if (/\((?:[^)]*,\s*)?(?:niv|kjv|nkjv|esv|nasb|nlt|rsv|nrsv)\)\.?$/i.test(trimmed)) return true;
  if (/[”"’']\s*\([1-3]?\s*[a-z]+\.?\s+\d+:\d+/i.test(trimmed)) return true;

  const normCand = lower.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  for (const q of quotedSnippets) {
    const normQ = q.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    if (normQ.length >= 24 && (normQ.includes(normCand) || normCand.includes(normQ))) {
      return true;
    }
  }
  return false;
}

function collectQuotedSnippetsFromDay(blocks: string[], memoryVerse?: string): string[] {
  const snippets: string[] = [];
  const pool = [...(memoryVerse ? [memoryVerse] : []), ...blocks];
  for (const raw of pool) {
    const clean = String(raw || "").trim();
    if (!clean) continue;
    if (clean.startsWith(">") || clean.startsWith("“") || clean.startsWith("\"")) {
      const sents = clean.replace(/^>\s*/, "").match(/[^.!?]+[.!?]+/g) || [clean];
      sents.forEach((s) => {
        const t = s.trim();
        if (t.length >= 24) snippets.push(t);
      });
    }
    const quoted = clean.match(/[“"][^”"]{24,}[”"]/g) || [];
    quoted.forEach((q) => snippets.push(q));
  }
  return snippets;
}

function buildSpecificScriptureInsight(
  canonicalRef: string,
  dayTitle: string,
  lessonTitle: string,
  quarterlyTitle: string,
  surroundingParagraph: string,
  allDayParagraphs: string[] = [],
  options?: {
    dailySummaryParagraphs?: string[];
    memoryVerse?: string;
    usedExplanations?: Set<string>;
    quotedSnippets?: string[];
  }
): string {
  const normalizedKey = normalizeLookupRefKey(canonicalRef);
  const used = options?.usedExplanations;
  const quotedSnippets =
    options?.quotedSnippets || collectQuotedSnippetsFromDay(allDayParagraphs, options?.memoryVerse);

  const tryRegister = (text: string): string | null => {
    const clean = String(text || "").trim();
    if (!clean) return null;
    const fp = clean.toLowerCase().replace(/[^a-z0-9\s]/g, "").slice(0, 72);
    if (used && used.has(fp)) return null;
    if (used) used.add(fp);
    return clean;
  };

  // 1. Exact curated match first (distinct per reference, never matches Daniel 2:27-28 to Daniel 2:28 via prefix!)
  if (SPECIFIC_SCRIPTURE_THEOLOGICAL_INSIGHTS[normalizedKey]) {
    const accepted = tryRegister(SPECIFIC_SCRIPTURE_THEOLOGICAL_INSIGHTS[normalizedKey]);
    if (accepted) return accepted;
  }

  // 2. Prefix/base match ONLY if it is NOT already used by another reference in the same day
  for (const [knownRef, insight] of Object.entries(SPECIFIC_SCRIPTURE_THEOLOGICAL_INSIGHTS)) {
    if (normalizedKey.startsWith(knownRef) || knownRef.startsWith(normalizedKey)) {
      const accepted = tryRegister(insight);
      if (accepted) return accepted;
    }
  }

  // 3. Search ONLY non-quote lesson commentary sentences discussing this passage (NEVER return verbatim Bible quotes!)
  const candidatePool = [surroundingParagraph, ...allDayParagraphs];
  for (const block of candidatePool) {
    if (!block || isPureScriptureReadingList(block)) continue;
    const trimmedBlock = block.trim();
    if (trimmedBlock.startsWith(">") || trimmedBlock.startsWith("“") || trimmedBlock.startsWith("\"")) continue;
    const sentences = trimmedBlock.replace(/[#*`>]/g, "").match(/[^.!?]+[.!?]+/g) || [];
    for (const rawS of sentences) {
      const s = rawS.trim();
      if (s.length < 40 || s.endsWith("?") || /^Read\s+/i.test(s) || /^See\s+/i.test(s)) continue;
      if (isPureScriptureReadingList(s)) continue;
      if (isVerbatimScriptureSnippet(s, quotedSnippets)) continue;
      const sNorm = normalizeLookupRefKey(s);
      const chapHint = normalizedKey.split(":")[0];
      if (sNorm.includes(normalizedKey) || (chapHint && sNorm.includes(chapHint))) {
        const cleanDay = (dayTitle || lessonTitle || "today's study").trim();
        const framed = `In "${cleanDay}," ${canonicalRef} directly illuminates today's lesson point: ${s}`;
        const accepted = tryRegister(framed);
        if (accepted) return accepted;
      }
    }
  }

  // 4. Tie directly to today's Daily Summary / Core Spiritual Takeaway + surrounding commentary (zero verbatim quotes, zero duplicates)
  const cleanLesson = (dayTitle || lessonTitle || "today's study").trim();
  const cleanWeekly = (lessonTitle || quarterlyTitle || "this week's study").trim();
  const takeawayBlock = (options?.dailySummaryParagraphs || []).find((p) =>
    /^Core Spiritual Takeaway:/i.test(p.trim())
  );
  const takeawayCore = takeawayBlock
    ? takeawayBlock.replace(/^Core Spiritual Takeaway:\s*/i, "").trim()
    : (options?.dailySummaryParagraphs?.[0] || "").trim();
  const takeawayFirstSentence =
    (takeawayCore.match(/[^.!?]+[.!?]+/)?.[0] || "").trim();

  const cleanPara = (surroundingParagraph || "").replace(/[#*`>]/g, "").replace(/\s+/g, " ").trim();
  const paraSentences = (cleanPara.match(/[^.!?]+[.!?]+/g) || [])
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 36 &&
        !/^Read\s+[1-3]?\s*[A-Za-z]+\s+\d+/i.test(s) &&
        !s.endsWith("?") &&
        !isVerbatimScriptureSnippet(s, quotedSnippets)
    );

  for (const usefulSentence of paraSentences) {
    const candidate = `Within "${cleanLesson}," ${canonicalRef} provides a crucial scriptural link to today's summary by demonstrating how ${usefulSentence.charAt(0).toLowerCase()}${usefulSentence.slice(1)}`;
    const accepted = tryRegister(candidate);
    if (accepted) return accepted;
  }

  if (takeawayFirstSentence && !isVerbatimScriptureSnippet(takeawayFirstSentence, quotedSnippets)) {
    const candidate = `In "${cleanLesson}" (${cleanWeekly}), ${canonicalRef} reinforces the core spiritual takeaway by grounding this truth in Scripture: ${takeawayFirstSentence}`;
    const accepted = tryRegister(candidate);
    if (accepted) return accepted;
  }

  const finalFallback = `In "${cleanLesson}" (${cleanWeekly}), ${canonicalRef} contributes an essential biblical witness that expands on today's Daily Summary and Core Spiritual Takeaway.`;
  return tryRegister(finalFallback) || `${canonicalRef} anchors a distinct biblical facet of "${cleanLesson}" within "${cleanWeekly}," connecting Scripture directly to today's core spiritual takeaway.`;
}

function extractDailyScriptureBreakdown(
  dayTitle: string,
  rawContent: any,
  mainParagraphs: string[],
  memoryVerseRef: string,
  lessonTitle: string,
  quarterlyTitle: string = "The Gift of Prophecy",
  egwParagraphs: string[] = [],
  dailySummaryParagraphs: string[] = [],
  memoryVerseTextRaw: string = ""
): DailyScriptureBreakdownItem[] {
  const seen = new Set<string>();
  const usedExplanations = new Set<string>();
  const items: DailyScriptureBreakdownItem[] = [];

  const fullTextBlocks = [dayTitle, ...mainParagraphs, ...egwParagraphs];
  if (typeof rawContent === "string") {
    fullTextBlocks.push(rawContent);
  } else if (Array.isArray(rawContent)) {
    fullTextBlocks.push(...rawContent.map((x) => String(x || "")));
  }

  const quotedSnippets = collectQuotedSnippetsFromDay(fullTextBlocks, memoryVerseTextRaw);

  for (const block of fullTextBlocks) {
    const cleanBlock = String(block || "")
      .replace(/\u00A0/g, " ")
      .replace(/^#+\s*/gm, "")
      .replace(/\*\*/g, "")
      .trim();
    if (!cleanBlock) continue;

    const regex = getScriptureRegex();
    let match: RegExpExecArray | null;
    while ((match = regex.exec(cleanBlock)) !== null) {
      const rawMatch = match[0];
      const canonical = formatStandardReference(rawMatch)
        .replace(/\u00A0/g, " ")
        .replace(/[–—\u2013\u2014\u2212]/g, "-")
        .replace(/\s+/g, " ")
        .trim();

      const key = normalizeLookupRefKey(canonical);
      if (!canonical || seen.has(key)) continue;
      seen.add(key);

      const contextualExplanation = buildSpecificScriptureInsight(
        canonical,
        dayTitle,
        lessonTitle,
        quarterlyTitle,
        cleanBlock,
        fullTextBlocks,
        {
          dailySummaryParagraphs,
          memoryVerse: memoryVerseTextRaw,
          usedExplanations,
          quotedSnippets
        }
      );

      items.push({
        reference: canonical,
        contextualExplanation
      });
    }
  }

  // Ensure the weekly Memory Verse is included if no verses were found or as a foundational anchor
  if (items.length === 0 && memoryVerseRef) {
    const cleanMemRef = formatStandardReference(memoryVerseRef)
      .replace(/[–—\u2013\u2014\u2212]/g, "-")
      .trim();
    items.push({
      reference: cleanMemRef,
      contextualExplanation: buildSpecificScriptureInsight(
        cleanMemRef,
        dayTitle,
        lessonTitle,
        quarterlyTitle,
        dayTitle,
        fullTextBlocks,
        {
          dailySummaryParagraphs,
          memoryVerse: memoryVerseTextRaw,
          usedExplanations,
          quotedSnippets
        }
      )
    });
  }

  return items;
}

const DAILY_SYLLABUS_LOCAL_CACHE_KEY = "stba_daily_syllabus_ai_cache_v3";
type DailySyllabusAiCacheMap = Record<
  string,
  {
    narrativeParagraphs?: string[];
    scriptureInsights?: Record<string, string>;
    updatedAt?: number;
  }
>;

function readLocalDailySyllabusCache(): DailySyllabusAiCacheMap {
  try {
    if (typeof localStorage === "undefined") return {};
    const raw = localStorage.getItem(DAILY_SYLLABUS_LOCAL_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalDailySyllabusCache(cache: DailySyllabusAiCacheMap) {
  try {
    if (typeof localStorage === "undefined") return;
    const keys = Object.keys(cache);
    const trimmed: DailySyllabusAiCacheMap = { ...cache };
    if (keys.length > 35) {
      keys
        .sort((a, b) => Number(trimmed[a]?.updatedAt || 0) - Number(trimmed[b]?.updatedAt || 0))
        .slice(0, keys.length - 35)
        .forEach((k) => delete trimmed[k]);
    }
    localStorage.setItem(DAILY_SYLLABUS_LOCAL_CACHE_KEY, JSON.stringify(trimmed));
  } catch {}
}

export const SyllabusModeView: React.FC<ToolProps> = ({
  report,
  onReferenceChange,
  theme,
  currentPassageRef
}) => {
  const navigate = useNavigate();
  const {
    quarterlyTitle,
    lessonTitle,
    memoryVerse,
    dailyLessons,
    selectedDayIndex,
    setSelectedDayIndex,
    updateDailyLessonStatus,
    markDayInProgressIfNotStarted
  } = useSabbathSchoolStore();

  const isLight = theme === "light";
  const safeDayIndex =
    selectedDayIndex >= 0 && selectedDayIndex < (dailyLessons?.length || 7)
      ? selectedDayIndex
      : 0;
  const activeDay = dailyLessons?.[safeDayIndex] || dailyLessons?.[0];

  const { text: memoryVerseText, reference: memoryVerseRef } = React.useMemo(
    () => parseMemoryVerseTextAndRef(memoryVerse),
    [memoryVerse]
  );

  const { mainParagraphs, egwParagraphs } = React.useMemo(
    () =>
      separateLessonAndEgwNotes(
        activeDay?.content || "",
        (activeDay as any)?.egwNotes
      ),
    [activeDay]
  );

  const baseNarrativeParagraphs = React.useMemo(
    () =>
      buildDailyNarrativeSummary(
        safeDayIndex,
        activeDay?.title || `Day ${safeDayIndex + 1} Study`,
        mainParagraphs,
        lessonTitle || "Sabbath School Study",
        quarterlyTitle || "The Gift of Prophecy",
        egwParagraphs
      ),
    [safeDayIndex, activeDay?.title, mainParagraphs, lessonTitle, quarterlyTitle, egwParagraphs]
  );

  const baseScriptureBreakdown = React.useMemo(
    () =>
      extractDailyScriptureBreakdown(
        activeDay?.title || `Day ${safeDayIndex + 1} Study`,
        activeDay?.content || "",
        mainParagraphs,
        memoryVerseRef,
        lessonTitle || "Sabbath School Study",
        quarterlyTitle || "The Gift of Prophecy",
        egwParagraphs,
        baseNarrativeParagraphs,
        memoryVerse || ""
      ),
    [activeDay?.title, activeDay?.content, mainParagraphs, memoryVerseRef, lessonTitle, quarterlyTitle, egwParagraphs, baseNarrativeParagraphs, memoryVerse, safeDayIndex]
  );

  // Automatically mark viewed day "In Progress" ONLY if currently "Not Started" (NEVER downgrades "Completed")
  useEffect(() => {
    if (activeDay) {
      markDayInProgressIfNotStarted(safeDayIndex);
    }
  }, [safeDayIndex, lessonTitle, activeDay?.title]);

  // Persistent localStorage-backed AI synthesis cache keyed by lesson + day + references signature
  const [aiSyllabusCache, setAiSyllabusCache] = useState<DailySyllabusAiCacheMap>(() =>
    readLocalDailySyllabusCache()
  );

  const refsSignature = baseScriptureBreakdown.map((item) => normalizeLookupRefKey(item.reference)).join("|");
  const cacheKey = `v3::${quarterlyTitle || ""}::${lessonTitle || ""}::${safeDayIndex}::${activeDay?.title || ""}::${refsSignature}`;
  const [isAiSyllabusLoading, setIsAiSyllabusLoading] = useState(false);

  // Keep latest lesson arrays in a ref so day-status updates NEVER cancel an in-flight AI synthesis request
  const latestPayloadRef = React.useRef({
    dayIndex: safeDayIndex,
    dayTitle: activeDay?.title || `Day ${safeDayIndex + 1}`,
    lessonTitle: lessonTitle || "Sabbath School Study",
    quarterlyTitle: quarterlyTitle || "Sabbath School Quarterly",
    memoryVerse: memoryVerse || "",
    paragraphs: [...mainParagraphs, ...egwParagraphs],
    references: baseScriptureBreakdown.map((item) => item.reference)
  });
  latestPayloadRef.current = {
    dayIndex: safeDayIndex,
    dayTitle: activeDay?.title || `Day ${safeDayIndex + 1}`,
    lessonTitle: lessonTitle || "Sabbath School Study",
    quarterlyTitle: quarterlyTitle || "Sabbath School Quarterly",
    memoryVerse: memoryVerse || "",
    paragraphs: [...mainParagraphs, ...egwParagraphs],
    references: baseScriptureBreakdown.map((item) => item.reference)
  };

  useEffect(() => {
    let cancelled = false;
    const existing = aiSyllabusCache[cacheKey];
    if (existing && Array.isArray(existing.narrativeParagraphs) && existing.narrativeParagraphs.length > 0) {
      return;
    }

    const fetchAiSyllabusSynthesis = async () => {
      setIsAiSyllabusLoading(true);
      try {
        const snap = latestPayloadRef.current;
        const cleanParagraphs = snap.paragraphs
          .map((p) => String(p || "").trim())
          .filter((p) => p.length > 18 && !/^significance:?$/i.test(p))
          .slice(0, 24);

        const response = await apiFetch("/api/sabbath/daily-syllabus-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dayIndex: snap.dayIndex,
            dayTitle: snap.dayTitle,
            lessonTitle: snap.lessonTitle,
            quarterlyTitle: snap.quarterlyTitle,
            memoryVerse: snap.memoryVerse,
            paragraphs: cleanParagraphs,
            references: snap.references
          })
        });
        if (!response.ok) return;
        const data = await safeParseResponseJson<{
          aiGenerated?: boolean;
          narrativeParagraphs?: string[];
          scriptureInsights?: Record<string, string>;
        }>(response);
        if (!cancelled && data && data.aiGenerated && (Array.isArray(data.narrativeParagraphs) || data.scriptureInsights)) {
          setAiSyllabusCache((prev) => {
            const next: DailySyllabusAiCacheMap = {
              ...prev,
              [cacheKey]: {
                narrativeParagraphs: data.narrativeParagraphs,
                scriptureInsights: data.scriptureInsights,
                updatedAt: Date.now()
              }
            };
            writeLocalDailySyllabusCache(next);
            return next;
          });
        }
      } catch {} finally {
        if (!cancelled) setIsAiSyllabusLoading(false);
      }
    };

    fetchAiSyllabusSynthesis();
    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  const dailyNarrativeParagraphs = React.useMemo(() => {
    const aiParagraphs = aiSyllabusCache[cacheKey]?.narrativeParagraphs;
    if (Array.isArray(aiParagraphs) && aiParagraphs.length > 0) {
      return aiParagraphs;
    }
    return baseNarrativeParagraphs;
  }, [aiSyllabusCache, cacheKey, baseNarrativeParagraphs]);

  const quotedDaySnippets = React.useMemo(
    () => collectQuotedSnippetsFromDay([...mainParagraphs, ...egwParagraphs], memoryVerse || ""),
    [mainParagraphs, egwParagraphs, memoryVerse]
  );

  const scriptureBreakdown = React.useMemo(() => {
    const aiInsights = aiSyllabusCache[cacheKey]?.scriptureInsights;
    if (!aiInsights) return baseScriptureBreakdown;
    const usedFingerprints = new Set<string>();
    return baseScriptureBreakdown.map((item) => {
      const targetNorm = normalizeLookupRefKey(item.reference);
      const matchedKey = Object.keys(aiInsights).find(
        (k) =>
          k === item.reference ||
          k.toLowerCase() === item.reference.toLowerCase() ||
          normalizeLookupRefKey(k) === targetNorm
      );
      const candidate = (matchedKey ? aiInsights[matchedKey] : "") || "";
      const fp = candidate.toLowerCase().replace(/[^a-z0-9\s]/g, "").slice(0, 72);
      const isValidAiInsight =
        typeof candidate === "string" &&
        !isVerbatimScriptureSnippet(candidate, quotedDaySnippets) &&
        !usedFingerprints.has(fp);
      if (isValidAiInsight) {
        usedFingerprints.add(fp);
      }
      return {
        ...item,
        contextualExplanation: isValidAiInsight ? candidate.trim() : item.contextualExplanation
      };
    });
  }, [aiSyllabusCache, cacheKey, baseScriptureBreakdown, quotedDaySnippets]);

  const handleLocateVerseInBible = (ref: string) => {
    const cleanRef = formatStandardReference(ref);
    const lookup = parseScriptureLookup(cleanRef);
    if (lookup?.startVerse) {
      safeLocalStorageSet("stba_pending_verse_number", String(lookup.startVerse));
    }
    onReferenceChange(cleanRef);
    panelSyncBus.loadPassage(cleanRef, "DailySyllabus");
    if (lookup?.startVerse) {
      setTimeout(() => {
        panelSyncBus.selectVerse(lookup.startVerse, cleanRef, "DailySyllabus");
      }, 120);
    }
  };

  const isDayCompleted = normalizeSabbathDayStatus(activeDay?.status) === "Completed";

  return (
    <div
      id="daily-syllabus-panel"
      style={{ fontFamily: "'Lato', sans-serif", WebkitOverflowScrolling: "touch" }}
      className={`p-4 sm:p-6 space-y-6 h-full overflow-y-auto text-left font-['Lato',sans-serif] not-italic pb-32 md:pb-10 ${
        isLight ? "bg-[#FAF7F2] text-stone-900" : "bg-[#0D1117] text-[#E6EDF2]"
      }`}
    >
      {/* 1. TOP BAR: BACK TO SABBATH SCHOOL BUTTON & MARK DAY COMPLETE */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-4 border-b border-[#C9973A]/30">
        <button
          id="btn-back-to-sabbath-school"
          type="button"
          onClick={() => navigate("/sabbath-school")}
          style={{ fontFamily: "'Lato', sans-serif" }}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-bold not-italic transition-all cursor-pointer shadow-xs ${
            isLight
              ? "bg-white hover:bg-amber-50 text-stone-900 border-[#C9973A]/50 hover:border-[#C9973A]"
              : "bg-[#161F33] hover:bg-[#1E2A44] text-amber-300 border-[#C9973A]/45 hover:border-amber-400"
          }`}
        >
          <ChevronLeft className="w-4 h-4 text-[#C9973A] shrink-0" />
          <span>Back to Sabbath School</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            id="btn-daily-syllabus-complete"
            type="button"
            onClick={() =>
              updateDailyLessonStatus(
                safeDayIndex,
                isDayCompleted ? "In Progress" : "Completed"
              )
            }
            style={{ fontFamily: "'Lato', sans-serif" }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-bold not-italic cursor-pointer transition-all shadow-xs ${
              isDayCompleted
                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
                : isLight
                ? "bg-amber-100/80 border-amber-400 text-amber-950 hover:bg-amber-200/80"
                : "bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{isDayCompleted ? "Day Completed" : "Mark Day Complete"}</span>
          </button>
        </div>
      </div>

      {/* 2. ACTIVE DAY SELECTOR STRIP (Linked to Sabbath School Store) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span
            style={{ fontFamily: "'Lato', sans-serif" }}
            className={`text-xs uppercase tracking-wider font-bold not-italic ${
              isLight ? "text-amber-900" : "text-[#C9973A]"
            }`}
          >
            {quarterlyTitle || "Sabbath School Daily Syllabus"} • {lessonTitle || "Current Lesson"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scroll">
          {(dailyLessons || []).map((day, idx) => {
            const isSelected = idx === safeDayIndex;
            const isThisDayDone = normalizeSabbathDayStatus(day?.status) === "Completed";
            return (
              <button
                key={`syllabus-day-tab-${idx}`}
                type="button"
                onClick={() => {
                  setSelectedDayIndex(idx);
                  markDayInProgressIfNotStarted(idx);
                }}
                style={{ fontFamily: "'Lato', sans-serif" }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold not-italic shrink-0 transition-all cursor-pointer ${
                  isSelected
                    ? "bg-[#C9973A] text-stone-950 border-[#F3CF65] shadow-xs"
                    : isThisDayDone
                    ? isLight
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:border-emerald-500"
                      : "bg-emerald-950/40 text-emerald-300 border-emerald-500/40 hover:border-emerald-400"
                    : isLight
                    ? "bg-white text-stone-700 border-stone-300 hover:border-[#C9973A]"
                    : "bg-[#161B22] text-stone-300 border-stone-800 hover:border-[#C9973A]/50 hover:text-white"
                }`}
              >
                {isThisDayDone && (
                  <CheckCircle2 className={`w-3 h-3 shrink-0 ${isSelected ? "text-stone-950" : "text-emerald-400"}`} />
                )}
                <span>Day {idx + 1}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. MEMORY VERSE SECTION — MUST BE 20px, BOLD, NO ITALICS */}
      <section
        id="daily-syllabus-memory-verse"
        onClick={() => handleLocateVerseInBible(memoryVerseRef)}
        style={{ fontFamily: "'Lato', sans-serif" }}
        className={`p-5 rounded-2xl border transition-all cursor-pointer ${
          isLight
            ? "bg-white border-[#C9973A]/50 shadow-sm hover:border-[#C9973A]"
            : "bg-[#111927] border-[#C9973A]/45 shadow-md hover:border-[#F3CF65]"
        }`}
        title={`Click to locate ${memoryVerseRef} in the Bible Reader`}
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span
            style={{ fontFamily: "'Lato', sans-serif" }}
            className={`text-xs font-bold uppercase tracking-wider not-italic flex items-center gap-1.5 ${
              isLight ? "text-[#8C5209]" : "text-[#F3CF65]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#C9973A] shrink-0" />
            <span>Memory Verse</span>
          </span>
          <span
            style={{ fontFamily: "'Lato', sans-serif" }}
            className={`text-xs font-bold not-italic px-2.5 py-0.5 rounded-md border ${
              isLight
                ? "bg-amber-50 text-amber-950 border-amber-300"
                : "bg-[#1B2840] text-amber-300 border-[#C9973A]/40"
            }`}
          >
            {memoryVerseRef} • Locate in Bible
          </span>
        </div>

        <p
          id="daily-syllabus-memory-verse-text"
          style={{
            fontFamily: "'Lato', sans-serif",
            fontSize: "20px",
            fontWeight: 700,
            fontStyle: "normal",
            lineHeight: 1.5
          }}
          className={`text-[20px] font-bold not-italic leading-normal select-text ${
            isLight ? "text-stone-950" : "text-white"
          }`}
        >
          “{memoryVerseText}” — {memoryVerseRef}
        </p>
      </section>

      {/* 4. LESSON TITLE SECTION — MUST BE 18px */}
      <section
        id="daily-syllabus-lesson-title-section"
        style={{ fontFamily: "'Lato', sans-serif" }}
        className={`p-4 sm:p-5 rounded-2xl border ${
          isLight
            ? "bg-white border-stone-200/90 shadow-2xs"
            : "bg-[#141B26] border-stone-800"
        }`}
      >
        <div className="text-xs font-bold uppercase tracking-wider text-[#C9973A] not-italic mb-1">
          {activeDay?.label || `Day ${safeDayIndex + 1}`} • Active Sabbath School Lesson
        </div>
        <h2
          id="daily-syllabus-lesson-title"
          style={{
            fontFamily: "'Lato', sans-serif",
            fontSize: "18px",
            fontWeight: 700,
            fontStyle: "normal",
            lineHeight: 1.4
          }}
          className={`text-[18px] font-bold not-italic ${
            isLight ? "text-stone-950" : "text-white"
          }`}
        >
          {activeDay?.title || lessonTitle || "Interpreting Prophetic Writings"}
        </h2>
      </section>

      {/* 5. DAILY SUMMARY SECTION — COHESIVE MULTI-SENTENCE NARRATIVE PARAGRAPHS */}
      <section
        id="daily-syllabus-summary-section"
        style={{ fontFamily: "'Lato', sans-serif" }}
        className={`p-5 rounded-2xl border space-y-3 ${
          isLight
            ? "bg-white border-stone-200/90 shadow-2xs"
            : "bg-[#141B26] border-stone-800"
        }`}
      >
        <div className="flex items-center gap-2 border-b pb-2.5 border-[#C9973A]/25">
          <BookOpen className="w-4 h-4 text-[#C9973A] shrink-0" />
          <h3
            style={{
              fontFamily: "'Lato', sans-serif",
              fontSize: "18px",
              fontWeight: 700,
              fontStyle: "normal"
            }}
            className={`text-[18px] font-bold not-italic ${
              isLight ? "text-stone-900" : "text-amber-300"
            }`}
          >
            Daily Summary
          </h3>
        </div>

        <div
          id="daily-syllabus-summary-narrative"
          style={{
            fontFamily: "'Lato', sans-serif",
            fontSize: "18px",
            fontStyle: "normal",
            lineHeight: 1.65
          }}
          className={`space-y-3.5 text-[18px] not-italic select-text ${
            isLight ? "text-stone-800" : "text-stone-200"
          }`}
        >
          {dailyNarrativeParagraphs.map((paragraph, pIdx) => {
            const takeawayPrefix = "Core Spiritual Takeaway:";
            const isTakeaway = paragraph.trim().startsWith(takeawayPrefix);
            const bodyText = isTakeaway
              ? paragraph.trim().slice(takeawayPrefix.length).trim()
              : paragraph;
            return (
              <div key={`daily-summary-paragraph-${pIdx}`} className={isTakeaway ? "pt-2" : undefined}>
                {isTakeaway && (
                  <h4
                    style={{
                      fontFamily: "'Lato', sans-serif",
                      fontSize: "18px",
                      fontWeight: 700,
                      fontStyle: "normal"
                    }}
                    className={`text-[18px] font-bold not-italic mb-1.5 ${
                      isLight ? "text-stone-900" : "text-amber-300"
                    }`}
                  >
                    Core Spiritual Takeaway
                  </h4>
                )}
                <p
                  style={{
                    fontFamily: "'Lato', sans-serif",
                    fontSize: "18px",
                    fontStyle: "normal"
                  }}
                  className="text-[18px] not-italic leading-relaxed"
                >
                  <ScriptureLinkedText text={bodyText} onNavigateRef={handleLocateVerseInBible} />
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. SCRIPTURE BREAKDOWN SECTION — SPECIFIC THEOLOGICAL RELEVANCE INSIGHTS (NO VERBATIM TEXT) */}
      <section
        id="daily-syllabus-scripture-breakdown"
        style={{ fontFamily: "'Lato', sans-serif" }}
        className={`p-5 rounded-2xl border space-y-4 ${
          isLight
            ? "bg-white border-stone-200/90 shadow-2xs"
            : "bg-[#141B26] border-stone-800"
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b pb-2.5 border-[#C9973A]/25">
          <div className="flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-[#C9973A] shrink-0" />
            <h3
              style={{
                fontFamily: "'Lato', sans-serif",
                fontSize: "18px",
                fontWeight: 700,
                fontStyle: "normal"
              }}
              className={`text-[18px] font-bold not-italic ${
                isLight ? "text-stone-900" : "text-amber-300"
              }`}
            >
              Scripture Breakdown ({scriptureBreakdown.length} {scriptureBreakdown.length === 1 ? "Passage" : "Passages"})
            </h3>
          </div>
          {isAiSyllabusLoading && !aiSyllabusCache[cacheKey] && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#C9973A] animate-pulse">
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>Synthesizing theological connections...</span>
            </span>
          )}
        </div>

        <div className="space-y-4">
          {scriptureBreakdown.map((item, idx) => {
            const isCurrentlyActive =
              currentPassageRef &&
              currentPassageRef.toLowerCase().includes(item.reference.toLowerCase());

            return (
              <div
                key={`breakdown-verse-${item.reference}-${idx}`}
                onClick={() => handleLocateVerseInBible(item.reference)}
                style={{
                  fontFamily: "'Lato', sans-serif",
                  fontSize: "18px",
                  fontStyle: "normal"
                }}
                className={`p-4 rounded-xl border transition-all cursor-pointer space-y-2 text-[18px] not-italic ${
                  isCurrentlyActive
                    ? isLight
                      ? "bg-amber-50/90 border-[#C9973A] ring-2 ring-[#C9973A]/30"
                      : "bg-[#1B2840] border-[#F3CF65] ring-2 ring-[#F3CF65]/30"
                    : isLight
                    ? "bg-[#FAF7F2] hover:bg-amber-50/50 border-stone-200 hover:border-[#C9973A]/60"
                    : "bg-[#0E1522] hover:bg-[#162033] border-stone-800 hover:border-[#C9973A]/50"
                }`}
              >
                {/* Reference Header & Locate Trigger */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    style={{
                      fontFamily: "'Lato', sans-serif",
                      fontSize: "18px",
                      fontWeight: 700,
                      fontStyle: "normal"
                    }}
                    className={`inline-flex items-center gap-2 text-[18px] font-bold not-italic ${
                      isLight ? "text-amber-950" : "text-[#F3CF65]"
                    }`}
                  >
                    <BookOpen className="w-4 h-4 text-[#C9973A] shrink-0" />
                    <span>{item.reference}</span>
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleLocateVerseInBible(item.reference);
                    }}
                    style={{ fontFamily: "'Lato', sans-serif" }}
                    className={`px-3 py-1 rounded-lg border text-xs font-bold not-italic transition-all cursor-pointer ${
                      isCurrentlyActive
                        ? "bg-[#C9973A] text-stone-950 border-[#F3CF65]"
                        : isLight
                        ? "bg-white hover:bg-amber-100 text-amber-900 border-amber-300"
                        : "bg-[#162238] hover:bg-[#1F3150] text-amber-300 border-[#C9973A]/40"
                    }`}
                  >
                    {isCurrentlyActive ? "Located in Bible" : "Open & Locate in Bible"}
                  </button>
                </div>

                {/* Specific Theological Insight in the Context of the Day's Lesson */}
                <div
                  style={{
                    fontFamily: "'Lato', sans-serif",
                    fontSize: "18px",
                    fontStyle: "normal",
                    lineHeight: 1.6
                  }}
                  className={`text-[18px] not-italic leading-relaxed select-text pt-0.5 ${
                    isLight ? "text-stone-700" : "text-stone-300"
                  }`}
                >
                  <span className="font-bold text-[#C9973A] mr-1.5">Theological Relevance:</span>
                  <span>{item.contextualExplanation}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

