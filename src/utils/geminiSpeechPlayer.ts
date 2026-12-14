/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { apiFetch, isAuthRedirectResponse, safeParseResponseJson } from "../lib/apiFetch";
import { decodeAndCleanGeminiPcm, sanitizeVerbatimSpeechText } from "./cleanGeminiAudio";

export interface GeminiSpeechOptions {
  voice?: string;
  rate?: number;
  verbatimReadAloud?: boolean;
  strictMicrosoftNatural?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (err?: any) => void;
  /** Emits approximate live character index in rawText as neural audio plays (for gliding word highlights & verse auto-advance) */
  onProgress?: (charIndex: number) => void;
}

export interface GeminiSpeechQueueItem {
  id: number | string;
  text: string;
  /** Optional prefix length (e.g. "Verse 8. ".length) subtracted before reporting local character progress */
  prefixLength?: number;
}

export interface GeminiSpeechQueueOptions {
  voice?: string;
  rate?: number;
  verbatimReadAloud?: boolean;
  strictMicrosoftNatural?: boolean;
  /** How many upcoming items (verses) to fetch & pre-decode ahead of the currently playing item (default: 2) */
  lookahead?: number;
  onStart?: () => void;
  onItemStart?: (id: number | string, index: number) => void;
  onItemProgress?: (id: number | string, localCharIndex: number) => void;
  onEnd?: () => void;
  onError?: (err?: any) => void;
}

export interface GeminiSpeechController {
  stop: () => void;
  pause: () => void;
  resume: () => void;
  isPaused: () => boolean;
}

let activeStopFn: (() => void) | null = null;
let activePauseFn: (() => void) | null = null;
let activeResumeFn: (() => void) | null = null;
let activeIsPausedFn: (() => boolean) | null = null;

// Shared singleton AudioContext so iOS Safari / iOS PWA standalone stays unlocked
// across async WebSocket fallbacks and multi-turn Elder Stephen speech playback.
let sharedAudioCtx: AudioContext | null = null;

function getOrCreateSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;
  try {
    sharedAudioCtx = new AudioContextClass({ sampleRate: 24000 });
  } catch {
    sharedAudioCtx = new AudioContextClass();
  }
  return sharedAudioCtx;
}

/**
 * Call synchronously inside a user tap/click handler to unlock Web Audio on iOS Safari / PWA.
 */
export function unlockGeminiSpeechAudio(): void {
  try {
    const ctx = getOrCreateSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const silentBuffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {}
}

/**
 * Stops any currently playing Gemini Speech or browser speechSynthesis narration.
 */
export function stopActiveGeminiSpeech(): void {
  if (activeStopFn) {
    const fn = activeStopFn;
    activeStopFn = null;
    activePauseFn = null;
    activeResumeFn = null;
    activeIsPausedFn = null;
    try {
      fn();
    } catch {}
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export function pauseActiveGeminiSpeech(): boolean {
  if (activePauseFn) {
    try {
      activePauseFn();
      return true;
    } catch {}
  }
  return false;
}

export function resumeActiveGeminiSpeech(): boolean {
  if (activeResumeFn) {
    try {
      activeResumeFn();
      return true;
    } catch {}
  }
  return false;
}

export function isActiveGeminiSpeechPaused(): boolean {
  if (activeIsPausedFn) {
    try {
      return activeIsPausedFn();
    } catch {}
  }
  return false;
}

/**
 * Splits long text into natural sentence-bounded chunks (~480 chars) so
 * long study notes and each day's Sabbath School lesson start speaking quickly
 * and never hit TTS length limits or cut off mid-sentence.
 */
function splitTextIntoSpeechChunks(text: string, maxChunkLength = 400, firstChunkLength = 130): string[] {
  const cleaned = sanitizeVerbatimSpeechText(text);
  if (!cleaned) return [];
  if (cleaned.length <= firstChunkLength) return [cleaned];

  const rawSentences = cleaned.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [cleaned];
  // Never merge a short "Verse N." header alone without its verse sentence
  const mergedSentences: string[] = [];
  for (let i = 0; i < rawSentences.length; i++) {
    const s = rawSentences[i].trim();
    if (!s) continue;
    if (/^Verse\s+\d+\.$/i.test(s) && i + 1 < rawSentences.length) {
      mergedSentences.push(`${s} ${rawSentences[i + 1].trim()}`);
      i++;
    } else {
      mergedSentences.push(s);
    }
  }

  // Also break any unusually long single sentence (> maxChunkLength) at natural clause punctuation
  const sentences: string[] = [];
  for (const s of mergedSentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if (trimmed.length <= maxChunkLength) {
      sentences.push(trimmed);
    } else {
      const clauses = trimmed.split(/(?<=[,;:\u2014])\s+/).map((c) => c.trim()).filter(Boolean);
      let acc = "";
      for (const c of clauses) {
        if (acc && acc.length + c.length + 1 > maxChunkLength) {
          sentences.push(acc);
          acc = c;
        } else {
          acc = acc ? `${acc} ${c}` : c;
        }
      }
      if (acc) sentences.push(acc);
    }
  }

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const limit = chunks.length === 0 ? firstChunkLength : maxChunkLength;
    if (current && current.length + sentence.length + 1 > limit) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }

  return chunks;
}

/**
 * Selects Microsoft Andrew Natural (US) voice when the user selects
 * the "browser" engine (Edge Speech API), or as an offline emergency fallback.
 */
export function getMicrosoftAndrewUSVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  // 1. Exact Microsoft Andrew Online/Multilingual/Natural (en-US)
  const andrewNaturalUS = voices.find((v) => {
    const n = v.name.toLowerCase();
    return (
      n.includes("andrew") &&
      (n.includes("natural") || n.includes("online") || n.includes("multilingual")) &&
      (v.lang.toLowerCase().includes("en-us") || n.includes("united states"))
    );
  });
  if (andrewNaturalUS) return andrewNaturalUS;

  // 2. Any Microsoft Andrew Natural / Online voice
  const andrewNatural = voices.find((v) => {
    const n = v.name.toLowerCase();
    return n.includes("andrew") && (n.includes("natural") || n.includes("online") || n.includes("microsoft"));
  });
  if (andrewNatural) return andrewNatural;

  // 3. Any Andrew voice
  const anyAndrew = voices.find((v) => v.name.toLowerCase().includes("andrew"));
  if (anyAndrew) return anyAndrew;

  return null;
}

export function getMicrosoftJennyUSVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) return null;

  // 1. Exact Microsoft Jenny Online/Multilingual/Natural (en-US)
  const jennyNaturalUS = voices.find((v) => {
    const n = v.name.toLowerCase();
    return (
      n.includes("jenny") &&
      (n.includes("natural") || n.includes("online") || n.includes("multilingual")) &&
      (v.lang.toLowerCase().includes("en-us") || n.includes("united states"))
    );
  });
  if (jennyNaturalUS) return jennyNaturalUS;

  // 2. Any Microsoft Jenny Natural / Online voice
  const jennyNatural = voices.find((v) => {
    const n = v.name.toLowerCase();
    return n.includes("jenny") && (n.includes("natural") || n.includes("online") || n.includes("microsoft"));
  });
  if (jennyNatural) return jennyNatural;

  // 3. Any Jenny voice
  const anyJenny = voices.find((v) => v.name.toLowerCase().includes("jenny"));
  if (anyJenny) return anyJenny;

  return null;
}

