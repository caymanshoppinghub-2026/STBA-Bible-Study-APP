/**
 * CSMS Interactive Exegetical Coach Engine
 *
 * Manages cross-session comprehension tracking, progressive proficiency tiers
 * (Foundation -> Analytical Apprentice -> Independent Exegete), structured reflection
 * gating, and explicit Historical-Grammatical + Seventh-day Adventist Historicist
 * hermeneutical scaffolding across the 7-step CSMS workflow.
 */

export type CoachProficiencyTier = "foundation" | "developing" | "independent";

export interface CsmsSkillScores {
  historicalGrammatical: number;
  sdaHistoricism: number;
  lexicalPrecision: number;
  typologicalSynthesis: number;
  practicalApplication: number;
}

export interface CsmsCoachingNote {
  reference: string;
  stepNum: number;
  score: number;
  strengths: string;
  growthFocus: string;
  timestamp: string;
}

export interface CsmsDefinedTermEntry {
  term: string;
  definition: string;
  reference: string;
  stepIndex: number;
  timestamp: string;
}

export interface CsmsCoachProfile {
  proficiencyTier: CoachProficiencyTier;
  comprehensionScore: number; // 0-100 rolling score across sessions
  totalEvaluatedSteps: number;
  completedPassages: string[];
  skillScores: CsmsSkillScores;
  recentCoachingNotes: CsmsCoachingNote[];
  definedTermsBank: CsmsDefinedTermEntry[];
  lastUpdated: string;
}

export interface CsmsStepSubmission {
  observation: string;
  keyTerm: string;
  keyTermDefinition: string;
  score: number;
  strengths?: string[];
  growthFocus?: string;
  unlockedAt: string;
}

export interface CsmsPassageProgressState {
  reference: string;
  unlockedUpToStep: number; // 0..6 (0 = Step 1 unlocked only)
  submissions: Record<number, CsmsStepSubmission>;
  updatedAt: string;
}

export interface CsmsEvaluationAssessment {
  comprehensionScore: number; // 0-100 for this submission
  unlocked: boolean;
  strengths: string[];
  growthFocus: string;
  nextPromptHint: string;
  skillKey?: keyof CsmsSkillScores;
}

export interface CsmsStepCurriculum {
  stepIndex: number;
  stepNum: number;
  title: string;
  shortPhase: string;
  methodologyBadge: string;
  hermeneuticalLens: "Historical-Grammatical" | "SDA Historicist" | "Integrated SDA Exegesis";
  principleName: string;
  principleDefinition: string;
  workedDemonstration: string;
  observationLabel: string;
  reflectionPrompt: string;
  observationPlaceholder: string;
  suggestedKeyTerm: string;
  keyTermLabel: string;
  keyTermPrompt: string;
  keyTermPlaceholder: string;
  scaffoldingHint: string;
  targetSkill: keyof CsmsSkillScores;
}

export const TIER_META: Record<
  CoachProficiencyTier,
  {
    label: string;
    shortLabel: string;
    levelNum: number;
    badgeColor: string;
    description: string;
    nextMilestoneHint: string;
  }
> = {
  foundation: {
    label: "Guided Foundation",
    shortLabel: "Tier 1 • Foundation",
    levelNum: 1,
    badgeColor: "amber",
    description:
      "Explicitly teaches and models Historical-Grammatical and Seventh-day Adventist Historicist principles step by step before expecting independent analysis.",
    nextMilestoneHint: "Complete 3+ evaluated reflections with ≥45% comprehension to advance to Analytical Apprentice."
  },
  developing: {
    label: "Analytical Apprentice",
    shortLabel: "Tier 2 • Apprentice",
    levelNum: 2,
    badgeColor: "sky",
    description:
      "Shifts from basic definitions to comparative textual analysis, cross-referencing, and historicist sanctuary connections with lighter coaching cues.",
    nextMilestoneHint: "Complete 7+ evaluated reflections with ≥75% comprehension to unlock Independent Exegete proficiency."
  },
  independent: {
    label: "Independent Exegete",
    shortLabel: "Tier 3 • Independent",
    levelNum: 3,
    badgeColor: "emerald",
    description:
      "Seminary-grade analytical prompts with minimal scaffolding—challenging you to synthesize original context, defend historicist exegesis, and teach others.",
    nextMilestoneHint: "Independent proficiency unlocked — refine precision across new books, prophecies, and doctrinal passages."
  }
};

