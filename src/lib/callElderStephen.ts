import { StudyNote } from '../types/notebook'
import { ensureSupabaseAuth } from './notebookSync'
import { supabase } from './supabase'
import { formatProperElderSpacing, ensureElderStephenOutlineCompletion, isSpecificScopedRequest, extractFirstName } from '../utils/elderSpacing'
import { coalesceFragmentedChatHistory, recombineFragmentedTranscript } from '../utils/dictationBuffer'
import { apiFetch, isAuthRedirectResponse, safeParseResponseJson } from './apiFetch'
import { safeLocalStorageSet } from '../utils/safeStorage'

export interface ChatMessagePayload {
  role: 'user' | 'elder' | 'model'
  text: string
  timestamp?: string
}

export interface DiscipleshipTelemetryDossier {
  academicRank: string
  rankBadge: string
  levelNumber: number
  currentXp: number
  overallMasteryScore: number
  retentionStabilityIndex: number
  currentStreakDays: number
  longestStreakDays: number
  totalStudyMinutes: number
  totalVersesStudied: number
  totalVersesMastered: number
  totalNotesWritten: number
  earnedBadgesCount: number
  totalBadgesCount: number
  isNewUser: boolean
  weakRecallAreas?: Array<{ verse: string; accuracy: number; attempts: number }>
  trackProgressList?: Array<{ trackId: string; trackName: string; completedCount: number; preTestScore?: number }>
}

export interface MasteryStatePayload {
  completedVersesCount: number
  totalVersesCount: number
  completionRate: number
  lastActiveDate: string
  favoriteScriptures: string[]
  dossier?: DiscipleshipTelemetryDossier
}

export interface ElderStephenPayload {
  userId: string
  userName: string
  userTier?: string
  activeTool?: string
  lastPassage?: string
  currentMode: 'Recall' | 'Explain' | 'Teach It' | 'STBA' | 'Syllabus' | 'Sabbath School Studies' | string
  contextSummary?: string
  noteTitle?: string
  noteContent?: string
  masteryState?: MasteryStatePayload
  historyLog: ChatMessagePayload[]
  userAction?: string
  week_number?: number
  reflections?: string
  progress?: any
  passage?: string
  outline?: string
  audience?: string
  verse?: string
  user_explanation?: string
  metric_data?: any
  base_verse?: string
  related_verses?: any[]
  alluded_verses?: Array<{ ref: string; matchedPhrase?: string; allusionReason?: string; description?: string }>
  notes?: string
  sessionMemory?: any
  commentaryMode?: 'prestige' | 'velocity' | 'auto'
  hasWelcomedThisLogin?: boolean
  isReturningLogin?: boolean
}

/**
 * Autocompletes and prepares the unified payload for the Elder Stephen endpoint.
 */