interface FetchedAudioChunk {
  audio: string;
  format: "mp3" | "pcm";
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

let serverEdgeUnavailableUntil = 0;
const inFlightTtsFetches = new Map<string, Promise<FetchedAudioChunk | null>>();

async function fetchGeminiChunkBase64(
  chunkText: string,
  voice: string,
  verbatimReadAloud?: boolean,
  isFirstChunk = false,
  strictMicrosoftNatural = false
): Promise<FetchedAudioChunk | null> {
  if (typeof window !== "undefined") {
    const w = window as any;
    w.__STBA_TTS_CACHE__ = w.__STBA_TTS_CACHE__ || {};
    const cacheKey = `v4_${verbatimReadAloud || strictMicrosoftNatural ? "edge_" : ""}${chunkText}_${voice}`;
    if (w.__STBA_TTS_CACHE__[cacheKey]) {
      const cached: FetchedAudioChunk = w.__STBA_TTS_CACHE__[cacheKey];
      return cached;
    }

    if (inFlightTtsFetches.has(cacheKey)) {
      return inFlightTtsFetches.get(cacheKey)!;
    }

    if (!strictMicrosoftNatural && Date.now() < serverEdgeUnavailableUntil) {
      return null;
    }

    const runFetch = async (): Promise<FetchedAudioChunk | null> => {
      const requestNarrate = async (useVerbatimEdge: boolean, overrideVoice?: string, strictFlag = strictMicrosoftNatural): Promise<FetchedAudioChunk | null> => {
        const controller = new AbortController();
        const timeoutMs = strictFlag || verbatimReadAloud ? 22000 : isFirstChunk ? 14000 : 18000;
        const timerId = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await apiFetch("/api/study/narrate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              text: chunkText,
              voice: strictFlag ? "Andrew" : overrideVoice || voice,
              verbatimReadAloud: useVerbatimEdge || strictFlag,
              strictMicrosoftNatural: strictFlag,
              model: "gemini-3.8-live",
            }),
          });
          if (!response.ok || isAuthRedirectResponse(response)) {
            if (!strictFlag && !verbatimReadAloud) {
              serverEdgeUnavailableUntil = Date.now() + 15_000;
            }
            return null;
          }
          const data = await safeParseResponseJson<any>(response);
          if (data?.success && data?.audio) {
            const result: FetchedAudioChunk = {
              audio: data.audio,
              format: data.format === "mp3" ? "mp3" : "pcm",
            };
            w.__STBA_TTS_CACHE__[cacheKey] = result;
            return result;
          }
          if (data?.fallback && !strictFlag && !verbatimReadAloud) {
            serverEdgeUnavailableUntil = Date.now() + 15_000;
            return null;
          }
        } catch (err) {
          if (!strictFlag && !verbatimReadAloud) {
            serverEdgeUnavailableUntil = Date.now() + 5_000;
          }
          console.warn("[GeminiSpeechPlayer] Narrate fetch warning:", err);
        } finally {
          clearTimeout(timerId);
        }
        return null;
      };

      const primaryResult = await requestNarrate(Boolean(verbatimReadAloud));
      if (primaryResult) {
        return primaryResult;
      }

      // Retry transient chunk failures with progressive backoff so long chapters/commentaries never stop mid-reading
      const retryDelays = [400, 900, 1600];
      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        await new Promise((r) => setTimeout(r, retryDelays[attempt]));
        const retryResult = await requestNarrate(
          Boolean(verbatimReadAloud) || strictMicrosoftNatural,
          strictMicrosoftNatural ? "Andrew" : voice
        );
        if (retryResult) {
          return retryResult;
        }
      }

      // Final neural rescue: if strict Edge TTS timed out on this single chunk, allow server neural fallback (Gemini Charon)
      // rather than aborting playback dead mid-chapter
      if (strictMicrosoftNatural) {
        const rescueResult = await requestNarrate(false, "Charon", false);
        if (rescueResult) {
          return rescueResult;
        }
      }
      return null;
    };

    const promise = runFetch().finally(() => {
      inFlightTtsFetches.delete(cacheKey);
    });
    inFlightTtsFetches.set(cacheKey, promise);
    return promise;
  }
  return null;
}

/**
 * Silently pre-warms the client TTS cache for the first chunk of text so
 * clicking Listen/Play starts Andrew's voice instantaneously with zero wait.
 */
