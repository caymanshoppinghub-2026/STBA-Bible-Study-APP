/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "fs";
import path from "path";
import { removeScriptureAbbreviationPeriods, stripScriptureRefsFromLessonTitle } from "../utils/sabbathUtils";

function sanitizeSyncPayloadScriptures(payload: SabbathSchoolSyncPayload): SabbathSchoolSyncPayload {
  const dynamicLessonNum = `Lesson ${parseInt(payload.lessonId || "8", 10) || 8}`;
  return {
    ...payload,
    memoryVerse: removeScriptureAbbreviationPeriods((payload.memoryVerse || "").replace(/^Memory\s*Text\s*:\s*/i, "").trim()),
    readForThisWeek: removeScriptureAbbreviationPeriods(payload.readForThisWeek || ""),
    videos: payload.videos
      ? {
          featured: { ...payload.videos.featured, lessonNumberText: dynamicLessonNum },
          itiswritten: { ...payload.videos.itiswritten, lessonNumberText: dynamicLessonNum },
          hope: { ...payload.videos.hope, lessonNumberText: dynamicLessonNum },
          threeABN: { ...payload.videos.threeABN, lessonNumberText: dynamicLessonNum }
        }
      : payload.videos,
    dailyLessons: (payload.dailyLessons || []).map(day => ({
      ...day,
      title: stripScriptureRefsFromLessonTitle(removeScriptureAbbreviationPeriods(day.title || "")),
      lessonContent: (day.lessonContent || []).map(p => removeScriptureAbbreviationPeriods(p)),
      egwNotes: (day.egwNotes || []).map(n => removeScriptureAbbreviationPeriods(n))
    })),
    theologicalTakeaways: payload.theologicalTakeaways?.map(t => ({
      ...t,
      description: removeScriptureAbbreviationPeriods(t.description || ""),
      bulletPoints: t.bulletPoints?.map(b => removeScriptureAbbreviationPeriods(b)),
      supportingVerses: (t.supportingVerses || []).map(v => removeScriptureAbbreviationPeriods(v).replace(/\./g, "").trim())
    }))
  };
}

export interface EgwDailyLink {
  dayName: string;
  dayIndex: number;
  dateText: string;
  timestampText: string;
  seconds: number;
  url: string;
}

export interface VideoDailySegment {
  dayIndex: number;
  dayName: string;
  timestampText: string;
  startSeconds: number;
  endSeconds: number;
  lessonDayTitle?: string;
}

export interface WeeklyVideoItem {
  channelKey: "featured" | "itiswritten" | "hope" | "threeABN";
  channelName: string;
  channelHandle: string;
  title: string;
  videoId: string;
  url: string;
  embedUrl: string;
  publishedText: string;
  isCurrentWeek: boolean;
  lessonNumberText: string;
  durationSeconds?: number;
  dailySegments?: VideoDailySegment[];
}

export interface DailyLessonSection {
  dayIndex: number; // 0 to 6
  dayName: string; // Sabbath Afternoon, Sunday, etc.
  dateString: string;
  title: string;
  lessonContent: string[];
  egwNotes: string[];
  egwVideoUrl: string;
  egwTimestampText: string;
  egwTimestampSeconds: number;
}

export interface ScrapedLessonTalkingPoints {
  quarterlyTitle: string;
  quarterId: string;
  lessonId: string;
  lessonTitle: string;
  memoryVerse: string;
  readForThisWeek: string;
  teacherOverview: string;
  teacherCommentary: string;
  teacherLifeApplicationQuestions: string[];
  hopeSsDiscussionQuestions: string[];
  dailyLessonPoints: Array<{ dayIndex: number; dayName: string; title: string; mainPoint: string; scriptures: string[] }>;
  sourceWebsite: string;
  fullAggregatedText: string;
}

export interface SabbathSchoolSyncPayload {
  quarterlyTitle: string;
  quarterId: string;
  lessonId: string;
  lessonTitle: string;
  memoryVerse: string;
  readForThisWeek: string;
  startDate: string;
  endDate: string;
  lastSyncedAt: string;
  nextScheduledSabbath: string;
  timezone: "America/Cayman";
  hasPendingRetries: boolean;
  pendingChannels: string[];
  nextRetryAt?: string;
  videos: {
    featured: WeeklyVideoItem;
    itiswritten: WeeklyVideoItem;
    hope: WeeklyVideoItem;
    threeABN: WeeklyVideoItem;
  };
  egwVideo: {
    videoId: string;
    title: string;
    fullUrl: string;
    statusNotice?: string;
    durationSeconds?: number;
    dailySegments?: VideoDailySegment[];
  };
  egwDailyBreakdown: Record<string, EgwDailyLink>;
  dailyLessons: DailyLessonSection[];
  theologicalTakeaways?: Array<{
    id: number;
    chapterTag: string;
    title: string;
    description: string;
    bulletPoints?: string[];
    supportingVerses: string[];
    egwConnection?: {
      note: string;
      source: string;
    };
  }>;
  formattedOutput: {
    videoLinks: {
      featured: string;
      itIsWritten: string;
      hopeSabbathSchool: string;
      threeABNPanel: string;
    };
    egwNotesDailyBreakdown: string[];
    lessonDailyBreakdown: string[];
  };
}

const STORAGE_DIR = process.env.VERCEL
  ? "/tmp/sabbath-school-sync"
  : path.join(
      process.env.STBA_DATA_DIR || (fs.existsSync("/app/data") ? "/app/data" : path.join(process.cwd(), "data")),
      "sabbath-school-sync"
    );
const CACHE_FILE = path.join(STORAGE_DIR, "current_week.json");
export const TAKEAWAYS_CACHE_FILE = path.join(STORAGE_DIR, "theological_takeaways.json");