export function buildUnifiedPayload(partial: Partial<ElderStephenPayload>): ElderStephenPayload {
  // 1. Resolve user profile
  let userId = partial.userId || 'guest_berean'
  let userName = extractFirstName(partial.userName, 'Berean')
  
  try {
    const savedProfile = localStorage.getItem('stba_user_profile')
    if (savedProfile) {
      const parsed = JSON.parse(savedProfile)
      if (parsed) {
        if (parsed.uid || parsed.id) userId = parsed.uid || parsed.id
        if (parsed.name || parsed.displayName) userName = extractFirstName(parsed.name || parsed.displayName, 'Berean')
      }
    }
  } catch (e) {
    console.error('Error parsing user profile from localStorage:', e)
  }

  // 2. Resolve default current study mode
  const currentMode = partial.currentMode || 'Explain'

  // 3. Resolve mastery state from local indicators and live stats
  let completedVerses: string[] = []
  try {
    const savedCompleted = localStorage.getItem('stba_completed_verses')
    if (savedCompleted) {
      completedVerses = JSON.parse(savedCompleted)
    }
  } catch (e) {}

  let favoriteScriptures: string[] = []
  try {
    const savedFav = localStorage.getItem('stba_favorite_scriptures')
    if (savedFav) {
      const parsedFav = JSON.parse(savedFav)
      favoriteScriptures = parsedFav.map((s: any) => s.reference || s.text || String(s))
    }
  } catch (e) {}

  // Live Discipleship Telemetry Dossier for Elder Stephen central brain
  let currentStreakDays = 0
  let totalStudySessions = completedVerses.length
  let vaultedCount = 0
  let totalNotesCount = 0
  try {
    const storedStreak = localStorage.getItem('stba_study_streak_count_v2')
    if (storedStreak) currentStreakDays = Math.max(0, parseInt(storedStreak, 10))
    const rawVault = localStorage.getItem('stba_memory_vault_list_v2')
    if (rawVault) {
      const parsedVault = JSON.parse(rawVault)
      if (Array.isArray(parsedVault)) vaultedCount = parsedVault.length
    }
    const rawNotes = localStorage.getItem('stba_notebook_notes_v2')
    if (rawNotes) {
      const parsedNotes = JSON.parse(rawNotes)
      if (Array.isArray(parsedNotes)) totalNotesCount = parsedNotes.length
    }
  } catch (e) {}

  const totalVersesStudied = completedVerses.length
  const vaultScore = vaultedCount > 0 ? Math.min(100, Math.round((vaultedCount / 16) * 100)) : 0
  const recallAccuracyScore = totalVersesStudied > 0 ? 80 : 0
  const trackScore = totalVersesStudied > 0 ? Math.min(100, Math.round((totalVersesStudied / 28) * 100)) : 0
  const doctrineScore = totalVersesStudied > 0 ? Math.min(100, Math.round((totalVersesStudied / 28) * 100)) : 0
  const notebookScore = totalNotesCount > 0 ? Math.min(100, Math.round((totalNotesCount / 10) * 100)) : 0

  const overallMasteryScore = (totalVersesStudied > 0 || totalNotesCount > 0 || vaultedCount > 0)
    ? Math.min(
        99,
        Math.round(
          vaultScore * 0.25 +
          recallAccuracyScore * 0.25 +
          trackScore * 0.20 +
          doctrineScore * 0.15 +
          notebookScore * 0.15
        )
      )
    : 0

  const retentionStabilityIndex = overallMasteryScore > 0 ? Math.min(99, Math.round(overallMasteryScore * 0.98)) : 0
  const totalXp = overallMasteryScore * 45 + totalStudySessions * 35 + vaultedCount * 50
  const levelNumber = Math.min(7, Math.max(1, Math.floor(totalXp / 1200) + 1))
  
  const levelTitles: Record<number, { title: string; badge: string }> = {
    1: { title: "Devout Inquirer", badge: "Level 1 • Initiate" },
    2: { title: "Scriptorium Student", badge: "Level 2 • Disciple" },
    3: { title: "Sanctuary Scribe", badge: "Level 3 • Researcher" },
    4: { title: "Noble Berean Scholar", badge: "Level 4 • Exegete" },
    5: { title: "Covenant Instructor", badge: "Level 5 • Teacher" },
    6: { title: "Three Angels' Herald", badge: "Level 6 • Evangelist" },
    7: { title: "Master Exegete & Elder", badge: "Level 7 • Master" }
  }
  const currentRank = levelTitles[levelNumber] || levelTitles[1]

  const earnedBadgesCount =
    (totalStudySessions >= 1 ? 1 : 0) +
    (currentStreakDays >= 7 ? 1 : 0) +
    (currentStreakDays >= 14 ? 1 : 0) +
    (totalVersesStudied >= 9 ? 1 : 0) +
    (totalVersesStudied >= 8 ? 1 : 0) +
    (totalVersesStudied >= 3 ? 1 : 0) +
    (vaultedCount >= 10 ? 1 : 0)

  const dossier: DiscipleshipTelemetryDossier = {
    academicRank: currentRank.title,
    rankBadge: currentRank.badge,
    levelNumber,
    currentXp: totalXp % 1200,
    overallMasteryScore,
    retentionStabilityIndex,
    currentStreakDays,
    longestStreakDays: currentStreakDays,
    totalStudyMinutes: totalStudySessions * 15 + currentStreakDays * 10,
    totalVersesStudied,
    totalVersesMastered: vaultedCount,
    totalNotesWritten: totalNotesCount,
    earnedBadgesCount,
    totalBadgesCount: 10,
    isNewUser: totalVersesStudied === 0 && totalNotesCount === 0 && vaultedCount === 0
  }

  const defaultMastery: MasteryStatePayload = {
    completedVersesCount: completedVerses.length,
    totalVersesCount: 28, // STBA standard doctrinal primary verses
    completionRate: completedVerses.length > 0 ? Math.round((completedVerses.length / 28) * 100) : 0,
    lastActiveDate: new Date().toISOString().split('T')[0],
    favoriteScriptures,
    dossier
  }

  let sessionMemory: any = null;
  try {
    const savedMemory = localStorage.getItem('stba_elder_stephen_memory_v2');
    if (savedMemory) {
      sessionMemory = JSON.parse(savedMemory);
    }
    const persistentState = localStorage.getItem('stba_elder_stephen_persistent_state_v2');
    if (persistentState) {
      const parsedState = JSON.parse(persistentState);
      if (parsedState && parsedState.studyFlow) {
        sessionMemory = {
          ...sessionMemory,
          studyFlow: parsedState.studyFlow,
          currentTopic: parsedState.studyFlow.currentTopic,
          currentPassage: parsedState.studyFlow.currentPassage,
          currentDocTitle: parsedState.documentContext?.title || parsedState.studyFlow.currentTopic
        };
      }
    }
  } catch (e) {
    console.error('Error loading session memory in payload builder:', e);
  }

  const resolvedTitle = partial.noteTitle || sessionMemory?.currentDocTitle || sessionMemory?.currentTopic || '';
  const resolvedPassage = partial.passage || sessionMemory?.currentPassage || '';
  const userTier = partial.userTier || localStorage.getItem('stba_user_tier') || 'Noble Berean';
  const activeTool = partial.activeTool || 'Bible Reader';
  const lastPassage = partial.lastPassage || localStorage.getItem('stba_last_studied_passage') || '';

  const loginWelcomeIdentity = String(userId || "guest_berean").toLowerCase().trim();
  let hasWelcomedThisLogin = partial.hasWelcomedThisLogin;
  let isReturningLogin = partial.isReturningLogin;
  try {
    if (hasWelcomedThisLogin === undefined) {
      const welcomedFor = localStorage.getItem("stba_elder_welcomed_login_session_v1") || "";
      hasWelcomedThisLogin = welcomedFor === loginWelcomeIdentity;
    }
    if (isReturningLogin === undefined) {
      isReturningLogin = localStorage.getItem("stba_elder_has_ever_welcomed_v1") === "true";
    }
  } catch {
    hasWelcomedThisLogin = Boolean(hasWelcomedThisLogin);
    isReturningLogin = Boolean(isReturningLogin);
  }

  const coalescedHistory = coalesceFragmentedChatHistory(partial.historyLog || []);
  const precedingUserTurn = [...coalescedHistory].reverse().find(m => m.role === 'user')?.text;

  return {
    userId,
    userName,
    userTier,
    activeTool,
    lastPassage,
    currentMode,
    contextSummary: partial.contextSummary || (sessionMemory?.studyFlow ? `Active Study Flow: [${sessionMemory.studyFlow.currentMode}] ${sessionMemory.studyFlow.currentTopic} (${sessionMemory.studyFlow.currentPassage})` : ''),
    noteTitle: resolvedTitle,
    noteContent: partial.noteContent || '',
    masteryState: partial.masteryState || defaultMastery,
    historyLog: coalescedHistory,
    userAction: partial.userAction ? recombineFragmentedTranscript(partial.userAction, precedingUserTurn) : '',
    week_number: partial.week_number,
    reflections: partial.reflections ? recombineFragmentedTranscript(partial.reflections, precedingUserTurn) : partial.reflections,
    progress: partial.progress,
    passage: resolvedPassage,
    outline: partial.outline,
    audience: partial.audience,
    verse: partial.verse || resolvedPassage,
    user_explanation: partial.user_explanation ? recombineFragmentedTranscript(partial.user_explanation, precedingUserTurn) : partial.user_explanation,
    metric_data: partial.metric_data,
    base_verse: partial.base_verse || resolvedPassage,
    related_verses: partial.related_verses,
    alluded_verses: partial.alluded_verses,
    notes: partial.notes,
    sessionMemory: partial.sessionMemory || sessionMemory,
    commentaryMode: partial.commentaryMode,
    hasWelcomedThisLogin,
    isReturningLogin
  }
}