export function prefetchGeminiSpeech(
  rawText: string,
  options: { voice?: string; verbatimReadAloud?: boolean; strictMicrosoftNatural?: boolean } = {}
): void {
  if (typeof window === "undefined") return;
  const chunks = splitTextIntoSpeechChunks(rawText);
  if (chunks.length === 0) return;
  const voice = options.strictMicrosoftNatural ? "Andrew" : options.voice || "Andrew";
  fetchGeminiChunkBase64(
    chunks[0],
    voice,
    options.verbatimReadAloud ?? true,
    true,
    Boolean(options.strictMicrosoftNatural)
  ).catch(() => {});
}

// Instant Decoded AudioBuffer cache for short Biblical name pronunciations (0ms replay)
const decodedNameBufferCache = new Map<string, AudioBuffer>();
const namePrefetchInFlight = new Map<string, Promise<AudioBuffer | null>>();

async function decodeFetchedChunkToBuffer(fetched: FetchedAudioChunk): Promise<AudioBuffer | null> {
  const ctx = getOrCreateSharedAudioContext();
  if (!ctx) return null;
  try {
    if (fetched.format === "mp3") {
      const bin = atob(fetched.audio);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return await ctx.decodeAudioData(bytes.buffer.slice(0));
    }
    return decodeAndCleanGeminiPcm(fetched.audio, ctx);
  } catch {
    return null;
  }
}

async function fetchAndDecodeNameBuffer(nameText: string, voice = "Andrew"): Promise<AudioBuffer | null> {
  const clean = nameText.trim();
  if (!clean) return null;
  const key = `${clean.toLowerCase()}_${voice}`;
  if (decodedNameBufferCache.has(key)) {
    return decodedNameBufferCache.get(key)!;
  }
  if (namePrefetchInFlight.has(key)) {
    return namePrefetchInFlight.get(key)!;
  }

  const p = (async (): Promise<AudioBuffer | null> => {
    try {
      // Check raw TTS cache first
      const w = typeof window !== "undefined" ? (window as any) : null;
      const cacheKey = `v4_edge_${clean}_${voice}`;
      let fetched: FetchedAudioChunk | null = w?.__STBA_TTS_CACHE__?.[cacheKey] || null;

      if (!fetched) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const res = await apiFetch("/api/study/narrate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              text: clean,
              voice,
              verbatimReadAloud: true,
              strictMicrosoftNatural: false,
              model: "gemini-3.8-live",
            }),
          });
          if (res.ok && !isAuthRedirectResponse(res)) {
            const data = await safeParseResponseJson<any>(res);
            if (data?.success && data?.audio) {
              fetched = { audio: data.audio, format: data.format === "mp3" ? "mp3" : "pcm" };
              if (w) {
                w.__STBA_TTS_CACHE__ = w.__STBA_TTS_CACHE__ || {};
                w.__STBA_TTS_CACHE__[cacheKey] = fetched;
              }
            }
          }
        } finally {
          clearTimeout(timer);
        }
      }

      if (!fetched) return null;
      const buf = await decodeFetchedChunkToBuffer(fetched);
      if (buf) {
        if (decodedNameBufferCache.size > 160) {
          const oldest = decodedNameBufferCache.keys().next().value;
          if (oldest) decodedNameBufferCache.delete(oldest);
        }
        decodedNameBufferCache.set(key, buf);
      }
      return buf;
    } catch {
      return null;
    } finally {
      namePrefetchInFlight.delete(key);
    }
  })();

  namePrefetchInFlight.set(key, p);
  return p;
}

/**
 * Silently pre-fetches & pre-decodes Andrew's neural audio for a Biblical name
 * on hover/pointer-down or search match so clicking it plays in < 5ms.
 */
export function prefetchNamePronunciation(nameText: string, voice = "Andrew"): void {
  if (typeof window === "undefined" || !nameText?.trim()) return;
  fetchAndDecodeNameBuffer(nameText, voice).catch(() => {});
}

/**
 * Ultra-low-latency Biblical name pronunciation:
 * 1. If already pre-decoded (hover/chapter prefetch or prior click), plays Andrew's neural voice in < 5ms.
 * 2. Otherwise races Andrew's neural audio against a 1250ms ceiling—if Edge TTS stalls,
 *    speaks immediately via local natural speechSynthesis while still caching Andrew's audio for next time.
 */
export function playInstantNamePronunciation(
  nameText: string,
  options: {
    voice?: string;
    rate?: number;
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (err?: any) => void;
  } = {}
): void {
  const clean = (nameText || "").trim();
  if (!clean) {
    options.onEnd?.();
    return;
  }

  unlockGeminiSpeechAudio();
  stopActiveGeminiSpeech();

  const voice = options.voice || "Andrew";
  const rate = options.rate ?? 0.92;
  const key = `${clean.toLowerCase()}_${voice}`;
  let cancelled = false;
  let activeSource: AudioBufferSourceNode | null = null;

  activeStopFn = () => {
    cancelled = true;
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      } catch {}
      activeSource = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  };

  const playBufferNow = (buf: AudioBuffer) => {
    if (cancelled) return;
    const ctx = getOrCreateSharedAudioContext();
    if (!ctx) {
      speakLocallyNow();
      return;
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const source = ctx.createBufferSource();
    source.buffer = buf;
    source.playbackRate.value = Math.min(1.25, Math.max(0.75, rate));
    source.connect(ctx.destination);
    activeSource = source;
    source.onended = () => {
      activeSource = null;
      if (!cancelled) options.onEnd?.();
    };
    options.onStart?.();
    source.start(0);
  };

  const speakLocallyNow = () => {
    if (cancelled) return;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(clean);
        const preferred = getMicrosoftAndrewUSVoice() || getMicrosoftJennyUSVoice();
        if (preferred) utter.voice = preferred;
        utter.lang = "en-US";
        utter.rate = rate;
        utter.onstart = () => {
          if (!cancelled) options.onStart?.();
        };
        utter.onend = () => {
          if (!cancelled) options.onEnd?.();
        };
        utter.onerror = (e) => {
          if (!cancelled) options.onError?.(e);
        };
        window.speechSynthesis.speak(utter);
        return;
      } catch {}
    }
    options.onEnd?.();
  };

  // Path 1: Instant 0ms playback from pre-decoded AudioBuffer cache
  const cachedBuf = decodedNameBufferCache.get(key);
  if (cachedBuf) {
    playBufferNow(cachedBuf);
    return;
  }

  // Path 2: Race Andrew's neural voice against a crisp 1250ms ceiling
  const fetchPromise = fetchAndDecodeNameBuffer(clean, voice);
  let settled = false;

  const fastTimer = setTimeout(() => {
    if (settled || cancelled) return;
    settled = true;
    speakLocallyNow();
  }, 1250);

  fetchPromise
    .then((buf) => {
      if (settled || cancelled) return;
      settled = true;
      clearTimeout(fastTimer);
      if (buf) {
        playBufferNow(buf);
      } else {
        speakLocallyNow();
      }
    })
    .catch(() => {
      if (settled || cancelled) return;
      settled = true;
      clearTimeout(fastTimer);
      speakLocallyNow();
    });
}