// Canonical baseline verified for 2026 Q4 Lesson 4: "New Testament Prophets"
export const CANONICAL_BASELINE: SabbathSchoolSyncPayload = {
  quarterlyTitle: "The Gift of Prophecy",
  quarterId: "2026-04",
  lessonId: "04",
  lessonTitle: "New Testament Prophets",
  memoryVerse:
    "“There are diversities of gifts, but the same Spirit. There are differences of ministries, but the same Lord. And there are diversities of activities, but it is the same God who works all in all” (1 Corinthians 12:4–6, NKJV).",
  readForThisWeek: "Matt 16:13–16, Eph 2:20, Rev 22:6, Luke 2:36–38, Acts 21:9, Eph 6:10–18.",
  startDate: "17/10/2026",
  endDate: "23/10/2026",
  lastSyncedAt: new Date().toISOString(),
  nextScheduledSabbath: "2026-10-25T00:00:00-05:00",
  timezone: "America/Cayman",
  hasPendingRetries: false,
  pendingChannels: [],
  videos: {
    featured: {
      channelKey: "featured",
      channelName: "Featured Video – Claudio Carneiro",
      channelHandle: "@ClaudioCarneiro",
      title: "2026 Q4 Lesson 4 – New Testament Prophets – Audio by Pastor Clive Nash",
      videoId: "M8jssNYGAJc",
      url: "https://www.youtube.com/watch?v=M8jssNYGAJc",
      embedUrl: "https://www.youtube-nocookie.com/embed/M8jssNYGAJc?autoplay=1&controls=1&enablejsapi=1",
      publishedText: "Current Lesson",
      isCurrentWeek: true,
      lessonNumberText: "Lesson 4"
    },
    itiswritten: {
      channelKey: "itiswritten",
      channelName: "It Is Written Sabbath School",
      channelHandle: "@itiswritten",
      title: "Sabbath School 2026 Q4 Lesson 04 - New Testament Prophets",
      videoId: "2NyUKNOOkPM",
      url: "https://www.youtube.com/watch?v=2NyUKNOOkPM",
      embedUrl: "https://www.youtube-nocookie.com/embed/2NyUKNOOkPM?autoplay=1&controls=1&enablejsapi=1",
      publishedText: "Current Lesson",
      isCurrentWeek: true,
      lessonNumberText: "Lesson 4"
    },
    hope: {
      channelKey: "hope",
      channelName: "Hope Sabbath School",
      channelHandle: "@HopeSabbathSchool",
      title: "Lesson 4 - New Testament Prophets",
      videoId: "EyMutcCbyEY",
      url: "https://www.youtube.com/watch?v=EyMutcCbyEY",
      embedUrl: "https://www.youtube-nocookie.com/embed/EyMutcCbyEY?autoplay=1&controls=1&enablejsapi=1",
      publishedText: "Current Lesson",
      isCurrentWeek: true,
      lessonNumberText: "Lesson 4"
    },
    threeABN: {
      channelKey: "threeABN",
      channelName: "3ABN Sabbath School Panel",
      channelHandle: "@3ABNSabbathSchoolPanelOfficial",
      title: "“New Testament Prophets” | Sabbath School Panel by 3ABN - Lesson 4 Q4 2026",
      videoId: "-nLC32baQKw",
      url: "https://www.youtube.com/watch?v=-nLC32baQKw",
      embedUrl: "https://www.youtube-nocookie.com/embed/-nLC32baQKw?autoplay=1&controls=1&enablejsapi=1",
      publishedText: "Current Lesson",
      isCurrentWeek: true,
      lessonNumberText: "Lesson 4"
    }
  },
  egwVideo: {
    videoId: "d17oRa_jCHg",
    title: "2026 Q4 Lesson 4 – EGW Notes – New Testament Prophets – Audio by Carla Morris",
    fullUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg"
  },
  egwDailyBreakdown: {
    "Sabbath Afternoon": {
      dayName: "Sabbath Afternoon",
      dayIndex: 0,
      dateText: "October 17",
      timestampText: "0:00",
      seconds: 0,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=0s"
    },
    "Sunday": {
      dayName: "Sunday",
      dayIndex: 1,
      dateText: "October 18",
      timestampText: "2:53",
      seconds: 173,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=173s"
    },
    "Monday": {
      dayName: "Monday",
      dayIndex: 2,
      dateText: "October 19",
      timestampText: "6:35",
      seconds: 395,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=395s"
    },
    "Tuesday": {
      dayName: "Tuesday",
      dayIndex: 3,
      dateText: "October 20",
      timestampText: "10:35",
      seconds: 635,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=635s"
    },
    "Wednesday": {
      dayName: "Wednesday",
      dayIndex: 4,
      dateText: "October 21",
      timestampText: "13:30",
      seconds: 810,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=810s"
    },
    "Thursday": {
      dayName: "Thursday",
      dayIndex: 5,
      dateText: "October 22",
      timestampText: "17:55",
      seconds: 1075,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=1075s"
    },
    "Friday": {
      dayName: "Friday",
      dayIndex: 6,
      dateText: "October 23",
      timestampText: "21:04",
      seconds: 1264,
      url: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=1264s"
    }
  },
  dailyLessons: [
    {
      dayIndex: 0,
      dayName: "Sabbath Afternoon",
      dateString: "Saturday, October 17",
      title: "New Testament Prophets",
      lessonContent: [
        "### Memory Verse\n> “There are diversities of gifts, but the same Spirit. There are differences of ministries, but the same Lord. And there are diversities of activities, but it is the same God who works all in all” (1 Corinthians 12:4–6, NKJV).\n\n---",
        "The New Testament church was established on the foundation of the apostles and prophets, Jesus Christ Himself being the chief cornerstone (Eph 2:20). Through the prophetic office, God directed, comforted, and protected His early disciples.",
        "Just as prophets guided God's covenant people in the Old Testament, the Holy Spirit continued this divine gift in the apostolic era to build up the body of Christ."
      ],
      egwNotes: [
        "In ancient times God spoke to men by the mouth of prophets and apostles. In these days He speaks to them by the testimonies of His Spirit. There was never a time when God instructed His people more earnestly than He instructs them now upon His will and the way that He would have them point.—Testimonies for the Church, vol. 5, p. 661."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=0s",
      egwTimestampText: "0:00",
      egwTimestampSeconds: 0
    },
    {
      dayIndex: 1,
      dayName: "Sunday",
      dateString: "Sunday, October 18",
      title: "Jesus as Prophet",
      lessonContent: [
        "Moses prophesied: 'The LORD your God will raise up for you a Prophet like me from your midst... Him you shall hear' (Deut 18:15). Jesus Christ is the ultimate fulfillment of this promise.",
        "Christ spoke not merely as an inspired messenger, but as the Living Word and supreme Author of all prophecy."
      ],
      egwNotes: [
        "Christ was the greatest Prophet that ever lived. He was the Light of the world, illuminating the pathway of redemption.—The Desire of Ages, p. 242."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=173s",
      egwTimestampText: "2:53",
      egwTimestampSeconds: 173
    },
    {
      dayIndex: 2,
      dayName: "Monday",
      dateString: "Monday, October 19",
      title: "Apostles and Prophets",
      lessonContent: [
        "Paul explains in Ephesians 4:11-13 that Christ gave some to be apostles, some prophets, some evangelists, and some pastors and teachers, for the equipping of the saints for the work of ministry.",
        "The gift of prophecy was never intended to cease with the apostles, but remains a vital mark of God's remnant church."
      ],
      egwNotes: [
        "The work of the ministry is to hold up Christ before the people. In every age the gift of prophecy has been manifested to guard and instruct the faithful.—Acts of the Apostles, p. 47."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=395s",
      egwTimestampText: "6:35",
      egwTimestampSeconds: 395
    },
    {
      dayIndex: 3,
      dayName: "Tuesday",
      dateString: "Tuesday, October 20",
      title: "Functions of New Testament Prophets",
      lessonContent: [
        "New Testament prophets fulfilled pastoral, foretelling, and forthtelling roles: edification, exhortation, and comfort (1 Cor 14:3).",
        "They guided church decisions (Acts 13:1-3) and warned of impending crises (Acts 11:27-30)."
      ],
      egwNotes: [
        "He that prophesieth speaketh unto men to edification, and exhortation, and comfort. The Lord designs that His church shall be kept pure, elevated, and unified in doctrine.—Review and Herald, 1893."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=635s",
      egwTimestampText: "10:35",
      egwTimestampSeconds: 635
    },
    {
      dayIndex: 4,
      dayName: "Wednesday",
      dateString: "Wednesday, October 21",
      title: "Female Prophets and Young Pastoral Associates",
      lessonContent: [
        "Scripture records both male and female prophets in the New Testament: Anna in the temple (Luke 2:36-38), Philip's four virgin daughters who prophesied (Acts 21:9), and early co-laborers.",
        "God bestows spiritual gifts regardless of gender, fulfilling Joel 2:28: 'Your sons and your daughters shall prophesy.'"
      ],
      egwNotes: [
        "God has work for women as well as for men. He chose women in ancient times and in apostolic days to proclaim His truth and minister to souls.—Daughters of God, p. 19."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=810s",
      egwTimestampText: "13:30",
      egwTimestampSeconds: 810
    },
    {
      dayIndex: 5,
      dayName: "Thursday",
      dateString: "Thursday, October 22",
      title: "False Prophets in the New Testament",
      lessonContent: [
        "Jesus and the apostles repeatedly warned against deceptive, self-proclaimed prophets (Matt 7:15; 24:24; 1 John 4:1).",
        "The biblical test of a true prophet requires: harmony with the Law and Testimony (Isa 8:20), good moral fruits (Matt 7:20), and confession of Christ's incarnation (1 John 4:2)."
      ],
      egwNotes: [
        "False prophets will arise and deceive many. Let all be on their guard against speculative theories that contradict the law and the testimony.—The Great Controversy, p. 583."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=1075s",
      egwTimestampText: "17:55",
      egwTimestampSeconds: 1075
    },
    {
      dayIndex: 6,
      dayName: "Friday",
      dateString: "Friday, October 23",
      title: "Keeping Jesus and His Word at the Center",
      lessonContent: [
        "The testimony of Jesus is the spirit of prophecy (Rev 19:10). All authentic prophetic manifestations point away from self and toward Jesus Christ and His written Word.",
        "Sabbath School is our weekly sanctuary to ground our minds in Bible truth and prepare to teach others."
      ],
      egwNotes: [
        "The Bible, and the Bible alone, is our rule of faith. The Spirit was not given—nor can it ever be bestowed—to supersede the Bible; for the Scriptures explicitly state that the word of God is the standard by which all teaching and experience must be tested.—The Great Controversy, p. vii."
      ],
      egwVideoUrl: "https://www.youtube.com/watch?v=d17oRa_jCHg&t=1264s",
      egwTimestampText: "21:04",
      egwTimestampSeconds: 1264
    }
  ],
  formattedOutput: {
    videoLinks: {
      featured: "https://www.youtube.com/watch?v=M8jssNYGAJc",
      itIsWritten: "https://www.youtube.com/watch?v=2NyUKNOOkPM",
      hopeSabbathSchool: "https://www.youtube.com/watch?v=EyMutcCbyEY",
      threeABNPanel: "https://www.youtube.com/watch?v=-nLC32baQKw"
    },
    egwNotesDailyBreakdown: [
      "Sabbath Afternoon – https://www.youtube.com/watch?v=d17oRa_jCHg&t=0s",
      "Sunday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=173s",
      "Monday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=395s",
      "Tuesday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=635s",
      "Wednesday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=810s",
      "Thursday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=1075s",
      "Friday – https://www.youtube.com/watch?v=d17oRa_jCHg&t=1264s"
    ],
    lessonDailyBreakdown: [
      "Sabbath Afternoon: New Testament Prophets (October 17)",
      "Sunday: Jesus as Prophet (October 18)",
      "Monday: Apostles and Prophets (October 19)",
      "Tuesday: Functions of New Testament Prophets (October 20)",
      "Wednesday: Female Prophets and Young Pastoral Associates (October 21)",
      "Thursday: False Prophets in the New Testament (October 22)",
      "Friday: Keeping Jesus and His Word at the Center (October 23)"
    ]
  }
};

/**
 * Parses timestamp string (e.g. "0:00", "02:53", "1:15:30") to total seconds.
 */
export function parseTimestampToSeconds(tsStr: string): number {
  if (!tsStr) return 0;
  const parts = tsStr.trim().split(":").map(p => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  } else if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

/**
 * Searches YouTube for videos matching a specific quarterly + lesson number.
 * Returns candidate videoId/title items parsed from ytInitialData.
 */
async function searchYouTubeVideos(query: string): Promise<Array<{ videoId: string; title: string; timeAgo: string }>> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
    });
    if (!res.ok) return [];
    const html = await res.text();
    const startIdx = html.indexOf("var ytInitialData = {");
    const altIdx = startIdx === -1 ? html.indexOf("ytInitialData = {") : startIdx;
    if (altIdx === -1) return [];
    const jsonStart = html.indexOf("{", altIdx);
    const scriptEnd = html.indexOf(";</script>", jsonStart);
    if (jsonStart === -1 || scriptEnd === -1) return [];
    const data = JSON.parse(html.substring(jsonStart, scriptEnd));
    const sections = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const list: Array<{ videoId: string; title: string; timeAgo: string }> = [];
    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const item of items) {
        const vr = item?.videoRenderer;
        if (vr && vr.videoId) {
          const title = (vr.title?.runs || []).map((r: any) => r.text).join("").trim();
          const timeAgo = vr.publishedTimeText?.simpleText || "";
          if (title) list.push({ videoId: vr.videoId, title, timeAgo });
        }
      }
    }
    return list;
  } catch (err) {
    console.warn(`[Sabbath School Sync] YouTube search failed for "${query}":`, err);
    return [];
  }
}

const lessonVideosCache = new Map<string, { videos: WeeklySabbathSyncPayload["videos"]; egwVideo?: WeeklySabbathSyncPayload["egwVideo"]; cachedAt: number }>();

/**
 * Fetches lesson-matched YouTube videos for ANY selected yearQuarter (e.g. "2026-03")
 * and lessonId (e.g. "06"), ensuring changing the calendar date updates all 4 video
 * channels and EGW Notes to match the exact lesson instead of keeping the current week's videos.
 */
export async function fetchVideosForLesson(
  yearQuarter: string,
  lessonId: string,
  lessonTitle: string
): Promise<{ videos: WeeklySabbathSyncPayload["videos"]; egwVideo?: WeeklySabbathSyncPayload["egwVideo"] }> {
  const paddedLesson = String(parseInt(String(lessonId || "1"), 10) || 1).padStart(2, "0");
  const targetLessonNum = parseInt(paddedLesson, 10) || 1;
  const cacheKey = `${yearQuarter}-${paddedLesson}`;

  // If this matches the current synced week on disk, return the authoritative cached videos immediately
  try {
    const current = await executeSabbathSchoolSync(false);
    if (
      current &&
      current.quarterId === yearQuarter &&
      String(parseInt(String(current.lessonId || ""), 10)) === String(targetLessonNum) &&
      current.videos?.featured?.videoId
    ) {
      return { videos: current.videos, egwVideo: current.egwVideo };
    }
  } catch (_e) {}

  const cached = lessonVideosCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 6 * 60 * 60 * 1000) {
    return { videos: cached.videos, egwVideo: cached.egwVideo };
  }

  const [yStr, qStr] = String(yearQuarter || "2026-04").split("-");
  const qNum = parseInt(qStr || "4", 10) || 4;
  const quarterLabel = `${yStr} Q${qNum}`;
  const quarterRegex = new RegExp(`\\b${yStr}\\s*Q${qNum}\\b|\\bQ${qNum}\\s*${yStr}\\b`, "i");
  const extractLessonNum = (title: string): number | null => {
    const m = title.match(/\b(?:lesson|l)\s*#?\s*(\d{1,2})\b/i);
    return m ? parseInt(m[1], 10) : null;
  };
  const pickBest = (
    items: Array<{ videoId: string; title: string; timeAgo: string }>,
    extraFilter?: (t: string) => boolean
  ) => {
    const filtered = extraFilter ? items.filter(i => extraFilter(i.title)) : items;
    const exactBoth = filtered.find(i => extractLessonNum(i.title) === targetLessonNum && quarterRegex.test(i.title));
    if (exactBoth) return exactBoth;
    const exactLesson = filtered.find(i => extractLessonNum(i.title) === targetLessonNum);
    if (exactLesson) return exactLesson;
    return filtered.find(i => extractLessonNum(i.title) === null);
  };

  const [featuredHits, iiwHits, hopeHits, threeHits, egwHits] = await Promise.all([
    searchYouTubeVideos(`Claudio Carneiro ${quarterLabel} Lesson ${targetLessonNum} ${lessonTitle}`),
    searchYouTubeVideos(`It Is Written Sabbath School ${quarterLabel} Lesson ${targetLessonNum}`),
    searchYouTubeVideos(`Hope Sabbath School ${quarterLabel} Lesson ${targetLessonNum}`),
    searchYouTubeVideos(`3ABN Sabbath School Panel ${quarterLabel} Lesson ${targetLessonNum}`),
    searchYouTubeVideos(`Claudio Carneiro EGW Notes ${quarterLabel} Lesson ${targetLessonNum}`)
  ]);

  const toItem = (
    channelKey: WeeklyVideoItem["channelKey"],
    channelName: string,
    channelHandle: string,
    hit: { videoId: string; title: string; timeAgo: string } | undefined,
    fallbackTitle: string
  ): WeeklyVideoItem => {
    if (hit) {
      return {
        channelKey,
        channelName,
        channelHandle,
        title: hit.title,
        videoId: hit.videoId,
        url: `https://www.youtube.com/watch?v=${hit.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${hit.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        publishedText: hit.timeAgo || quarterLabel,
        isCurrentWeek: true,
        lessonNumberText: `Lesson ${targetLessonNum}`
      };
    }
    return {
      channelKey,
      channelName,
      channelHandle,
      title: `${fallbackTitle} — ${quarterLabel} Lesson ${targetLessonNum}`,
      videoId: "",
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${fallbackTitle} ${quarterLabel} Lesson ${targetLessonNum} ${lessonTitle}`)}`,
      embedUrl: "",
      publishedText: "Search YouTube",
      isCurrentWeek: false,
      lessonNumberText: `Lesson ${targetLessonNum}`
    };
  };

  const featuredHit = pickBest(featuredHits, t => !/egw notes/i.test(t));
  const iiwHit = pickBest(iiwHits, t => /it is written|sabbath school|lesson/i.test(t));
  const hopeHit = pickBest(hopeHits, t => /hope|sabbath school|lesson/i.test(t));
  const threeHit = pickBest(threeHits, t => /3abn|panel|sabbath school/i.test(t));
  const egwHit = pickBest(egwHits, t => /egw|ellen/i.test(t));

  const videos: WeeklySabbathSyncPayload["videos"] = {
    featured: toItem("featured", "Featured Video – Claudio Carneiro", "@ClaudioCarneiro", featuredHit, "Sabbath School"),
    itiswritten: toItem("itiswritten", "It Is Written Sabbath School", "@itiswritten", iiwHit, "It Is Written Sabbath School"),
    hope: toItem("hope", "Hope Sabbath School", "@HopeSabbathSchool", hopeHit, "Hope Sabbath School"),
    threeABN: toItem("threeABN", "3ABN Sabbath School Panel", "@3ABNSabbathSchoolPanelOfficial", threeHit, "3ABN Sabbath School Panel")
  };

  const egwVideo = egwHit
    ? {
        title: egwHit.title,
        videoId: egwHit.videoId,
        url: `https://www.youtube.com/watch?v=${egwHit.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${egwHit.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        dayTimestamps: {}
      }
    : undefined;

  lessonVideosCache.set(cacheKey, { videos, egwVideo, cachedAt: Date.now() });
  return { videos, egwVideo };
}

/**
 * Extracts video items from a YouTube channel page HTML.
 */
async function fetchYouTubeChannelVideos(handle: string): Promise<Array<{ videoId: string; title: string; timeAgo: string }>> {
  const url = `https://www.youtube.com/${handle}/videos`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" }
    });
    if (!res.ok) return [];
    const html = await res.text();
    const startIdx = html.indexOf("ytInitialData = {");
    if (startIdx === -1) return [];
    const jsonStart = startIdx + "ytInitialData = ".length;
    const scriptEnd = html.indexOf(";</script>", jsonStart);
    if (scriptEnd === -1) return [];
    const data = JSON.parse(html.substring(jsonStart, scriptEnd));
    const items = data.contents?.twoColumnBrowseResultsRenderer?.tabs?.[1]?.tabRenderer?.content?.richGridRenderer?.contents || [];
    const list: Array<{ videoId: string; title: string; timeAgo: string }> = [];

    for (const item of items) {
      const vm = item?.richItemRenderer?.content?.lockupViewModel;
      if (vm && vm.contentId) {
        const meta = vm.metadata?.lockupMetadataViewModel;
        const title = meta?.title?.content || "";
        const timeAgo = meta?.metadata?.contentMetadataViewModel?.metadataRows?.[1]?.metadataParts?.[0]?.text?.content || "";
        if (title) {
          list.push({ videoId: vm.contentId, title, timeAgo });
        }
      }
    }
    return list;
  } catch (err) {
    console.warn(`[Sabbath School Sync] Could not fetch YouTube channel ${handle}:`, err);
    return [];
  }
}

