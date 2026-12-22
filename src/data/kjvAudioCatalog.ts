/**
 * Complete 66-book KJV Dramatized Audio Bible catalog hosted on Cloudflare R2.
 * Each book maps to its exact object key in the `stba-bible-audio` bucket.
 */
export const R2_BIBLE_AUDIO_BASE_URL =
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_R2_BIBLE_AUDIO_URL) ||
  "https://pub-3d2354e0062f4c5188ce3f86f960d331.r2.dev";

const BOOK_AUDIO_FILES: Record<string, { file: string; chapters: number }> = {
  "genesis": { file: "001- Genesis - KJV Dramatized Audio.mp3", chapters: 50 },
  "exodus": { file: "002- Exodus - KJV Dramatized Audio.mp3", chapters: 40 },
  "leviticus": { file: "003- Leviticus - KJV Dramatized Audio.mp3", chapters: 27 },
  "numbers": { file: "004- Numbers - KJV Dramatized Audio.mp3", chapters: 36 },
  "deuteronomy": { file: "005- Deuteronomy - KJV Dramatized Audio.mp3", chapters: 34 },
  "joshua": { file: "006- Joshua - KJV Dramatized Audio.mp3", chapters: 24 },
  "judges": { file: "007- Judges - KJV Dramatized Audio.mp3", chapters: 21 },
  "ruth": { file: "008- Ruth - KJV Dramatized Audio.mp3", chapters: 4 },
  "1 samuel": { file: "009- 1 Samuel - KJV Dramatized Audio.mp3", chapters: 31 },
  "2 samuel": { file: "010- 2 Samuel - KJV Dramatized Audio.mp3", chapters: 24 },
  "1 kings": { file: "011- 1 Kings - KJV Dramatized Audio.mp3", chapters: 22 },
  "2 kings": { file: "012- 2 Kings - KJV Dramatized Audio.mp3", chapters: 25 },
  "1 chronicles": { file: "013- 1 Chronicles - KJV Dramatized Audio.mp3", chapters: 29 },
  "2 chronicles": { file: "014- 2 Chronicles - KJV Dramatized Audio.mp3", chapters: 36 },
  "ezra": { file: "015- Ezra- KjvDramatizedAudio.mp3", chapters: 10 },
  "nehemiah": { file: "016- Nehemiah-KjvDramatizedAudio.mp3", chapters: 13 },
  "esther": { file: "017- Esther-KjvDramatizedAudio.mp3", chapters: 10 },
  "job": { file: "018- Job-KjvDramatizedAudio.mp3", chapters: 42 },
  "psalms": { file: "019- Psalms-KjvDramatizedAudio.mp3", chapters: 150 },
  "proverbs": { file: "020- Proverbs-KjvDramatizedAudio.mp3", chapters: 31 },
  "ecclesiastes": { file: "021- Ecclesiastes-KjvDramatizedAudio.mp3", chapters: 12 },
  "song of solomon": { file: "022- SongOfSongs-KjvDramatizedAudio.mp3", chapters: 8 },
  "isaiah": { file: "023- Isaiah-KjvDramatizedAudio.mp3", chapters: 66 },
  "jeremiah": { file: "024- Jeremiah-KjvDramatizedAudio.mp3", chapters: 52 },
  "lamentations": { file: "025- Lamentations-KjvDramatizedAudio.mp3", chapters: 5 },
  "ezekiel": { file: "026- Ezekiel-KjvDramatizedAudio.mp3", chapters: 48 },
  "daniel": { file: "027- Daniel-KjvDramatizedAudio.mp3", chapters: 12 },
  "hosea": { file: "028- Hosea-KjvDramatizedAudio.mp3", chapters: 14 },
  "joel": { file: "029- Joel-KjvDramatizedAudio.mp3", chapters: 3 },
  "amos": { file: "030- Amos-KjvDramatizedAudio.mp3", chapters: 9 },
  "obadiah": { file: "031- Obadiah-KjvDramatizedAudio.mp3", chapters: 1 },
  "jonah": { file: "032- Jonah-KjvDramatizedAudio.mp3", chapters: 4 },
  "micah": { file: "033- Micah-KjvDramatizedAudio.mp3", chapters: 7 },
  "nahum": { file: "034- Nahum-KjvDramatizedAudio.mp3", chapters: 3 },
  "habakkuk": { file: "035- Habakkuk-KjvDramatizedAudio.mp3", chapters: 3 },
  "zephaniah": { file: "036- Zephaniah-KjvDramatizedAudio.mp3", chapters: 3 },
  "haggai": { file: "037- Haggai-KjvDramatizedAudio.mp3", chapters: 2 },
  "zechariah": { file: "038- Zechariah-KjvDramatizedAudio.mp3", chapters: 14 },
  "malachi": { file: "039- Malachi-KjvDramatizedAudio.mp3", chapters: 4 },
  "matthew": { file: "040- Matthew-KjvDramatizedAudio.mp3", chapters: 28 },
  "mark": { file: "041- Mark-KjvDramatizedAudio.mp3", chapters: 16 },
  "luke": { file: "042- Luke-KjvDramatizedAudio.mp3", chapters: 24 },
  "john": { file: "043- John-KjvDramatizedAudio.mp3", chapters: 21 },
  "acts": { file: "044- Acts-KjvDramatizedAudio.mp3", chapters: 28 },
  "romans": { file: "045- Romans-KjvDramatizedAudio.mp3", chapters: 16 },
  "1 corinthians": { file: "046- 1Corinthians-KjvDramatizedAudio.mp3", chapters: 16 },
  "2 corinthians": { file: "047- 2Corinthians-KjvDramatizedAudio.mp3", chapters: 13 },
  "galatians": { file: "048- Galatians-KjvDramatizedAudio.mp3", chapters: 6 },
  "ephesians": { file: "049- Ephesians-KjvDramatizedAudio.mp3", chapters: 6 },
  "philippians": { file: "050- Philippians-KjvDramatizedAudio.mp3", chapters: 4 },
  "colossians": { file: "051- Colossians-KjvDramatizedAudio.mp3", chapters: 4 },
  "1 thessalonians": { file: "052- 1Thessalonians-KjvDramatizedAudio.mp3", chapters: 5 },
  "2 thessalonians": { file: "053- 2Thessalonians-KjvDramatizedAudio.mp3", chapters: 3 },
  "1 timothy": { file: "054- 1Timothy-KjvDramatizedAudio.mp3", chapters: 6 },
  "2 timothy": { file: "055- 2Timothy-KjvDramatizedAudio.mp3", chapters: 4 },
  "titus": { file: "056- Titus-KjvDramatizedAudio.mp3", chapters: 3 },
  "philemon": { file: "057- Philemon-KjvDramatizedAudio.mp3", chapters: 1 },
  "hebrews": { file: "058- Hebrews-KjvDramatizedAudio.mp3", chapters: 13 },
  "james": { file: "059- James-KjvDramatizedAudio.mp3", chapters: 5 },
  "1 peter": { file: "060- 1Peter-KjvDramatizedAudio.mp3", chapters: 5 },
  "2 peter": { file: "061- 2Peter-KjvDramatizedAudio.mp3", chapters: 3 },
  "1 john": { file: "062- 1John-KjvDramatizedAudio.mp3", chapters: 5 },
  "2 john": { file: "063- 2John-KjvDramatizedAudio.mp3", chapters: 1 },
  "3 john": { file: "064- 3John-KjvDramatizedAudio.mp3", chapters: 1 },
  "jude": { file: "065- Jude-KjvDramatizedAudio.mp3", chapters: 1 },
  "revelation": { file: "066- Revelation-KjvDramatizedAudio.mp3", chapters: 22 },
};