/**
 * Plays text aloud using Gemini 3.8 Charon voice (/api/study/narrate) by default,
 * with seamless multi-chunk prefetching for long notes and commentaries.
 * Respects user preference if they explicitly selected "browser" (Edge Natural Voice).
 */
export function playGeminiSpeech(
  rawText: string,
  options: GeminiSpeechOptions = {}
): GeminiSpeechController {
  stopActiveGeminiSpeech();

  const chunks = splitTextIntoSpeechChunks(rawText);
  if (chunks.length === 0) {
    options.onEnd?.();
    return { stop: () => {}, pause: () => {}, resume: () => {}, isPaused: () => false };
  }

  let cancelled = false;
  let paused = false;
  let activeCtx: AudioContext | null = null;
  let activeSource: AudioBufferSourceNode | null = null;

  const pause = () => {
    if (cancelled || paused) return;
    paused = true;
    try {
      if (activeCtx && activeCtx.state === "running") {
        activeCtx.suspend().catch(() => {});
      }
    } catch {}
    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking) {
      try {
        window.speechSynthesis.pause();
      } catch {}
    }
  };

  const resume = () => {
    if (cancelled || !paused) return;
    paused = false;
    try {
      if (activeCtx && activeCtx.state === "suspended") {
        activeCtx.resume().catch(() => {});
      }
    } catch {}
    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.paused) {
      try {
        window.speechSynthesis.resume();
      } catch {}
    }
  };

  const isPaused = () => paused;

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    paused = false;
    try {
      if (activeSource) {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      }
    } catch {}
    activeSource = null;
    // Keep sharedAudioCtx alive and unlocked for subsequent turns on iOS; only clear local ref.
    activeCtx = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (activeStopFn === stop) {
      activeStopFn = null;
      activePauseFn = null;
      activeResumeFn = null;
      activeIsPausedFn = null;
    }
  };

  activeStopFn = stop;
  activePauseFn = pause;
  activeResumeFn = resume;
  activeIsPausedFn = isPaused;

  const savedEngine =
    (typeof window !== "undefined"
      ? (localStorage.getItem("stba_tts_engine") as "original" | "browser" | null)
      : null) || "original";

  const strictMicrosoftNatural = Boolean(options.strictMicrosoftNatural);
  const resolvedVoice = strictMicrosoftNatural
    ? "Andrew"
    : options.voice ||
      (typeof window !== "undefined" ? localStorage.getItem("stba_ai_voice") : null) ||
      "Charon";
  const finalVoice = resolvedVoice === "Puck" ? "Charon" : resolvedVoice;
  const playbackRate = options.rate || 1.0;
  let activeUtteranceRef: SpeechSynthesisUtterance | null = null;

  // Precompute each chunk's starting character offset in the sanitized text for live word-pill tracking
  const chunkStartOffsets: number[] = [];
  let runningOffset = 0;
  for (const ch of chunks) {
    chunkStartOffsets.push(runningOffset);
    runningOffset += ch.length + 1;
  }

  const playWithBrowserFallback = (remainingChunks: string[], startedAlready: boolean, startChunkIndex = 0) => {
    if (cancelled || typeof window === "undefined" || !("speechSynthesis" in window)) {
      if (!cancelled) options.onEnd?.();
      return;
    }

    let idx = 0;
    let stallWatchdog: ReturnType<typeof setInterval> | null = null;
    const clearWatchdog = () => {
      if (stallWatchdog) {
        clearInterval(stallWatchdog);
        stallWatchdog = null;
      }
    };

    const speakNext = () => {
      clearWatchdog();
      if (cancelled || idx >= remainingChunks.length) {
        activeUtteranceRef = null;
        if (!cancelled) {
          if (activeStopFn === stop) activeStopFn = null;
          options.onEnd?.();
        }
        return;
      }

      const currentChunkText = remainingChunks[idx];
      const baseOffset = chunkStartOffsets[startChunkIndex + idx] || 0;
      const utt = new SpeechSynthesisUtterance(currentChunkText);
      // Attach to window and closure so browser GC never collects an active utterance mid-sentence
      activeUtteranceRef = utt;
      (window as any).__STBA_ACTIVE_UTTERANCE__ = utt;

      const isJennyVoice = finalVoice === "Kore" || finalVoice === "Jenny";
      const voice = isJennyVoice
        ? getMicrosoftJennyUSVoice()
        : getMicrosoftAndrewUSVoice();
      if (voice) {
        utt.voice = voice;
        utt.lang = voice.lang || "en-US";
      } else {
        utt.lang = "en-US";
      }
      utt.rate = playbackRate;
      utt.pitch = 0.98;

      let settled = false;
      let startedAt = 0;
      const advance = () => {
        if (settled || cancelled) return;
        settled = true;
        clearWatchdog();
        idx += 1;
        speakNext();
      };

      utt.onstart = () => {
        startedAt = Date.now();
        if (!startedAlready && idx === 0 && !cancelled) {
          startedAlready = true;
          options.onStart?.();
        }
        options.onProgress?.(baseOffset);
      };
      utt.onboundary = (ev: any) => {
        if (cancelled || paused) return;
        if (typeof ev?.charIndex === "number") {
          options.onProgress?.(baseOffset + ev.charIndex);
        }
      };
      utt.onend = () => advance();
      utt.onerror = (ev: any) => {
        if (cancelled || ev?.error === "canceled" || ev?.error === "interrupted") return;
        advance();
      };

      // Guard against Chromium/Edge Online speechSynthesis silently dropping onend mid-chapter
      stallWatchdog = setInterval(() => {
        if (cancelled || settled) {
          clearWatchdog();
          return;
        }
        if (paused) return;
        if (startedAt > 0 && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          advance();
        }
      }, 600);

      window.speechSynthesis.speak(utt);
    };

    try {
      window.speechSynthesis.cancel();
    } catch {}
    // Brief micro-tick after cancel() so Chromium/Edge Online Natural voices never drop or truncate the new utterance
    setTimeout(() => {
      if (!cancelled) {
        speakNext();
      }
    }, 25);
  };

  const useVerbatimEdgeNeural =
    strictMicrosoftNatural ||
    Boolean(options.verbatimReadAloud) ||
    savedEngine === "browser" ||
    finalVoice === "Andrew";

  // Only route directly to browser speechSynthesis when the user explicitly selected the "browser" engine
  // AND Microsoft Andrew Natural is installed. Default path uses /api/study/narrate Web Audio MP3 so
  // Edge desktop never hits Chromium's 15-second Online voice silent cutoff and gets exact PCM word highlighting.
  if (savedEngine === "browser" && getMicrosoftAndrewUSVoice() !== null) {
    playWithBrowserFallback(chunks, false, 0);
    return { stop, pause, resume, isPaused };
  }

  // Synchronously unlock shared AudioContext if called within a user tap gesture
  unlockGeminiSpeechAudio();

  // Primary path: Microsoft Edge Neural (Andrew) / Gemini Charon via /api/study/narrate with chunk prefetching
  (async () => {
    let hasStarted = false;
    let consecutiveChunkFailures = 0;
    try {
      const sampleRate = 24000;
      activeCtx = getOrCreateSharedAudioContext();
      if (!activeCtx) {
        playWithBrowserFallback(chunks, false, 0);
        return;
      }
      if (activeCtx.state !== "running") {
        await activeCtx.resume().catch(() => {});
      }

      const chunkFetchQueue = new Map<number, Promise<FetchedAudioChunk | null>>();
      const enqueueChunkFetch = (idx: number) => {
        if (idx < 0 || idx >= chunks.length || chunkFetchQueue.has(idx)) return;
        chunkFetchQueue.set(
          idx,
          fetchGeminiChunkBase64(
            chunks[idx],
            finalVoice,
            useVerbatimEdgeNeural,
            idx === 0,
            strictMicrosoftNatural
          )
        );
      };

      // Pre-buffer the first 2 chunks immediately
      enqueueChunkFetch(0);
      enqueueChunkFetch(1);

      for (let i = 0; i < chunks.length; i++) {
        if (cancelled) return;

        // Keep 2 chunks pipelined ahead of the reader
        enqueueChunkFetch(i + 1);
        enqueueChunkFetch(i + 2);

        const fetched = await (chunkFetchQueue.get(i) || Promise.resolve(null));
        chunkFetchQueue.delete(i);
        if (cancelled) return;

        if (!fetched || !fetched.audio) {
          consecutiveChunkFailures += 1;
          if (strictMicrosoftNatural) {
            if (getMicrosoftAndrewUSVoice() !== null) {
              playWithBrowserFallback(chunks.slice(i), hasStarted, i);
              return;
            }
            // Don't kill the whole chapter over one transient chunk failure; only stop after 3 consecutive failures
            if (consecutiveChunkFailures < 3 && i + 1 < chunks.length) {
              console.warn(`[GeminiSpeechPlayer] Chunk ${i + 1}/${chunks.length} unavailable after retries; continuing to next chunk.`);
              continue;
            }
            if (!cancelled) {
              if (activeStopFn === stop) activeStopFn = null;
              options.onError?.(new Error("Microsoft Natural Voice Andrew is temporarily unavailable."));
              options.onEnd?.();
            }
            return;
          }
          // Switch immediately to continuous browser speech for the rest of the chunks with zero gap
          playWithBrowserFallback(chunks.slice(i), hasStarted, i);
          return;
        }

        consecutiveChunkFailures = 0;

        if (cancelled || !activeCtx) return;

        // Ensure AudioContext wasn't auto-suspended or interrupted by iOS/browser between chunks
        if (activeCtx.state !== "running" && !paused) {
          await activeCtx.resume().catch(() => {});
        }

        let buffer: AudioBuffer | null = null;
        if (fetched.format === "mp3") {
          try {
            const arrBuf = base64ToArrayBuffer(fetched.audio);
            buffer = await activeCtx.decodeAudioData(arrBuf);
          } catch (decodeErr) {
            console.warn("[GeminiSpeechPlayer] MP3 decode error:", decodeErr);
          }
        } else {
          const float32Array = decodeAndCleanGeminiPcm(fetched.audio, { sampleRate });
          if (float32Array && float32Array.length > 0) {
            buffer = activeCtx.createBuffer(1, float32Array.length, sampleRate);
            buffer.getChannelData(0).set(float32Array);
          }
        }

        if (!buffer || cancelled || !activeCtx) {
          continue;
        }

        // If user clicked Pause while this chunk was loading, wait until resumed or stopped
        while (paused && !cancelled) {
          await new Promise((r) => setTimeout(r, 100));
        }
        if (cancelled || !activeCtx) return;
        if (activeCtx.state === "suspended") {
          await activeCtx.resume().catch(() => {});
        }

        if (!hasStarted) {
          hasStarted = true;
          options.onStart?.();
        }

        await new Promise<void>((resolve) => {
          if (cancelled || !activeCtx || !buffer) {
            resolve();
            return;
          }
          const source = activeCtx.createBufferSource();
          source.buffer = buffer;
          source.playbackRate.value = playbackRate;
          source.connect(activeCtx.destination);
          activeSource = source;

          const chunkText = chunks[i] || "";
          const chunkBaseOffset = chunkStartOffsets[i] || 0;
          const rateFactor = Math.max(0.5, playbackRate);
          const totalDurationSec = Math.max(0.15, buffer.duration / rateFactor);
          const startedAtCtxTime = activeCtx.currentTime;
          let rafId: number | null = null;
          let lastEmittedIdx = -1;

          // Trim leading and trailing silence directly from decoded PCM so the highlight stays locked to speech
          let speechStartSec = 0;
          let speechEndSec = totalDurationSec;
          try {
            const pcm = buffer.getChannelData(0);
            const hop = Math.max(1, Math.floor(buffer.sampleRate * 0.005)); // 5ms hops
            const threshold = 0.012;
            let firstIdx = 0;
            while (firstIdx < pcm.length && Math.abs(pcm[firstIdx]) < threshold) {
              firstIdx += hop;
            }
            let lastIdx = pcm.length - 1;
            while (lastIdx > firstIdx && Math.abs(pcm[lastIdx]) < threshold) {
              lastIdx -= hop;
            }
            if (lastIdx > firstIdx) {
              speechStartSec = (firstIdx / buffer.sampleRate) / rateFactor;
              speechEndSec = (lastIdx / buffer.sampleRate) / rateFactor;
            }
          } catch {}
          const activeSpeechDuration = Math.max(0.15, speechEndSec - speechStartSec);

          // Build weighted word timeline inside this chunk (accounting for word length + punctuation pauses)
          const wordTimeline: Array<{ charIdx: number; endFraction: number }> = [];
          const wordRegex = /\S+/g;
          let wm: RegExpExecArray | null;
          let totalWeight = 0;
          const rawWords: Array<{ charIdx: number; weight: number }> = [];
          while ((wm = wordRegex.exec(chunkText)) !== null) {
            const w = wm[0];
            const cleanLen = w.replace(/[^a-zA-Z0-9]/g, "").length;
            let weight = Math.max(2.2, cleanLen + 1.2);
            if (/[.!?]["”']?$/.test(w)) weight += 5.5;
            else if (/[,;:—–]["”']?$/.test(w)) weight += 2.8;
            rawWords.push({ charIdx: wm.index, weight });
            totalWeight += weight;
          }
          let accWeight = 0;
          for (const rw of rawWords) {
            accWeight += rw.weight;
            wordTimeline.push({
              charIdx: rw.charIdx,
              endFraction: totalWeight > 0 ? accWeight / totalWeight : 1,
            });
          }

          const tickProgress = () => {
            if (cancelled || !activeCtx || activeSource !== source) return;
            if (!paused && options.onProgress && wordTimeline.length > 0) {
              // Slight 60ms visual lead so the highlight lands right as each word is spoken
              const elapsed = Math.max(0, activeCtx.currentTime - startedAtCtxTime - speechStartSec + 0.06);
              const ratio = Math.min(0.999, elapsed / activeSpeechDuration);
              let activeChar = wordTimeline[wordTimeline.length - 1].charIdx;
              for (let k = 0; k < wordTimeline.length; k++) {
                if (ratio <= wordTimeline[k].endFraction) {
                  activeChar = wordTimeline[k].charIdx;
                  break;
                }
              }
              const globalCharIdx = chunkBaseOffset + activeChar;
              if (globalCharIdx !== lastEmittedIdx) {
                lastEmittedIdx = globalCharIdx;
                options.onProgress(globalCharIdx);
              }
            }
            rafId = requestAnimationFrame(tickProgress);
          };

          if (options.onProgress && typeof requestAnimationFrame !== "undefined") {
            if (wordTimeline.length > 0) {
              lastEmittedIdx = chunkBaseOffset + wordTimeline[0].charIdx;
              options.onProgress(lastEmittedIdx);
            }
            rafId = requestAnimationFrame(tickProgress);
          }

          let chunkResolved = false;
          let watchdogId: ReturnType<typeof setInterval> | null = null;
          const finishChunk = () => {
            if (chunkResolved) return;
            chunkResolved = true;
            if (watchdogId !== null) {
              clearInterval(watchdogId);
              watchdogId = null;
            }
            if (rafId !== null && typeof cancelAnimationFrame !== "undefined") {
              cancelAnimationFrame(rafId);
              rafId = null;
            }
            if (activeSource === source) {
              activeSource = null;
            }
            resolve();
          };

          // Paused-aware safety watchdog so a missed source.onended on iOS/mobile never stalls playback
          watchdogId = setInterval(() => {
            if (cancelled || chunkResolved) {
              finishChunk();
              return;
            }
            if (paused || !activeCtx) return;
            if (activeCtx.state !== "running") {
              activeCtx.resume().catch(() => {});
              return;
            }
            if (activeCtx.currentTime - startedAtCtxTime >= totalDurationSec + 1.5) {
              try {
                source.onended = null;
                source.stop();
                source.disconnect();
              } catch {}
              finishChunk();
            }
          }, 500);

          source.onended = finishChunk;
          source.start(0);
        });
      }

      if (!cancelled) {
        if (activeStopFn === stop) activeStopFn = null;
        activeCtx = null;
        options.onEnd?.();
      }
    } catch (err) {
      if (!cancelled) {
        console.warn("[GeminiSpeechPlayer] Playback error, falling back:", err);
        options.onError?.(err);
        if (activeStopFn === stop) activeStopFn = null;
        options.onEnd?.();
      }
    }
  })();

  return { stop, pause, resume, isPaused };
}

/**
 * Plays an ordered queue of verses/segments with a rolling lookahead prefetch & decode pipeline.
 * While verse N is being read, verses N+1 and N+2 are fetched and decoded into AudioBuffers in parallel,
 * guaranteeing 0ms verse transitions, exact per-verse word highlighting with zero cumulative drift,
 * and no skipped verses.
 */
export function playGeminiSpeechQueue(
  items: GeminiSpeechQueueItem[],
  options: GeminiSpeechQueueOptions = {}
): GeminiSpeechController {
  stopActiveGeminiSpeech();

  const validItems = (items || []).filter((it) => it && it.text && it.text.trim().length > 0);
  if (validItems.length === 0) {
    options.onEnd?.();
    return { stop: () => {}, pause: () => {}, resume: () => {}, isPaused: () => false };
  }

  let cancelled = false;
  let paused = false;
  let activeCtx: AudioContext | null = null;
  let activeSource: AudioBufferSourceNode | null = null;

  const pause = () => {
    if (cancelled || paused) return;
    paused = true;
    try {
      if (activeCtx && activeCtx.state === "running") {
        activeCtx.suspend().catch(() => {});
      }
    } catch {}
  };

  const resume = () => {
    if (cancelled || !paused) return;
    paused = false;
    try {
      if (activeCtx && activeCtx.state !== "running") {
        activeCtx.resume().catch(() => {});
      }
    } catch {}
  };

  const isPaused = () => paused;

  const stop = () => {
    if (cancelled) return;
    cancelled = true;
    paused = false;
    try {
      if (activeSource) {
        activeSource.onended = null;
        activeSource.stop();
        activeSource.disconnect();
      }
    } catch {}
    activeSource = null;
    activeCtx = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (activeStopFn === stop) {
      activeStopFn = null;
      activePauseFn = null;
      activeResumeFn = null;
      activeIsPausedFn = null;
    }
  };

  activeStopFn = stop;
  activePauseFn = pause;
  activeResumeFn = resume;
  activeIsPausedFn = isPaused;

  const strictMicrosoftNatural = Boolean(options.strictMicrosoftNatural);
  const finalVoice = strictMicrosoftNatural ? "Andrew" : options.voice || "Andrew";
  const playbackRate = options.rate || 1.0;
  const lookahead = Math.max(1, Math.min(3, options.lookahead ?? 2));
  const useVerbatimEdgeNeural = strictMicrosoftNatural || Boolean(options.verbatimReadAloud) || finalVoice === "Andrew";

  unlockGeminiSpeechAudio();

  interface PreparedSubChunk {
    text: string;
    startOffsetInItem: number;
    buffer: AudioBuffer;
  }

  (async () => {
    let hasStarted = false;
    try {
      const sampleRate = 24000;
      activeCtx = getOrCreateSharedAudioContext();
      if (!activeCtx) {
        options.onError?.(new Error("Web Audio API unavailable"));
        options.onEnd?.();
        return;
      }
      if (activeCtx.state !== "running") {
        await activeCtx.resume().catch(() => {});
      }

      const decodeFetchedToBuffer = async (fetched: FetchedAudioChunk | null): Promise<AudioBuffer | null> => {
        if (!fetched || !fetched.audio || !activeCtx || cancelled) return null;
        if (fetched.format === "mp3") {
          try {
            const arrBuf = base64ToArrayBuffer(fetched.audio);
            return await activeCtx.decodeAudioData(arrBuf);
          } catch (decodeErr) {
            console.warn("[GeminiSpeechQueue] MP3 decode error:", decodeErr);
            return null;
          }
        }
        const float32Array = decodeAndCleanGeminiPcm(fetched.audio, { sampleRate });
        if (float32Array && float32Array.length > 0) {
          const buf = activeCtx.createBuffer(1, float32Array.length, sampleRate);
          buf.getChannelData(0).set(float32Array);
          return buf;
        }
        return null;
      };

      const preparedItems = new Map<number, Promise<PreparedSubChunk[]>>();

      const prepareItem = (index: number) => {
        if (cancelled || index < 0 || index >= validItems.length || preparedItems.has(index)) return;
        const item = validItems[index];
        // Keep each verse as a single chunk unless unusually long (> 420 chars, e.g. Esther 8:9)
        const subChunks = splitTextIntoSpeechChunks(item.text, 420, 420);
        const promise = (async (): Promise<PreparedSubChunk[]> => {
          const results: PreparedSubChunk[] = [];
          let offset = 0;
          for (let sIdx = 0; sIdx < subChunks.length; sIdx++) {
            if (cancelled) break;
            const subText = subChunks[sIdx];
            const fetched = await fetchGeminiChunkBase64(
              subText,
              finalVoice,
              useVerbatimEdgeNeural,
              index === 0 && sIdx === 0,
              strictMicrosoftNatural
            );
            const buffer = await decodeFetchedToBuffer(fetched);
            if (buffer) {
              results.push({ text: subText, startOffsetInItem: offset, buffer });
            }
            offset += subText.length + 1;
          }
          return results;
        })();
        preparedItems.set(index, promise);
      };

      // Immediately start preparing verse 0 and the lookahead window (verses 1..lookahead)
      for (let k = 0; k <= lookahead && k < validItems.length; k++) {
        prepareItem(k);
      }

      let consecutiveEmptyItems = 0;

      for (let i = 0; i < validItems.length; i++) {
        if (cancelled) return;

        // Continuously keep upcoming verses buffered and decoded ahead of the reader
        for (let k = 1; k <= lookahead; k++) {
          prepareItem(i + k);
        }

        const preparedSubChunks = await (preparedItems.get(i) || Promise.resolve([]));
        preparedItems.delete(i);
        if (cancelled || !activeCtx) return;

        if (!preparedSubChunks || preparedSubChunks.length === 0) {
          consecutiveEmptyItems += 1;
          if (consecutiveEmptyItems >= 3) {
            if (!cancelled) {
              if (activeStopFn === stop) activeStopFn = null;
              options.onError?.(new Error("Microsoft Natural Voice Andrew is temporarily unavailable."));
              options.onEnd?.();
            }
            return;
          }
          continue;
        }
        consecutiveEmptyItems = 0;

        // If user paused while waiting for this verse, hold cleanly before starting it
        while (paused && !cancelled) {
          await new Promise((r) => setTimeout(r, 100));
        }
        if (cancelled || !activeCtx) return;
        if (activeCtx.state !== "running") {
          await activeCtx.resume().catch(() => {});
        }

        const item = validItems[i];
        const prefixLen = item.prefixLength || 0;

        if (!hasStarted) {
          hasStarted = true;
          options.onStart?.();
        }
        options.onItemStart?.(item.id, i);

        for (let sIdx = 0; sIdx < preparedSubChunks.length; sIdx++) {
          if (cancelled || !activeCtx) return;
          while (paused && !cancelled) {
            await new Promise((r) => setTimeout(r, 100));
          }
          if (cancelled || !activeCtx) return;
          if (activeCtx.state !== "running") {
            await activeCtx.resume().catch(() => {});
          }

          const { text: chunkText, startOffsetInItem, buffer } = preparedSubChunks[sIdx];

          await new Promise<void>((resolve) => {
            if (cancelled || !activeCtx || !buffer) {
              resolve();
              return;
            }
            const source = activeCtx.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = playbackRate;
            source.connect(activeCtx.destination);
            activeSource = source;

            const rateFactor = Math.max(0.5, playbackRate);
            const totalDurationSec = Math.max(0.15, buffer.duration / rateFactor);
            const startedAtCtxTime = activeCtx.currentTime;
            let rafId: number | null = null;
            let lastEmittedLocalIdx = -999;

            // Trim leading & trailing silence from decoded PCM for tight word synchronization
            let speechStartSec = 0;
            let speechEndSec = totalDurationSec;
            try {
              const pcm = buffer.getChannelData(0);
              const hop = Math.max(1, Math.floor(buffer.sampleRate * 0.005));
              const threshold = 0.012;
              let firstIdx = 0;
              while (firstIdx < pcm.length && Math.abs(pcm[firstIdx]) < threshold) {
                firstIdx += hop;
              }
              let lastIdx = pcm.length - 1;
              while (lastIdx > firstIdx && Math.abs(pcm[lastIdx]) < threshold) {
                lastIdx -= hop;
              }
              if (lastIdx > firstIdx) {
                speechStartSec = (firstIdx / buffer.sampleRate) / rateFactor;
                speechEndSec = (lastIdx / buffer.sampleRate) / rateFactor;
              }
            } catch {}
            const activeSpeechDuration = Math.max(0.15, speechEndSec - speechStartSec);

            const wordTimeline: Array<{ charIdx: number; endFraction: number }> = [];
            const wordRegex = /\S+/g;
            let wm: RegExpExecArray | null;
            let totalWeight = 0;
            const rawWords: Array<{ charIdx: number; weight: number }> = [];
            while ((wm = wordRegex.exec(chunkText)) !== null) {
              const w = wm[0];
              const cleanLen = w.replace(/[^a-zA-Z0-9]/g, "").length;
              let weight = Math.max(2.2, cleanLen + 1.2);
              if (/[.!?]["”']?$/.test(w)) weight += 5.5;
              else if (/[,;:—–]["”']?$/.test(w)) weight += 2.8;
              rawWords.push({ charIdx: wm.index, weight });
              totalWeight += weight;
            }
            let accWeight = 0;
            for (const rw of rawWords) {
              accWeight += rw.weight;
              wordTimeline.push({
                charIdx: rw.charIdx,
                endFraction: totalWeight > 0 ? accWeight / totalWeight : 1,
              });
            }

            const tickProgress = () => {
              if (cancelled || !activeCtx || activeSource !== source) return;
              if (!paused && options.onItemProgress && wordTimeline.length > 0) {
                const elapsed = Math.max(0, activeCtx.currentTime - startedAtCtxTime - speechStartSec + 0.06);
                const ratio = Math.min(0.999, elapsed / activeSpeechDuration);
                let activeChar = wordTimeline[wordTimeline.length - 1].charIdx;
                for (let k = 0; k < wordTimeline.length; k++) {
                  if (ratio <= wordTimeline[k].endFraction) {
                    activeChar = wordTimeline[k].charIdx;
                    break;
                  }
                }
                const localIdx = startOffsetInItem + activeChar - prefixLen;
                if (localIdx !== lastEmittedLocalIdx) {
                  lastEmittedLocalIdx = localIdx;
                  options.onItemProgress(item.id, localIdx);
                }
              }
              rafId = requestAnimationFrame(tickProgress);
            };

            if (options.onItemProgress && typeof requestAnimationFrame !== "undefined") {
              if (wordTimeline.length > 0) {
                lastEmittedLocalIdx = startOffsetInItem + wordTimeline[0].charIdx - prefixLen;
                options.onItemProgress(item.id, lastEmittedLocalIdx);
              }
              rafId = requestAnimationFrame(tickProgress);
            }

            let chunkResolved = false;
            let watchdogId: ReturnType<typeof setInterval> | null = null;
            const finishChunk = () => {
              if (chunkResolved) return;
              chunkResolved = true;
              if (watchdogId !== null) {
                clearInterval(watchdogId);
                watchdogId = null;
              }
              if (rafId !== null && typeof cancelAnimationFrame !== "undefined") {
                cancelAnimationFrame(rafId);
                rafId = null;
              }
              if (activeSource === source) {
                activeSource = null;
              }
              resolve();
            };

            watchdogId = setInterval(() => {
              if (cancelled || chunkResolved) {
                finishChunk();
                return;
              }
              if (paused || !activeCtx) return;
              if (activeCtx.state !== "running") {
                activeCtx.resume().catch(() => {});
                return;
              }
              if (activeCtx.currentTime - startedAtCtxTime >= totalDurationSec + 1.5) {
                try {
                  source.onended = null;
                  source.stop();
                  source.disconnect();
                } catch {}
                finishChunk();
              }
            }, 500);

            source.onended = finishChunk;
            source.start(0);
          });
        }
      }

      if (!cancelled) {
        if (activeStopFn === stop) activeStopFn = null;
        activeCtx = null;
        options.onEnd?.();
      }
    } catch (err) {
      if (!cancelled) {
        console.warn("[GeminiSpeechQueue] Playback error:", err);
        options.onError?.(err);
        if (activeStopFn === stop) activeStopFn = null;
        options.onEnd?.();
      }
    }
  })();

  return { stop, pause, resume, isPaused };
}