function recordSessionObservation(passage: string, observation: string) {
  if (!passage || !observation) return;
  try {
    const STORAGE_KEY = "stba_elder_stephen_memory_v2";
    const saved = localStorage.getItem(STORAGE_KEY);
    const memory = saved ? JSON.parse(saved) : {};
    if (!memory.previousObservations) {
      memory.previousObservations = {};
    }
    const list = memory.previousObservations[passage] || [];
    if (!list.includes(observation) && observation.trim().length > 3) {
      memory.previousObservations[passage] = [...list, observation.trim()];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
    }
  } catch (e) {
    console.error("Failed to automatically record session observation:", e);
  }
}

/**
 * Send the unified payload to the server-side Elder Stephen AI backend.
 */
export async function callElderStephen(partialPayload: Partial<ElderStephenPayload>): Promise<{ text: string; commentaryMode?: 'prestige' | 'velocity'; modeUsed?: 'prestige' | 'velocity'; latencyMs?: number }> {
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const payload = buildUnifiedPayload(partialPayload)

  // Fast < 10ms pre-flight: read cached track_progress synchronously from localStorage
  // and refresh Supabase asynchronously in the background without blocking AI trigger dispatch
  if (!payload.progress) {
    try {
      const cachedProgress = localStorage.getItem('stba_cached_track_progress')
      if (cachedProgress) {
        payload.progress = JSON.parse(cachedProgress)
      }
    } catch (e) {}

    // Non-blocking background sync to keep cache fresh for subsequent turns
    Promise.resolve()
      .then(async () => {
        const sbUser = await ensureSupabaseAuth()
        if (sbUser) {
          const { data, error } = await supabase
            .from('track_progress')
            .select('*')
            .eq('user_id', sbUser.id)
          if (!error && data) {
            localStorage.setItem('stba_cached_track_progress', JSON.stringify(data))
          }
        }
      })
      .catch(() => {})
  }

  // Auto-record active user reflections, observations, explanations, and thoughts
  const currentPassage = payload.passage || payload.base_verse || payload.verse || (payload.sessionMemory && payload.sessionMemory.currentPassage) || "General Study";

  if (currentPassage && currentPassage !== "General Study") {
    if (payload.user_explanation) {
      recordSessionObservation(currentPassage, `User Explanation: ${payload.user_explanation}`);
    }
    if (payload.notes) {
      recordSessionObservation(currentPassage, `Study Notes: ${payload.notes}`);
    }
    if (payload.reflections) {
      recordSessionObservation(currentPassage, `User Reflections: ${payload.reflections}`);
    }
    if (payload.historyLog && payload.historyLog.length > 0) {
      const lastUserMsg = [...payload.historyLog].reverse().find(msg => msg.role === 'user');
      if (lastUserMsg && lastUserMsg.text) {
        const cleanText = lastUserMsg.text.trim();
        if (cleanText.length > 5 && !['hello', 'hi', 'start', 'next', 'yes', 'no'].includes(cleanText.toLowerCase())) {
          recordSessionObservation(currentPassage, `Chat Observation: ${cleanText}`);
        }
      }
    }
  }

  // Call the production full-stack endpoint with 25000ms AbortController guard & resilient offline fallback
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 60000)

    const response = await apiFetch('/api/elder-stephen', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    })
    clearTimeout(timeoutId)

    if (response.ok && !isAuthRedirectResponse(response)) {
      const data = await safeParseResponseJson<any>(response)
      if (data && data.text) {
        const isSpecific = isSpecificScopedRequest(payload.userAction || payload.user_explanation || payload.passage);
        if (!isSpecific) {
          data.text = ensureElderStephenOutlineCompletion(data.text, payload.passage || payload.base_verse || payload.verse, payload.noteTitle, payload.userAction);
        }
        data.text = formatProperElderSpacing(data.text)
        if (payload.userAction !== "cross_reference" && payload.currentMode !== "Sabbath School Studies" && payload.currentMode !== "Syllabus") {
          const loginWelcomeIdentity = String(payload.userId || "guest_berean").toLowerCase().trim();
          safeLocalStorageSet("stba_elder_welcomed_login_session_v1", loginWelcomeIdentity);
          safeLocalStorageSet("stba_elder_has_ever_welcomed_v1", "true");
        }
        const elapsed = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime)
        return {
          ...data,
          latencyMs: data.latencyMs ?? elapsed
        }
      }
    }
  } catch (netErr) {
    console.info("[ElderStephen] Network connection or timeout fallback engaged:", netErr)
  }

  // Graceful offline pastoral fallback response (SDA doctrinally aligned)
  const mode = payload.currentMode || 'Explain'
  const name = payload.userName || 'Berean'
  const title = payload.noteTitle || 'the Scriptures'
  const isSpecific = isSpecificScopedRequest(payload.userAction || payload.user_explanation);
  
  if (isSpecific) {
    const userPrompt = (payload.userAction || payload.user_explanation || "").toLowerCase();
    let directAnswer = "";
    if (userPrompt.includes("first line") || userPrompt.includes("first sentence")) {
      directAnswer = `* **First Line Analysis (${title})**: The opening statement anchors our study directly in God's divine revelation. He initiates fellowship with us, speaking through His Word to ground our faith and guide our steps.`;
    } else if (userPrompt.includes("single concept") || userPrompt.includes("concept")) {
      directAnswer = `* **Concept Analysis (${title})**: In Seventh-day Adventist theology, this truth reveals Christ's character of love in the Great Controversy, pointing to His high-priestly ministry and the harmony of God's holy law with His saving grace.`;
    } else {
      directAnswer = `* **Pastoral Answer (${title})**: In God's Word, this truth points us directly to Jesus Christ, rightly dividing the word of truth (*2 Timothy 2:15*) and providing practical spiritual strength for today.`;
    }
    return {
      text: formatProperElderSpacing(directAnswer),
      commentaryMode: 'velocity'
    };
  }

  const resolvedMode: 'prestige' | 'velocity' = payload.commentaryMode === 'velocity' ? 'velocity' : 'prestige'

  if (mode === 'Sabbath School Studies' || mode === 'Syllabus') {
    const coreRef = payload.passage || payload.base_verse || payload.verse || '2 Timothy 2:15; Revelation 14:12'
    return {
      text: formatProperElderSpacing(
`### 1. Anchored in This Week's Sabbath School Lesson (*${title}*)
* This week's Sabbath School study calls us to examine God's revealed truth within the Seventh-day Adventist framework of the Great Controversy and Christ's heavenly sanctuary ministry, grounding every conviction in the plain testimony of the Word.

### 2. Core Scriptures & Theological Importance (*${coreRef}*)
* **Scriptural Foundation**: Comparing Scripture with Scripture (*Isaiah 28:9–10*, *2 Timothy 2:15*), the core passages of this lesson reveal how God's unchanging moral law and His saving grace harmonize in Jesus Christ (*Hebrews 8:1–2*, *Revelation 14:12*).
* These texts underscore the eternal importance of the passage by pointing us to Christ as our High Priest, Mediator, and Living Word.

### 3. Relevance to Our Daily Walk
* **Living the Lesson Today**: Allow the truths of *${title}* to shape your thoughts, prayers, and choices today—walking in humble obedience, resting in Christ's imputed and imparted righteousness, and sharing His present truth with those around you.`
      ),
      commentaryMode: resolvedMode
    }
  }

  if (resolvedMode === 'velocity') {
    return {
      text: formatProperElderSpacing(
`### Biblical Meaning & Context
* In pondering *${title}*, remember that Christ is always our central guide and anchor. As *Psalm 119:105* tells us, “Thy word is a lamp unto my feet, and a light unto my path.”
* When we bring our inquiries to Him with prayerful sincerity, the Holy Spirit brings clarity and lasting peace.

### Document Continuity & Takeaway
* Walk in the light you have received today, and trust His gentle leading as truth unfolds line upon line (*Isaiah 28:10*).`
      ),
      commentaryMode: 'velocity'
    }
  }

  if (mode === 'Recall') {
    return {
      text: formatProperElderSpacing(
`**Active Recall Reflection**

Greetings, Brother ${name}. When committing God's Word to memory, remember:

* **Anchor Text**: *Psalm 119:11* — “Thy word have I hid in mine heart, that I might not sin against thee.”
* **Key Principle**: Active retrieval strengthens mental pathways and shields against spiritual drift.

Take a moment to recall the main themes of *${title}* without consulting your notes, and write out your key takeaway.`
      ),
      commentaryMode: 'prestige'
    }
  } else if (mode === 'Teach It') {
    return {
      text: formatProperElderSpacing(
`**Teaching Framework**

Shalom, Brother ${name}. Preparing to instruct others is a sacred calling:

* **Scripture Foundation**: *2 Timothy 2:2* — “And the things that thou hast heard of me among many witnesses, the same commit thou to faithful men, who shall be able to teach others also.”
* **Structure**: 1. Context & Background → 2. Central Gospel Truth → 3. Modern Application & Appeal.

Outline your main teaching points for *${title}* in simple, accessible language.`
      ),
      commentaryMode: 'prestige'
    }
  } else if (mode === 'Sabbath School Studies' || mode === 'Syllabus') {
    return {
      text: formatProperElderSpacing(
        `In **${title}**, Scripture reveals how God's holy law and redeeming grace unite in Christ's heavenly sanctuary ministry (*Hebrews 8:1-2*). Trusting His righteousness equips us to keep the commandments of God and the faith of Jesus (*Revelation 14:12*).`
      ),
      commentaryMode: 'velocity'
    }
  } else {
    return {
      text: formatProperElderSpacing(
`**Scriptural Exegesis & Pastoral Insight**

Dear Brother ${name}, studying *${title}* anchors our faith securely upon Christ the Rock.

* **Hermeneutic Principle**: *Sola Scriptura* — Scripture is its own interpreter (*2 Peter 1:20-21*).
* **Sanctuary Harmony**: Every line of prophetic truth points to Jesus Christ in the heavenly sanctuary.

How do you see this truth applying to your personal spiritual walk today?`
      ),
      commentaryMode: 'prestige'
    }
  }
}

/**
 * Connector handler that receives the STBA Brain AI-produced JSON payload,
 * forwards it directly to callElderStephen, and outputs the final pastoral response.
 */
export async function handleSTBABrainIntegration(
  stbaBrainOutput: Partial<ElderStephenPayload>,
  updateUiCallback: (mentorResponseText: string) => void,
  onErrorCallback?: (errorMessage: string) => void
): Promise<{ text: string } | null> {
  try {
    // 1. Forward the structural payload directly to the server-side API proxy
    const result = await callElderStephen(stbaBrainOutput);

    // 2. Update the visual UI state with the returned mentor response
    if (result && result.text) {
      updateUiCallback(result.text);
      return result;
    }
    
    throw new Error("No text response returned from the mentor study server.");
  } catch (error: any) {
    console.error("STBA Brain Integration hand-off failed:", error);
    if (onErrorCallback) {
      onErrorCallback(error?.message || "Underlying network or parsing issue occurred.");
    }
    return null;
  }
}