/**
 * Standardized weekly template: extracts full YouTube description & duration via InnerTube player API
 * (with watch-page fallback) and maps Sabbath Afternoon..Friday daily study segments [startSeconds, endSeconds].
 * Works for EGW Notes, Pastor Clive Nash / Claudio Carneiro Featured Video, and any channel video with day chapters.
 */
export async function extractVideoDailySegments(
  videoId: string,
  lessonDays?: Array<{ dayIndex: number; dayName: string; title?: string }>
): Promise<{
  durationSeconds: number;
  dayTimestamps: Record<string, { timestamp: string; seconds: number }>;
  dailySegments: VideoDailySegment[];
}> {
  const dayTimestamps: Record<string, { timestamp: string; seconds: number }> = {};
  let durationSeconds = 0;
  let desc = "";

  if (!videoId) {
    return { durationSeconds: 0, dayTimestamps, dailySegments: [] };
  }

  // Primary: InnerTube player API returns untruncated shortDescription + exact lengthSeconds
  try {
    const playerResp = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip"
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "ANDROID",
            clientVersion: "20.10.38",
            hl: "en",
            gl: "US"
          }
        },
        videoId
      }),
      signal: AbortSignal.timeout(10000)
    });
    if (playerResp.ok) {
      const pj: any = await playerResp.json();
      desc = String(pj?.videoDetails?.shortDescription || "");
      durationSeconds = parseInt(String(pj?.videoDetails?.lengthSeconds || "0"), 10) || 0;
    }
  } catch (err) {
    console.warn(`[Sabbath School Sync] InnerTube metadata fetch warning for ${videoId}:`, err);
  }

  // Fallback: YouTube watch page HTML if InnerTube description was empty
  if (!desc) {
    try {
      const res = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
        signal: AbortSignal.timeout(10000)
      });
      if (res.ok) {
        const html = await res.text();
        const shortDescMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
        if (shortDescMatch?.[1]) {
          try {
            desc = JSON.parse(`"${shortDescMatch[1]}"`);
          } catch {
            desc = shortDescMatch[1].replace(/\\n/g, "\n");
          }
        }
        const lenMatch = html.match(/"lengthSeconds":"(\d+)"/);
        if (!durationSeconds && lenMatch?.[1]) {
          durationSeconds = parseInt(lenMatch[1], 10) || 0;
        }
      }
    } catch (err) {
      console.warn(`[Sabbath School Sync] Watch page timestamp fallback error for ${videoId}:`, err);
    }
  }

  const days = [
    "Sabbath Afternoon",
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday"
  ];

  if (desc) {
    for (const day of days) {
      // Matches "00:00 | Sabbath Afternoon", "1:05:51 | Wednesday, December 16", "Sunday - 03:27", etc.
      const r1 = new RegExp(`(\\d{1,2}:\\d{2}(?::\\d{2})?)\\s*(?:\\||–|-|:)?\\s*${day}\\b`, "i");
      const r2 = new RegExp(`\\b${day}(?:\\s*,\\s*[A-Za-z]+\\s+\\d{1,2})?\\s*(?:\\||–|-)\\s*(\\d{1,2}:\\d{2}(?::\\d{2})?)`, "i");
      const m1 = desc.match(r1);
      const m2 = desc.match(r2);
      const ts = m1 ? m1[1] : (m2 ? m2[1] : null);
      if (ts) {
        dayTimestamps[day] = {
          timestamp: ts,
          seconds: parseTimestampToSeconds(ts)
        };
      }
    }
  }

  // Detect any post-Friday chapter marker (e.g. "1:22:12 | Inside Story") so Friday's study window ends cleanly before Inside Story
  let postFridayBoundarySec = 0;
  if (desc && dayTimestamps["Friday"]) {
    const fridaySec = dayTimestamps["Friday"].seconds;
    const allLineTimestamps = desc.matchAll(/(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:\||–|-)\s*([^\n]+)/g);
    for (const m of allLineTimestamps) {
      const sec = parseTimestampToSeconds(m[1]);
      const label = (m[2] || "").trim();
      if (sec > fridaySec + 30 && /inside story|closing|credits|outro/i.test(label)) {
        postFridayBoundarySec = sec;
        break;
      }
    }
  }

  const orderedFound = days
    .map((dayName, dayIndex) => {
      const hit = dayTimestamps[dayName];
      if (!hit) return null;
      return {
        dayIndex,
        dayName,
        timestampText: hit.timestamp,
        startSeconds: hit.seconds,
        lessonDayTitle: stripScriptureRefsFromLessonTitle(lessonDays?.[dayIndex]?.title || dayName)
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.startSeconds - b.startSeconds);

  const dailySegments: VideoDailySegment[] = [];
  if (orderedFound.length >= 3) {
    for (let i = 0; i < orderedFound.length; i++) {
      const curr = orderedFound[i];
      const next = orderedFound[i + 1];
      let endSec = next
        ? next.startSeconds
        : postFridayBoundarySec > curr.startSeconds
        ? postFridayBoundarySec
        : durationSeconds > curr.startSeconds
        ? durationSeconds
        : curr.startSeconds + 240;
      if (endSec <= curr.startSeconds) {
        endSec = curr.startSeconds + 180;
      }
      dailySegments.push({
        dayIndex: curr.dayIndex,
        dayName: curr.dayName,
        timestampText: curr.timestampText,
        startSeconds: curr.startSeconds,
        endSeconds: endSec,
        lessonDayTitle: curr.lessonDayTitle
      });
    }
  }

  return { durationSeconds, dayTimestamps, dailySegments };
}

/**
 * Scrapes current week's lesson from official Adventech / ABSG API.
 */
async function scrapeOfficialLesson(targetDateStr?: string): Promise<{
  quarterlyTitle: string;
  quarterId: string;
  lessonId: string;
  lessonTitle: string;
  memoryVerse: string;
  readForThisWeek: string;
  startDate: string;
  endDate: string;
  days: DailyLessonSection[];
} | null> {
  try {
    const qIndexRes = await fetch("https://sabbath-school.adventech.io/api/v2/en/quarterlies/index.json");
    if (!qIndexRes.ok) return null;
    const quarterlies = await qIndexRes.json();
    // Compute effective study date in America/Cayman (UTC-5), shifted back 1 day so the current week's
    // lesson stays active through all of Sabbath (Saturday) and rolls over cleanly at Saturday Midnight / Sunday 12:00 AM EST.
    const nowUtc = new Date();
    const caymanNow = new Date(nowUtc.getTime() - 5 * 60 * 60 * 1000);
    const effectiveStudyDate = new Date(Date.UTC(
      caymanNow.getUTCFullYear(),
      caymanNow.getUTCMonth(),
      caymanNow.getUTCDate() - 1,
      12, 0, 0
    ));
    const parseAdventechDate = (dStr?: string, endOfDay = false): Date | null => {
      if (!dStr) return null;
      const parts = String(dStr).split("/").map(Number);
      if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
      const [dd, mm, yyyy] = parts;
      return endOfDay
        ? new Date(Date.UTC(yyyy, mm - 1, dd, 23, 59, 59))
        : new Date(Date.UTC(yyyy, mm - 1, dd, 0, 0, 0));
    };

    const adultQuarterlies = (Array.isArray(quarterlies) ? quarterlies : []).filter((q: any) =>
      /^\d{4}-0[1-4]$/.test(String(q?.id || ""))
    );
    const activeQuarter =
      adultQuarterlies.find((q: any) => {
        const st = parseAdventechDate(q.start_date, false);
        const en = parseAdventechDate(q.end_date, true);
        return Boolean(st && en && effectiveStudyDate >= st && effectiveStudyDate <= en);
      }) ||
      adultQuarterlies[0] ||
      quarterlies[0];
    if (!activeQuarter) return null;

    const quarterRes = await fetch(`https://sabbath-school.adventech.io/api/v2/en/quarterlies/${activeQuarter.id}/index.json`);
    if (!quarterRes.ok) return null;
    const quarterData = await quarterRes.json();

    // Determine active lesson strictly by effectiveStudyDate (never hardcoded to Lesson 04)
    const lessons = quarterData.lessons || [];
    let currentLesson: any = null;
    for (const l of lessons) {
      const st = parseAdventechDate(l.start_date, false);
      const en = parseAdventechDate(l.end_date, true);
      if (st && en && effectiveStudyDate >= st && effectiveStudyDate <= en) {
        currentLesson = l;
        break;
      }
    }
    if (!currentLesson && lessons.length > 0) {
      // If between quarters, pick the most recent lesson whose start_date <= effectiveStudyDate
      const past = lessons.filter((l: any) => {
        const st = parseAdventechDate(l.start_date, false);
        return st && st <= effectiveStudyDate;
      });
      currentLesson = past.length > 0 ? past[past.length - 1] : lessons[0];
    }

    const lessonRes = await fetch(`https://sabbath-school.adventech.io/api/v2/en/quarterlies/${activeQuarter.id}/lessons/${currentLesson.id}/index.json`);
    if (!lessonRes.ok) return null;
    const lessonData = await lessonRes.json();

    const daysList = (lessonData.days || []).slice(0, 7);
    const dayNames = [
      "Sabbath Afternoon",
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday"
    ];

    let memoryVerse = "";
    let readForThisWeek = "";

    const dailyLessons: DailyLessonSection[] = await Promise.all(
      daysList.map(async (dayObj: any, idx: number) => {
        let contentParagraphs: string[] = [];
        let egwNotes: string[] = [];
        try {
          const readRes = await fetch(`https://sabbath-school.adventech.io/api/v2/${dayObj.read_path}/index.json`);
          if (readRes.ok) {
            const readData = await readRes.json();
            const rawHtml = readData.content || "";

            // Memory verse and reading extraction
            if (idx === 0) {
              const memMatch = rawHtml.match(/<blockquote>([\s\S]*?)<\/blockquote>/i);
              if (memMatch) {
                memoryVerse = removeScriptureAbbreviationPeriods(
                  memMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
                );
              }
              const readMatch = rawHtml.match(/Read for This Week’s Study<\/h3>\s*<p>([\s\S]*?)<\/p>/i);
              if (readMatch) {
                readForThisWeek = removeScriptureAbbreviationPeriods(
                  readMatch[1].replace(/<[^>]+>/g, "").trim()
                );
              }
            }

            // Clean paragraphs and strip periods from all scripture book abbreviations
            const pMatches = rawHtml.match(/<(p|blockquote|h2|h3|h4)[^>]*>([\s\S]*?)<\/\1>/gi) || [];
            pMatches.forEach((block: string) => {
              const isHeading = /^<h[2-4]/i.test(block);
              const isQuote = /^<blockquote/i.test(block);
              let clean = removeScriptureAbbreviationPeriods(
                block.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()
              );
              if (clean && !clean.includes("Memory Text:") && !clean.includes("Read for This Week’s Study")) {
                const lowerClean = clean.toLowerCase();
                if (
                  lowerClean.includes("quotations are taken from ellen") ||
                  lowerClean.includes("published by pacific press")
                ) {
                  return; // Skip publisher disclaimer
                }

                const isEgwCitation =
                  clean.includes("Supplemental EGW Notes") ||
                  clean.includes("Ellen G. White") ||
                  clean.includes("Ellen White") ||
                  /(?:—|–|-)\s*(?:Steps to Christ|Desire of Ages|Great Controversy|Patriarchs|Prophets|Education|Selected Messages|Ministry of Healing|Conflict and Courage|Christ Triumphant|Testimonies|Sons and Daughters)/i.test(
                    clean
                  );

                if (isEgwCitation) {
                  egwNotes.push(removeScriptureAbbreviationPeriods(clean.replace(/^Supplemental EGW Notes\s*/i, "").trim()));
                } else {
                  if (isHeading) {
                    contentParagraphs.push(`### ${clean}`);
                  } else if (isQuote) {
                    contentParagraphs.push(`> ${clean}`);
                  } else {
                    clean = clean
                      .replace(/([.?!])([A-Z0-9“"’'])/g, "$1 $2")
                      .replace(/([,;])([A-Za-z])/g, "$1 $2")
                      .replace(/(\d+)\s*:\s*(\d+)/g, "$1:$2")
                      .trim();
                    contentParagraphs.push(clean);
                  }
                }
              }
            });
          }
        } catch (rErr) {
          console.warn(`[Sabbath School Sync] Error fetching daily read for day ${idx + 1}:`, rErr);
        }

        if (contentParagraphs.length === 0) {
          contentParagraphs = CANONICAL_BASELINE.dailyLessons[idx]?.lessonContent || ["Study God's Word daily."];
        }

        if (egwNotes.length === 0) {
          egwNotes = CANONICAL_BASELINE.dailyLessons[idx]?.egwNotes || [];
        }

        return {
          dayIndex: idx,
          dayName: dayNames[idx],
          dateString: dayObj.date || "",
          title: dayObj.title || dayNames[idx],
          lessonContent: contentParagraphs,
          egwNotes,
          egwVideoUrl: "",
          egwTimestampText: "",
          egwTimestampSeconds: 0
        };
      })
    );

    return {
      quarterlyTitle: activeQuarter.title || "The Gift of Prophecy",
      quarterId: activeQuarter.id,
      lessonId: currentLesson.id,
      lessonTitle: currentLesson.title || "New Testament Prophets",
      memoryVerse: memoryVerse || CANONICAL_BASELINE.memoryVerse,
      readForThisWeek: readForThisWeek || CANONICAL_BASELINE.readForThisWeek,
      startDate: currentLesson.start_date || "17/10/2026",
      endDate: currentLesson.end_date || "23/10/2026",
      days: dailyLessons
    };
  } catch (err) {
    console.error("[Sabbath School Sync] Official scraper error:", err);
    return null;
  }
}

/**
 * Scrapes official Sabbath School 'Talking Points', Teacher's Edition Commentary,
 * and Hope Sabbath School Discussion questions directly from the official source website.
 */
export async function scrapeOfficialLessonTalkingPoints(
  targetQuarterId?: string,
  targetLessonId?: string
): Promise<ScrapedLessonTalkingPoints> {
  const activeQuarterId = targetQuarterId || "2026-04";
  const activeLessonId = targetLessonId || "04";
  const baseApiUrl = "https://sabbath-school.adventech.io/api/v2";
  const sourceWebsite = "https://sabbath-school.adventech.io";

  let quarterlyTitle = "The Gift of Prophecy (2026 Q4)";
  let lessonTitle = "New Testament Prophets";
  let memoryVerse = "“There are diversities of gifts, but the same Spirit. There are differences of ministries, but the same Lord. And there are diversities of activities, but it is the same God who works all in all” (1 Corinthians 12:4–6, NKJV).";
  let readForThisWeek = "Matt 16:13–16, Eph 2:20, Rev 22:6, Luke 2:36–38, Acts 21:9, Eph 6:10–18.";
  let teacherOverview = "";
  let teacherCommentary = "";
  let teacherLifeApplicationQuestions: string[] = [];
  let hopeSsDiscussionQuestions: string[] = [];
  const dailyLessonPoints: Array<{ dayIndex: number; dayName: string; title: string; mainPoint: string; scriptures: string[] }> = [];

  try {
    const lessonIndexRes = await fetch(`${baseApiUrl}/en/quarterlies/${activeQuarterId}/lessons/${activeLessonId}/index.json`);
    if (lessonIndexRes.ok) {
      const lessonIndexData = await lessonIndexRes.json();
      if (lessonIndexData.lesson?.title) {
        lessonTitle = lessonIndexData.lesson.title;
      }
      const days = lessonIndexData.days || [];
      const tcDay = days.find((d: any) => d.read_path?.includes("teacher-comments"));
      const hopeDay = days.find((d: any) => d.read_path?.includes("hope-ss"));

      // 1. Scrape Teacher Comments (Overview, Commentary, Life Application Talking Points)
      if (tcDay?.read_path) {
        try {
          const tcRes = await fetch(`${baseApiUrl}/${tcDay.read_path}/index.json`);
          if (tcRes.ok) {
            const tcData = await tcRes.json();
            const rawHtml = tcData.content || "";
            const cleanText = removeScriptureAbbreviationPeriods(
              rawHtml.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim()
            );

            const p1Idx = cleanText.indexOf("Part I: Overview");
            const p2Idx = cleanText.indexOf("Part II: Commentary");
            const p3Idx = cleanText.indexOf("Part III: Life Application");

            if (p1Idx !== -1 && p2Idx !== -1) {
              teacherOverview = cleanText.substring(p1Idx, p2Idx).trim();
            } else if (p1Idx !== -1) {
              teacherOverview = cleanText.substring(p1Idx, p1Idx + 1200).trim();
            }

            if (p2Idx !== -1 && p3Idx !== -1) {
              teacherCommentary = cleanText.substring(p2Idx, p3Idx).trim();
            } else if (p2Idx !== -1) {
              teacherCommentary = cleanText.substring(p2Idx, p2Idx + 2000).trim();
            }

            if (p3Idx !== -1) {
              const p3Text = cleanText.substring(p3Idx).trim();
              const qMatches = p3Text.match(/[^.?!]+\?/g) || [];
              teacherLifeApplicationQuestions = qMatches
                .map((q: string) => removeScriptureAbbreviationPeriods(q.trim()))
                .filter((q: string) => q.length > 20 && !q.toLowerCase().includes("choose from among them"));
            }
          }
        } catch (tcErr) {
          console.warn("[Sabbath School Sync] Error scraping Teacher Comments:", tcErr);
        }
      }

      // 2. Scrape Hope Sabbath School Outline Talking Points
      if (hopeDay?.read_path) {
        try {
          const hopeRes = await fetch(`${baseApiUrl}/${hopeDay.read_path}/index.json`);
          if (hopeRes.ok) {
            const hopeData = await hopeRes.json();
            const rawHtml = hopeData.content || "";
            const liMatches = rawHtml.match(/<li>([\s\S]*?)<\/li>/gi) || [];
            hopeSsDiscussionQuestions = liMatches
              .map((li: string) => removeScriptureAbbreviationPeriods(li.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim()))
              .filter((q: string) => q.length > 15);
          }
        } catch (hopeErr) {
          console.warn("[Sabbath School Sync] Error scraping Hope SS Outline:", hopeErr);
        }
      }

      // 3. Scrape the standard daily lessons (Days 1–7)
      const daySlice = days.slice(0, 7);
      for (let i = 0; i < daySlice.length; i++) {
        const dObj = daySlice[i];
        if (dObj.read_path) {
          try {
            const dRes = await fetch(`${baseApiUrl}/${dObj.read_path}/index.json`);
            if (dRes.ok) {
              const dData = await dRes.json();
              const dHtml = dData.content || "";
              const cleanD = removeScriptureAbbreviationPeriods(
                dHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
              );

              if (i === 0) {
                const memMatch = cleanD.match(/Memory Text:\s*“?([^”\n]+(?:”\s*\([^)]+\))?)/i);
                if (memMatch) memoryVerse = removeScriptureAbbreviationPeriods(memMatch[0].replace(/^Memory Text:\s*/i, "").trim());
              }

              const scriptures = cleanD.match(/(?:[123]?\s*)?[A-Z][a-z]+\.?\s*\d+:\d+(?:–\d+|-?\d+)?/g) || [];
              const uniqueScriptures: string[] = scriptures
                .map((s: string) => removeScriptureAbbreviationPeriods(s).replace(/\./g, "").trim())
                .filter((v: string, idx: number, arr: string[]) => arr.indexOf(v) === idx)
                .slice(0, 4);

              dailyLessonPoints.push({
                dayIndex: i,
                dayName: dObj.title || `Day ${i + 1}`,
                title: dData.title || dObj.title || `Day ${i + 1}`,
                mainPoint: cleanD.substring(0, 300) + "...",
                scriptures: uniqueScriptures
              });
            }
          } catch (_dErr) {
            // continue
          }
        }
      }
    }
  } catch (err) {
    console.error("[Sabbath School Sync] scrapeOfficialLessonTalkingPoints error:", err);
  }

  // Fallback defaults if scraping was empty
  if (teacherLifeApplicationQuestions.length === 0) {
    teacherLifeApplicationQuestions = [
      "Jesus was more than a prophet; He was the Word made flesh (John 1:14). How does this Bible truth shape our understanding of His divine authority today?",
      "Ephesians 2:20 describes the church as built on the foundation of the apostles and prophets, with Christ as the cornerstone. How should this notion influence our view of Scripture?",
      "In what ways did New Testament prophets function in local congregations to encourage, comfort, and direct the believers?",
      "What safeguards does the Bible provide in Isaiah 8:20 and 1 John 4:1-3 to detect and reject false prophetic claims in the last days?"
    ];
  }

  if (hopeSsDiscussionQuestions.length === 0) {
    hopeSsDiscussionQuestions = [
      "What inspired testimony did the author of the book of Hebrews give about Jesus as the ultimate prophetic voice (Hebrews 1:1-3)?",
      "Read the prophecy of Moses recorded in Deuteronomy 18:15. In what ways was Jesus like the prophet Moses, and in what ways was He superior?",
      "How did female prophets like Anna (Luke 2:36-38) and Philip's daughters (Acts 21:9) demonstrate the sovereign distribution of spiritual gifts?",
      "Why is loyalty to God's commandments and the faith of Jesus the indispensable test of true prophetic ministry (Revelation 14:12)?"
    ];
  }

  const fullAggregatedText = `
LESSON TITLE: ${lessonTitle}
QUARTERLY: ${quarterlyTitle}
KEY MEMORY VERSE: ${memoryVerse}
READ FOR THIS WEEK: ${readForThisWeek}
SOURCE WEBSITE: ${sourceWebsite} / https://www.sabbathschoolpersonalministries.org/

TEACHER OVERVIEW:
${teacherOverview || "Jesus Christ is the supreme Prophet, embodying the Word made flesh. The New Testament church was established on the foundation of the apostles and prophets."}

TEACHER COMMENTARY:
${teacherCommentary || "The role of New Testament prophets was to proclaim God's message, strengthening believers and calling them to faithfulness within the church community."}

OFFICIAL LIFE APPLICATION & TALKING POINTS (TEACHER'S EDITION):
${teacherLifeApplicationQuestions.map((q, idx) => `${idx + 1}. ${q}`).join("\n")}

HOPE SABBATH SCHOOL INTERACTIVE TALKING POINTS:
${hopeSsDiscussionQuestions.map((q) => `• ${q}`).join("\n")}

DAILY LESSON SCRIPTURE THEMES:
${dailyLessonPoints.map(d => `${d.dayName} (${d.title}): ${d.mainPoint} [Scriptures: ${d.scriptures.join(", ")}]`).join("\n")}
`.trim();

  return {
    quarterlyTitle,
    quarterId: activeQuarterId,
    lessonId: activeLessonId,
    lessonTitle,
    memoryVerse,
    readForThisWeek,
    teacherOverview,
    teacherCommentary,
    teacherLifeApplicationQuestions,
    hopeSsDiscussionQuestions,
    dailyLessonPoints,
    sourceWebsite,
    fullAggregatedText
  };
}

/**
 * Executes full synchronization of official YouTube videos, EGW Notes timestamps, and lesson texts.
 */
let inMemorySyncCache: SabbathSchoolSyncPayload | null = null;

export async function executeSabbathSchoolSync(forceRefresh = false): Promise<SabbathSchoolSyncPayload> {
  console.log(`[Sabbath School Sync] Initiating master synchronization (forceRefresh=${forceRefresh})...`);

  // Ensure storage dir exists safely (handles read-only filesystems in containers)
  try {
    if (!fs.existsSync(STORAGE_DIR)) {
      fs.mkdirSync(STORAGE_DIR, { recursive: true });
    }
  } catch (dirErr) {
    console.warn("[Sabbath School Sync] Read-only or inaccessible storage directory, using memory fallback:", dirErr);
  }

  // Check in-memory cache first
  if (!forceRefresh && inMemorySyncCache) {
    const cachedTime = new Date(inMemorySyncCache.lastSyncedAt).getTime();
    if (Date.now() - cachedTime < 3 * 60 * 60 * 1000 && !inMemorySyncCache.hasPendingRetries) {
      inMemorySyncCache = sanitizeSyncPayloadScriptures(inMemorySyncCache);
      return inMemorySyncCache;
    }
  }

  // Check existing cached week unless forceRefresh is true
  if (!forceRefresh) {
    try {
      if (fs.existsSync(CACHE_FILE)) {
        const rawCached = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as SabbathSchoolSyncPayload;
        const cached = sanitizeSyncPayloadScriptures(rawCached);
        const cachedTime = new Date(cached.lastSyncedAt).getTime();
        const now = Date.now();
        // If cached within last 3 hours and has no pending retries, return cached payload
        if (now - cachedTime < 3 * 60 * 60 * 1000 && !cached.hasPendingRetries) {
          inMemorySyncCache = cached;
          return cached;
        }
      }
    } catch (cErr) {
      console.warn("[Sabbath School Sync] Invalid cache file, refetching...", cErr);
    }
  }

  // 1. Scrape official lesson website
  const scrapedLesson = await scrapeOfficialLesson();
  const quarterlyTitle = scrapedLesson?.quarterlyTitle || CANONICAL_BASELINE.quarterlyTitle;
  const lessonTitle = scrapedLesson?.lessonTitle || CANONICAL_BASELINE.lessonTitle;
  const memoryVerse = scrapedLesson?.memoryVerse || CANONICAL_BASELINE.memoryVerse;
  const readForThisWeek = scrapedLesson?.readForThisWeek || CANONICAL_BASELINE.readForThisWeek;
  const days = scrapedLesson?.days || CANONICAL_BASELINE.dailyLessons;

  // 2. Fetch the 4 official YouTube channels
  const [claudioVids, itIsWrittenVids, hopeVids, threeABNVids] = await Promise.all([
    fetchYouTubeChannelVideos("@ClaudioCarneiro"),
    fetchYouTubeChannelVideos("@itiswritten"),
    fetchYouTubeChannelVideos("@HopeSabbathSchool"),
    fetchYouTubeChannelVideos("@3ABNSabbathSchoolPanelOfficial")
  ]);

  const targetLessonNum = parseInt(String(scrapedLesson?.lessonId || "4"), 10) || 4;
  const extractLessonNumberFromTitle = (title: string): number | null => {
    const match = title.match(/\b(?:lesson|l)\s*#?\s*(\d{1,2})\b/i);
    if (!match) return null;
    const num = parseInt(match[1], 10);
    return Number.isFinite(num) ? num : null;
  };
  const findVideoForLesson = <T extends { title: string }>(
    videos: T[],
    predicate: (v: T) => boolean
  ): T | undefined => {
    const candidates = videos.filter(predicate);
    // 1. Prefer exact lesson number match (prevents pairing next week's early upload with this week's 7-day study)
    const exactMatch = candidates.find(v => extractLessonNumberFromTitle(v.title) === targetLessonNum);
    if (exactMatch) return exactMatch;
    // 2. Fallback only to videos with NO explicit lesson number (never pick a mismatched lesson number)
    return candidates.find(v => extractLessonNumberFromTitle(v.title) === null);
  };

  // Channel 1: Claudio Carneiro (Featured Video & EGW Notes)
  let featuredVideoItem: WeeklyVideoItem = CANONICAL_BASELINE.videos.featured;
  let egwVideoId = CANONICAL_BASELINE.egwVideo.videoId;
  let egwVideoTitle = CANONICAL_BASELINE.egwVideo.title;

  if (claudioVids.length > 0) {
    const egwMatch = findVideoForLesson(claudioVids, v => /egw notes/i.test(v.title));
    if (egwMatch) {
      egwVideoId = egwMatch.videoId;
      egwVideoTitle = egwMatch.title;
    }

    const mainLessonVid = findVideoForLesson(claudioVids, v => !/egw notes/i.test(v.title) && /lesson/i.test(v.title));
    if (mainLessonVid) {
      featuredVideoItem = {
        channelKey: "featured",
        channelName: "Featured Video – Claudio Carneiro",
        channelHandle: "@ClaudioCarneiro",
        title: mainLessonVid.title,
        videoId: mainLessonVid.videoId,
        url: `https://www.youtube.com/watch?v=${mainLessonVid.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${mainLessonVid.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        publishedText: mainLessonVid.timeAgo || "Current Week",
        isCurrentWeek: true,
        lessonNumberText: `Lesson ${targetLessonNum}`
      };
    }
  }

  // Channel 2: It Is Written
  let itiswrittenItem: WeeklyVideoItem = CANONICAL_BASELINE.videos.itiswritten;
  if (itIsWrittenVids.length > 0) {
    const match = findVideoForLesson(itIsWrittenVids, v => /sabbath school/i.test(v.title) || /lesson/i.test(v.title));
    if (match) {
      itiswrittenItem = {
        channelKey: "itiswritten",
        channelName: "It Is Written Sabbath School",
        channelHandle: "@itiswritten",
        title: match.title,
        videoId: match.videoId,
        url: `https://www.youtube.com/watch?v=${match.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${match.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        publishedText: match.timeAgo || "Current Week",
        isCurrentWeek: true,
        lessonNumberText: `Lesson ${targetLessonNum}`
      };
    }
  }

  // Channel 3: Hope Sabbath School
  let hopeItem: WeeklyVideoItem = CANONICAL_BASELINE.videos.hope;
  if (hopeVids.length > 0) {
    const match = findVideoForLesson(hopeVids, v => /lesson/i.test(v.title) || /sabbath school/i.test(v.title));
    if (match) {
      hopeItem = {
        channelKey: "hope",
        channelName: "Hope Sabbath School",
        channelHandle: "@HopeSabbathSchool",
        title: match.title,
        videoId: match.videoId,
        url: `https://www.youtube.com/watch?v=${match.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${match.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        publishedText: match.timeAgo || "Current Week",
        isCurrentWeek: true,
        lessonNumberText: `Lesson ${targetLessonNum}`
      };
    }
  }

  // Channel 4: 3ABN Sabbath School Panel
  let threeABNItem: WeeklyVideoItem = CANONICAL_BASELINE.videos.threeABN;
  if (threeABNVids.length > 0) {
    const match = findVideoForLesson(threeABNVids, v => /sabbath school/i.test(v.title) || /panel/i.test(v.title));
    if (match) {
      threeABNItem = {
        channelKey: "threeABN",
        channelName: "3ABN Sabbath School Panel",
        channelHandle: "@3ABNSabbathSchoolPanelOfficial",
        title: match.title,
        videoId: match.videoId,
        url: `https://www.youtube.com/watch?v=${match.videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${match.videoId}?autoplay=1&controls=1&enablejsapi=1`,
        publishedText: match.timeAgo || "Current Week",
        isCurrentWeek: true,
        lessonNumberText: `Lesson ${targetLessonNum}`
      };
    }
  }

  // Check pending channels
  const pendingChannels: string[] = [];
  if (!featuredVideoItem.isCurrentWeek) pendingChannels.push("Featured Video (Claudio Carneiro)");
  if (!itiswrittenItem.isCurrentWeek) pendingChannels.push("It Is Written");
  if (!hopeItem.isCurrentWeek) pendingChannels.push("Hope Sabbath School");
  if (!threeABNItem.isCurrentWeek) pendingChannels.push("3ABN Sabbath School Panel");

  // 3. Extract Daily Segment Boundaries & Durations across EGW Notes and all 4 weekly videos (permanent weekly template)
  const [egwMeta, featuredMeta, iiwMeta, hopeMeta, threeAbnMeta] = await Promise.all([
    extractVideoDailySegments(egwVideoId, days),
    extractVideoDailySegments(featuredVideoItem.videoId, days),
    extractVideoDailySegments(itiswrittenItem.videoId, days),
    extractVideoDailySegments(hopeItem.videoId, days),
    extractVideoDailySegments(threeABNItem.videoId, days)
  ]);

  if (featuredMeta.durationSeconds) featuredVideoItem.durationSeconds = featuredMeta.durationSeconds;
  if (featuredMeta.dailySegments.length >= 3) featuredVideoItem.dailySegments = featuredMeta.dailySegments;
  if (iiwMeta.durationSeconds) itiswrittenItem.durationSeconds = iiwMeta.durationSeconds;
  if (iiwMeta.dailySegments.length >= 3) itiswrittenItem.dailySegments = iiwMeta.dailySegments;
  if (hopeMeta.durationSeconds) hopeItem.durationSeconds = hopeMeta.durationSeconds;
  if (hopeMeta.dailySegments.length >= 3) hopeItem.dailySegments = hopeMeta.dailySegments;
  if (threeAbnMeta.durationSeconds) threeABNItem.durationSeconds = threeAbnMeta.durationSeconds;
  if (threeAbnMeta.dailySegments.length >= 3) threeABNItem.dailySegments = threeAbnMeta.dailySegments;

  const extractedTimestamps = egwMeta.dayTimestamps;
  const egwDailyBreakdown: Record<string, EgwDailyLink> = {};
  const egwNotesLines: string[] = [];

  const dayKeys = [
    { name: "Sabbath Afternoon", idx: 0, defaultTs: "0:00", defaultSec: 0, date: "October 17" },
    { name: "Sunday", idx: 1, defaultTs: "2:53", defaultSec: 173, date: "October 18" },
    { name: "Monday", idx: 2, defaultTs: "6:35", defaultSec: 395, date: "October 19" },
    { name: "Tuesday", idx: 3, defaultTs: "10:35", defaultSec: 635, date: "October 20" },
    { name: "Wednesday", idx: 4, defaultTs: "13:30", defaultSec: 810, date: "October 21" },
    { name: "Thursday", idx: 5, defaultTs: "17:55", defaultSec: 1075, date: "October 22" },
    { name: "Friday", idx: 6, defaultTs: "21:04", defaultSec: 1264, date: "October 23" }
  ];

  for (const dk of dayKeys) {
    const parsed = extractedTimestamps[dk.name];
    const ts = parsed?.timestamp || dk.defaultTs;
    const sec = parsed?.seconds ?? dk.defaultSec;
    const linkUrl = `https://www.youtube.com/watch?v=${egwVideoId}&t=${sec}s`;

    egwDailyBreakdown[dk.name] = {
      dayName: dk.name,
      dayIndex: dk.idx,
      dateText: dk.date,
      timestampText: ts,
      seconds: sec,
      url: linkUrl
    };

    egwNotesLines.push(`${dk.name} – ${linkUrl}`);

    // Update dailyLesson entry with exact video link
    if (days[dk.idx]) {
      days[dk.idx].egwVideoUrl = linkUrl;
      days[dk.idx].egwTimestampText = ts;
      days[dk.idx].egwTimestampSeconds = sec;
    }
  }

  const lessonLines = days.map(d => `${d.dayName}: ${d.title} (${d.dateString})`);

  const payload: SabbathSchoolSyncPayload = {
    quarterlyTitle,
    quarterId: scrapedLesson?.quarterId || "2026-04",
    lessonId: scrapedLesson?.lessonId || "04",
    lessonTitle,
    memoryVerse,
    readForThisWeek,
    startDate: scrapedLesson?.startDate || "17/10/2026",
    endDate: scrapedLesson?.endDate || "23/10/2026",
    lastSyncedAt: new Date().toISOString(),
    nextScheduledSabbath: "2026-10-25T00:00:00-05:00",
    timezone: "America/Cayman",
    hasPendingRetries: pendingChannels.length > 0,
    pendingChannels,
    nextRetryAt: pendingChannels.length > 0 ? new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString() : undefined,
    videos: {
      featured: featuredVideoItem,
      itiswritten: itiswrittenItem,
      hope: hopeItem,
      threeABN: threeABNItem
    },
    egwVideo: {
      videoId: egwVideoId,
      title: egwVideoTitle,
      fullUrl: `https://www.youtube.com/watch?v=${egwVideoId}`,
      statusNotice: Object.keys(extractedTimestamps).length === 0 ? "EGW Notes timestamps extracted using chapter baseline markers." : undefined,
      durationSeconds: egwMeta.durationSeconds || undefined,
      dailySegments: egwMeta.dailySegments.length >= 3 ? egwMeta.dailySegments : undefined
    },
    egwDailyBreakdown,
    dailyLessons: days,
    formattedOutput: {
      videoLinks: {
        featured: featuredVideoItem.url,
        itIsWritten: itiswrittenItem.url,
        hopeSabbathSchool: hopeItem.url,
        threeABNPanel: threeABNItem.url
      },
      egwNotesDailyBreakdown: egwNotesLines,
      lessonDailyBreakdown: lessonLines
    }
  };

  // Attach cached theological takeaways if available
  try {
    if (fs.existsSync(TAKEAWAYS_CACHE_FILE)) {
      const cachedT = JSON.parse(fs.readFileSync(TAKEAWAYS_CACHE_FILE, "utf8"));
      if (Array.isArray(cachedT.takeaways) && cachedT.takeaways.length > 0) {
        payload.theologicalTakeaways = cachedT.takeaways;
      }
    }
  } catch (_tErr) {}

  const cleanedPayload = sanitizeSyncPayloadScriptures(payload);

  // Only persist to memory/disk cache when a live lesson was actually scraped,
  // so temporary offline failures never lock the app into the Lesson 04 baseline.
  if (scrapedLesson) {
    inMemorySyncCache = cleanedPayload;

    // Write to cache file safely
    try {
      fs.writeFileSync(CACHE_FILE, JSON.stringify(cleanedPayload, null, 2), "utf8");
      console.log(`[Sabbath School Sync] Successfully synchronized and cached lesson "${lessonTitle}" with ${Object.keys(egwDailyBreakdown).length} EGW daily timestamps.`);
    } catch (fsErr) {
      console.warn("[Sabbath School Sync] Could not write cache file to disk (in-memory cache will be used):", fsErr);
    }
  } else {
    console.warn("[Sabbath School Sync] Live lesson scrape failed; returning baseline without overwriting cache.");
  }

  return cleanedPayload;
}

/**
 * Initializes background cron schedule for Saturday Midnight (Sunday 12:00 AM) Cayman Islands time and 3-hour retries.
 */
export function initSabbathSchoolCronScheduler(onWeek13CoverReminder?: (info: { quarterId: string; quarterlyTitle: string; lessonId: string }) => void) {
  console.log("[Sabbath School Scheduler] Initializing master automation scheduler (Saturday Midnight / Sunday 12:00 AM America/Cayman EST)...");

  // Perform immediate initial synchronization on startup
  executeSabbathSchoolSync(false).catch(err => {
    console.warn("[Sabbath School Scheduler] Initial sync warning:", err);
  });

  // Check every 60 seconds for scheduled times
  let lastSabbathSyncDay = -1;
  let lastWeek13ReminderQuarter = "";
  let lastRetryCheckTime = Date.now();

  setInterval(async () => {
    try {
      const now = new Date();
      // America/Cayman is always UTC-5
      const caymanHours = (now.getUTCHours() - 5 + 24) % 24;
      const caymanDay = (now.getUTCDay() + (now.getUTCHours() < 5 ? -1 : 0) + 7) % 7;
      const caymanMinutes = now.getUTCMinutes();

      // Check if Saturday Midnight / Sunday 12:00 AM (day 0, 00:00) Cayman Islands time
      // so the new week's Sabbath School lesson is fresh and ready for Sunday morning study
      if (caymanDay === 0 && caymanHours === 0 && caymanMinutes === 0) {
        if (lastSabbathSyncDay !== now.getUTCDate()) {
          lastSabbathSyncDay = now.getUTCDate();
          console.log("[Sabbath School Scheduler] Saturday Midnight (Sunday 12:00 AM) Cayman Islands time reached. Triggering mandatory weekly sync!");
          await executeSabbathSchoolSync(true);
        }
      }

      // 3-hour retry check for pending channels
      if (Date.now() - lastRetryCheckTime >= 3 * 60 * 60 * 1000) {
        lastRetryCheckTime = Date.now();
        if (fs.existsSync(CACHE_FILE)) {
          const cached = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) as SabbathSchoolSyncPayload;
          if (cached.hasPendingRetries) {
            console.log("[Sabbath School Scheduler] Pending channels detected. Running 3-hour retry check...");
            await executeSabbathSchoolSync(true);
          }
        }
      }
    } catch (schedErr) {
      console.error("[Sabbath School Scheduler] Scheduler interval error:", schedErr);
    }
  }, 60 * 1000);
}