const PROFILE_STORAGE_PREFIX = "stba_csms_coach_profile_v1_";
const PASSAGE_STORAGE_PREFIX = "stba_csms_passage_state_v1_";

export function normalizePassageKey(reference?: string): string {
  return (reference || "default")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
}

export function createDefaultCoachProfile(): CsmsCoachProfile {
  return {
    proficiencyTier: "foundation",
    comprehensionScore: 0,
    totalEvaluatedSteps: 0,
    completedPassages: [],
    skillScores: {
      historicalGrammatical: 25,
      sdaHistoricism: 25,
      lexicalPrecision: 25,
      typologicalSynthesis: 25,
      practicalApplication: 25
    },
    recentCoachingNotes: [],
    definedTermsBank: [],
    lastUpdated: new Date().toISOString()
  };
}

export function loadCsmsCoachProfile(userKey = "guest"): CsmsCoachProfile {
  try {
    const raw = localStorage.getItem(`${PROFILE_STORAGE_PREFIX}${userKey}`);
    if (!raw) return createDefaultCoachProfile();
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      return {
        ...createDefaultCoachProfile(),
        ...parsed,
        skillScores: {
          ...createDefaultCoachProfile().skillScores,
          ...(parsed.skillScores || {})
        },
        completedPassages: Array.isArray(parsed.completedPassages) ? parsed.completedPassages : [],
        recentCoachingNotes: Array.isArray(parsed.recentCoachingNotes) ? parsed.recentCoachingNotes : [],
        definedTermsBank: Array.isArray(parsed.definedTermsBank) ? parsed.definedTermsBank : []
      };
    }
  } catch {}
  return createDefaultCoachProfile();
}

export function saveCsmsCoachProfile(userKey: string, profile: CsmsCoachProfile): void {
  try {
    localStorage.setItem(`${PROFILE_STORAGE_PREFIX}${userKey || "guest"}`, JSON.stringify(profile));
  } catch {}
}

