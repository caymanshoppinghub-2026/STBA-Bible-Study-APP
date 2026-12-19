/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  X,
  Share2,
  Check,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  BookOpen,
  FileText,
  Layers,
  MessageSquare,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Sparkles,
  Download,
  ExternalLink,
  RotateCcw
} from "lucide-react";
import { motion } from "motion/react";
import { useSabbathSchoolStore, EGW_NOTES_LESSON_8 } from "../../store/useSabbathSchoolStore";
import {
  VideoQuizQuestion,
  CHANNEL_NAMES,
  CURATED_CHANNEL_QUIZZES,
  getCuratedQuestionsForChannel,
  fetchVideoQuizQuestions,
  saveVideoQuizAttempt
} from "../../utils/sabbathVideoQuizManager";
import { playCorrectAnswerSound } from "../../utils/audioFeedback";
import { parseMemoryVerseString } from "../../utils/sabbathUtils";
import percyHarroldThumbImg from "../../assets/images/percy_harrold_thumb_1789229104504.jpg";

interface SabbathVideoPlayerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAudio?: () => void;
  initialChannel?: "egwNotes" | "featured" | "itiswritten" | "hope" | "threeABN";
}

export const SabbathVideoPlayerModal: React.FC<SabbathVideoPlayerModalProps> = ({
  isOpen,
  onClose,
  onOpenAudio,
  initialChannel = "featured"
}) => {
  const {
    quarterlyTitle,
    lessonId,
    lessonTitle,
    readForThisWeek,
    dailyLessons,
    selectedDayIndex,
    readingTheme,
    memoryVerse,
    setActiveMediaSource,
    setCurrentEgwTimestampIndex,
    weeklyVideos,
    egwVideo,
    egwDailyBreakdown,
    theologicalTakeaways,
    deckCards,
    hasPendingRetries,
    pendingChannels
  } = useSabbathSchoolStore();

  const isLight = readingTheme === "light";
  const activeDay = dailyLessons[selectedDayIndex] || dailyLessons[0];
  const parsedMemory = useMemo(() => parseMemoryVerseString(memoryVerse), [memoryVerse]);
  const dynamicLessonNumber = useMemo(() => {
    if (lessonId) {
      const num = parseInt(String(lessonId), 10);
      if (!isNaN(num) && num > 0) return `Lesson ${num}`;
    }
    return weeklyVideos?.featured?.lessonNumberText || "Lesson 8";
  }, [lessonId, weeklyVideos]);

  // Active Tab state: 'Video' | 'Notes' | 'Resources' | 'Discussion'
  const [activeTab, setActiveTab] = useState<"video" | "notes" | "resources" | "discussion">("video");

  // Video and Channel state - starts in Card View by default
  const [selectedChannel, setSelectedChannel] = useState<"egwNotes" | "featured" | "itiswritten" | "hope" | "threeABN">(initialChannel || "featured");
  const [selectedEgwDayIdx, setSelectedEgwDayIdx] = useState<number>(selectedDayIndex < 7 ? selectedDayIndex : 0);
  const [isPlayingEmbed, setIsPlayingEmbed] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isCCActive, setIsCCActive] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [playbackSeconds, setPlaybackSeconds] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showReflectionOverlay, setShowReflectionOverlay] = useState<boolean>(false);
  const [triggeredBreakpoints, setTriggeredBreakpoints] = useState<Set<number>>(new Set());

  // Interactive Quiz state — strictly populated from the active video's spoken transcript
  const [questions, setQuestions] = useState<VideoQuizQuestion[]>([]);
  const [transcriptStatus, setTranscriptStatus] = useState<"loading" | "synced" | "unavailable">("loading");
  const [activeQuestionIndex, setActiveQuestionIndex] = useState<number>(0);
  const [selectedAnswer, setSelectedAnswer] = useState<"A" | "B" | "C" | "D" | null>(null);
  const [isAnswerCorrect, setIsAnswerCorrect] = useState<boolean>(false);
  const [wrongAnswers, setWrongAnswers] = useState<Set<string>>(new Set());
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [completedCheckpoints, setCompletedCheckpoints] = useState<Set<number>>(new Set());
  const [isRegenerating, setIsRegenerating] = useState<boolean>(false);
  const [detectedVideoDuration, setDetectedVideoDuration] = useState<number>(0);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);
  const bottomSectionRef = useRef<HTMLDivElement>(null);
  const isBreakpointPauseRef = useRef<boolean>(false);
  const activeQuizLoadSeqRef = useRef<number>(0);
  const resumeGraceUntilRef = useRef<number>(0);
  const lastYoutubeTimeRef = useRef<number>(-1);
  const triggeredBreakpointsRef = useRef<Set<number>>(new Set());
  const questionsRef = useRef<VideoQuizQuestion[]>([]);

  useEffect(() => {
    questionsRef.current = questions;
  }, [questions]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  const activeEgwDay = EGW_NOTES_LESSON_8.days[selectedEgwDayIdx] || EGW_NOTES_LESSON_8.days[0];

  // Pause YouTube iframe playback using postMessage
  const pauseVideo = useCallback(() => {
    try {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
          "*"
        );
      }
      setIsPlaying(false);
    } catch (err) {
      console.warn("Could not pause YouTube iframe:", err);
    }
  }, []);

  // Resume YouTube iframe playback using postMessage (multi-pulse + 3s grace window so stale paused packets never kill quiz polling)
  const resumeVideo = useCallback(() => {
    resumeGraceUntilRef.current = Date.now() + 3000;
    const sendPlay = () => {
      try {
        if (iframeRef.current && iframeRef.current.contentWindow) {
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: "command", func: "playVideo", args: [] }),
            "*"
          );
        }
      } catch (err) {
        console.warn("Could not resume YouTube iframe:", err);
      }
    };
    sendPlay();
    setTimeout(sendPlay, 250);
    setTimeout(sendPlay, 700);
    setIsPlaying(true);
  }, []);

  // Seek YouTube video (and mark earlier checkpoints as passed so manual forward scrubbing doesn't trigger past questions)
  const seekVideo = useCallback((seconds: number) => {
    try {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: "command", func: "seekTo", args: [seconds, true] }),
          "*"
        );
      }
      setPlaybackSeconds(seconds);
      lastYoutubeTimeRef.current = seconds;
      setTriggeredBreakpoints((prev) => {
        const next = new Set(prev);
        questionsRef.current.forEach((q, idx) => {
          if (q.timestampSeconds < seconds - 3) {
            next.add(idx);
          }
        });
        triggeredBreakpointsRef.current = next;
        return next;
      });
    } catch (err) {
      console.warn("Could not seek YouTube iframe:", err);
    }
  }, []);

  const ensureYoutubeJsApiEmbedUrl = useCallback((rawUrl: string): string => {
    if (!rawUrl) return rawUrl;
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const u = new URL(rawUrl);
      u.searchParams.set("enablejsapi", "1");
      if (origin && origin.startsWith("http")) {
        u.searchParams.set("origin", origin);
      }
      return u.toString();
    } catch {
      return rawUrl.includes("enablejsapi=1")
        ? rawUrl
        : `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}enablejsapi=1`;
    }
  }, []);

  // Video feeds mapping dynamically driven by Master Automation Weekly Sync
  const daysKeys = ["Sabbath Afternoon", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const currentDayKey = daysKeys[selectedEgwDayIdx] || "Sabbath Afternoon";
  const syncedEgwDay = egwDailyBreakdown ? egwDailyBreakdown[currentDayKey] : null;
  const egwSec = syncedEgwDay?.seconds ?? (EGW_NOTES_LESSON_8.days[selectedEgwDayIdx]?.timestampSeconds ?? 0);
  const egwUrl = syncedEgwDay?.url ?? egwVideo?.fullUrl ?? (EGW_NOTES_LESSON_8.days[selectedEgwDayIdx]?.url ?? EGW_NOTES_LESSON_8.directUrl);
  const egwVideoId = egwVideo?.videoId || syncedEgwDay?.url?.match(/[?&]v=([^&]+)/)?.[1] || "QHTf1LiOFH4";
  const activeLessonTitle = lessonTitle || "Interpreting Prophetic Writings";

  const videoFeeds: Record<string, {
    name: string;
    embedUrl: string;
    directUrl: string;
    teacher: string;
    lessonNumber: string;
    lessonTitleText: string;
    isPending?: boolean;
  }> = {
    egwNotes: {
      name: `EGW Notes – ${currentDayKey} (${syncedEgwDay?.timestampText || "00:00"})`,
      embedUrl: ensureYoutubeJsApiEmbedUrl(`https://www.youtube-nocookie.com/embed/${egwVideoId}?autoplay=1&controls=1&enablejsapi=1&start=${egwSec}`),
      directUrl: egwUrl,
      teacher: "Ellen G. White Daily Commentary",
      lessonNumber: dynamicLessonNumber,
      lessonTitleText: `${activeLessonTitle} – ${currentDayKey}`
    },
    featured: {
      name: weeklyVideos?.featured?.title || `Featured Video – ${activeLessonTitle}`,
      embedUrl: ensureYoutubeJsApiEmbedUrl(weeklyVideos?.featured?.embedUrl || "https://www.youtube-nocookie.com/embed/LQVA_ZWKZW0?autoplay=1&controls=1&enablejsapi=1"),
      directUrl: weeklyVideos?.featured?.url || "https://www.youtube.com/watch?v=LQVA_ZWKZW0",
      teacher: "Pastor Clive Nash / Claudio Carneiro",
      lessonNumber: weeklyVideos?.featured?.lessonNumberText || dynamicLessonNumber,
      lessonTitleText: activeLessonTitle,
      isPending: weeklyVideos?.featured && !weeklyVideos.featured.isCurrentWeek
    },
    itiswritten: {
      name: weeklyVideos?.itiswritten?.title || `It Is Written – ${activeLessonTitle}`,
      embedUrl: ensureYoutubeJsApiEmbedUrl(weeklyVideos?.itiswritten?.embedUrl || "https://www.youtube-nocookie.com/embed/oRPEa8MIgk0?autoplay=1&controls=1&enablejsapi=1"),
      directUrl: weeklyVideos?.itiswritten?.url || "https://www.youtube.com/watch?v=oRPEa8MIgk0",
      teacher: "Pastor John Bradshaw",
      lessonNumber: weeklyVideos?.itiswritten?.lessonNumberText || dynamicLessonNumber,
      lessonTitleText: activeLessonTitle,
      isPending: weeklyVideos?.itiswritten && !weeklyVideos.itiswritten.isCurrentWeek
    },
    hope: {
      name: weeklyVideos?.hope?.title || `Hope Sabbath School – ${activeLessonTitle}`,
      embedUrl: ensureYoutubeJsApiEmbedUrl(weeklyVideos?.hope?.embedUrl || "https://www.youtube-nocookie.com/embed/QNk_o4EwMS8?autoplay=1&controls=1&enablejsapi=1"),
      directUrl: weeklyVideos?.hope?.url || "https://www.youtube.com/watch?v=QNk_o4EwMS8",
      teacher: "Pastor Derek Morris",
      lessonNumber: weeklyVideos?.hope?.lessonNumberText || dynamicLessonNumber,
      lessonTitleText: activeLessonTitle,
      isPending: weeklyVideos?.hope && !weeklyVideos.hope.isCurrentWeek
    },
    threeABN: {
      name: weeklyVideos?.threeABN?.title || `3ABN Sabbath School Panel – ${activeLessonTitle}`,
      embedUrl: ensureYoutubeJsApiEmbedUrl(weeklyVideos?.threeABN?.embedUrl || "https://www.youtube-nocookie.com/embed/u8sA8dAhJN4?autoplay=1&controls=1&enablejsapi=1"),
      directUrl: weeklyVideos?.threeABN?.url || "https://www.youtube.com/watch?v=u8sA8dAhJN4",
      teacher: "3ABN Pastoral Panel",
      lessonNumber: weeklyVideos?.threeABN?.lessonNumberText || dynamicLessonNumber,
      lessonTitleText: activeLessonTitle,
      isPending: weeklyVideos?.threeABN && !weeklyVideos.threeABN.isCurrentWeek
    }
  };

  const currentFeed = videoFeeds[selectedChannel] || videoFeeds.featured;

  // Load strictly transcript-linked 2-minute questions for the active video & prefetch remaining 12-minute batches
  const loadChannelQuestions = useCallback(async (channelKey: string, egwDay?: number, forceRefresh = false) => {
    const seq = ++activeQuizLoadSeqRef.current;
    const normKey = channelKey === "featured" ? "percy" : (channelKey === "ssPM" ? "threeABN" : channelKey);
    const feed = videoFeeds[channelKey] || videoFeeds.featured;
    const videoUrl = feed?.directUrl || feed?.embedUrl;

    // For Ellen White Notes, start from the selected day's timestamp AND load all remaining daily segments
    // through Friday so continuous playback keeps prompting within every subsequent day's lesson!
    let startSeconds: number | undefined;
    const endSeconds: number | undefined = undefined;
    if (channelKey === "egwNotes" && typeof egwDay === "number") {
      startSeconds = egwSec;
    }

    // Clear stale questions immediately so off-topic questions from another video NEVER pop up
    setQuestions([]);
    setDetectedVideoDuration(0);
    setTranscriptStatus("loading");

    try {
      const baseParams = {
        channel: normKey,
        videoUrl,
        startSeconds,
        endSeconds,
        forceRefresh,
        lessonTitle: activeLessonTitle,
        quarterlyTitle,
        dayTopic: activeDay?.title || activeDay?.label,
        memoryVerse,
        egwDayIndex: egwDay
      };

      const firstBatch = await fetchVideoQuizQuestions({ ...baseParams, batchIndex: 0 });
      if (seq !== activeQuizLoadSeqRef.current) return;

      if (firstBatch.transcriptGrounded && firstBatch.questions.length > 0) {
        setQuestions(firstBatch.questions);
        if (firstBatch.totalDurationSec) {
          setDetectedVideoDuration(firstBatch.totalDurationSec);
        }
        setTranscriptStatus("synced");

        // Silently prefetch remaining daily/2-minute batches across the full telecast (up to 144 minutes)
        let hasMore = Boolean(firstBatch.hasMoreBatches);
        let nextIdx = firstBatch.nextBatchIndex ?? null;
        while (hasMore && typeof nextIdx === "number" && nextIdx < 14 && seq === activeQuizLoadSeqRef.current) {
          const batchRes = await fetchVideoQuizQuestions({
            ...baseParams,
            batchIndex: nextIdx,
            forceRefresh
          });
          if (seq !== activeQuizLoadSeqRef.current) return;
          if (batchRes.questions.length > 0) {
            setQuestions((prev) => {
              const existingIds = new Set(prev.map((q) => q.id));
              const appended = batchRes.questions.filter((q) => !existingIds.has(q.id));
              return [...prev, ...appended];
            });
          }
          hasMore = Boolean(batchRes.hasMoreBatches);
          nextIdx = batchRes.nextBatchIndex ?? null;
        }
      } else {
        setQuestions([]);
        setTranscriptStatus("unavailable");
      }
    } catch (e) {
      if (seq !== activeQuizLoadSeqRef.current) return;
      console.warn("Transcript-linked Sabbath School quiz unavailable:", e);
      setQuestions([]);
      setTranscriptStatus("unavailable");
    }
  }, [activeLessonTitle, quarterlyTitle, activeDay, memoryVerse, currentFeed.directUrl, currentFeed.embedUrl, egwSec, egwDailyBreakdown]);

  // Channel & reset logic
  useEffect(() => {
    if (isOpen) {
      if (initialChannel) {
        setSelectedChannel(initialChannel);
      }
      setSelectedEgwDayIdx(selectedDayIndex < 7 ? selectedDayIndex : 0);
    }
  }, [isOpen, initialChannel, selectedDayIndex]);

  useEffect(() => {
    const startAt = selectedChannel === "egwNotes" ? egwSec : 0;
    setPlaybackSeconds(startAt);
    lastYoutubeTimeRef.current = startAt;
    setCompletedCheckpoints(new Set());
    const emptySet = new Set<number>();
    triggeredBreakpointsRef.current = emptySet;
    setTriggeredBreakpoints(emptySet);
    setShowReflectionOverlay(false);
    setSelectedAnswer(null);
    setIsAnswerCorrect(false);
    setWrongAnswers(new Set());
    setHasSubmitted(false);
    setActiveQuestionIndex(0);
    loadChannelQuestions(selectedChannel, selectedChannel === "egwNotes" ? selectedEgwDayIdx : undefined);
  }, [selectedChannel, selectedDayIndex, selectedEgwDayIdx, egwSec, loadChannelQuestions]);

  // Unified checkpoint trigger helper used by both YouTube postMessage time stream and 1s fallback interval
  const triggerCheckpointAtSecond = useCallback(
    (currentSec: number) => {
      if (showReflectionOverlay || isBreakpointPauseRef.current) return false;
      const list = questionsRef.current;
      if (!list || list.length === 0) return false;
      const matchIdx = list.findIndex(
        (q, idx) =>
          !triggeredBreakpointsRef.current.has(idx) &&
          currentSec >= q.timestampSeconds &&
          currentSec <= q.timestampSeconds + 25
      );
      if (matchIdx === -1) return false;

      isBreakpointPauseRef.current = true;
      const nextTriggered = new Set(triggeredBreakpointsRef.current);
      nextTriggered.add(matchIdx);
      triggeredBreakpointsRef.current = nextTriggered;
      setTriggeredBreakpoints(nextTriggered);

      pauseVideo();
      setIsPlaying(false);
      setActiveQuestionIndex(matchIdx);
      setSelectedAnswer(null);
      setIsAnswerCorrect(false);
      setWrongAnswers(new Set());
      setHasSubmitted(false);
      setShowReflectionOverlay(true);
      setTimeout(() => {
        isBreakpointPauseRef.current = false;
      }, 900);
      return true;
    },
    [showReflectionOverlay, pauseVideo]
  );

  // Register postMessage listening with iframe whenever video embed is active (multi-pulse so YouTube widget never misses handshake)
  const notifyIframeListening = useCallback(() => {
    const sendHandshake = () => {
      try {
        const win = iframeRef.current?.contentWindow;
        if (!win) return;
        win.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
        win.postMessage(
          JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"], id: 1, channel: "widget" }),
          "*"
        );
      } catch {}
    };
    sendHandshake();
    setTimeout(sendHandshake, 350);
    setTimeout(sendHandshake, 900);
    setTimeout(sendHandshake, 1800);
  }, []);

  useEffect(() => {
    if (isPlayingEmbed) {
      notifyIframeListening();
    }
  }, [isPlayingEmbed, selectedChannel, selectedEgwDayIdx, notifyIframeListening]);

  // Listen to YouTube player state: synchronizes exact time and automatically pauses quiz timing when paused
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      try {
        let data = event.data;
        if (typeof data === "string") {
          data = JSON.parse(data);
        }
        if (!data || typeof data !== "object") return;

        let playerState: number | undefined;
        let currentTime: number | undefined;

        // 1. YouTube onStateChange event
        if (data.event === "onStateChange") {
          if (typeof data.info === "number") playerState = data.info;
          else if (typeof data.data === "number") playerState = data.data;
        }

        // 2. YouTube infoDelivery event
        if (data.event === "infoDelivery" && data.info) {
          if (typeof data.info.playerState === "number") {
            playerState = data.info.playerState;
          }
          if (typeof data.info.currentTime === "number") {
            currentTime = data.info.currentTime;
          }
          if (typeof data.info.duration === "number" && data.info.duration > 0) {
            setDetectedVideoDuration(Math.floor(data.info.duration));
          }
        }

        // 3. Direct response from getCurrentTime
        if (typeof data.info === "number" && !data.event) {
          currentTime = data.info;
        }

        // Synchronize exact playback time from player
        if (currentTime !== undefined && !isNaN(currentTime)) {
          const prevYtTime = lastYoutubeTimeRef.current;
          lastYoutubeTimeRef.current = currentTime;
          const timeIsAdvancing = prevYtTime >= 0 && currentTime > prevYtTime + 0.12 && currentTime - prevYtTime < 6;
          const currentSec = Math.floor(currentTime);
          setPlaybackSeconds(currentSec);

          // If YouTube's currentTime is actively advancing while overlay is closed, ensure isPlaying stays true
          if (timeIsAdvancing && !showReflectionOverlay && !isBreakpointPauseRef.current && !isPlaying) {
            setIsPlaying(true);
          }

          // Trigger any due 2-minute / daily-segment checkpoint whenever playing or advancing
          const effectivelyPlaying = isPlaying || playerState === 1 || timeIsAdvancing;
          if (effectivelyPlaying) {
            triggerCheckpointAtSecond(currentSec);
          }
        }

        // Handle play / pause state transitions:
        // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 3 = BUFFERING
        if (playerState !== undefined) {
          if (playerState === 1) {
            // Video is playing: resume quiz timing logic
            setIsPlaying(true);
          } else if (playerState === 2 || playerState === 0) {
            // Ignore stale paused packets arriving right after user clicks Continue to resume video
            if (!isBreakpointPauseRef.current && Date.now() >= resumeGraceUntilRef.current) {
              setIsPlaying(false);
            }
          }
        }
      } catch {
        // Non-JSON message from other sources, ignore
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [isPlaying, showReflectionOverlay, triggerCheckpointAtSecond]);

  // Intelligent Question Timing: Monitor playback time and trigger pause reflection at logical segment breakpoints.
  // Timing logic runs ONLY when isPlaying is true, pausing automatically whenever the user pauses video playback!
  useEffect(() => {
    if (!isPlaying || showReflectionOverlay) return;

    // Periodically query exact video time from YouTube iframe to prevent drift
    const queryTime = () => {
      try {
        if (iframeRef.current && iframeRef.current.contentWindow) {
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({ event: "command", func: "getCurrentTime", args: [] }),
            "*"
          );
        }
      } catch {}
    };

    queryTime();

    const interval = window.setInterval(() => {
      queryTime();

      setPlaybackSeconds((prev) => {
        const nextTime = prev + 1;
        triggerCheckpointAtSecond(nextTime);
        return nextTime;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isPlaying, showReflectionOverlay, triggerCheckpointAtSecond]);

  // Jump directly to an intelligent reflection breakpoint
  const handleJumpToBreakpoint = (checkpointIndex: number) => {
    const targetQ = questions[checkpointIndex];
    if (targetQ) {
      seekVideo(targetQ.timestampSeconds);
      setActiveQuestionIndex(checkpointIndex);
      setSelectedAnswer(null);
      setIsAnswerCorrect(false);
      setWrongAnswers(new Set());
      setHasSubmitted(false);
      isBreakpointPauseRef.current = true;
      pauseVideo();
      setIsPlaying(false);
      setShowReflectionOverlay(true);
      setTimeout(() => {
        isBreakpointPauseRef.current = false;
      }, 800);
    }
  };

  // Handle Play/Pause toggle: video pauses and quiz timing logic pauses automatically while remaining synchronized
  const handleTogglePlay = () => {
    if (!isPlayingEmbed) {
      setIsPlayingEmbed(true);
      setIsPlaying(true);
      resumeVideo();
    } else {
      if (isPlaying) {
        pauseVideo();
        setIsPlaying(false);
      } else {
        resumeVideo();
        setIsPlaying(true);
      }
    }
  };

  // Fullscreen toggle
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      modalContainerRef.current?.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  // Quiz Option selection with instant evaluation, audio feedback, and try-again logic
  const handleSelectOption = (optId: "A" | "B" | "C" | "D") => {
    if (isAnswerCorrect) return; // Already solved correctly
    setSelectedAnswer(optId);

    const currentQ = questions[activeQuestionIndex];
    if (!currentQ) return;

    if (optId === currentQ.correctAnswer) {
      setIsAnswerCorrect(true);
      setHasSubmitted(true);
      playCorrectAnswerSound();
      setCompletedCheckpoints((prev) => new Set(prev).add(activeQuestionIndex));

      try {
        saveVideoQuizAttempt({
          questionId: currentQ.id,
          checkpointIndex: currentQ.checkpointIndex,
          timestampSeconds: currentQ.timestampSeconds,
          timestampLabel: currentQ.timestampLabel,
          title: currentQ.title,
          question: currentQ.question,
          options: currentQ.options,
          userAnswer: optId,
          correctAnswer: currentQ.correctAnswer,
          isCorrect: true,
          explanation: currentQ.explanation,
          scriptureRef: currentQ.scriptureRef,
          channel: selectedChannel,
          channelName: CHANNEL_NAMES[selectedChannel] || currentFeed.name,
          lessonTitle: activeLessonTitle
        });
      } catch (err) {
        console.error("Failed to save quiz attempt:", err);
      }
    } else {
      // Incorrect answer: mark in red and allow user to try again
      setWrongAnswers((prev) => new Set(prev).add(optId));
    }
  };

  // Continue video after correct answer
  const handleContinueVideo = () => {
    setShowReflectionOverlay(false);
    setIsPlayingEmbed(true);
    setIsPlaying(true);
    resumeVideo();
  };

  // Skip Segment closes the overlay and resumes the video
  const handleSkipSegment = () => {
    setShowReflectionOverlay(false);
    setIsPlayingEmbed(true);
    setIsPlaying(true);
    resumeVideo();
  };

  // Next / Previous Question Navigation
  const handleNextQuestion = () => {
    if (activeQuestionIndex < questions.length - 1) {
      setActiveQuestionIndex((prev) => prev + 1);
      setSelectedAnswer(null);
      setHasSubmitted(false);
    }
  };

  const handlePrevQuestion = () => {
    if (activeQuestionIndex > 0) {
      setActiveQuestionIndex((prev) => prev - 1);
      setSelectedAnswer(null);
      setHasSubmitted(false);
    }
  };

  const handleShareVideoLink = () => {
    navigator.clipboard.writeText(currentFeed.directUrl);
    showToast("Sabbath School video link copied to clipboard!");
  };

  const handleRegenerateAIQuiz = async () => {
    setIsRegenerating(true);
    showToast("Analyzing this video's spoken transcript to generate synced questions...");
    try {
      await loadChannelQuestions(
        selectedChannel,
        selectedChannel === "egwNotes" ? selectedEgwDayIdx : undefined,
        true
      );
      showToast("Transcript-synced video checkpoints refreshed!");
    } catch (err) {
      console.warn("Failed to refresh transcript-linked AI quiz:", err);
      showToast("Could not sync transcript checkpoints for this video.");
    } finally {
      setIsRegenerating(false);
    }
  };

  // Smooth scroll and slide-up to bottom action section when correct answer is selected
  useEffect(() => {
    if (isAnswerCorrect) {
      const timer = setTimeout(() => {
        if (bottomSectionRef.current) {
          bottomSectionRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
        }
        const modal = document.getElementById("ssq-fullscreen-reflection-modal");
        if (modal) {
          modal.scrollTo({ top: modal.scrollHeight, behavior: "smooth" });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isAnswerCorrect]);

  const currentQuestion = questions[activeQuestionIndex] || questions[0];

  // Clean explanation text by stripping redundant scripture references (so it only appears in title)
  const cleanExplanation = useMemo(() => {
    if (!currentQuestion?.explanation) return "";
    let clean = currentQuestion.explanation;

    // 1. If scriptureRef exists, remove any "in <scriptureRef>", "(<scriptureRef>)", or plain "<scriptureRef>"
    if (currentQuestion.scriptureRef) {
      const escaped = currentQuestion.scriptureRef.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
      clean = clean.replace(new RegExp(`\\s*\\(${escaped}\\)\\.?`, "gi"), ".");
      clean = clean.replace(new RegExp(`\\s*in\\s+${escaped}`, "gi"), "");
      clean = clean.replace(new RegExp(`\\s*${escaped}`, "gi"), "");
    }

    // 2. Remove all scripture references like "(2 Corinthians 2:7–8)", "2 Corinthians 2:7", "2 Cor. 2:7", "v. 7", "verse 7", etc.
    clean = clean.replace(/\s*\(([1-3]?\s*[A-Za-z]+|\b[A-Za-z]+\b)\.?\s+\d+[:\d–—,-]*\)\.?/g, ".");
    clean = clean.replace(/\b([1-3]\s*[A-Za-z]+|[A-Z][a-z]+)\.?\s+\d+:\d+(?:[–—\-]\d+)?\b/g, "");
    clean = clean.replace(/\s*\([A-Za-z0-9\s:–—,.-]+\)\s*\.?\s*$/g, ".");

    // 3. Clean up punctuation artifacts
    clean = clean
      .replace(/\s+\./g, ".")
      .replace(/\.\.+/g, ".")
      .replace(/,\s*\./g, ".")
      .replace(/\s\s+/g, " ")
      .trim();

    if (clean && !clean.endsWith(".") && !clean.endsWith("!") && !clean.endsWith("?")) {
      clean += ".";
    }

    return clean;
  }, [currentQuestion]);

  const videoTotalDuration = useMemo(() => {
    if (detectedVideoDuration > 0) {
      return detectedVideoDuration;
    }
    if (questions && questions.length > 0) {
      const lastQ = questions[questions.length - 1];
      return Math.max(lastQ.timestampSeconds + 120, 1800);
    }
    return 2706;
  }, [detectedVideoDuration, questions]);

  if (!isOpen) return null;

  return (
    <div
      id="sabbath-video-player-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 sm:backdrop-blur-md p-0 sm:p-4 md:p-6 overflow-y-auto animate-fade-in"
      onClick={onClose}
    >
      {/* Modal Dialog Container - Refined Dark Navy Theme matching the user design */}
      <div
        ref={modalContainerRef}
        className="w-full max-w-4xl lg:max-w-5xl my-auto rounded-none sm:rounded-3xl border-0 sm:border border-[#C9973A]/40 bg-[#071124] text-neutral-100 shadow-[0_20px_60px_rgba(0,0,0,0.85)] p-4 sm:p-6 md:p-8 relative transition-all overflow-y-auto max-h-[100vh] sm:max-h-[96vh] flex flex-col custom-scroll-pane select-text"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ========================================================= */}
        {/* 1. TOP HEADER & BREADCRUMB BAR                            */}
        {/* ========================================================= */}
        <div className="flex items-center justify-between pb-4 sm:pb-5 border-b border-[#1B2B48] shrink-0 gap-3">
          {/* Breadcrumb Info: Book Icon + SABBATH SCHOOL + Subtitle */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] sm:text-xs font-sans uppercase tracking-[0.2em] text-amber-400 font-bold block">
                SABBATH SCHOOL
              </span>
              <h3 className="text-xs sm:text-sm md:text-base font-serif font-bold tracking-tight text-neutral-200 truncate">
                {quarterlyTitle || "The Gift of Prophecy (2026 Q4)"}
              </h3>
            </div>
          </div>

          {/* Right Action Icons: Channel Select, Share, Fullscreen, Close */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Share Button */}
            <button
              type="button"
              onClick={handleShareVideoLink}
              className="p-2 sm:p-2.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-850 hover:border-amber-500/40 text-slate-300 hover:text-amber-300 transition cursor-pointer"
              title="Share video link"
              aria-label="Share video link"
            >
              <Share2 size={16} />
            </button>

            {/* Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2 sm:p-2.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-850 hover:border-amber-500/40 text-slate-300 hover:text-amber-300 transition cursor-pointer hidden sm:flex items-center justify-center"
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
              aria-label="Toggle Fullscreen"
            >
              {isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
            </button>

            {/* Close Button */}
            <button
              id="ssq-video-modal-close"
              type="button"
              onClick={onClose}
              className="p-2 sm:p-2.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-rose-500/20 hover:border-rose-500/50 text-slate-300 hover:text-rose-300 transition cursor-pointer"
              title="Close Video Player"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Channel Switcher Pills */}
        <div className="flex items-center gap-2 py-3 overflow-x-auto custom-scrollbar shrink-0">
          {(
            [
              { id: "egwNotes", label: "Ellen G. White Notes" },
              { id: "featured", label: "Featured Video" },
              { id: "itiswritten", label: "It Is Written" },
              { id: "hope", label: "Hope Channel" },
              { id: "threeABN", label: "3ABN" }
            ] as const
          ).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => {
                setSelectedChannel(ch.id);
                if (ch.id === "egwNotes") {
                  setActiveMediaSource("egwNotes");
                }
                if (isPlayingEmbed || ch.id === "featured") {
                  setIsPlayingEmbed(true);
                  setIsPlaying(true);
                }
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-sans font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 border ${
                selectedChannel === ch.id
                  ? "bg-amber-500 text-neutral-950 border-amber-400 font-black shadow-sm"
                  : "bg-[#09132A] hover:bg-[#102042] border-[#1B2B48] text-slate-300 hover:text-white"
              }`}
            >
              <Play size={10} fill="currentColor" />
              <span>{ch.label}</span>
            </button>
          ))}
        </div>

        {/* Pending Channel Upload Status Banner */}
        {currentFeed.isPending && (
          <div className="my-1.5 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs font-mono flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>Update in Progress · Channel has not uploaded current week yet; showing previous week. Retrying every 3 hours.</span>
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* 2. VIDEO PLAYER & THUMBNAIL CONTAINER                     */}
        {/* Native 16:9 Aspect Ratio: Zero side black bars            */}
        {/* Gold-trimmed bounding box with smooth responsive scaling  */}
        {/* ========================================================= */}
        <div className="py-2 shrink-0">
          <div
            id="ssq-video-thumbnail-container"
            className={`relative w-full aspect-video rounded-2xl sm:rounded-3xl overflow-hidden bg-black shadow-[0_16px_40px_rgba(0,0,0,0.85)] isolate mx-auto transition-all ${
              isFullscreen ? "fixed inset-0 z-50 rounded-none h-full w-full flex items-center justify-center bg-black" : ""
            }`}
          >
            {/* The rounded gold-trimmed bounding box sitting visually ON TOP of the video edges */}
            {!isFullscreen && (
              <div className="pointer-events-none absolute inset-0 rounded-2xl sm:rounded-3xl border-2 sm:border-[3px] border-[#D4A346] shadow-[inset_0_0_0_1px_rgba(7,17,36,0.9)] z-20" />
            )}

            {isPlayingEmbed ? (
              /* Live Embedded YouTube Player - Exactly fits 16:9 with no side black bars */
              <div className={`relative w-full bg-black flex items-center justify-center ${
                isFullscreen ? "h-full max-w-[calc(100vh*16/9)] max-h-[calc(100vw*9/16)] aspect-video" : "h-full aspect-video"
              }`}>
                <iframe
                  ref={iframeRef}
                  id="sabbath-school-video-iframe"
                  key={`${selectedChannel}-${selectedEgwDayIdx}`}
                  src={currentFeed.embedUrl}
                  title={currentFeed.name}
                  className="w-full h-full border-0 block"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  onLoad={notifyIframeListening}
                />
              </div>
            ) : (
              /* Cinematic Video Thumbnail View matching the user's uploaded mockup */
              <div className="relative w-full h-full flex flex-col justify-between p-5 sm:p-7 md:p-9">
                {/* Background Image: Dr. Percy Harrold with warm study background & soft lighting */}
                <img
                  src={percyHarroldThumbImg}
                  alt="Dr. Percy Harrold - Sabbath School Lesson Study"
                  className="absolute inset-0 w-full h-full object-cover object-center select-none brightness-90 contrast-105"
                  referrerPolicy="no-referrer"
                />

                {/* Dark Cinematic Vignette & Gradient Overlays for optimal typography legibility */}
                <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/55 to-black/30 pointer-events-none" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-transparent to-black/40 pointer-events-none" />

                {/* Top Left Title Block: Enhanced balanced padding */}
                <div className="relative z-10 max-w-xl space-y-2 sm:space-y-3">
                  {/* LESSON 9 Pill Badge with Gold Border */}
                  <div className="inline-flex items-center gap-1 px-3 py-1 sm:px-3.5 sm:py-1 rounded-full border border-amber-400/90 bg-black/50 text-amber-300 text-[10px] sm:text-xs font-sans font-bold uppercase tracking-wider backdrop-blur-md shadow-sm">
                    <span>{currentFeed.lessonNumber}</span>
                  </div>

                  {/* Big Serif Title */}
                  <h2 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-serif font-black text-white tracking-tight leading-[1.15] drop-shadow-md">
                    {currentFeed.lessonTitleText}
                  </h2>

                  {/* Teacher Name in Warm Gold */}
                  <p className="text-amber-400 font-serif font-medium text-sm sm:text-base md:text-lg drop-shadow-sm">
                    {currentFeed.teacher}
                  </p>
                </div>

                {/* Center Circular Play Button with Gold Border */}
                <div className="absolute inset-0 flex items-center justify-center z-20 pointer-events-none">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="pointer-events-auto w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-amber-400/90 bg-black/45 backdrop-blur-md flex items-center justify-center text-amber-300 hover:text-white hover:border-amber-300 hover:scale-110 hover:bg-black/65 transition-all duration-200 cursor-pointer shadow-[0_0_30px_rgba(212,163,70,0.4)] group"
                    title="Play Sabbath School Video"
                    aria-label="Play Video"
                  >
                    <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-amber-300 group-hover:fill-white ml-1 transition-colors" />
                  </button>
                </div>

                {/* Bottom Video Controls Scrubber Bar */}
                <div className="relative z-10 mt-auto pt-4 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3 text-white text-xs font-sans">
                    {/* Play/Pause Button */}
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="p-1.5 hover:text-amber-300 transition cursor-pointer"
                      title={isPlaying ? "Pause" : "Play"}
                      aria-label="Play/Pause"
                    >
                      {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                    </button>

                    {/* Timestamp: current / total */}
                    <span className="text-[11px] sm:text-xs text-neutral-300 whitespace-nowrap">
                      {Math.floor(playbackSeconds / 60)}:
                      {String(playbackSeconds % 60).padStart(2, "0")} / {Math.floor(videoTotalDuration / 60)}:
                      {String(videoTotalDuration % 60).padStart(2, "0")}
                    </span>

                    {/* Scrubber Slider Track with dynamic progress and intelligent breakpoint markers */}
                    <div
                      className="flex-1 h-2 bg-slate-700/80 rounded-full relative cursor-pointer overflow-visible group"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const clickX = e.clientX - rect.left;
                        const pct = Math.max(0, Math.min(1, clickX / rect.width));
                        const targetSec = Math.floor(pct * videoTotalDuration);
                        seekVideo(targetSec);
                      }}
                    >
                      {/* Active progress fill */}
                      <div
                        className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-blue-500 via-amber-400 to-amber-300 rounded-full"
                        style={{ width: `${Math.min(100, (playbackSeconds / videoTotalDuration) * 100)}%` }}
                      />

                      {/* Scrubber thumb */}
                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 bg-white rounded-full shadow-md border border-amber-400 pointer-events-none"
                        style={{ left: `${Math.min(100, (playbackSeconds / videoTotalDuration) * 100)}%` }}
                      />

                      {/* Intelligent Question Timing Breakpoint Markers */}
                      {questions.map((q, idx) => {
                        const markerPct = (q.timestampSeconds / videoTotalDuration) * 100;
                        const isPast = playbackSeconds >= q.timestampSeconds;
                        return (
                          <button
                            key={q.id || idx}
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              handleJumpToBreakpoint(idx);
                            }}
                            title={`Breakpoint ${idx + 1} (${q.timestampLabel}): ${q.segmentTopic || q.title}`}
                            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border transition-transform hover:scale-150 z-10 cursor-pointer ${
                              isPast
                                ? "bg-amber-400 border-white shadow-[0_0_6px_rgba(251,191,36,0.9)]"
                                : "bg-amber-500/80 border-amber-300"
                            }`}
                            style={{ left: `${markerPct}%` }}
                          />
                        );
                      })}
                    </div>

                    {/* Volume Toggle */}
                    <button
                      type="button"
                      onClick={() => setIsMuted(!isMuted)}
                      className="p-1.5 text-neutral-300 hover:text-amber-300 transition cursor-pointer"
                      title={isMuted ? "Unmute" : "Mute"}
                      aria-label="Volume"
                    >
                      {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>

                    {/* Closed Captions CC */}
                    <button
                      type="button"
                      onClick={() => setIsCCActive(!isCCActive)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer font-sans ${
                        isCCActive
                          ? "border-amber-400 text-amber-300 bg-amber-500/20"
                          : "border-neutral-500 text-neutral-400"
                      }`}
                      title="Toggle Captions"
                    >
                      CC
                    </button>

                    {/* Fullscreen Icon */}
                    <button
                      type="button"
                      onClick={toggleFullscreen}
                      className="p-1.5 text-neutral-300 hover:text-amber-300 transition cursor-pointer"
                      title="Fullscreen"
                      aria-label="Fullscreen"
                    >
                      <Maximize size={16} />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================= */}
        {/* 3. CENTERED BUTTON BAR: Notes, Resources, Discussion       */}
        {/* Exact size, shape, font, and colors of top channel buttons */}
        {/* ========================================================= */}
        <div className="py-3 shrink-0 flex items-center justify-center">
          <div
            id="ssq-video-player-tab-bar"
            className="flex items-center justify-center gap-2.5 sm:gap-3 flex-wrap"
          >
            {/* Button 1: Notes */}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === "notes" ? "video" : "notes")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-sans font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 border ${
                activeTab === "notes"
                  ? "bg-amber-500 text-neutral-950 border-amber-400 font-black shadow-sm"
                  : "bg-[#09132A] hover:bg-[#102042] border-[#1B2B48] text-slate-300 hover:text-white"
              }`}
            >
              <FileText size={13} />
              <span>Notes</span>
            </button>

            {/* Button 2: Resources */}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === "resources" ? "video" : "resources")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-sans font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 border ${
                activeTab === "resources"
                  ? "bg-amber-500 text-neutral-950 border-amber-400 font-black shadow-sm"
                  : "bg-[#09132A] hover:bg-[#102042] border-[#1B2B48] text-slate-300 hover:text-white"
              }`}
            >
              <Layers size={13} />
              <span>Resources</span>
            </button>

            {/* Button 3: Discussion */}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === "discussion" ? "video" : "discussion")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-sans font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-1.5 border ${
                activeTab === "discussion"
                  ? "bg-amber-500 text-neutral-950 border-amber-400 font-black shadow-sm"
                  : "bg-[#09132A] hover:bg-[#102042] border-[#1B2B48] text-slate-300 hover:text-white"
              }`}
            >
              <MessageSquare size={13} />
              <span>Discussion</span>
            </button>
          </div>
        </div>

        {/* ========================================================= */}
        {/* TAB CONTENT SWITCHING                                     */}
        {/* ========================================================= */}

        {/* ----------------- TAB: VIDEO (DEFAULT VIEW) ----------------- */}
        {activeTab === "video" && (
          <div className="space-y-6 sm:space-y-8 animate-fade-in">
            {/* Main Lesson Content Card: Matches screenshot layout */}
            <div
              id="ssq-lesson-content-card"
              className="rounded-3xl border border-[#1B2B48] bg-[#071124] p-5 sm:p-7 md:p-9 shadow-xl relative"
            >
              {/* LESSON 9 Centered Badge */}
              <div className="flex justify-center mb-2">
                <span className="px-4 py-1 rounded-full border border-amber-400/80 bg-amber-500/10 text-amber-300 text-xs font-sans font-bold uppercase tracking-wider">
                  {currentFeed.lessonNumber}
                </span>
              </div>

              {/* Big Centered Serif Title */}
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold text-white text-center leading-tight tracking-tight">
                {currentFeed.lessonTitleText}
              </h1>

              {/* Decorative Gold Diamond Motif */}
              <div className="flex items-center justify-center gap-2 py-3 opacity-85">
                <span className="h-px w-16 bg-gradient-to-r from-transparent to-[#C9973A]" />
                <span className="text-[#C9973A] text-sm">✧ ✦ ✧</span>
                <span className="h-px w-16 bg-gradient-to-l from-transparent to-[#C9973A]" />
              </div>

              {/* ---------------------------------------------------- */}
              {/* 4. MEMORY VERSE BOX                                  */}
              {/* Consistent vertical spacing, soft glow, gold border */}
              {/* ---------------------------------------------------- */}
              <div
                id="ssq-modal-memory-verse-box"
                className="mt-6 sm:mt-7 rounded-2xl border border-[#D4A346]/70 bg-gradient-to-b from-[#091533] to-[#071124] p-5 sm:p-7 shadow-[0_0_25px_rgba(212,163,70,0.12)] text-center relative overflow-hidden"
              >
                {/* Header Icon + Label */}
                <div className="flex items-center justify-center gap-2 text-amber-400 mb-3">
                  <BookOpen className="w-5 h-5 text-amber-400" />
                  <span className="font-sans text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-amber-400">
                    MEMORY VERSE
                  </span>
                </div>

                {/* Verse Quote */}
                <p className="font-serif text-base sm:text-lg md:text-xl text-neutral-100 leading-relaxed max-w-2xl mx-auto my-2">
                  “{parsedMemory.text}”
                </p>

                {/* Verse Reference */}
                <p className="font-sans font-bold text-xs sm:text-sm text-amber-400 uppercase tracking-widest mt-3">
                  {parsedMemory.reference.toUpperCase()}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ----------------- TAB: NOTES ----------------- */}
        {activeTab === "notes" && (
          <div className="rounded-3xl border border-[#1B2B48] bg-[#071124] p-5 sm:p-7 md:p-9 shadow-xl space-y-6 animate-fade-in text-slate-200">
            <div className="border-b border-[#1B2B48] pb-4">
              <span className="text-xs font-sans font-bold uppercase tracking-wider text-amber-400">
                {dynamicLessonNumber} Comprehensive Study Notes
              </span>
              <h3 className="text-xl sm:text-2xl font-serif font-bold text-white mt-1">
                {activeLessonTitle}{readForThisWeek ? ` (${readForThisWeek.replace(/\.$/, "")})` : ""}
              </h3>
            </div>

            <div className="space-y-4 text-sm sm:text-base leading-relaxed font-lato font-['Lato',sans-serif]">
              {(dailyLessons || []).slice(0, 4).map((day, idx) => {
                const blocks = Array.isArray(day.content)
                  ? day.content
                  : String(day.content || "").split("\n\n");
                const rawSummary =
                  blocks.find(
                    (p: string) =>
                      p &&
                      !p.startsWith("###") &&
                      !p.startsWith(">") &&
                      !/^[1-3]?\s*[A-Za-z]+\.?\s+\d+:\s*\d+.*[;,]/.test(p.trim())
                  ) ||
                  blocks[0] ||
                  "";
                const cleanSummary = rawSummary.replace(/^#+\s*/, "").replace(/^>\s*/, "").trim();
                return (
                  <div key={idx} className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48]">
                    <h4 className="font-bold text-amber-300 mb-2 font-serif text-base">
                      {idx + 1}. {day.title || day.label || `Day ${idx + 1}`}
                    </h4>
                    <p>{cleanSummary}</p>
                  </div>
                );
              })}

              {(() => {
                const firstEgwNote =
                  activeDay?.egwNotes?.find((n: string) => n && n.trim().length > 10) ||
                  dailyLessons?.flatMap((d) => d.egwNotes || []).find((n: string) => n && n.trim().length > 10);
                if (!firstEgwNote) return null;
                return (
                  <div className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48]">
                    <h4 className="font-bold text-amber-300 mb-2 font-serif text-base">
                      Ellen G. White Spirit of Prophecy Commentary
                    </h4>
                    <blockquote className="border-l-2 border-amber-400 pl-3 text-slate-200 my-2 italic font-lato font-['Lato',sans-serif]">
                      {firstEgwNote}
                    </blockquote>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* ----------------- TAB: RESOURCES ----------------- */}
        {activeTab === "resources" && (
          <div className="rounded-3xl border border-[#1B2B48] bg-[#071124] p-5 sm:p-7 md:p-9 shadow-xl space-y-6 animate-fade-in text-slate-200">
            <div className="border-b border-[#1B2B48] pb-4">
              <span className="text-xs font-sans font-bold uppercase tracking-wider text-amber-400">
                Sabbath School Lesson Resources • {dynamicLessonNumber}
              </span>
              <h3 className="text-xl sm:text-2xl font-serif font-bold text-white mt-1">
                {activeLessonTitle} — Study Outlines, Teacher Helps & Audio Guides
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Resource 1 */}
              <div className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48] flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 mb-2">
                    <FileText size={18} />
                    <span className="font-sans font-bold text-sm">Adult Bible Study Guide (PDF)</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4 font-sans">
                    Full official General Conference Adult Teachers Bible Study Guide: {quarterlyTitle || "The Gift of Prophecy"} — {activeLessonTitle}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const num = String(parseInt(String(lessonId || "12"), 10) || 12).padStart(2, "0");
                    const now = new Date();
                    const qNum = String(Math.floor(now.getMonth() / 3) + 1).padStart(2, "0");
                    const yrMatch = String(quarterlyTitle || "").match(/\b(20\d{2})\s*Q([1-4])\b/i);
                    const quarterId = yrMatch ? `${yrMatch[1]}-0${yrMatch[2]}` : `${now.getFullYear()}-${qNum}`;
                    const guideUrl = `https://sabbath-school.adventech.io/en/${quarterId}/${num}`;
                    window.open(guideUrl, "_blank", "noopener,noreferrer");
                    showToast("Opening Official Adult Bible Study Guide...");
                  }}
                  className="w-full py-2 px-3 rounded-xl border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 text-xs font-sans font-bold transition flex items-center justify-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Download Guide</span>
                </button>
              </div>

              {/* Resource 2 */}
              <div className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48] flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 mb-2">
                    <Layers size={18} />
                    <span className="font-sans font-bold text-sm">Teacher Exegetical Slides</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4 font-sans">
                    Classroom presentation slides for {activeLessonTitle} with original word breakdowns and discussion prompts.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    window.open("https://absg.adventist.org/", "_blank", "noopener,noreferrer");
                    showToast("Opening Official Sabbath School Teacher Resources...");
                  }}
                  className="w-full py-2 px-3 rounded-xl border border-amber-500/40 text-amber-300 hover:bg-amber-500/10 text-xs font-sans font-bold transition flex items-center justify-center gap-1.5"
                >
                  <ExternalLink size={13} />
                  <span>Open Slides Deck</span>
                </button>
              </div>

              {/* Resource 3 */}
              <div className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48] flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 mb-2">
                    <BookOpen size={18} />
                    <span className="font-sans font-bold text-sm">Weekly Takeaway Notes (PDF)</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4 font-sans">
                    Download the printable takeaway notes for this week&apos;s study: {activeLessonTitle} ({quarterlyTitle || "The Gift of Prophecy"}).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const win = window.open("", "_blank", "width=850,height=700");
                    if (!win) {
                      showToast("Please allow pop-ups to download the Takeaway Notes PDF.");
                      return;
                    }
                    const mv = (memoryVerse || "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const titleSafe = (activeLessonTitle || "Sabbath School Lesson").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const qSafe = (quarterlyTitle || "The Gift of Prophecy").replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    const notesHtml = Array.isArray(egwDailyBreakdown) && egwDailyBreakdown.length > 0
                      ? egwDailyBreakdown
                          .map((d: any) => `<h3>${String(d.dayName || d.day || "Study Note").replace(/</g, "&lt;")}</h3><p>${String(d.title || d.summary || d.lessonDayTitle || "").replace(/</g, "&lt;")}</p>`)
                          .join("")
                      : `<p>Use this summary sheet to capture key doctrinal insights and weekly applications from <strong>${titleSafe}</strong>.</p>`;
                    win.document.write(`<!doctype html><html><head><title>${titleSafe} — Weekly Takeaway Notes</title><style>body{font-family:Georgia,serif;max-width:720px;margin:32px auto;padding:0 24px;color:#111;line-height:1.6}h1{color:#0b1221;margin-bottom:4px}h2{color:#8c5209;font-size:14px;margin-top:0}blockquote{border-left:4px solid #c9973a;margin:16px 0;padding:8px 16px;background:#fcf7ed}h3{margin:18px 0 4px;color:#0b1221}@media print{.no-print{display:none}}</style></head><body><button class="no-print" onclick="window.print()" style="margin-bottom:16px;padding:8px 14px;cursor:pointer;">Save as PDF / Print</button><h1>${titleSafe}</h1><h2>${qSafe} — Weekly Takeaway Notes</h2>${mv ? `<blockquote><strong>Memory Verse:</strong> ${mv}</blockquote>` : ""}${notesHtml}</body></html>`);
                    win.document.close();
                    win.focus();
                    setTimeout(() => win.print(), 250);
                    showToast("Preparing Weekly Takeaway Notes PDF...");
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500 text-neutral-950 hover:bg-amber-400 text-xs font-sans font-bold transition flex items-center justify-center gap-1.5"
                >
                  <Download size={13} />
                  <span>Download Takeaway Notes (PDF)</span>
                </button>
              </div>

              {/* Resource 4 */}
              <div className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48] flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-amber-400 mb-2">
                    <Sparkles size={18} />
                    <span className="font-sans font-bold text-sm">AI Study Quiz Generator</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed mb-4 font-sans">
                    Generate fresh customized interactive questions for {activeLessonTitle} grounded in historic Adventist hermeneutics.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRegenerateAIQuiz}
                  disabled={isRegenerating}
                  className="w-full py-2 px-3 rounded-xl border border-amber-400 text-amber-300 hover:bg-amber-500/20 text-xs font-sans font-bold transition flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={13} className={isRegenerating ? "animate-spin" : ""} />
                  <span>Generate New Questions</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ----------------- TAB: DISCUSSION ----------------- */}
        {activeTab === "discussion" && (
          <div className="rounded-3xl border border-[#1B2B48] bg-[#071124] p-5 sm:p-7 md:p-9 shadow-xl space-y-6 animate-fade-in text-slate-200">
            <div className="border-b border-[#1B2B48] pb-4">
              <span className="text-xs font-sans font-bold uppercase tracking-wider text-amber-400">
                Classroom & Small Group Discussion • {dynamicLessonNumber}
              </span>
              <h3 className="text-xl sm:text-2xl font-serif font-bold text-white mt-1">
                {activeLessonTitle} — Elder Stephen Pastoral Discussion Probes
              </h3>
            </div>

            <div className="space-y-4">
              {(() => {
                // Extract questions directly from the scraped dailyLessons or theologicalTakeaways or deckCards
                const extractedPrompts: Array<{ label: string; question: string }> = [];
                if (Array.isArray(dailyLessons)) {
                  for (const d of dailyLessons) {
                    const textStr = Array.isArray(d.content) ? d.content.join(" ") : String(d.content || "");
                    const qMatches = textStr.match(/[^.?!]+\?/g) || [];
                    const validQ = qMatches.map(q => q.trim()).find(q => q.length > 35);
                    if (validQ && extractedPrompts.length < 3) {
                      extractedPrompts.push({
                        label: `${d.title || d.label || "Lesson Study"}`,
                        question: validQ
                      });
                    }
                  }
                }
                if (extractedPrompts.length === 0 && Array.isArray(deckCards) && deckCards.length > 0) {
                  deckCards.slice(0, 3).forEach((c) => {
                    extractedPrompts.push({
                      label: c.category || activeLessonTitle,
                      question: c.question
                    });
                  });
                }
                if (extractedPrompts.length === 0 && Array.isArray(theologicalTakeaways)) {
                  theologicalTakeaways.slice(0, 3).forEach((t) => {
                    extractedPrompts.push({
                      label: t.title,
                      question: t.description
                    });
                  });
                }
                return extractedPrompts.map((prompt, idx) => (
                  <div key={idx} className="p-4 rounded-2xl bg-[#091533] border border-[#1B2B48]">
                    <span className="text-[11px] font-sans font-bold text-amber-400 uppercase tracking-wider block mb-1">
                      Discussion Prompt {idx + 1} • {prompt.label}
                    </span>
                    <p className="text-sm sm:text-base font-serif font-medium text-white">
                      “{prompt.question}”
                    </p>
                  </div>
                ));
              })()}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* FULL-SCREEN STUDY REFLECTION BREAKPOINT MODAL             */}
        {/* Slides up from the bottom and covers entire screen height */}
        {/* ========================================================= */}
        {showReflectionOverlay && currentQuestion && (
          <div
            id="ssq-fullscreen-reflection-modal"
            className="fixed inset-0 z-[100] bg-[#071124] text-white flex flex-col justify-between p-5 sm:p-8 md:p-12 overflow-y-auto animate-slide-up-fullscreen custom-scrollbar"
          >
            {/* Top Header Bar: Centered Badge with Breakpoint underneath */}
            <div className="w-full max-w-4xl mx-auto flex flex-col items-center justify-center text-center pb-4 border-b border-[#1B2B48] shrink-0 space-y-2">
              <div className="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-full border border-amber-400 bg-amber-500/15 text-amber-300 text-xs font-sans font-bold tracking-wider uppercase shadow-sm">
                <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                <span>Video Paused • Transcript-Synced Reflection</span>
              </div>
              <div className="text-xs sm:text-sm font-sans text-amber-400 font-bold tracking-wide">
                Breakpoint {activeQuestionIndex + 1} of {questions.length} • At {currentQuestion.timestampLabel}
              </div>
            </div>

            {/* Main Question Body */}
            <div className="w-full max-w-3xl mx-auto my-auto py-6 space-y-6">
              {/* Context / Segment Focus & Spoken Excerpt Callout */}
              {(currentQuestion.segmentTopic || currentQuestion.contextSummary || currentQuestion.spokenExcerpt) && (
                <div className="p-4 rounded-2xl bg-[#091533] border border-amber-500/35 text-xs sm:text-sm space-y-2">
                  {currentQuestion.segmentTopic && (
                    <div className="text-amber-300 font-bold font-sans text-xs uppercase tracking-wider flex items-center gap-2 flex-wrap">
                      <span className="text-amber-400/80">Segment Focus:</span>
                      <span className="text-white">{currentQuestion.segmentTopic}</span>
                      {currentQuestion.segmentWindow && (
                        <span className="ml-auto text-[11px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-400/30 px-2 py-0.5 rounded-full">
                          Heard {currentQuestion.segmentWindow}
                        </span>
                      )}
                    </div>
                  )}
                  {currentQuestion.spokenExcerpt && (
                    <p className="text-amber-100/95 font-sans text-xs sm:text-sm leading-relaxed border-l-2 border-amber-400 pl-3">
                      <span className="text-amber-400 font-semibold uppercase text-[10px] tracking-wider mr-1.5">From Speaker:</span>
                      “{currentQuestion.spokenExcerpt}”
                    </p>
                  )}
                  {currentQuestion.contextSummary && (
                    <p className="text-slate-300 font-sans text-xs sm:text-sm leading-relaxed">
                      {currentQuestion.contextSummary}
                    </p>
                  )}
                </div>
              )}

              {/* The Question Text */}
              <h3 className="text-xl sm:text-2xl md:text-3xl font-serif font-bold text-white leading-snug">
                {currentQuestion.question}
              </h3>

              {/* Four Answer Choices (A–D) */}
              <div className="space-y-3">
                {currentQuestion.options.map((opt) => {
                  const isSelected = selectedAnswer === opt.id;
                  const isCorrect = opt.id === currentQuestion.correctAnswer;
                  const isWrong = wrongAnswers.has(opt.id);

                  let cardStyle =
                    "border-[#1B2B48] bg-[#091533] hover:bg-[#0E1F47] hover:border-amber-400/50 text-slate-200";

                  if (isAnswerCorrect && isCorrect) {
                    cardStyle =
                      "border-2 border-emerald-400 bg-emerald-500/20 text-emerald-100 font-bold shadow-[0_0_20px_rgba(52,211,153,0.3)]";
                  } else if (isWrong) {
                    cardStyle =
                      "border-2 border-rose-500 bg-rose-500/20 text-rose-200";
                  } else if (isSelected && !isAnswerCorrect) {
                    cardStyle =
                      "border-2 border-amber-400 bg-amber-500/20 text-white font-semibold shadow-[0_0_15px_rgba(217,160,75,0.25)]";
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectOption(opt.id)}
                      disabled={isAnswerCorrect}
                      className={`w-full p-4 rounded-2xl border text-left flex items-center justify-between gap-3.5 transition-all duration-200 cursor-pointer text-sm sm:text-base ${cardStyle}`}
                    >
                      <div className="flex items-center gap-3.5 flex-1 min-w-0">
                        <div
                          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 transition-colors ${
                            isAnswerCorrect && isCorrect
                              ? "bg-emerald-500 text-neutral-950 border-emerald-400 font-black"
                              : isWrong
                              ? "bg-rose-500 text-white border-rose-400 font-bold"
                              : isSelected
                              ? "bg-amber-400 text-neutral-950 border-amber-400 font-black"
                              : "border-amber-500/40 text-amber-400 bg-black/40"
                          }`}
                        >
                          {opt.id}
                        </div>
                        <span className="flex-1 font-sans leading-relaxed">{opt.text}</span>
                      </div>

                      {isAnswerCorrect && isCorrect && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      )}
                      {isWrong && (
                        <XCircle className="w-5 h-5 text-rose-400 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Try Again Hint on Wrong Answer */}
              {wrongAnswers.size > 0 && !isAnswerCorrect && (
                <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/50 text-rose-300 text-xs sm:text-sm font-sans font-medium flex items-center gap-2 animate-fade-in">
                  <XCircle size={16} className="text-rose-400 shrink-0" />
                  <span>Incorrect choice. Please review the options and try again!</span>
                </div>
              )}

              {/* Revealed Section on Correct Answer with Slide-Up Animation & Smooth Auto-Scroll */}
              {isAnswerCorrect && (
                <motion.div
                  ref={bottomSectionRef}
                  initial={{ opacity: 0, y: 40 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, ease: "easeOut" }}
                  className="space-y-4 pt-3"
                >
                  {/* Exegetical Explanation Panel - Scripture reference ONLY appears in title */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-[#091533] border border-amber-500/50 text-slate-200 space-y-2">
                    <div className="flex items-center gap-2 text-amber-400 font-bold font-sans text-xs uppercase tracking-wider">
                      <Sparkles size={14} />
                      <span>SDA Exegetical Understanding ({currentQuestion.scriptureRef})</span>
                    </div>
                    <p className="font-sans text-sm sm:text-base leading-relaxed text-slate-200">
                      {cleanExplanation}
                    </p>
                  </div>

                  {/* Timestamp placed between the SDA Exegetical Understanding explanation and Continue to Next Video button */}
                  <div className="text-center text-xs sm:text-sm font-sans text-slate-400 font-medium py-1">
                    Timestamp: <span className="text-amber-300 font-bold">{currentQuestion.timestampLabel}</span>
                  </div>

                  {/* Continue to Next Video Button */}
                  <button
                    type="button"
                    onClick={handleContinueVideo}
                    className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#F3C562] via-[#E8B244] to-[#D59828] hover:from-[#FAD87F] hover:to-[#E8B244] text-neutral-950 font-black text-sm sm:text-base font-sans tracking-wider uppercase transition flex items-center justify-center gap-2 shadow-xl shadow-amber-500/25 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Continue to Next Video</span>
                  </button>
                </motion.div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================= */}
        {/* TOAST NOTIFICATION                                        */}
        {/* ========================================================= */}
        {toastMessage && (
          <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-neutral-950/95 text-white text-xs sm:text-sm font-bold px-5 py-2.5 rounded-2xl shadow-2xl border border-amber-400/50 animate-fade-in flex items-center gap-2.5 backdrop-blur-md">
            <Check size={16} className="text-amber-400 stroke-[2.5]" />
            <span>{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default SabbathVideoPlayerModal;