const BOOK_ALIASES: Record<string, string> = {
  "psalm": "psalms",
  "song of songs": "song of solomon",
  "songs": "song of solomon",
  "canticles": "song of solomon",
  "revelations": "revelation",
  "rev": "revelation",
  "gen": "genesis",
  "exod": "exodus",
  "lev": "leviticus",
  "num": "numbers",
  "deut": "deuteronomy",
  "matt": "matthew",
  "rom": "romans",
  "heb": "hebrews",
  "1 cor": "1 corinthians",
  "2 cor": "2 corinthians",
  "1 tim": "1 timothy",
  "2 tim": "2 timothy",
  "1 pet": "1 peter",
  "2 pet": "2 peter",
  "1 thess": "1 thessalonians",
  "2 thess": "2 thessalonians",
  "1 sam": "1 samuel",
  "2 sam": "2 samuel",
  "1 chr": "1 chronicles",
  "2 chr": "2 chronicles",
};

export function getBookDramatizedAudio(bookOrRef: string): {
  bookKey: string;
  url: string;
  file: string;
  chapters: number;
} | null {
  if (!bookOrRef) return null;
  // Strip trailing chapter/verse numbers like "John 3:16" -> "john", "1 John 4:8" -> "1 john"
  const rawBook = bookOrRef
    .trim()
    .replace(/\s+\d+(?::\d+(?:[-–]\d+)?)?.*$/, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
  const canonical = BOOK_ALIASES[rawBook] || rawBook;
  const entry = BOOK_AUDIO_FILES[canonical];
  if (!entry) return null;
  const base = R2_BIBLE_AUDIO_BASE_URL.replace(/\/+$/, "");
  return {
    bookKey: canonical,
    url: `${base}/${encodeURIComponent(entry.file)}`,
    file: entry.file,
    chapters: entry.chapters,
  };
}

export interface VerseTimestampSpan {
  /** Exact start time in seconds inside the book's continuous MP3 */
  start: number;
  /** Exact spoken end time in seconds inside the book's continuous MP3 */
  end: number;
  /** Optional relative start time (seconds offset from `start`) for each word in the KJV verse */
  w?: number[];
}

export interface ChapterTimestampMap {
  start: number;
  end: number;
  verses: Record<string, VerseTimestampSpan>;
}

export interface BookAudioTimestampIndex {
  book: string;
  audioFile: string;
  duration: number;
  chapters: Record<string, ChapterTimestampMap>;
}

const timestampIndexCache = new Map<string, BookAudioTimestampIndex | null>();

export function bookKeyToSlug(bookKey: string): string {
  return bookKey.trim().toLowerCase().replace(/\s+/g, "-");
}

/**
 * Lazy-loads and caches the per-book JSON timestamp index.
 * Checks local `/audio-index/<slug>.json` first, then Cloudflare R2 `/timestamps/<slug>.json`.
 */
export async function loadBookTimestampIndex(bookKey: string): Promise<BookAudioTimestampIndex | null> {
  const slug = bookKeyToSlug(bookKey);
  if (timestampIndexCache.has(slug)) {
    return timestampIndexCache.get(slug) ?? null;
  }
  const base = R2_BIBLE_AUDIO_BASE_URL.replace(/\/+$/, "");
  const candidates = [
    `/audio-index/${encodeURIComponent(slug)}.json?v=2`,
    `${base}/timestamps/${encodeURIComponent(slug)}.json?v=2`,
  ];
  for (const url of candidates) {
    try {
      const resp = await fetch(url, { cache: "no-cache" });
      if (resp.ok) {
        const data = (await resp.json()) as BookAudioTimestampIndex;
        if (data && data.chapters && typeof data.chapters === "object") {
          timestampIndexCache.set(slug, data);
          return data;
        }
      }
    } catch {
      // Try next source
    }
  }
  timestampIndexCache.set(slug, null);
  return null;
}

/**
 * Finds the exact active verse and normalized progress (0..1) inside that verse
 * for a given `currentTime` in seconds inside the continuous book MP3.
 */
export function findActiveVerseAtTime(
  chapterMap: ChapterTimestampMap,
  currentTimeSec: number
): { verseNumber: number; progress: number; wordIndex?: number } | null {
  const entries = Object.entries(chapterMap.verses)
    .map(([k, span]) => ({ verseNumber: parseInt(k, 10), start: span.start, end: span.end, w: span.w }))
    .filter((e) => Number.isFinite(e.verseNumber))
    .sort((a, b) => a.start - b.start);

  if (entries.length === 0) return null;

  const computeWordIndex = (w: number[] | undefined, relSec: number): number | undefined => {
    if (!w || w.length === 0) return undefined;
    // Slight 0.04s visual lead so highlight feels crisp with spoken audio
    const t = relSec + 0.04;
    let lo = 0;
    let hi = w.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (w[mid] <= t) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  };

  for (const item of entries) {
    if (currentTimeSec >= item.start && currentTimeSec <= item.end) {
      const spanLen = Math.max(0.2, item.end - item.start);
      const relSec = Math.max(0, currentTimeSec - item.start);
      const progress = Math.min(1, relSec / spanLen);
      return { verseNumber: item.verseNumber, progress, wordIndex: computeWordIndex(item.w, relSec) };
    }
  }
  // If in a brief pause between verses, hold on the verse that just finished until the next verse actually begins
  for (let i = entries.length - 1; i >= 0; i--) {
    if (currentTimeSec >= entries[i].start) {
      const lastW = entries[i].w;
      return {
        verseNumber: entries[i].verseNumber,
        progress: 1,
        wordIndex: lastW && lastW.length > 0 ? lastW.length - 1 : undefined,
      };
    }
  }
  return { verseNumber: entries[0].verseNumber, progress: 0, wordIndex: entries[0].w ? 0 : undefined };
}