export function loadCsmsPassageProgress(userKey: string, reference?: string): CsmsPassageProgressState {
  const normRef = normalizePassageKey(reference);
  try {
    const raw = localStorage.getItem(`${PASSAGE_STORAGE_PREFIX}${userKey || "guest"}_${normRef}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          reference: reference || parsed.reference || "default",
          unlockedUpToStep: typeof parsed.unlockedUpToStep === "number" ? parsed.unlockedUpToStep : 0,
          submissions: parsed.submissions && typeof parsed.submissions === "object" ? parsed.submissions : {},
          updatedAt: parsed.updatedAt || new Date().toISOString()
        };
      }
    }
  } catch {}
  return {
    reference: reference || "default",
    unlockedUpToStep: 0,
    submissions: {},
    updatedAt: new Date().toISOString()
  };
}

export function saveCsmsPassageProgress(
  userKey: string,
  reference: string,
  state: CsmsPassageProgressState
): void {
  const normRef = normalizePassageKey(reference);
  try {
    localStorage.setItem(
      `${PASSAGE_STORAGE_PREFIX}${userKey || "guest"}_${normRef}`,
      JSON.stringify({ ...state, updatedAt: new Date().toISOString() })
    );
  } catch {}
}

export function computeProficiencyTier(
  totalEvaluatedSteps: number,
  comprehensionScore: number
): CoachProficiencyTier {
  if (totalEvaluatedSteps >= 7 && comprehensionScore >= 75) {
    return "independent";
  }
  if (totalEvaluatedSteps >= 3 && comprehensionScore >= 45) {
    return "developing";
  }
  return "foundation";
}

/**
 * Validates that a user has actually entered a substantive observation and key-term definition
 * before submitting and unlocking the next stage.
 */
export function validateStepReflection(
  observation: string,
  keyTerm: string,
  keyTermDefinition: string
): { valid: boolean; error?: string } {
  const cleanObs = observation.trim();
  const cleanTerm = keyTerm.trim();
  const cleanDef = keyTermDefinition.trim();

  const obsWords = cleanObs.split(/\s+/).filter(Boolean).length;
  const defWords = cleanDef.split(/\s+/).filter(Boolean).length;

  if (cleanObs.length < 18 || obsWords < 4) {
    return {
      valid: false,
      error: "Write at least one complete observation (4+ words) based directly on the passage before unlocking the next stage."
    };
  }
  if (cleanTerm.length < 2) {
    return {
      valid: false,
      error: "Specify a key biblical or hermeneutical term from this step."
    };
  }
  if (cleanDef.length < 12 || defWords < 3) {
    return {
      valid: false,
      error: `Define "${cleanTerm}" in your own words (at least 3 words) so the coach can assess your comprehension.`
    };
  }
  return { valid: true };
}

/**
 * Deterministic fallback rubric used whenever the AI does not return an explicit JSON assessment block
 * or when operating in offline simulation mode.
 */
export function computeLocalStepAssessment(
  stepIndex: number,
  observation: string,
  keyTerm: string,
  keyTermDefinition: string
): CsmsEvaluationAssessment {
  const obsWords = observation.trim().split(/\s+/).filter(Boolean).length;
  const defWords = keyTermDefinition.trim().split(/\s+/).filter(Boolean).length;
  const combined = `${observation} ${keyTerm} ${keyTermDefinition}`.toLowerCase();

  let score = 58;
  if (obsWords >= 12) score += 10;
  if (obsWords >= 24) score += 8;
  if (defWords >= 8) score += 8;
  if (/\b(context|author|audience|genre|literal|grammar|greek|hebrew|scripture|verse|text)\b/.test(combined)) {
    score += 6;
  }
  if (/\b(sanctuary|covenant|prophec|historic|typolog|controversy|sabbath|gospel|christ|character|law|grace)\b/.test(combined)) {
    score += 6;
  }
  score = Math.min(96, Math.max(50, score));

  const skillMap: Record<number, keyof CsmsSkillScores> = {
    0: "historicalGrammatical",
    1: "historicalGrammatical",
    2: "lexicalPrecision",
    3: "sdaHistoricism",
    4: "practicalApplication",
    5: "typologicalSynthesis",
    6: "practicalApplication"
  };

  return {
    comprehensionScore: score,
    unlocked: true,
    strengths: [
      `Articulated a direct textual observation (${obsWords} words)`,
      `Defined "${keyTerm}" in your own words`
    ],
    growthFocus:
      score >= 80
        ? "Deepen cross-scriptural proof by pairing a supporting verse (Isaiah 28:10)."
        : "Anchor your observation even more tightly to exact words, connectors, and historical context in the text.",
    nextPromptHint: "Advance to the next step and build directly on the textual foundation you established here.",
    skillKey: skillMap[stepIndex] || "historicalGrammatical"
  };
}

/**
 * Updates the persistent cross-session profile after evaluating a reflection step.
 */
export function applyStepEvaluationToProfile(
  userKey: string,
  reference: string,
  stepIndex: number,
  submission: CsmsStepSubmission,
  assessment: CsmsEvaluationAssessment,
  allStepsCompletedForPassage: boolean
): CsmsCoachProfile {
  const prev = loadCsmsCoachProfile(userKey);
  const totalEvaluatedSteps = prev.totalEvaluatedSteps + 1;

  // Weighted rolling comprehension score that adapts smoothly across sessions
  const comprehensionScore =
    prev.totalEvaluatedSteps === 0
      ? assessment.comprehensionScore
      : Math.round(prev.comprehensionScore * 0.68 + assessment.comprehensionScore * 0.32);

  const skillKey: keyof CsmsSkillScores =
    assessment.skillKey ||
    ([
      "historicalGrammatical",
      "historicalGrammatical",
      "lexicalPrecision",
      "sdaHistoricism",
      "practicalApplication",
      "typologicalSynthesis",
      "practicalApplication"
    ][stepIndex] as keyof CsmsSkillScores) ||
    "historicalGrammatical";

  const prevSkillVal = prev.skillScores[skillKey] ?? 25;
  const updatedSkillVal = Math.min(
    100,
    Math.round(prevSkillVal * 0.65 + assessment.comprehensionScore * 0.35)
  );

  const nextSkillScores: CsmsSkillScores = {
    ...prev.skillScores,
    [skillKey]: updatedSkillVal
  };

  const completedPassages = allStepsCompletedForPassage
    ? Array.from(new Set([...prev.completedPassages, reference]))
    : prev.completedPassages;

  const newNote: CsmsCoachingNote = {
    reference,
    stepNum: stepIndex + 1,
    score: assessment.comprehensionScore,
    strengths: (assessment.strengths || []).join("; ") || "Submitted structured textual reflection.",
    growthFocus: assessment.growthFocus || "Continue grounding analysis directly in Scripture.",
    timestamp: new Date().toISOString()
  };

  const newTerm: CsmsDefinedTermEntry = {
    term: submission.keyTerm.trim(),
    definition: submission.keyTermDefinition.trim(),
    reference,
    stepIndex,
    timestamp: new Date().toISOString()
  };

  const filteredTerms = prev.definedTermsBank.filter(
    (t) => !(t.term.toLowerCase() === newTerm.term.toLowerCase() && t.reference === reference)
  );

  const nextProfile: CsmsCoachProfile = {
    proficiencyTier: computeProficiencyTier(totalEvaluatedSteps, comprehensionScore),
    comprehensionScore,
    totalEvaluatedSteps,
    completedPassages,
    skillScores: nextSkillScores,
    recentCoachingNotes: [newNote, ...prev.recentCoachingNotes].slice(0, 8),
    definedTermsBank: [newTerm, ...filteredTerms].slice(0, 40),
    lastUpdated: new Date().toISOString()
  };

  saveCsmsCoachProfile(userKey, nextProfile);
  return nextProfile;
}

/**
 * Extracts a contextual key term from the active passage/report so each step's
 * key-term definition exercise feels anchored to the actual Scripture on screen.
 */
function pickContextualKeyTerm(stepIndex: number, report: any): string {
  const genre = report?.step2?.genre;
  const firstConnector = Array.isArray(report?.step2?.connectors) && report.step2.connectors[0]
    ? String(report.step2.connectors[0]).trim()
    : "";

  switch (stepIndex) {
    case 0:
      return "Exegesis (vs. Eisegesis)";
    case 1:
      return firstConnector
        ? `Semantic Connector ("${firstConnector}") / ${genre || "Literary"} Genre`
        : `${genre || "Literary"} Genre & Textual Structure`;
    case 2:
      return "Historical-Grammatical Context";
    case 3:
      return "SDA Historicism & Biblical Typology";
    case 4:
      return "Covenant Obedience & Faith";
    case 5:
      return "The Great Controversy & Sanctuary Vindication";
    case 6:
      return "Rightly Dividing the Word (Orthotomeo)";
    default:
      return "Sola Scriptura";
  }
}

/**
 * Returns the complete, tier-adapted progressive learning curriculum for any of the 7 CSMS steps.
 * Early phases explicitly define and demonstrate Historical-Grammatical and SDA Historicist
 * principles, scaling down scaffolding and raising analytical rigor as the user advances tiers.
 */
export function getCsmsStepCurriculum(
  stepIndex: number,
  tier: CoachProficiencyTier,
  report: any
): CsmsStepCurriculum {
  const ref = report?.reference || "this passage";
  const genre = report?.step2?.genre || "biblical";
  const suggestedKeyTerm = pickContextualKeyTerm(stepIndex, report);
  const firstConnector = Array.isArray(report?.step2?.connectors) && report.step2.connectors[0]
    ? String(report.step2.connectors[0])
    : "therefore / for / but";

  const steps: CsmsStepCurriculum[] = [
    // STEP 1: READ & LITERAL BASELINES
    {
      stepIndex: 0,
      stepNum: 1,
      title: "Read & Literal Baselines",
      shortPhase: "Step 1 • Read",
      methodologyBadge: "Historical-Grammatical Method",
      hermeneuticalLens: "Historical-Grammatical",
      principleName: "Sola Scriptura & Exegesis vs. Eisegesis",
      principleDefinition:
        "Exegesis (Greek: 'to lead out') extracts the plain, literal meaning the inspired author intended in the text. Eisegesis ('to read into') forces outside assumptions onto Scripture. Under Sola Scriptura, the Bible itself—not tradition or personal feelings—sets the baseline meaning.",
      workedDemonstration: `Demonstration on ${ref}: Before consulting any commentary, read ${ref} aloud twice in parallel translations (e.g., KJV and NKJV). Ask only: "What words are literally on the page—who is speaking, to whom, and what plain action or truth is stated?"`,
      observationLabel:
        tier === "independent"
          ? "Independent Literal Baseline & Structural Thesis"
          : "Your Plain-Text Observation (Before Consulting Commentary)",
      reflectionPrompt:
        tier === "foundation"
          ? `Read ${ref} slowly without jumping to conclusions. In 1–3 sentences, summarize strictly what the text literally says (who is speaking, who is listening, and the main statement).`
          : tier === "developing"
            ? `Compare ${ref} across two translations in the Bible Reader. What exact verbal shifts or repeated words anchor the plain literal baseline of this passage?`
            : `Synthesize the literal grammatical backbone of ${ref} in your own words, identifying any modern assumptions a reader must consciously strip away to avoid eisegesis.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example starter: "In ${ref}, the text literally states that..."`
          : `Record your plain-text observations from ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Key Hermeneutical / Textual Term",
      keyTermPrompt:
        tier === "foundation"
          ? `In your own words, define "${suggestedKeyTerm}"—what is the difference between drawing meaning OUT of ${ref} vs. reading ideas INTO it?`
          : `Define "${suggestedKeyTerm}" precisely and note one concrete safeguard you will use while studying ${ref}.`,
      keyTermPlaceholder: "Write your definition in your own words...",
      scaffoldingHint:
        "Stay anchored to the exact words of the verse. Notice nouns, verbs, and direct commands before asking what they symbolize.",
      targetSkill: "historicalGrammatical"
    },

    // STEP 2: SYSTEMATIC OBSERVATIONS
    {
      stepIndex: 1,
      stepNum: 2,
      title: "Systematic Observations",
      shortPhase: "Step 2 • Observe",
      methodologyBadge: "Historical-Grammatical • Genre & Syntax",
      hermeneuticalLens: "Historical-Grammatical",
      principleName: "Historical-Grammatical Observation (Genre, 5 Ws & Connectors)",
      principleDefinition:
        "The Historical-Grammatical method respects how language and literary genre actually work: historical narrative is read as real history, poetry uses parallelism, epistles build logical arguments via connectors (for, therefore, because, but), and apocalyptic prophecy uses Scripture-defined symbols.",
      workedDemonstration: `Demonstration on ${ref}: Recognizing this as ${genre} writing prevents misreading. Notice logical bridge words (such as "${firstConnector}")—they reveal cause-and-effect, contrasts, or purpose clauses built into the inspired sentence structure.`,
      observationLabel:
        tier === "independent"
          ? "Syntactical Architecture & Genre Analysis"
          : "Your 5 Ws, Genre & Connector Observations",
      reflectionPrompt:
        tier === "foundation"
          ? `Inspect ${ref} like an investigator. Identify (1) the literary genre (${genre}), (2) at least two of the 5 Ws (Who, What, When, Where, Why), and (3) one key connector or repeated word.`
          : tier === "developing"
            ? `Trace the logical flow of ${ref}: how do its semantic connectors (e.g., "${firstConnector}") and ${genre} literary patterns link the clauses into a single argument?`
            : `Analyze the syntactical structure and genre conventions of ${ref}. Explain how misidentifying its genre or ignoring its connectors would distort the passage's theology.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "This is ${genre} text. Who: ... Key connector word '...' connects ... to ..."`
          : `Map the literary genre, clause structure, and connectors in ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Key Structural Term / Connector",
      keyTermPrompt:
        tier === "foundation"
          ? `Define "${suggestedKeyTerm}" in your own words—what grammatical job does it perform inside ${ref}?`
          : `Define "${suggestedKeyTerm}" and explain how it shapes the grammatical relationship between ideas in ${ref}.`,
      keyTermPlaceholder: "Define the connector or literary term...",
      scaffoldingHint:
        "Look for 'hinge' words (therefore, for, because, that, if, but) and repeated verbs—they expose the author's skeleton outline.",
      targetSkill: "historicalGrammatical"
    },

    // STEP 3: GRAMMATICAL & INTENT ROOTS
    {
      stepIndex: 2,
      stepNum: 3,
      title: "Grammatical & Intent Roots",
      shortPhase: "Step 3 • Understand",
      methodologyBadge: "Historical-Grammatical • Authorial Intent & Lexicon",
      hermeneuticalLens: "Historical-Grammatical",
      principleName: "Original Audience, Authorial Intent & Biblical Lexicon",
      principleDefinition:
        "A text cannot mean today what it could never have meant to its inspired author and original audience. Historical-Grammatical study examines the historical setting, covenant background, and original Hebrew/Aramaic/Greek word meanings (via Strong's Word Study) so Scripture's vocabulary governs our definitions.",
      workedDemonstration: `Demonstration on ${ref}: Check the surrounding chapter and click any key word in the Bible Reader to inspect its Hebrew/Greek root in Word Study. Ask: "Why did God inspire this writer to send this exact message to these people at that moment in salvation history?"`,
      observationLabel:
        tier === "independent"
          ? "Authorial Intent & Original-Language Exegesis"
          : "Historical Setting & Original Author's Intent",
      reflectionPrompt:
        tier === "foundation"
          ? `What historical situation or need was the original audience facing in ${ref}, and what specific truth was the inspired author trying to clarify or correct?`
          : tier === "developing"
            ? `Integrate the historical setting of ${ref} with at least one original-language word nuance (use the Word Study tab if helpful). How does this sharpen the author's intended meaning?`
            : `Reconstruct the original historical-covenantal setting and lexical precision of ${ref}. Defend the author's primary intended meaning against common anachronistic readings.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "The original audience was dealing with..., so the author wrote ${ref} to show..."`
          : `Explain the historical setting, authorial intent, and lexical insights for ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Key Biblical / Original-Language Term",
      keyTermPrompt:
        tier === "foundation"
          ? `Define "${suggestedKeyTerm}" (or pick a pivotal word from ${ref} via Word Study) in your own words.`
          : `Define a pivotal Hebrew/Greek or contextual term from ${ref} (or "${suggestedKeyTerm}") and explain why its original sense matters.`,
      keyTermPlaceholder: "Enter your term definition (optional: include Strong's root)...",
      scaffoldingHint:
        "Tip: Click any highlighted word in the left Bible Reader or switch briefly to Word Study to verify its original Hebrew/Greek meaning.",
      targetSkill: "lexicalPrecision"
    },

    // STEP 4: TYPOLOGICAL & HISTORICIST INTERPRETATIONS
    {
      stepIndex: 3,
      stepNum: 4,
      title: "Historicist & Typological Interpretation",
      shortPhase: "Step 4 • Interpret",
      methodologyBadge: "SDA Historicism • Scripture Interprets Scripture",
      hermeneuticalLens: "SDA Historicist",
      principleName: "Seventh-day Adventist Historicism & Biblical Typology",
      principleDefinition:
        "Seventh-day Adventist Historicism interprets biblical prophecy and salvation history as a continuous, unfolding fulfillment from the prophet's day to Christ's Second Coming—rejecting Preterism (locking prophecy solely in the ancient past) and Futurism (pushing everything into an isolated end-time gap). Under Isaiah 28:9–10 ('line upon line'), Scripture defines its own symbols and Old Testament types (sanctuary, sacrifice, covenant) find their antitype in Jesus Christ.",
      workedDemonstration: `Demonstration on ${ref}: Rather than inventing symbolic meanings, compare ${ref} with parallel passages (Cross-References tab). Look for (1) the timeless doctrinal principle, (2) any sanctuary or covenant type fulfilled in Christ, and (3) where it fits along God's continuous historicist timeline of redemption.`,
      observationLabel:
        tier === "independent"
          ? "Historicist & Typological Doctrinal Synthesis"
          : "Your Timeless Principle & SDA Historicist Connection",
      reflectionPrompt:
        tier === "foundation"
          ? `Using "Scripture interprets Scripture" (Isaiah 28:10), what timeless biblical truth or Christ-centered type/symbol appears in ${ref}? How does viewing God's plan as continuous history (SDA Historicism) clarify it?`
          : tier === "developing"
            ? `Pair ${ref} with at least one supporting cross-reference. State the enduring doctrinal principle and trace any typological or historicist sanctuary link fulfilled in Christ's ministry.`
            : `Articulate the theological principle of ${ref} through historic SDA hermeneutics (Tota Scriptura, Historicism, and Sanctuary typology), contrasting it with non-historicist or allegorical distortions.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "The enduring truth in ${ref} is... Comparing it with another verse shows how Christ fulfills..."`
          : `Synthesize the timeless principle, cross-reference proof, and historicist/typological meaning...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Historicist / Typological Principle",
      keyTermPrompt:
        tier === "foundation"
          ? `In your own words, define "${suggestedKeyTerm}"—how does SDA Historicism treat biblical history, prophecy, and Christ-centered types?`
          : `Define "${suggestedKeyTerm}" and contrast how historicist exegesis safeguards ${ref} compared to speculative readings.`,
      keyTermPlaceholder: "Define SDA Historicism / typology in your own words...",
      scaffoldingHint:
        "Remember: In biblical typology, an Old Testament shadow (type—like the Lamb or Sanctuary) always escalates to a greater Christ-centered reality (antitype).",
      targetSkill: "sdaHistoricism"
    },

    // STEP 5: ACTIONABLE APPLICATIONS
    {
      stepIndex: 4,
      stepNum: 5,
      title: "Actionable Applications",
      shortPhase: "Step 5 • Apply",
      methodologyBadge: "Integrated SDA Exegesis • Covenant Discipleship",
      hermeneuticalLens: "Integrated SDA Exegesis",
      principleName: "Grounded Application (Meaning Before Application)",
      principleDefinition:
        "Sound application flows strictly out of accurate exegesis: a passage has one primary author-intended meaning, but many faithful personal applications. Ask what sin it exposes, what promise of grace it offers, and what loving obedience it calls forth by the Spirit's power (James 1:22).",
      workedDemonstration: `Demonstration on ${ref}: Move from "What did it mean?" to "How does this reform my life today?" Separate human legalism from Spirit-empowered covenant obedience rooted in Christ's righteousness.`,
      observationLabel:
        tier === "independent"
          ? "Covenantal Application & Ethical Discernment"
          : "Your Practical Life Application (Sin, Promise, or Command)",
      reflectionPrompt:
        tier === "foundation"
          ? `Based strictly on what ${ref} actually teaches, identify one concrete action for your walk with Christ today: a sin to surrender, a promise to claim, or a command to obey in His strength.`
          : tier === "developing"
            ? `Translate the exegetical principle of ${ref} into concrete daily discipleship—balancing God's enabling grace with faithful obedience to His commandments.`
            : `Formulate a disciplined pastoral application of ${ref} that addresses both personal sanctification and practical church community witness without drifting into legalism or cheap grace.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "Because ${ref} reveals..., one specific step I will practice today is..."`
          : `Write your grounded, Scripture-driven application for ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Key Discipleship Term",
      keyTermPrompt:
        tier === "foundation"
          ? `Define "${suggestedKeyTerm}" in your own words—how do faith and obedience work together in ${ref}?`
          : `Define "${suggestedKeyTerm}" and explain how ${ref} guards against both legalism and lawlessness.`,
      keyTermPlaceholder: "Define the discipleship principle in your own words...",
      scaffoldingHint:
        "Keep your application specific and measurable (e.g., a habit, mindset, prayer step, or act of love this week).",
      targetSkill: "practicalApplication"
    },

    // STEP 6: COSMIC CONTROVERSY LINKS
    {
      stepIndex: 5,
      stepNum: 6,
      title: "Cosmic Controversy Links",
      shortPhase: "Step 6 • Connect",
      methodologyBadge: "SDA Historicist • Great Controversy & Sanctuary",
      hermeneuticalLens: "SDA Historicist",
      principleName: "The Great Controversy Meta-Narrative & Vindication of God",
      principleDefinition:
        "Seventh-day Adventist hermeneutics reads every doctrine within the overarching Great Controversy between Christ and Satan (Genesis 3:15; Revelation 12–14). Satan attacks God's law and character as unjust; every truth of Scripture, the Cross, and Christ's Heavenly Sanctuary ministry vindicates God's justice and self-sacrificing love.",
      workedDemonstration: `Demonstration on ${ref}: Zoom out from the verse to the cosmic battle. Ask: "What misconception about God's character does ${ref} refute, and how does it align with the Three Angels' Messages (Revelation 14:6–12)?"`,
      observationLabel:
        tier === "independent"
          ? "Great Controversy & Sanctuary Character Vindication"
          : "Your Great Controversy & Sanctuary Connection",
      reflectionPrompt:
        tier === "foundation"
          ? `Step back and view ${ref} through the Great Controversy lens: what does this passage reveal about God's loving, just character, and how does it counter Satan's deceptions?`
          : tier === "developing"
            ? `Connect ${ref} to the Great Controversy and either Christ's Heavenly Sanctuary ministry or the Three Angels' Messages (Revelation 14:6–12). How does it vindicate God's government?`
            : `Synthesize how ${ref} functions as a theological witness in the Great Controversy—linking Christ's sanctuary mediation, God's immutable law of love, and end-time remnant endurance.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "In the Great Controversy, ${ref} vindicates God's character by showing..."`
          : `Trace the Great Controversy and sanctuary links in ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Great Controversy / Sanctuary Concept",
      keyTermPrompt:
        tier === "foundation"
          ? `Define "${suggestedKeyTerm}" in your own words—what is the central issue at stake in the cosmic conflict?`
          : `Define "${suggestedKeyTerm}" and show how ${ref} contributes directly to that cosmic vindication.`,
      keyTermPlaceholder: "Explain the Great Controversy or Sanctuary concept...",
      scaffoldingHint:
        "Look for how God's mercy and justice kiss each other (Psalm 85:10) in this passage—never pit God's love against His law.",
      targetSkill: "typologicalSynthesis"
    },

    // STEP 7: DEVOTIONAL REFLECTIONS & TEACHING READINESS
    {
      stepIndex: 6,
      stepNum: 7,
      title: "Devotional Reflections & Synthesis",
      shortPhase: "Step 7 • Reflect",
      methodologyBadge: "Integrated SDA Exegesis • Devotion & Teach It",
      hermeneuticalLens: "Integrated SDA Exegesis",
      principleName: "Transformational Meditation & Reproducible Discipleship",
      principleDefinition:
        "Biblical mastery culminates not in head knowledge alone, but in heartfelt worship (1 Timothy 4:15–16) and faithful discipleship—'rightly dividing the word of truth' (2 Timothy 2:15) so you can teach others who will teach others (2 Timothy 2:2).",
      workedDemonstration: `Demonstration on ${ref}: Distill your entire 6-step exegesis into (1) one personal prayer of surrender and (2) one clear, winsome summary you could share with a friend or Sabbath School class.`,
      observationLabel:
        tier === "independent"
          ? "Executive Exegetical Synthesis & Teaching Appeal"
          : "Your Devotional Takeaway & Teaching Summary",
      reflectionPrompt:
        tier === "foundation"
          ? `Bring your study of ${ref} home: write (1) your personal devotional takeaway or short prayer of surrender, and (2) one clear sentence explaining this passage to a friend.`
          : tier === "developing"
            ? `Distill your entire 7-step exegesis of ${ref} into a cohesive devotional takeaway plus a 2-point mini-outline you could use to teach someone else.`
            : `Compose a concise, reproducible teaching synthesis of ${ref} uniting literal exegesis, Christ-centered historicist significance, and a graceful evangelistic/devotional appeal.`,
      observationPlaceholder:
        tier === "foundation"
          ? `Example: "My devotional takeaway from ${ref} is... If sharing with a friend, I would say..."`
          : `Synthesize your devotional takeaway and teaching summary for ${ref}...`,
      suggestedKeyTerm,
      keyTermLabel: "Define Core Synthesis Term",
      keyTermPrompt:
        tier === "foundation"
          ? `Define "${suggestedKeyTerm}" (2 Timothy 2:15) in your own words—what does it mean to study Scripture faithfully?`
          : `Define "${suggestedKeyTerm}" and explain how this 7-step workflow helped you practice it on ${ref}.`,
      keyTermPlaceholder: "Write your definition in your own words...",
      scaffoldingHint:
        "Imagine explaining the heart of this passage warmly in 60 seconds to someone encountering Scripture for the first time.",
      targetSkill: "practicalApplication"
    }
  ];

  return steps[Math.max(0, Math.min(steps.length - 1, stepIndex))];
}
