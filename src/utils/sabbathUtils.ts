/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SeparatedContent {
  mainParagraphs: string[];
  egwParagraphs: string[];
}

/**
 * Decodes HTML entities commonly found in scraped Sabbath School curriculum.
 */
export function decodeHtmlEntities(str: string): string {
  if (!str) return "";
  return str
    .replace(/&nbsp;/g, " ")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&rdquo;/g, "”")
    .replace(/&ldquo;/g, "“")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&hellip;/g, "…")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#8217;/g, "’")
    .replace(/&#8216;/g, "‘")
    .replace(/&#8220;/g, "“")
    .replace(/&#8221;/g, "”")
    .replace(/&#8212;/g, "—")
    .replace(/&#8211;/g, "–");
}

/**
 * Cleans, refines, and formats raw paragraph text into clear, readable paragraphs and sentences.
 * Splits runaway blocks into natural 2-4 sentence reading sections for optimal cognitive focus.
 */
export function reformatParagraphText(rawText: string): string[] {
  if (!rawText) return [];

  const decoded = decodeHtmlEntities(rawText).trim();
  if (!decoded) return [];

  // Check if this block is a markdown header
  if (decoded.startsWith("#")) {
    return [decoded];
  }

  // Check if this block is a blockquote
  if (decoded.startsWith(">")) {
    return [removeScriptureAbbreviationPeriods(decoded)];
  }

  // Strip periods from scripture book abbreviations first so sentence splitters and parsers recognize verses cleanly
  let cleaned = removeScriptureAbbreviationPeriods(decoded)
    .replace(/([.?!])([A-Z0-9“"’'])/g, "$1 $2")
    .replace(/([,;])([A-Za-z])/g, "$1 $2")
    .replace(/(\d+)\s*:\s*(\d+)/g, "$1:$2")
    .replace(/\s+/g, " ")
    .trim();

  // If already reasonable length (under 380 chars), keep as one clean paragraph
  if (cleaned.length <= 380) {
    return [cleaned];
  }

  // Split into sentences on full stops, question marks, and exclamation marks
  const sentenceMatches = cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  if (!sentenceMatches || sentenceMatches.length <= 2) {
    return [cleaned];
  }

  const resultParagraphs: string[] = [];
  let currentGroup: string[] = [];
  let currentLength = 0;

  for (const sentence of sentenceMatches) {
    const sTrimmed = sentence.trim();
    if (!sTrimmed) continue;

    currentGroup.push(sTrimmed);
    currentLength += sTrimmed.length;

    // Group 2 to 3 sentences or ~280-380 characters per paragraph
    if (currentGroup.length >= 3 || currentLength >= 320) {
      resultParagraphs.push(currentGroup.join(" "));
      currentGroup = [];
      currentLength = 0;
    }
  }

  if (currentGroup.length > 0) {
    if (resultParagraphs.length > 0 && currentGroup.length === 1 && currentLength < 100) {
      // Append small orphan sentence to the previous paragraph
      resultParagraphs[resultParagraphs.length - 1] += ` ${currentGroup.join(" ")}`;
    } else {
      resultParagraphs.push(currentGroup.join(" "));
    }
  }

  return resultParagraphs;
}

/**
 * Enhances sentence structure, quotation formatting, and book citations for Ellen White notes.
 */
export function formatEgwNoteSentenceStructure(rawNote: string): {
  quote: string;
  source: string;
  formattedParagraphs: string[];
} {
  if (!rawNote || !rawNote.trim()) {
    return { quote: "", source: "Ellen G. White", formattedParagraphs: [] };
  }

  let text = decodeHtmlEntities(rawNote)
    .replace(/^Supplemental EGW Notes\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  let source = "Ellen G. White";

  // Check for citation dash at the end of the note (—Book Title, p. 123)
  const emDashPos = text.lastIndexOf("—");
  const enDashPos = text.lastIndexOf("–");
  const hyphenPos = text.lastIndexOf(" - ");
  const dashPos = emDashPos !== -1 ? emDashPos : (enDashPos !== -1 ? enDashPos : hyphenPos);

  if (dashPos !== -1 && dashPos > text.length - 180) {
    source = text.substring(dashPos + 1).replace(/^-\s*/, "").trim();
    text = text.substring(0, dashPos).trim();
  }

  // Strip periods from scripture book abbreviations first, then fix punctuation spacing
  text = removeScriptureAbbreviationPeriods(text)
    .replace(/([.?!])([A-Z“"’'])/g, "$1 $2")
    .replace(/([,;])([A-Za-z])/g, "$1 $2")
    .replace(/(\d+)\s*:\s*(\d+)/g, "$1:$2")
    .trim();

  // Ensure initial letter is capitalized if starting a sentence
  if (text.length > 0 && /^[a-z]/.test(text)) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Ensure terminal punctuation before citation
  if (text && !/[.!?,”"]$/.test(text)) {
    text += ".";
  }

  const formattedParagraphs = reformatParagraphText(text);

  return {
    quote: text,
    source,
    formattedParagraphs
  };
}

/**
 * Splits Ellen White quotes into smaller, more readable 2-3 sentence paragraph sections
 * as requested to avoid dense walls of text and improve readability.
 */
export function formatEgwParagraphChunks(rawQuote: string): string[] {
  if (!rawQuote || !rawQuote.trim()) return [];

  const clean = removeScriptureAbbreviationPeriods(decodeHtmlEntities(rawQuote).trim());

  // If explicit newlines already exist, honor them
  if (clean.includes("\n")) {
    const rawParas = clean
      .split(/\n+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (rawParas.length > 1) {
      return rawParas;
    }
  }

  // If already concise (under 240 chars), return single paragraph
  if (clean.length <= 240) {
    return [clean];
  }

  // Split into sentences on full stops, question marks, exclamation marks
  const sentences = clean.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g);
  if (!sentences || sentences.length <= 2) {
    return [clean];
  }

  const resultParagraphs: string[] = [];
  let currentGroup: string[] = [];
  let currentLen = 0;

  for (const sentence of sentences) {
    const sTrimmed = sentence.trim();
    if (!sTrimmed) continue;

    currentGroup.push(sTrimmed);
    currentLen += sTrimmed.length;

    // Group 2 to 3 sentences or ~200-280 characters per paragraph
    if (currentGroup.length >= 3 || currentLen >= 240) {
      resultParagraphs.push(currentGroup.join(" "));
      currentGroup = [];
      currentLen = 0;
    }
  }

  if (currentGroup.length > 0) {
    if (resultParagraphs.length > 0 && currentGroup.length === 1 && currentLen < 100) {
      resultParagraphs[resultParagraphs.length - 1] += ` ${currentGroup.join(" ")}`;
    } else {
      resultParagraphs.push(currentGroup.join(" "));
    }
  }

  return resultParagraphs;
}

export const SCRIPTURE_BOOKS_PATTERN =
  "Genesis|Gen|Exodus|Exod?|Exo|Ex|Leviticus|Lev|Le|Numbers|Num|Nu|Deuteronomy|Deut|Deu|Dt|" +
  "Joshua|Josh|Jos|Judges|Judg|Jdg|Jdgs|Ruth|Rth|Ru|" +
  "1\\s*Samuel|2\\s*Samuel|1\\s*Sam|2\\s*Sam|1\\s*Sa|2\\s*Sa|1\\s*Kings|2\\s*Kings|1\\s*Kgs|2\\s*Kgs|1\\s*Ki|2\\s*Ki|" +
  "1\\s*Chronicles|2\\s*Chronicles|1\\s*Chron?|2\\s*Chron?|1\\s*Chr|2\\s*Chr|1\\s*Ch|2\\s*Ch|" +
  "Ezra|Ezr|Nehemiah|Neh|Ne|Esther|Esth|Est|Job|Jb|" +
  "Psalms?|Psa|Ps|Proverbs|Prov|Pro|Pr|Ecclesiastes|Eccles|Eccl|Ecc|Ec|Qoh|" +
  "Song\\s+of\\s+(?:Solomon|Songs)|Song|Canticles|Cant|" +
  "Isaiah|Isa|Is|Jeremiah|Jer|Je|Lamentations|Lam|La|Ezekiel|Ezek|Eze|Ezk|Daniel|Dan|Da|" +
  "Hosea|Hos|Ho|Joel|Joe|Jl|Amos|Am|Obadiah|Obad|Ob|Jonah|Jon|Jnh|Micah|Mic|Nahum|Nah|Na|" +
  "Habakkuk|Hab|Zephaniah|Zeph|Zep|Haggai|Hag|Zechariah|Zech|Zec|Malachi|Mal|" +
  "Matthew|Matt?|Mat|Mt|Mark|Mrk|Mk|Luke|Luk|Lk|John|Joh|Jhn|Jn|Acts|Act|Ac|Romans|Rom|Ro|" +
  "1\\s*Corinthians|2\\s*Corinthians|1\\s*Cor|2\\s*Cor|1\\s*Co|2\\s*Co|" +
  "Galatians|Gal|Ga|Ephesians|Ephes|Eph|Philippians|Phil|Php|Pp|Colossians|Col|" +
  "1\\s*Thessalonians|2\\s*Thessalonians|1\\s*Thess|2\\s*Thess|1\\s*Th|2\\s*Th|" +
  "1\\s*Timothy|2\\s*Timothy|1\\s*Tim|2\\s*Tim|1\\s*Ti|2\\s*Ti|Titus|Tit|Ti|Philemon|Philem|Phm|Hebrews|Heb|He|" +
  "James|Jas|Jm|1\\s*Peter|2\\s*Peter|1\\s*Pet|2\\s*Pet|1\\s*Pe|2\\s*Pe|1\\s*P|2\\s*P|" +
  "1\\s*John|2\\s*John|3\\s*John|1\\s*Joh|2\\s*Joh|3\\s*Joh|1\\s*Jn|2\\s*Jn|3\\s*Jn|1\\s*Jo|2\\s*Jo|3\\s*Jo|" +
  "Jude|Jud|Revelation|Revel|Rev|Re";

/**
 * Removes periods from all scripture book abbreviations (e.g. "Matt. 16:13" -> "Matt 16:13",
 * "1 Cor. 14:3" -> "1 Cor 14:3", "Exod. 17:14" -> "Exod 17:14", "2 Tim. 3:16" -> "2 Tim 3:16")
 * and normalizes chapter:verse colon spacing so the parser can accurately identify and retrieve verses.
 */
export function removeScriptureAbbreviationPeriods(text: string): string {
  if (!text || typeof text !== "string") return "";
  const bookAbbrPeriodRegex = new RegExp(
    `(\\b(?:[1-3][\\s\\u00A0]*)?(?:${SCRIPTURE_BOOKS_PATTERN}))\\.(?=[\\s\\u00A0]*\\d)`,
    "gi"
  );
  return text
    .replace(bookAbbrPeriodRegex, "$1")
    .replace(/(\d+)\s*:\s*(\d+)/g, "$1:$2");
}

/**
 * Returns a global case-insensitive RegExp matching Bible references across all 66 books:
 * - Abbreviations: e.g. "Exod 17:14", "Ezek 4:1–8", "2 Tim 3:15–17"
 * - Multi-verse ranges: e.g. "Heb 1:1 , 2", "Matt 26:36 , 37", "John 3:16, 17"
 * - Chapter ranges: e.g. "1 Cor 8–10"
 * - Supports normal and non-breaking spaces (\\u00A0)
 */
export function getScriptureRegex(): RegExp {
  return new RegExp(
    `(?:\\b|(?<=[\\s\\u00A0(;“"'’\\[]))(?:[1-3][\\s\\u00A0]*)?(?:${SCRIPTURE_BOOKS_PATTERN})\\.?([\\s\\u00A0]*(?:\\d+[\\s\\u00A0]*:[\\s\\u00A0]*\\d+(?:[\\s\\u00A0]*[–—\\-\\u2013\\u2014\\u2212][\\s\\u00A0]*\\d+)?(?:[\\s\\u00A0]*,[\\s\\u00A0]*\\d+(?:[\\s\\u00A0]*[–—\\-\\u2013\\u2014\\u2212][\\s\\u00A0]*\\d+)?)*|\\d+[\\s\\u00A0]*[–—\\-\\u2013\\u2014\\u2212][\\s\\u00A0]*\\d+))`,
    "gi"
  );
}

/**
 * Mandates standard character and token spacing for scripture references:
 * - Removes periods from book abbreviations (e.g. "Matt. 16:13" -> "Matt 16:13")
 * - Replaces non-breaking spaces (\u00A0) with standard spaces
 * - Standardizes range dashes (en-dash, em-dash, minus) to clean en-dashes without surrounding gaps
 * - Removes extra spaces around colons (e.g. "17 : 14" -> "17:14")
 * - Enforces single standard space after commas without spaces before (e.g. "1:1 , 2" -> "1:1, 2")
 * - Enforces standard spacing between book numbers and book names (e.g. "1  Cor" -> "1 Cor")
 * - Normalizes consecutive spaces to a single space
 */
export function formatStandardReference(ref: string | null | undefined): string {
  if (!ref || typeof ref !== "string") return "";
  return removeScriptureAbbreviationPeriods(ref)
    .replace(/\./g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*:\s*/g, ":")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s*[–—\u2013\u2014\u2212]\s*/g, "–")
    .replace(/\s*-\s*/g, "-")
    .trim();
}

/**
 * Separates main daily lesson exposition paragraphs from supplemental Ellen White Notes,
 * with full sentence restructuring and clear paragraph formatting.
 */
export function separateLessonAndEgwNotes(
  contentInput: any,
  egwNotesInput?: any
): SeparatedContent {
  let rawParagraphs: string[] = [];

  if (Array.isArray(contentInput)) {
    rawParagraphs = contentInput.map((item) => (typeof item === "string" ? item : item?.text || ""));
  } else if (typeof contentInput === "string") {
    rawParagraphs = contentInput.split("\n\n");
  } else if (contentInput && typeof contentInput === "object" && contentInput.text) {
    rawParagraphs = [contentInput.text];
  }

  let explicitEgw: string[] = [];
  if (Array.isArray(egwNotesInput)) {
    explicitEgw = egwNotesInput.map((item) => (typeof item === "string" ? item : item?.text || ""));
  } else if (typeof egwNotesInput === "string" && egwNotesInput.trim()) {
    explicitEgw = [egwNotesInput.trim()];
  }

  const mainParagraphs: string[] = [];
  const egwParagraphs: string[] = [];

  // Add explicit EGW notes
  explicitEgw.forEach((note) => {
    const { quote, source } = formatEgwNoteSentenceStructure(note);
    if (quote && !quote.includes("quotations are taken from Ellen White Notes")) {
      const fullNote = source !== "Ellen G. White" ? `${quote} —${source}` : quote;
      if (!egwParagraphs.includes(fullNote)) {
        egwParagraphs.push(fullNote);
      }
    }
  });

  const egwAuthors = [
    "ellen g. white",
    "ellen white",
    "e. g. white",
    "e.g. white",
    "mrs. white",
    "sister white",
    "supplemental egw notes",
    "e.g. white notes",
    "ellen white notes"
  ];

  const egwBookCitations = [
    "sons and daughters of god",
    "ye shall receive power",
    "patriarchs and prophets",
    "prophets and kings",
    "the desire of ages",
    "the great controversy",
    "the acts of the apostles",
    "steps to christ",
    "christ's object lessons",
    "ministry of healing",
    "testimonies for the church",
    "testimonies, vol",
    "reflecting christ",
    "my life today",
    "maranatha",
    "god's amazing grace",
    "early writings",
    "education",
    "evangelism",
    "gospel workers",
    "selected messages",
    "messages to young people",
    "counsels on diet and foods",
    "counsels on stewardship",
    "counsels to writers and editors",
    "thoughts from the mount of blessing",
    "conflict and courage",
    "christ triumphant",
    "this day with god",
    "the upward look",
    "that i may know him",
    "in heavenly places",
    "to be like jesus",
    "our high calling",
    "the faith i live by",
    "the sanctified life",
    "life sketches",
    "medical ministry",
    "welfare ministry",
    "christian service",
    "testimonies to ministers",
    "fundamentals of christian education"
  ];

  rawParagraphs.forEach((p) => {
    let trimmed = p.trim();
    if (!trimmed) return;

    let lower = trimmed.toLowerCase();

    // Skip publisher disclaimers
    if (
      lower.includes("quotations are taken from ellen g. white notes") ||
      lower.includes("quotations are taken from ellen white notes") ||
      lower.includes("published by pacific press publishing association")
    ) {
      return;
    }

    // Check for mixed paragraph: lesson thought followed by inline EGW quote
    // E.g. "It is also amazing to reflect on God’s restoring power... Indeed, “God’s healing power...” —Ellen G. White, Education, p. 113."
    const mixedQuoteMatch = trimmed.match(
      /^(.*?)(?:(?:\s+Indeed,\s*|\s+As Ellen G\. White wrote,\s*|\s+She noted,\s*)([“"][^"”]+[”"].*?(?:—|–|-|\()\s*(?:Ellen G\. White|Ellen White|[A-Z][a-zA-Z\s']+,\s*p[p]?\.\s*\d+).*))$/s
    );

    if (mixedQuoteMatch && mixedQuoteMatch[1]?.trim() && mixedQuoteMatch[2]?.trim()) {
      const lessonPart = mixedQuoteMatch[1].trim();
      const quotePart = mixedQuoteMatch[2].trim();

      if (lessonPart) {
        const reformatted = reformatParagraphText(lessonPart);
        mainParagraphs.push(...reformatted);
      }

      const { quote, source } = formatEgwNoteSentenceStructure(quotePart);
      if (quote) {
        const fullNote = source !== "Ellen G. White" ? `${quote} —${source}` : quote;
        if (!egwParagraphs.includes(fullNote)) {
          egwParagraphs.push(fullNote);
        }
      }
      return;
    }

    // Check if this paragraph contains Ellen G. White quotation or book attribution
    const hasAuthor = egwAuthors.some((auth) => lower.includes(auth));
    const hasBookCitation = egwBookCitations.some((book) => {
      return (
        lower.includes(`—${book}`) ||
        lower.includes(`–${book}`) ||
        lower.includes(`-${book}`) ||
        lower.includes(`(${book}`) ||
        lower.includes(`from ${book}`) ||
        lower.includes(`in ${book}`)
      );
    });

    const isQuoteCitation =
      /(?:—|–|-)\s*(?:Steps to Christ|Desire of Ages|Great Controversy|Patriarchs|Prophets|Education|Selected Messages|Ministry of Healing|Conflict and Courage|Christ Triumphant|Testimonies)/i.test(
        trimmed
      );

    const isEgw =
      hasAuthor ||
      hasBookCitation ||
      isQuoteCitation ||
      trimmed.startsWith("Supplemental EGW Notes") ||
      trimmed.startsWith("This Day With God, “Let Christ Guide,”");

    if (isEgw) {
      const { quote, source } = formatEgwNoteSentenceStructure(trimmed);
      if (quote) {
        const fullNote = source !== "Ellen G. White" ? `${quote} —${source}` : quote;
        if (!egwParagraphs.includes(fullNote)) {
          egwParagraphs.push(fullNote);
        }
      }
    } else {
      // Reformat pure lesson exposition into clear, readable paragraphs
      const reformatted = reformatParagraphText(trimmed);
      mainParagraphs.push(...reformatted);
    }
  });

  if (mainParagraphs.length === 0) {
    mainParagraphs.push(
      "### 1. Introduction to 1 Corinthians 8–10\nFirst Corinthians 8–10 brings the discussion on sexuality (in chapters 5–6) to a conclusion at the same time that it introduces Paul’s answers to specific questions asked through a letter (1 Cor 7:1) from the Corinthians.",
      "### 2. Sexual Immorality and Idolatry\nThe transitional nature of 1 Corinthians 7 indicates that sexual immorality (chapters 5–7) and idolatry (chapters 8–10) are related topics. Indeed, they are often mentioned together in the New Testament (see Acts 15:20, 29; 1 Cor 6:9; Eph 5:5; Rev 21:8).",
      "### 3. Fleeing From Idolatry\nIn general, while in 1 Corinthians 5–7 Paul deals with the problem of sexual immorality, in 1 Corinthians 8–10 his main concern is the issue of idolatry. He states that Christians must flee from both (1 Cor 6:18, 1 Cor 10:14). We can flee from idolatry by doing “all to the glory of God” (1 Cor 10:31, NKJV)."
    );
  }

  return { mainParagraphs, egwParagraphs };
}

/**
 * Dynamically extracts the clean verse quote and reference citation from a scraped memoryVerse string.
 */
export function parseMemoryVerseString(memoryVerse?: string | null): {
  text: string;
  reference: string;
} {
  const defaultRef = "Luke 24:27, NASB";
  const defaultText =
    "Then beginning with Moses and with all the Prophets, He explained to them the things written about Himself in all the Scriptures.";

  if (!memoryVerse || !memoryVerse.trim()) {
    return { text: defaultText, reference: defaultRef };
  }

  const cleanVerse = removeScriptureAbbreviationPeriods(
    memoryVerse
      .replace(/^Memory\s*Text\s*:\s*/i, "")
      .trim()
  );

  // 1. Pattern: “Verse text...” (Book Ch:V, Version).
  const parenMatch = cleanVerse.match(/^[“"']?(.*?)[”"']?\s*\(([^)]+)\)\.?$/s);
  if (parenMatch) {
    return {
      text: parenMatch[1].replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim(),
      reference: removeScriptureAbbreviationPeriods(parenMatch[2].trim())
    };
  }

  // 2. Pattern: “Verse text...” — Book Ch:V, Version
  if (cleanVerse.includes("—")) {
    const parts = cleanVerse.split("—");
    if (parts.length >= 2) {
      const right = parts.slice(1).join("—").trim();
      const left = parts[0].trim();
      if (/\d+:\d+/.test(right) || /\b(KJV|NKJV|ESV|NASB|NIV)\b/i.test(right)) {
        return {
          text: left.replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim(),
          reference: removeScriptureAbbreviationPeriods(right)
        };
      }
      return {
        reference: removeScriptureAbbreviationPeriods(left),
        text: right.replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim()
      };
    }
  }

  // 3. Pattern: “Verse text...” - Book Ch:V (only split on " - " with spaces so verse ranges like 12:4-6 are preserved)
  if (cleanVerse.includes(" - ")) {
    const parts = cleanVerse.split(" - ");
    if (parts.length >= 2) {
      const right = parts.slice(1).join(" - ").trim();
      const left = parts[0].trim();
      if (/\d+:\d+/.test(right) || /\b(KJV|NKJV|ESV|NASB|NIV)\b/i.test(right)) {
        return {
          text: left.replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim(),
          reference: removeScriptureAbbreviationPeriods(right)
        };
      }
      return {
        reference: removeScriptureAbbreviationPeriods(left),
        text: right.replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim()
      };
    }
  }

  return {
    text: cleanVerse.replace(/^[“"'\s]+|[”"'\s]+$/g, "").trim(),
    reference: defaultRef
  };
}


/**
 * Permanently removes parenthetical or bracketed biblical scripture citations from
 * Sabbath School daily lesson titles (e.g., "Interpretation of Symbols (Dan 2:38, Dan 8:21)"
 * -> "Interpretation of Symbols") while preserving non-scripture parentheticals.
 */
export function stripScriptureRefsFromLessonTitle(rawTitle?: string): string {
  if (!rawTitle) return "";
  const decoded = decodeHtmlEntities(String(rawTitle)).trim();
  if (!decoded) return "";

  const scriptureRefPattern = getScriptureRegex();
  const cleaned = decoded
    .replace(/\s*[\(\[]\s*([^\)\]]+?)\s*[\)\]]/g, (fullMatch, inner: string) => {
      scriptureRefPattern.lastIndex = 0;
      const hasStandardRef = scriptureRefPattern.test(inner);
      const hasChapterVerse = /\b(?:[1-3]\s+)?[A-Za-z]{2,}\.?\s+\d+:\d+/.test(inner);
      return hasStandardRef || hasChapterVerse ? "" : fullMatch;
    })
    .replace(/\s{2,}/g, " ")
    .replace(/[\s\-–—:,;]+$/, "")
    .trim();

  return cleaned || decoded;
}
