/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useCallback, useEffect } from "react";
import { apiFetch, safeParseResponseJson } from "../lib/apiFetch";

interface ActiveSlotConfig {
  slotKey: string;
  onWord: (word: string, isFinal: boolean) => void;
  expectedWord?: string;
  /** Phrase mode delivers full spoken phrases (for Type From Memory) instead of single words */
  phraseMode?: boolean;
}

export interface StartDictationOptions {
  phraseMode?: boolean;
}

const cleanToken = (w: string) =>
  String(w || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9']/g, "");

/**
 * Dual-Engine, zero-clutter, persistent auto-launching dictation hook for Fill-in-the-Blank inputs.
 *
 * Engine 1: Browser Web Speech API (instant live feedback & exact-match snap).
 * Engine 2: Real microphone MediaRecorder + AudioContext VAD -> Gemini `/api/recall/transcribe`
 *           running in parallel so even when browser SpeechRecognition is silent or unavailable
 *           (e.g. Arc/Brave/Safari or shared mic), spoken words are still reliably captured,
 *           filled into the active blank, and auto-advanced to the next blank.
 */
export function useAutoWordDictation() {
  const [listeningSlotKey, setListeningSlotKey] = useState<string | null>(null);

  const recognitionRef = useRef<any>(null);
  const isRecognitionRunningRef = useRef<boolean>(false);
  const activeSlotRef = useRef<ActiveSlotConfig | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const interimCommitTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  // Track which result index & word offset have already been consumed by previous blanks
  const consumedResultIdxRef = useRef<number>(-1);
  const consumedWordCountRef = useRef<number>(0);
  const slotCooldownUntilRef = useRef<number>(0);
  const webSpeechDeliveredAtRef = useRef<number>(0);

  // Engine 2: MediaRecorder + Web Audio VAD refs
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const vadAudioCtxRef = useRef<AudioContext | null>(null);
  const vadIntervalRef = useRef<number | null>(null);
  const speechActiveRef = useRef<boolean>(false);
  const speechStartedAtRef = useRef<number>(0);
  const silenceSinceRef = useRef<number>(0);
  const isTranscribingRef = useRef<boolean>(false);
  const preferredMimeRef = useRef<string>("audio/webm");

  const clearTimers = useCallback(() => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (interimCommitTimerRef.current !== null) {
      window.clearTimeout(interimCommitTimerRef.current);
      interimCommitTimerRef.current = null;
    }
  }, []);

  const stopMediaCapture = useCallback(() => {
    if (vadIntervalRef.current !== null) {
      window.clearInterval(vadIntervalRef.current);
      vadIntervalRef.current = null;
    }
    speechActiveRef.current = false;
    recordedChunksRef.current = [];

    if (mediaRecorderRef.current) {
      const mr = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      try {
        mr.ondataavailable = null;
        mr.onstop = null;
        if (mr.state !== "inactive") mr.stop();
      } catch {}
    }

    if (vadAudioCtxRef.current) {
      const ctx = vadAudioCtxRef.current;
      vadAudioCtxRef.current = null;
      ctx.close().catch(() => {});
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
  }, []);

  const stopDictation = useCallback(() => {
    clearTimers();
    activeSlotRef.current = null;
    isRecognitionRunningRef.current = false;
    setListeningSlotKey(null);

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {}
    }

    stopMediaCapture();
  }, [clearTimers, stopMediaCapture]);

  const deliverWordToActiveSlot = useCallback(
    (rawTranscript: string, alternatives?: string[], isFinal = true) => {
      const slot = activeSlotRef.current;
      if (!slot) return;

      // Phrase mode (Type From Memory): deliver the whole spoken phrase verbatim
      if (slot.phraseMode) {
        const phrase = String(rawTranscript || "").replace(/\s+/g, " ").trim();
        if (phrase) {
          slot.onWord(phrase, isFinal);
        }
        return;
      }

      const cleanExpected = slot.expectedWord ? cleanToken(slot.expectedWord) : "";
      const candidates = [rawTranscript, ...(alternatives || [])].filter(Boolean);

      let chosenWord = "";
      if (cleanExpected) {
        for (const cand of candidates) {
          const words = cand
            .replace(/[.,!?;:"()]/g, "")
            .split(/\s+/)
            .filter(Boolean);
          const match = words.find((w) => cleanToken(w) === cleanExpected);
          if (match) {
            chosenWord = slot.expectedWord || match;
            break;
          }
        }
      }

      if (!chosenWord) {
        const words = rawTranscript
          .replace(/[.,!?;:"()]/g, "")
          .split(/\s+/)
          .filter(Boolean);
        if (words.length > 0) {
          chosenWord = words[words.length - 1];
        }
      }

      if (!chosenWord) return;

      if (isFinal) {
        slotCooldownUntilRef.current = Date.now() + 200;
      }
      slot.onWord(chosenWord, isFinal);
    },
    []
  );

  const startFreshRecorderSlice = useCallback(() => {
    const stream = mediaStreamRef.current;
    if (!stream || !mountedRef.current || !activeSlotRef.current) return;
    if (typeof MediaRecorder === "undefined") return;

    try {
      recordedChunksRef.current = [];
      const mr = preferredMimeRef.current
        ? new MediaRecorder(stream, { mimeType: preferredMimeRef.current })
        : new MediaRecorder(stream);

      mr.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      mediaRecorderRef.current = mr;
      mr.start(150);
    } catch {}
  }, []);

  const flushUtteranceToGemini = useCallback(async () => {
    const mr = mediaRecorderRef.current;
    if (!mr || mr.state === "inactive" || isTranscribingRef.current) return;
    // If Web Speech already delivered a word during this utterance, skip server call
    if (webSpeechDeliveredAtRef.current >= speechStartedAtRef.current - 200) {
      try {
        mr.onstop = () => {
          if (mountedRef.current && activeSlotRef.current) {
            startFreshRecorderSlice();
          }
        };
        mr.stop();
      } catch {}
      return;
    }

    isTranscribingRef.current = true;
    const slotAtFlush = activeSlotRef.current;

    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        mr.onstop = () => {
          const chunks = recordedChunksRef.current.slice();
          recordedChunksRef.current = [];
          if (chunks.length === 0) {
            resolve(null);
            return;
          }
          resolve(new Blob(chunks, { type: preferredMimeRef.current || "audio/webm" }));
        };
        mr.stop();
      } catch {
        resolve(null);
      }
    });

    // Immediately start recording the next slice while this one transcribes
    if (mountedRef.current && activeSlotRef.current) {
      startFreshRecorderSlice();
    }

    try {
      if (blob && blob.size >= 900 && slotAtFlush && activeSlotRef.current?.slotKey === slotAtFlush.slotKey) {
        const audioBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(new Error("Audio read failed"));
          reader.readAsDataURL(blob);
        });

        const cleanMime = (preferredMimeRef.current || blob.type || "audio/webm").split(";")[0].trim() || "audio/webm";
        const response = await apiFetch("/api/recall/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audioBase64, mimeType: cleanMime })
        });

        if (response.ok) {
          const data = await safeParseResponseJson<{ transcript?: string }>(response);
          const transcript = (data?.transcript || "").trim();
          // Only apply if Web Speech didn't already fill this slot while waiting for server
          if (
            transcript &&
            mountedRef.current &&
            activeSlotRef.current?.slotKey === slotAtFlush.slotKey &&
            webSpeechDeliveredAtRef.current < speechStartedAtRef.current - 200
          ) {
            deliverWordToActiveSlot(transcript, [], true);
          }
        }
      }
    } catch {
      // Silent fallback error handling
    } finally {
      isTranscribingRef.current = false;
    }
  }, [deliverWordToActiveSlot, startFreshRecorderSlice]);

  const launchMediaFallback = useCallback(async () => {
    if (typeof window === "undefined" || !mountedRef.current || !activeSlotRef.current) return;
    if (mediaStreamRef.current) return; // Already running!
    if (!navigator?.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || !activeSlotRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;
      preferredMimeRef.current = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      startFreshRecorderSlice();

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        vadAudioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.fftSize);
        const SPEECH_RMS_THRESHOLD = 0.018;
        const SILENCE_FLUSH_MS = 650;

        vadIntervalRef.current = window.setInterval(() => {
          if (!mountedRef.current || !activeSlotRef.current) return;
          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          const now = Date.now();

          if (rms >= SPEECH_RMS_THRESHOLD) {
            if (!speechActiveRef.current) {
              speechActiveRef.current = true;
              speechStartedAtRef.current = now;
            }
            silenceSinceRef.current = 0;
          } else if (speechActiveRef.current) {
            if (silenceSinceRef.current === 0) {
              silenceSinceRef.current = now;
            } else if (now - silenceSinceRef.current >= SILENCE_FLUSH_MS) {
              speechActiveRef.current = false;
              silenceSinceRef.current = 0;
              void flushUtteranceToGemini();
            }
          }
        }, 80);
      }
    } catch {
      // Mic permission unavailable or busy
    }
  }, [flushUtteranceToGemini, startFreshRecorderSlice]);

  const launchRecognition = useCallback(() => {
    if (typeof window === "undefined" || !mountedRef.current || !activeSlotRef.current) return;
    if (isRecognitionRunningRef.current && recognitionRef.current) return;

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    try {
      const recognition = new SpeechRec();
      recognition.lang = "en-US";
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 3;

      recognitionRef.current = recognition;
      isRecognitionRunningRef.current = true;
      consumedResultIdxRef.current = -1;
      consumedWordCountRef.current = 0;

      recognition.onresult = (event: any) => {
        const slot = activeSlotRef.current;
        if (!slot) return;
        if (!slot.phraseMode && Date.now() < slotCooldownUntilRef.current) return;

        const results = event.results;
        if (!results || results.length === 0) return;

        const latestIdx = results.length - 1;
        const latestResult = results[latestIdx];
        if (!latestResult) return;

        if (latestIdx !== consumedResultIdxRef.current) {
          consumedResultIdxRef.current = latestIdx;
          consumedWordCountRef.current = 0;
        }

        const isFinal = Boolean(latestResult.isFinal);
        const primaryTranscript = String(latestResult[0]?.transcript || "").trim();
        const primaryWords = primaryTranscript
          .replace(/[.,!?;:"()]/g, "")
          .split(/\s+/)
          .filter(Boolean);

        const freshWords = primaryWords.slice(consumedWordCountRef.current);
        if (freshWords.length === 0) return;

        const freshJoined = freshWords.join(" ");

        // PHRASE MODE (Type From Memory): stream interim phrase live, commit on final or brief pause
        if (slot.phraseMode) {
          if (interimCommitTimerRef.current !== null) {
            window.clearTimeout(interimCommitTimerRef.current);
            interimCommitTimerRef.current = null;
          }
          // Any Web Speech activity in this utterance means the server fallback should stand down
          webSpeechDeliveredAtRef.current = Date.now();

          if (isFinal) {
            consumedWordCountRef.current = primaryWords.length;
            deliverWordToActiveSlot(freshJoined, [], true);
            return;
          }

          deliverWordToActiveSlot(freshJoined, [], false);
          const capturedWordCount = primaryWords.length;
          const capturedSlotKey = slot.slotKey;
          interimCommitTimerRef.current = window.setTimeout(() => {
            if (activeSlotRef.current?.slotKey === capturedSlotKey) {
              consumedWordCountRef.current = capturedWordCount;
              webSpeechDeliveredAtRef.current = Date.now();
              deliverWordToActiveSlot(freshJoined, [], true);
            }
          }, 1200);
          return;
        }

        const altJoinedList: string[] = [];
        for (let a = 1; a < latestResult.length; a++) {
          const altWords = String(latestResult[a]?.transcript || "")
            .replace(/[.,!?;:"()]/g, "")
            .split(/\s+/)
            .filter(Boolean)
            .slice(consumedWordCountRef.current);
          if (altWords.length > 0) altJoinedList.push(altWords.join(" "));
        }

        const cleanExpected = slot.expectedWord ? cleanToken(slot.expectedWord) : "";
        const allCandidates = [freshJoined, ...altJoinedList];
        const hasExactMatch =
          Boolean(cleanExpected) &&
          allCandidates.some((cand) =>
            cand.split(/\s+/).some((w) => cleanToken(w) === cleanExpected)
          );

        if (interimCommitTimerRef.current !== null) {
          window.clearTimeout(interimCommitTimerRef.current);
          interimCommitTimerRef.current = null;
        }

        if (hasExactMatch || isFinal) {
          consumedWordCountRef.current = primaryWords.length;
          webSpeechDeliveredAtRef.current = Date.now();
          deliverWordToActiveSlot(freshJoined, altJoinedList, true);
          return;
        }

        // Show interim word immediately in the blank so user sees instant live feedback,
        // and auto-commit after 750ms if browser holds single-word interim without firing isFinal
        deliverWordToActiveSlot(freshJoined, altJoinedList, false);
        const capturedWordCount = primaryWords.length;
        const capturedSlotKey = slot.slotKey;
        interimCommitTimerRef.current = window.setTimeout(() => {
          if (activeSlotRef.current?.slotKey === capturedSlotKey) {
            consumedWordCountRef.current = capturedWordCount;
            webSpeechDeliveredAtRef.current = Date.now();
            deliverWordToActiveSlot(freshJoined, altJoinedList, true);
          }
        }, 750);
      };

      recognition.onerror = (err: any) => {
        const errCode = err?.error || "";
        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          isRecognitionRunningRef.current = false;
          recognitionRef.current = null;
          return;
        }
      };

      recognition.onend = () => {
        isRecognitionRunningRef.current = false;
        recognitionRef.current = null;
        if (mountedRef.current && activeSlotRef.current) {
          if (restartTimerRef.current !== null) {
            window.clearTimeout(restartTimerRef.current);
          }
          restartTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current && activeSlotRef.current) {
              launchRecognition();
            }
          }, 180);
        }
      };

      recognition.start();
    } catch {
      isRecognitionRunningRef.current = false;
      recognitionRef.current = null;
    }
  }, [deliverWordToActiveSlot]);

  const startDictation = useCallback(
    (
      slotKey: string,
      onWord: (word: string, isFinal: boolean) => void,
      expectedWord?: string,
      options?: StartDictationOptions
    ) => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
        blurTimerRef.current = null;
      }
      if (interimCommitTimerRef.current !== null) {
        window.clearTimeout(interimCommitTimerRef.current);
        interimCommitTimerRef.current = null;
      }

      activeSlotRef.current = { slotKey, onWord, expectedWord, phraseMode: Boolean(options?.phraseMode) };
      setListeningSlotKey(slotKey);

      if (!isRecognitionRunningRef.current || !recognitionRef.current) {
        launchRecognition();
      }
      if (!mediaStreamRef.current) {
        void launchMediaFallback();
      }
    },
    [launchMediaFallback, launchRecognition]
  );

  const blurDictation = useCallback(
    (slotKey: string) => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      blurTimerRef.current = window.setTimeout(() => {
        if (activeSlotRef.current?.slotKey === slotKey) {
          stopDictation();
        }
      }, 180);
    },
    [stopDictation]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopDictation();
    };
  }, [stopDictation]);

  return {
    listeningSlotKey,
    startDictation,
    blurDictation,
    stopDictation
  };
}
