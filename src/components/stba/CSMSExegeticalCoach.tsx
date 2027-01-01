import React, { useState, useEffect, useRef } from "react";
import {
  Check,
  CheckCircle2,
  Lock,
  Unlock,
  Sparkles,
  BookOpen,
  Compass,
  Download,
  BookmarkCheck,
  Volume2,
  VolumeX,
  Mic,
  Send,
  Feather,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GraduationCap,
  ArrowRight,
  Lightbulb,
  PenLine
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiFetch, safeParseResponseJson } from "../../lib/apiFetch";
import { saveResponseAsNewNote } from "../../data/notebookData";
import { recordCsmsCoachProgress } from "../../lib/journeyProgress";
import { playGeminiSpeech, stopActiveGeminiSpeech } from "../../utils/geminiSpeechPlayer";
import { ScriptureLinkedText } from "./ScriptureLinkedText";
import {
  TIER_META,
  loadCsmsCoachProfile,
  loadCsmsPassageProgress,
  saveCsmsPassageProgress,
  getCsmsStepCurriculum,
  validateStepReflection,
  computeLocalStepAssessment,
  applyStepEvaluationToProfile,
  type CsmsCoachProfile,
  type CsmsPassageProgressState,
  type CsmsStepSubmission,
  type CsmsEvaluationAssessment
} from "../../lib/csmsCoachEngine";
import type { ToolProps } from "./RightPaneTools";

interface StepDraft {
  observation: string;
  keyTerm: string;
  keyTermDefinition: string;
}

export const CSMSExegeticalCoach: React.FC<ToolProps> = ({
  report,
  activeVerseIndex,
  activeStepIndex,
  setActiveStepIndex,
  chatInputs,
  setChatInputs,
  stepChats,
  handleSendChat,
  theme,
  onNavigateTab,
  onReferenceChange,
  userProfile,
  chatLoading
}) => {
  const { isBottomBarVisible } = useApp();
  const userKey = userProfile?.email || "guest";
  const passageRef = report?.reference || "default";

  // Persistent cross-session comprehension & proficiency tier profile
  const [coachProfile, setCoachProfile] = useState<CsmsCoachProfile>(() =>
    loadCsmsCoachProfile(userKey)
  );
  const [showProfilePanel, setShowProfilePanel] = useState(false);

  // Per-passage gated unlocking & saved reflections
  const [passageProgress, setPassageProgress] = useState<CsmsPassageProgressState>(() =>
    loadCsmsPassageProgress(userKey, passageRef)
  );

  // Local reflection form drafts per step (0..6)
  const [drafts, setDrafts] = useState<Record<number, StepDraft>>({});
  const [editingStepIdx, setEditingStepIdx] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string>("");
  const [submittingStepIdx, setSubmittingStepIdx] = useState<number | null>(null);
  const [tierUpgradeToast, setTierUpgradeToast] = useState<string>("");
  const [copiedToast, setCopiedToast] = useState<string>("");
  const [lockedStepNotice, setLockedStepNotice] = useState<string>("");

  // Toggle states for primer & unlocked scholar reference per step
  const [primerExpandedByStep, setPrimerExpandedByStep] = useState<Record<number, boolean>>({});
  const [scholarRefOpenByStep, setScholarRefOpenByStep] = useState<Record<number, boolean>>({});

  // Audio playback & voice dictation states
  const [isSpeechActive, setIsSpeechActive] = useState(false);
  const [currentlySpeakingChatIdx, setCurrentlySpeakingChatIdx] = useState<number | null>(null);
  const [listeningTarget, setListeningTarget] = useState<{
    stepIdx: number;
    field: "observation" | "definition" | "chat";
  } | null>(null);
  const [transcribingTarget, setTranscribingTarget] = useState<{
    stepIdx: number;
    field: "observation" | "definition" | "chat";
  } | null>(null);
  const exegesisRecRef = useRef<any>(null);
  const dictationSessionRef = useRef<{
    active: boolean;
    stepIdx: number;
    field: "observation" | "definition" | "chat";
    committedText: string;
    latestCycleFinal: string;
    latestCycleInterim: string;
    gotWebSpeechResult: boolean;
    webSpeechDisabled: boolean;
    webSpeechErrorCount: number;
    restartTimer: ReturnType<typeof setTimeout> | null;
    segmentTimer: ReturnType<typeof setInterval> | null;
    mediaRecorder: MediaRecorder | null;
    mediaStream: MediaStream | null;
    audioChunks: Blob[];
    mimeType: string;
    transcribeQueue: Promise<void>;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Sync profile when user switches
  useEffect(() => {
    setCoachProfile(loadCsmsCoachProfile(userKey));
  }, [userKey]);

  // Reload per-passage progress & initialize suggested key terms when passage/report changes
  useEffect(() => {
    const loaded = loadCsmsPassageProgress(userKey, passageRef);
    setPassageProgress(loaded);
    setValidationError("");
    setEditingStepIdx(null);
    setScholarRefOpenByStep({});

    // Ensure activeStepIndex never lands on a locked step when switching to a new passage
    if (activeStepIndex > loaded.unlockedUpToStep) {
      setActiveStepIndex(loaded.unlockedUpToStep);
    }

    // Seed drafts from saved submissions or default suggested key terms
    const nextDrafts: Record<number, StepDraft> = {};
    for (let i = 0; i < 7; i++) {
      const savedSub = loaded.submissions[i];
      const curr = getCsmsStepCurriculum(i, coachProfile.proficiencyTier, report);
      nextDrafts[i] = {
        observation: savedSub?.observation || "",
        keyTerm: savedSub?.keyTerm || curr.suggestedKeyTerm,
        keyTermDefinition: savedSub?.keyTermDefinition || ""
      };
    }
    setDrafts(nextDrafts);
  }, [userKey, passageRef, report]);

  // Stop speech cleanly on unmount
  useEffect(() => {
    return () => {
      stopActiveGeminiSpeech();
      if (exegesisRecRef.current) {
        try { exegesisRecRef.current.abort(); } catch {}
      }
    };
  }, []);

  // Horizontal smooth scroll between the 7 steps
  const scrollToStepIndex = (index: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const targetScrollLeft = index * container.clientWidth;
    const start = container.scrollLeft;
    const change = targetScrollLeft - start;
    if (change === 0) return;
    const startTime = performance.now();
    const duration = 450;

    const easeInOutQuad = (t: number, b: number, c: number, d: number) => {
      t /= d / 2;
      if (t < 1) return (c / 2) * t * t + b;
      t--;
      return (-c / 2) * (t * (t - 2) - 1) + b;
    };

    const animate = (currentTime: number) => {
      const timeElapsed = currentTime - startTime;
      container.scrollLeft = easeInOutQuad(timeElapsed, start, change, duration);
      if (timeElapsed < duration) {
        requestAnimationFrame(animate);
      } else {
        container.scrollLeft = targetScrollLeft;
      }
    };
    requestAnimationFrame(animate);
  };

  useEffect(() => {
    scrollToStepIndex(activeStepIndex);
  }, [activeStepIndex]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const handleResize = () => {
      container.scrollLeft = activeStepIndex * container.clientWidth;
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [activeStepIndex]);

  const completedStepIndices = Object.keys(passageProgress.submissions).map(Number);
  const completedCount = completedStepIndices.length;
  const completionPct = Math.round((completedCount / 7) * 100);
  const tierMeta = TIER_META[coachProfile.proficiencyTier];

  const isStepUnlocked = (idx: number) =>
    idx === 0 || idx <= passageProgress.unlockedUpToStep || Boolean(passageProgress.submissions[idx]);

  const isPrimerOpenForStep = (idx: number) => {
    if (typeof primerExpandedByStep[idx] === "boolean") {
      return primerExpandedByStep[idx];
    }
    // Auto-expand primers for Foundation & Apprentice; auto-collapse for Independent Exegete
    return coachProfile.proficiencyTier !== "independent";
  };

  const speak = (text: string, chatIdx?: number) => {
    if (isSpeechActive && currentlySpeakingChatIdx === (chatIdx ?? null)) {
      stopActiveGeminiSpeech();
      setIsSpeechActive(false);
      setCurrentlySpeakingChatIdx(null);
      return;
    }

    stopActiveGeminiSpeech();
    const parsedText = text
      .replace(/\*\*|###|##|\*/g, "")
      .replace(/[\[\]]/g, "")
      .trim();
    if (!parsedText) return;

    setIsSpeechActive(true);
    setCurrentlySpeakingChatIdx(chatIdx !== undefined ? chatIdx : null);

    playGeminiSpeech(parsedText, {
      voice: "Andrew",
      verbatimReadAloud: true,
      strictMicrosoftNatural: true,
      rate: 1.0,
      onStart: () => {
        setIsSpeechActive(true);
        setCurrentlySpeakingChatIdx(chatIdx !== undefined ? chatIdx : null);
      },
      onEnd: () => {
        setIsSpeechActive(false);
        setCurrentlySpeakingChatIdx(null);
      },
      onError: () => {
        setIsSpeechActive(false);
        setCurrentlySpeakingChatIdx(null);
        setCopiedToast("Microsoft Natural Voice Andrew is temporarily unreachable. Please retry.");
        setTimeout(() => setCopiedToast(""), 3500);
      }
    });
  };

  const applyDictationText = (
    stepIdx: number,
    field: "observation" | "definition" | "chat",
    fullText: string
  ) => {
    if (field === "observation") {
      setDrafts((prev) => ({
        ...prev,
        [stepIdx]: {
          ...(prev[stepIdx] || { observation: "", keyTerm: "", keyTermDefinition: "" }),
          observation: fullText
        }
      }));
    } else if (field === "definition") {
      setDrafts((prev) => ({
        ...prev,
        [stepIdx]: {
          ...(prev[stepIdx] || { observation: "", keyTerm: "", keyTermDefinition: "" }),
          keyTermDefinition: fullText
        }
      }));
    } else {
      setChatInputs((prev) => {
        const copy = [...prev];
        copy[stepIdx] = fullText;
        return copy;
      });
    }
  };

  const transcribeRecordedBlob = async (
    blob: Blob,
    mimeType: string,
    stepIdx: number,
    field: "observation" | "definition" | "chat",
    sessionRefObj?: {
      committedText: string;
      gotWebSpeechResult: boolean;
    }
  ) => {
    if (!blob || blob.size < 1200) return;
    setTranscribingTarget({ stepIdx, field });
    try {
      const audioBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Failed to read recorded audio."));
        reader.readAsDataURL(blob);
      });

      const cleanMime = (mimeType || blob.type || "audio/webm").split(";")[0].trim() || "audio/webm";
      const response = await apiFetch("/api/recall/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          audioBase64,
          mimeType: cleanMime
        })
      });

      if (response.ok) {
        const data = await safeParseResponseJson<{ transcript?: string }>(response);
        const transcript = (data?.transcript || "").trim();
        if (transcript && !sessionRefObj?.gotWebSpeechResult) {
          if (sessionRefObj) {
            sessionRefObj.committedText = [sessionRefObj.committedText.trim(), transcript]
              .filter(Boolean)
              .join(" ")
              .trim();
            applyDictationText(stepIdx, field, sessionRefObj.committedText);
          } else {
            applyDictationText(stepIdx, field, transcript);
          }
        }
      }
    } catch (err) {
      console.warn("[CSMS Dictation] Server audio transcription fallback failed:", err);
    } finally {
      setTranscribingTarget((curr) =>
        curr && curr.stepIdx === stepIdx && curr.field === field ? null : curr
      );
    }
  };

  const stopDictation = (options?: { skipFallbackTranscription?: boolean }) => {
    const session = dictationSessionRef.current;
    if (session) {
      session.active = false;
      if (session.restartTimer) {
        clearTimeout(session.restartTimer);
        session.restartTimer = null;
      }
      if (session.segmentTimer) {
        clearInterval(session.segmentTimer);
        session.segmentTimer = null;
      }

      // Commit any remaining Web Speech partial text
      const pendingCycleText = (session.latestCycleFinal || session.latestCycleInterim).trim();
      if (pendingCycleText) {
        session.committedText = [session.committedText, pendingCycleText].filter(Boolean).join(" ").trim();
        applyDictationText(session.stepIdx, session.field, session.committedText);
        session.latestCycleFinal = "";
        session.latestCycleInterim = "";
      }

      const recorder = session.mediaRecorder;
      const stream = session.mediaStream;
      const shouldTranscribeFallback =
        !options?.skipFallbackTranscription && !session.gotWebSpeechResult;
      const capturedStepIdx = session.stepIdx;
      const capturedField = session.field;
      const capturedMimeType = session.mimeType;

      session.mediaRecorder = null;
      session.mediaStream = null;
      dictationSessionRef.current = null;

      if (recorder && recorder.state !== "inactive") {
        recorder.onstop = () => {
          if (stream) {
            stream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch {}
            });
          }
          if (shouldTranscribeFallback && session.audioChunks.length > 0) {
            const audioBlob = new Blob(session.audioChunks, {
              type: capturedMimeType || "audio/webm"
            });
            session.audioChunks = [];
            session.transcribeQueue = session.transcribeQueue.then(() =>
              transcribeRecordedBlob(
                audioBlob,
                capturedMimeType || audioBlob.type || "audio/webm",
                capturedStepIdx,
                capturedField,
                session
              )
            );
          }
        };
        try {
          recorder.stop();
        } catch {
          if (stream) {
            stream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch {}
            });
          }
        }
      } else if (stream) {
        stream.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {}
        });
      }
    }

    if (exegesisRecRef.current) {
      const rec = exegesisRecRef.current;
      exegesisRecRef.current = null;
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        try {
          rec.abort();
        } catch {}
      }
    }
    setListeningTarget(null);
  };

  useEffect(() => {
    return () => {
      stopDictation({ skipFallbackTranscription: true });
    };
  }, []);

  const handleToggleDictation = async (stepIdx: number, field: "observation" | "definition" | "chat") => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const hasMediaRecorder =
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";

    if (!SpeechRecognition && !hasMediaRecorder) {
      setCopiedToast("Voice dictation is not supported in this browser.");
      setTimeout(() => setCopiedToast(""), 3500);
      return;
    }

    // Toggle off if already dictating into this field
    if (
      dictationSessionRef.current?.active &&
      dictationSessionRef.current.stepIdx === stepIdx &&
      dictationSessionRef.current.field === field
    ) {
      stopDictation();
      return;
    }

    // Stop any previous dictation session or active Elder Stephen narration so the mic only captures the user
    stopDictation({ skipFallbackTranscription: true });
    stopActiveGeminiSpeech();
    setIsSpeechActive(false);
    setCurrentlySpeakingChatIdx(null);

    const existingText =
      field === "observation"
        ? (drafts[stepIdx]?.observation || "").trim()
        : field === "definition"
          ? (drafts[stepIdx]?.keyTermDefinition || "").trim()
          : (chatInputs[stepIdx] || "").trim();

    const session = {
      active: true,
      stepIdx,
      field,
      committedText: existingText,
      latestCycleFinal: "",
      latestCycleInterim: "",
      gotWebSpeechResult: false,
      webSpeechDisabled: !SpeechRecognition,
      webSpeechErrorCount: 0,
      restartTimer: null as ReturnType<typeof setTimeout> | null,
      segmentTimer: null as ReturnType<typeof setInterval> | null,
      mediaRecorder: null as MediaRecorder | null,
      mediaStream: null as MediaStream | null,
      audioChunks: [] as Blob[],
      mimeType: "audio/webm",
      transcribeQueue: Promise.resolve()
    };
    dictationSessionRef.current = session;
    setListeningTarget({ stepIdx, field });

    const startRecognitionCycle = () => {
      if (
        !dictationSessionRef.current ||
        dictationSessionRef.current !== session ||
        !session.active ||
        session.webSpeechDisabled ||
        !SpeechRecognition
      ) {
        return;
      }

      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.lang = "en-US";
      exegesisRecRef.current = rec;
      session.latestCycleFinal = "";
      session.latestCycleInterim = "";

      rec.onresult = (event: any) => {
        if (dictationSessionRef.current !== session || !session.active) return;

        let cycleFinal = "";
        let cycleInterim = "";

        for (let i = 0; i < event.results.length; ++i) {
          const piece = (event.results[i]?.[0]?.transcript || "").trim();
          if (!piece) continue;
          if (event.results[i].isFinal) {
            cycleFinal = cycleFinal ? `${cycleFinal} ${piece}` : piece;
          } else {
            cycleInterim = cycleInterim ? `${cycleInterim} ${piece}` : piece;
          }
        }

        session.latestCycleFinal = cycleFinal;
        session.latestCycleInterim = cycleInterim;

        if (cycleFinal || cycleInterim) {
          session.gotWebSpeechResult = true;
          session.webSpeechErrorCount = 0;
          const combined = [session.committedText, cycleFinal, cycleInterim]
            .filter(Boolean)
            .join(" ")
            .trim();
          applyDictationText(stepIdx, field, combined);
        }
      };

      rec.onerror = (event: any) => {
        if (dictationSessionRef.current !== session || !session.active) return;
        const errCode = event?.error || "";

        if (errCode === "not-allowed" || errCode === "service-not-allowed") {
          if (session.mediaRecorder || hasMediaRecorder) {
            session.webSpeechDisabled = true;
          } else {
            stopDictation({ skipFallbackTranscription: true });
            setCopiedToast("Microphone access was blocked. Please allow mic permission to dictate.");
            setTimeout(() => setCopiedToast(""), 4000);
          }
          return;
        }

        if (errCode === "network" || errCode === "audio-capture") {
          session.webSpeechErrorCount += 1;
          if ((session.mediaRecorder || hasMediaRecorder) && session.webSpeechErrorCount >= 1) {
            session.webSpeechDisabled = true;
          }
        }
      };

      rec.onend = () => {
        if (dictationSessionRef.current !== session || !session.active) {
          return;
        }

        // Flush this cycle's text into committedText so pauses never lose or overwrite previous sentences
        const cycleText = (session.latestCycleFinal || session.latestCycleInterim).trim();
        if (cycleText) {
          session.committedText = [session.committedText, cycleText].filter(Boolean).join(" ").trim();
          applyDictationText(stepIdx, field, session.committedText);
          session.latestCycleFinal = "";
          session.latestCycleInterim = "";
        }

        if (session.webSpeechDisabled) {
          return;
        }

        if (session.restartTimer) {
          clearTimeout(session.restartTimer);
        }
        session.restartTimer = setTimeout(() => {
          session.restartTimer = null;
          if (
            dictationSessionRef.current === session &&
            session.active &&
            !session.webSpeechDisabled
          ) {
            startRecognitionCycle();
          }
        }, 180);
      };

      try {
        rec.start();
      } catch {
        if (session.mediaRecorder || hasMediaRecorder) {
          session.webSpeechDisabled = true;
        } else {
          stopDictation({ skipFallbackTranscription: true });
        }
      }
    };

    // Start Web Speech synchronously within click gesture for instant live streaming
    if (!session.webSpeechDisabled && SpeechRecognition) {
      startRecognitionCycle();
    }

    // Start real microphone MediaRecorder in parallel so audio is ALWAYS captured cleanly across pauses,
    // even when browser Web Speech API is blocked/offline or returns no events.
    if (hasMediaRecorder) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (dictationSessionRef.current !== session || !session.active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const preferredMime =
          MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
            ? "audio/webm;codecs=opus"
            : MediaRecorder.isTypeSupported("audio/webm")
              ? "audio/webm"
              : MediaRecorder.isTypeSupported("audio/mp4")
                ? "audio/mp4"
                : "";

        session.mediaStream = stream;
        session.mimeType = preferredMime || "audio/webm";

        const startRecorderSegment = () => {
          if (dictationSessionRef.current !== session || !session.active || !session.mediaStream) {
            return;
          }
          const segmentChunks: Blob[] = [];
          const recorder = preferredMime
            ? new MediaRecorder(session.mediaStream, { mimeType: preferredMime })
            : new MediaRecorder(session.mediaStream);

          session.mediaRecorder = recorder;
          session.audioChunks = segmentChunks;
          session.mimeType = preferredMime || recorder.mimeType || "audio/webm";

          recorder.ondataavailable = (ev: BlobEvent) => {
            if (ev.data && ev.data.size > 0) {
              segmentChunks.push(ev.data);
            }
          };

          recorder.start(400);
        };

        startRecorderSegment();

        // Stream live text into the textarea every 3.5s while the user is speaking whenever Web Speech API
        // isn't producing live results, so words appear continuously in real time without waiting for Stop.
        session.segmentTimer = setInterval(() => {
          if (dictationSessionRef.current !== session || !session.active) {
            return;
          }
          if (session.gotWebSpeechResult) {
            return;
          }
          const currentRec = session.mediaRecorder;
          if (!currentRec || currentRec.state !== "recording") {
            return;
          }
          const chunksToFlush = session.audioChunks;
          const mimeToFlush = session.mimeType;

          currentRec.onstop = () => {
            if (chunksToFlush.length > 0 && !session.gotWebSpeechResult) {
              const segmentBlob = new Blob(chunksToFlush, {
                type: mimeToFlush || "audio/webm"
              });
              session.transcribeQueue = session.transcribeQueue.then(() =>
                transcribeRecordedBlob(
                  segmentBlob,
                  mimeToFlush || segmentBlob.type || "audio/webm",
                  stepIdx,
                  field,
                  session
                )
              );
            }
            if (dictationSessionRef.current === session && session.active) {
              startRecorderSegment();
            }
          };

          try {
            currentRec.stop();
          } catch {}
        }, 3500);
      } catch (micErr) {
        if (session.webSpeechDisabled || !SpeechRecognition) {
          stopDictation({ skipFallbackTranscription: true });
          setCopiedToast("Microphone permission is required for dictation.");
          setTimeout(() => setCopiedToast(""), 4000);
          return;
        }
        console.warn("[CSMS Dictation] MediaRecorder unavailable, continuing with Web Speech API:", micErr);
      }
    }
  };

  const handleSelectStepPill = (idx: number) => {
    if (!isStepUnlocked(idx)) {
      setLockedStepNotice(
        `Step ${idx + 1} is locked. Submit your observation and key-term definition in Step ${passageProgress.unlockedUpToStep + 1} to unlock it.`
      );
      setTimeout(() => setLockedStepNotice(""), 3500);
      return;
    }
    setValidationError("");
    setLockedStepNotice("");
    setActiveStepIndex(idx);
  };

  const handleSubmitStepReflection = async (stepIdx: number) => {
    if (!report || submittingStepIdx !== null) return;
    stopDictation();
    const curriculum = getCsmsStepCurriculum(stepIdx, coachProfile.proficiencyTier, report);
    const currentDraft = drafts[stepIdx] || {
      observation: "",
      keyTerm: curriculum.suggestedKeyTerm,
      keyTermDefinition: ""
    };

    const validation = validateStepReflection(
      currentDraft.observation,
      currentDraft.keyTerm,
      currentDraft.keyTermDefinition
    );
    if (!validation.valid) {
      setValidationError(validation.error || "Please complete both your observation and key-term definition.");
      return;
    }

    setValidationError("");
    setSubmittingStepIdx(stepIdx);

    const formattedUserSubmission = `**Step ${curriculum.stepNum} Structured Reflection (${curriculum.title})**\n- **My Textual Observation:** ${currentDraft.observation.trim()}\n- **Key Term (${currentDraft.keyTerm.trim()}):** ${currentDraft.keyTermDefinition.trim()}`;

    try {
      const result = await handleSendChat({
        stepIndex: stepIdx,
        stepName: curriculum.title,
        customMessage: formattedUserSubmission,
        reflectionSubmission: {
          observation: currentDraft.observation.trim(),
          keyTerm: currentDraft.keyTerm.trim(),
          keyTermDefinition: currentDraft.keyTermDefinition.trim(),
          isInitialStepEvaluation: !passageProgress.submissions[stepIdx]
        },
        coachProfile
      });

      const resultAssessment =
        result && typeof result === "object" && "assessment" in result ? result.assessment : undefined;

      const assessment: CsmsEvaluationAssessment =
        resultAssessment ||
        computeLocalStepAssessment(
          stepIdx,
          currentDraft.observation,
          currentDraft.keyTerm,
          currentDraft.keyTermDefinition
        );

      const shouldUnlock = assessment.unlocked !== false;

      if (shouldUnlock) {
        const submissionRecord: CsmsStepSubmission = {
          observation: currentDraft.observation.trim(),
          keyTerm: currentDraft.keyTerm.trim(),
          keyTermDefinition: currentDraft.keyTermDefinition.trim(),
          score: assessment.comprehensionScore,
          strengths: assessment.strengths,
          growthFocus: assessment.growthFocus,
          unlockedAt: new Date().toISOString()
        };

        const nextSubmissions = {
          ...passageProgress.submissions,
          [stepIdx]: submissionRecord
        };
        const nextUnlocked = Math.max(passageProgress.unlockedUpToStep, Math.min(6, stepIdx + 1));
        const nextPassageState: CsmsPassageProgressState = {
          reference: passageRef,
          unlockedUpToStep: nextUnlocked,
          submissions: nextSubmissions,
          updatedAt: new Date().toISOString()
        };

        setPassageProgress(nextPassageState);
        saveCsmsPassageProgress(userKey, passageRef, nextPassageState);
        setEditingStepIdx(null);

        const allSevenDone = Object.keys(nextSubmissions).length >= 7;
        const prevTier = coachProfile.proficiencyTier;
        const updatedProfile = applyStepEvaluationToProfile(
          userKey,
          passageRef,
          stepIdx,
          submissionRecord,
          assessment,
          allSevenDone
        );
        setCoachProfile(updatedProfile);
        recordCsmsCoachProgress({
          reference: passageRef,
          completedStepCount: Object.keys(nextSubmissions).length
        });

        if (updatedProfile.proficiencyTier !== prevTier) {
          setTierUpgradeToast(
            `Proficiency Tier Advanced → ${TIER_META[updatedProfile.proficiencyTier].label}! Prompts will now adapt to deeper analytical rigor.`
          );
          setTimeout(() => setTierUpgradeToast(""), 6000);
        }
      }
    } finally {
      setSubmittingStepIdx(null);
    }
  };

  const handleSaveExegesisSessionAsNotebookFile = (options?: { download?: boolean }) => {
    if (!report) {
      setCopiedToast("No exegesis study loaded to save yet.");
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
    const formattedTime = sessionDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const studyTitle = `CSMS Exegetical Study: ${report.reference || "Scripture"}`;

    const stepsContent = Array.from({ length: 7 }, (_, sIdx) => {
      const curr = getCsmsStepCurriculum(sIdx, coachProfile.proficiencyTier, report);
      const sub = passageProgress.submissions[sIdx];
      const chats = stepChats[sIdx] || [];
      const submissionBlock = sub
        ? `- **User Observation:** ${sub.observation}\n- **Key Term (${sub.keyTerm}):** ${sub.keyTermDefinition}\n- **Comprehension Score:** ${sub.score}%`
        : "*Step not yet completed.*";
      const dialogueText =
        chats.length > 0
          ? chats
              .map((c) => {
                const speaker = c.sender === "user" ? "Disciple / Student" : "Elder Stephen (Exegetical Coach)";
                return `**${speaker}:**\n${c.text.trim()}`;
              })
              .join("\n\n")
          : "*No coaching dialogue recorded for this step.*";

      return `### Step ${curr.stepNum}: ${curr.title} (${curr.methodologyBadge})
**Principle:** ${curr.principleName}
${submissionBlock}

#### Coaching Dialogue:
${dialogueText}`;
    }).join("\n\n---\n\n");

    const fullStudyFileContent = `# ${studyTitle}

**Scripture Passage:** ${report.reference || "Passage"}  
**Date Recorded:** ${formattedDate} at ${formattedTime}  
**Coach Proficiency Tier:** ${tierMeta.label} (${coachProfile.comprehensionScore}% Rolling Mastery)  
**Passage Completion:** ${completedCount} of 7 steps mastered (${completionPct}%)  

---

## 📖 Scripture Text Context
> "${report.text || report.reference || ""}"

---

## 🏛️ Cognitive Scripture Mastery System (CSMS) Progressive Exegesis
${stepsContent}

---
*Captured and exported from the Cognitive Scripture Mastery System (CSMS) • Study To Be Approved*
`;

    const newNote = saveResponseAsNewNote({
      title: studyTitle,
      content: fullStudyFileContent,
      summary: `CSMS Exegetical Coach session on ${report.reference || "Scripture"} (${completedCount}/7 steps • ${tierMeta.label}).`,
      category: "theology",
      scriptureTags: [report.reference || "Scripture", "CSMS Exegesis", tierMeta.label]
    });

    try {
      const existing = localStorage.getItem("stba_user_notebook_notes");
      const notesList = existing ? JSON.parse(existing) : [];
      notesList.unshift({
        id: newNote.id,
        title: studyTitle,
        content: fullStudyFileContent,
        category: "theology",
        tags: [report.reference || "Scripture", "CSMS Exegesis", tierMeta.label],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        scripture_reference: report.reference
      });
      localStorage.setItem("stba_user_notebook_notes", JSON.stringify(notesList));
    } catch {}

    setCopiedToast("Saved CSMS coaching session to your Notebook! ✓");
    setTimeout(() => setCopiedToast(""), 4500);

    if (options?.download) {
      try {
        const sanitizedName = studyTitle.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
        const filename = `${sanitizedName}_${Date.now()}.md`;
        const blob = new Blob([fullStudyFileContent], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch (err) {
        console.warn("Failed to download CSMS study file:", err);
      }
    }
  };

  const joinTextList = (val: unknown, sep = " • "): string => {
    if (Array.isArray(val)) return val.map((item) => String(item ?? "")).filter(Boolean).join(sep);
    if (typeof val === "string") return val;
    return "";
  };

  const renderScholarReferenceContent = (idx: number) => {
    if (!report) return null;
    const textColor = theme === "dark" ? "text-gray-100" : "text-gray-900";
    switch (idx) {
      case 0:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Introduction:</strong>{" "}
              <ScriptureLinkedText text={String(report.introduction || "")} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Literal Summary:</strong>{" "}
              <ScriptureLinkedText text={report.step1?.summary || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 1:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Genre:</strong> {report.step2?.genre} Genre
            </p>
            {Array.isArray(report.step2?.observations) && report.step2.observations.length > 0 && (
              <div className="space-y-1.5">
                <strong className="font-semibold block">Key Observations:</strong>
                <ul className="list-disc pl-5 space-y-1">
                  {report.step2.observations.map((o: any, oIdx: number) => (
                    <li key={oIdx} className="text-[18px] leading-relaxed">
                      <ScriptureLinkedText text={String(o)} onNavigateRef={onReferenceChange} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {Array.isArray(report.step2?.connectors) && report.step2.connectors.length > 0 && (
              <p>
                <strong className="font-semibold">Semantic Connectors:</strong>{" "}
                <ScriptureLinkedText text={report.step2.connectors.join(", ")} onNavigateRef={onReferenceChange} />
              </p>
            )}
            <p>
              <strong className="font-semibold">Analytical Commentary:</strong>{" "}
              <ScriptureLinkedText text={report.step2?.commentary || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 2:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Authorial Intent:</strong>{" "}
              <ScriptureLinkedText text={report.step3?.author_intent || ""} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Historical Setting:</strong>{" "}
              <ScriptureLinkedText text={report.step3?.historical_setting || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 3:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Enduring Principle:</strong>{" "}
              <ScriptureLinkedText text={report.step4?.timeless_principle || ""} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Theological Definitions:</strong>{" "}
              <ScriptureLinkedText text={report.step4?.theological_truths || ""} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Prophetic &amp; Sanctuary Core:</strong>{" "}
              <ScriptureLinkedText text={report.step4?.amazing_facts || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 4:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Sins to Avoid:</strong>{" "}
              <ScriptureLinkedText text={joinTextList(report.step5?.sins_to_avoid)} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Promises to Claim:</strong>{" "}
              <ScriptureLinkedText text={joinTextList(report.step5?.promises_to_claim)} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Commands to Obey:</strong>{" "}
              <ScriptureLinkedText text={joinTextList(report.step5?.commands_to_obey)} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 5:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Great Controversy Perspective:</strong>{" "}
              <ScriptureLinkedText text={report.step6?.great_controversy_angle || ""} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Vindication of God's Character:</strong>{" "}
              <ScriptureLinkedText text={report.step6?.vindication_themes || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      case 6:
        return (
          <div className={`space-y-3 text-[18px] leading-relaxed ${textColor}`}>
            <p>
              <strong className="font-semibold">Devotional Takeaway:</strong>{" "}
              <ScriptureLinkedText text={report.step7?.devotional_takeaway || ""} onNavigateRef={onReferenceChange} />
            </p>
            <p>
              <strong className="font-semibold">Surrender Prayer:</strong>{" "}
              <ScriptureLinkedText text={report.step7?.prayer_prompt || ""} onNavigateRef={onReferenceChange} />
            </p>
          </div>
        );
      default:
        return null;
    }
  };

  const tierPillClasses =
    coachProfile.proficiencyTier === "independent"
      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
      : coachProfile.proficiencyTier === "developing"
        ? "bg-sky-500/15 text-sky-400 border-sky-500/40"
        : "bg-amber-500/15 text-amber-400 border-amber-500/40";

  return (
    <div className="flex flex-col h-full overflow-hidden font-sans">
      {/* Top Gated 7-Step Timeline & Adaptive Proficiency Header */}
      <div
        className={`border-b shrink-0 select-none ${
          theme === "dark" ? "bg-[#141A23] border-[#2C3545]" : "bg-[#FAF7F0] border-stone-200"
        }`}
      >
        <div className="p-2.5 sm:p-3 flex items-center justify-between gap-2 overflow-x-auto scrollbar-none">
          {/* Gated 7-Step Progression Nodes */}
          <div className="flex items-center gap-1.5 shrink-0">
            {Array.from({ length: 7 }, (_, idx) => {
              const curr = getCsmsStepCurriculum(idx, coachProfile.proficiencyTier, report);
              const isActive = activeStepIndex === idx;
              const isCompleted = Boolean(passageProgress.submissions[idx]);
              const unlocked = isStepUnlocked(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectStepPill(idx)}
                  className={`flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-full text-xs font-mono font-bold transition-all duration-150 relative ${
                    isActive
                      ? "bg-[#C9973A] text-white border border-[#C9973A] shadow-sm cursor-pointer"
                      : isCompleted
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/50 hover:bg-emerald-500/30 cursor-pointer"
                        : unlocked
                          ? theme === "dark"
                            ? "bg-[#252E3B] text-amber-200 border border-[#C9973A]/60 hover:bg-[#2F3B4D] cursor-pointer"
                            : "bg-amber-50 text-amber-900 border border-[#C9973A]/60 hover:bg-amber-100 cursor-pointer"
                          : theme === "dark"
                            ? "bg-[#1B222D] text-gray-500 border border-[#2A3342] opacity-65 cursor-not-allowed"
                            : "bg-gray-100 text-gray-400 border border-gray-200 opacity-75 cursor-not-allowed"
                  }`}
                  title={
                    unlocked
                      ? `Step ${curr.stepNum}: ${curr.title}`
                      : `Locked — Complete Step ${passageProgress.unlockedUpToStep + 1} to unlock Step ${curr.stepNum}`
                  }
                >
                  {isCompleted && !isActive ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : !unlocked ? (
                    <Lock className="w-3 h-3" />
                  ) : (
                    curr.stepNum
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleSaveExegesisSessionAsNotebookFile()}
              disabled={!report}
              className={`min-h-[34px] px-2.5 py-1 text-[11px] font-mono rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-40 ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#2C3545] text-amber-400 hover:bg-[#252E3C]"
                  : "bg-white border-stone-300 text-stone-700 hover:bg-amber-50"
              }`}
              title="Save your CSMS Exegetical Coach session to your Notebook"
            >
              <BookmarkCheck className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-semibold hidden sm:inline">Save Session</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveExegesisSessionAsNotebookFile({ download: true })}
              disabled={!report}
              className={`min-h-[34px] px-2 py-1 text-[11px] font-mono rounded-lg border transition-all cursor-pointer flex items-center gap-1 disabled:opacity-40 ${
                theme === "dark"
                  ? "bg-[#1E2530] border-[#2C3545] text-stone-300 hover:text-amber-400"
                  : "bg-white border-stone-300 text-stone-700 hover:text-amber-700"
              }`}
              title="Download session as Markdown (.md)"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">.md</span>
            </button>
          </div>
        </div>

        {/* Adaptive Coach Tier & Cross-Session Mastery Bar */}
        <div
          className={`px-3.5 py-2 border-t flex flex-col gap-1.5 ${
            theme === "dark" ? "bg-[#101620] border-[#252F3F]" : "bg-[#F5EFE2]/70 border-stone-200/80"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
            <button
              type="button"
              onClick={() => setShowProfilePanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-bold tracking-wide cursor-pointer transition-colors ${tierPillClasses}`}
              title="Inspect cross-session comprehension & skill profile"
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span>{tierMeta.shortLabel}</span>
              <span className="opacity-70">• {coachProfile.comprehensionScore}%</span>
              {showProfilePanel ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>

            <span className={theme === "dark" ? "text-stone-300" : "text-stone-700"}>
              Step {activeStepIndex + 1}/7 •{" "}
              <span className="text-[#C9973A] font-bold">{completedCount}/7 Unlocked &amp; Mastered</span>
            </span>
          </div>

          <div className={`w-full h-1.5 rounded-full overflow-hidden ${theme === "dark" ? "bg-stone-800" : "bg-stone-200"}`}>
            <div
              className="bg-gradient-to-r from-[#B2822B] via-[#C9973A] to-[#F1D37A] h-full rounded-full transition-all duration-500"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          {/* Expandable Cross-Session Comprehension & Skill Profile */}
          {showProfilePanel && (
            <div
              className={`mt-1.5 p-3 rounded-xl border text-sm space-y-2.5 ${
                theme === "dark" ? "bg-[#171F2C] border-[#2D394C] text-gray-200" : "bg-white border-stone-200 text-stone-800"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-serif font-bold text-sm text-[#C9973A]">
                    {tierMeta.label} — Cross-Session Coach Profile
                  </div>
                  <p className="text-sm opacity-85 mt-0.5 leading-relaxed">{tierMeta.description}</p>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#C9973A]/15 text-[#C9973A] shrink-0">
                  {coachProfile.totalEvaluatedSteps} steps • {coachProfile.completedPassages.length} passages
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { label: "Historical-Grammatical", val: coachProfile.skillScores.historicalGrammatical },
                  { label: "SDA Historicism", val: coachProfile.skillScores.sdaHistoricism },
                  { label: "Lexical Precision", val: coachProfile.skillScores.lexicalPrecision },
                  { label: "Typological Synthesis", val: coachProfile.skillScores.typologicalSynthesis },
                  { label: "Practical Application", val: coachProfile.skillScores.practicalApplication }
                ].map((skill) => (
                  <div key={skill.label} className="space-y-0.5">
                    <div className="flex justify-between text-[10px] font-mono">
                      <span>{skill.label}</span>
                      <span className="text-[#C9973A] font-bold">{skill.val}%</span>
                    </div>
                    <div className={`h-1.5 rounded-full overflow-hidden ${theme === "dark" ? "bg-stone-800" : "bg-stone-200"}`}>
                      <div className="h-full bg-[#C9973A] rounded-full" style={{ width: `${skill.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-current/10 text-[10.5px] opacity-80">
                <span>{tierMeta.nextMilestoneHint}</span>
                <span className="font-mono text-[#C9973A]">
                  {coachProfile.definedTermsBank.length} key terms defined
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inline Notification Banners (Locked Step / Tier Upgrade / Saved Toast) */}
      {(lockedStepNotice || tierUpgradeToast || copiedToast) && (
        <div className="px-4 pt-2 space-y-1.5 shrink-0">
          {lockedStepNotice && (
            <div className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-mono flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>{lockedStepNotice}</span>
            </div>
          )}
          {tierUpgradeToast && (
            <div className="px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>{tierUpgradeToast}</span>
            </div>
          )}
          {copiedToast && (
            <div className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs font-mono flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>{copiedToast}</span>
              </div>
              {onNavigateTab && copiedToast.includes("Notebook") && (
                <button
                  type="button"
                  onClick={() => onNavigateTab("notebook")}
                  className="underline font-bold hover:text-amber-300 ml-2 cursor-pointer"
                >
                  View in Notebook →
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Main 7-Step Horizontal Coach Workspace */}
      <div className="flex-1 relative overflow-hidden bg-transparent">
        <div
          ref={scrollContainerRef}
          className="absolute inset-0 flex overflow-x-hidden scrollbar-none"
          style={{ width: "100%", height: "100%" }}
        >
          {Array.from({ length: 7 }, (_, idx) => {
            const curriculum = getCsmsStepCurriculum(idx, coachProfile.proficiencyTier, report);
            const savedSubmission = passageProgress.submissions[idx];
            const isEditing = editingStepIdx === idx || !savedSubmission;
            const currentDraft = drafts[idx] || {
              observation: "",
              keyTerm: curriculum.suggestedKeyTerm,
              keyTermDefinition: ""
            };
            const currentChats = stepChats[idx] || [];
            const primerOpen = isPrimerOpenForStep(idx);
            const scholarOpen = Boolean(scholarRefOpenByStep[idx]);
            const isEvaluatingThisStep = submittingStepIdx === idx;

            return (
              <div
                key={idx}
                className={`w-full h-full flex-shrink-0 flex flex-col overflow-y-auto p-4 space-y-4 ${
                  isBottomBarVisible ? "pb-20 md:pb-6" : "pb-8"
                }`}
                style={{ width: "100%", height: "100%", WebkitOverflowScrolling: "touch" }}
              >
                {report ? (
                  <div className="space-y-4 text-left select-text">
                    {/* BLOCK A: PROGRESSIVE HERMENEUTICAL PRIMER & WORKED DEMONSTRATION */}
                    <div
                      className={`rounded-xl border overflow-hidden ${
                        theme === "dark"
                          ? "bg-[#18202C] border-[#2C3748]"
                          : "bg-[#FDFBF6] border-[#E4DEC9]"
                      }`}
                    >
                      <div
                        className={`px-4 py-3 flex items-center justify-between gap-2 border-b ${
                          theme === "dark" ? "border-[#2C3748] bg-[#141B25]" : "border-[#E8E2D2] bg-[#F7F2E6]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-[9.5px] font-mono uppercase tracking-wider px-2 py-0.5 rounded border font-bold ${
                                curriculum.hermeneuticalLens === "SDA Historicist"
                                  ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/40"
                                  : "bg-[#C9973A]/15 text-[#C9973A] border-[#C9973A]/40"
                              }`}
                            >
                              {curriculum.methodologyBadge}
                            </span>
                            {savedSubmission && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-400 font-bold">
                                <CheckCircle2 className="w-3 h-3" />
                                Mastered ({savedSubmission.score}%)
                              </span>
                            )}
                          </div>
                          <h4
                            className={`text-sm sm:text-base font-serif font-bold mt-1 ${
                              theme === "dark" ? "text-[#F6E29B]" : "text-stone-900"
                            }`}
                          >
                            STEP {curriculum.stepNum}: {curriculum.title}
                          </h4>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              speak(
                                `Step ${curriculum.stepNum}: ${curriculum.title}. ${curriculum.principleName}. ${curriculum.principleDefinition} ${curriculum.workedDemonstration} ${curriculum.reflectionPrompt}`
                              )
                            }
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isSpeechActive && currentlySpeakingChatIdx === null
                                ? "text-amber-400 bg-amber-500/15"
                                : theme === "dark"
                                  ? "text-[#C9A86A] hover:bg-white/5"
                                  : "text-stone-600 hover:bg-stone-200/70"
                            }`}
                            title="Listen to Hermeneutical Primer & Prompt (Microsoft Andrew)"
                          >
                            {isSpeechActive && currentlySpeakingChatIdx === null ? (
                              <VolumeX className="w-4 h-4 animate-pulse" />
                            ) : (
                              <Volume2 className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setPrimerExpandedByStep((prev) => ({ ...prev, [idx]: !primerOpen }))
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-mono flex items-center gap-1 cursor-pointer transition-colors ${
                              theme === "dark"
                                ? "text-gray-300 hover:bg-white/5 border border-[#2C3748]"
                                : "text-stone-600 hover:bg-stone-200/60 border border-stone-300"
                            }`}
                            title={primerOpen ? "Hide hermeneutical primer" : "Show hermeneutical primer & demonstration"}
                          >
                            <span>{primerOpen ? "Hide Primer" : "Show Primer"}</span>
                            {primerOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>

                      {primerOpen && (
                        <div className="p-4 space-y-3 text-[18px] leading-relaxed">
                          <div
                            className={`p-3 rounded-lg border-l-2 border-[#C9973A] ${
                              theme === "dark" ? "bg-[#121923] text-gray-200" : "bg-white text-stone-800 border border-stone-200/80"
                            }`}
                          >
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#C9973A] font-bold mb-1">
                              Principle Defined: {curriculum.principleName}
                            </div>
                            <p>{curriculum.principleDefinition}</p>
                          </div>

                          <div
                            className={`p-3 rounded-lg border ${
                              theme === "dark"
                                ? "bg-[#101A24] border-emerald-500/25 text-emerald-100/90"
                                : "bg-emerald-50/60 border-emerald-200 text-emerald-950"
                            }`}
                          >
                            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-500 font-bold mb-1 flex items-center gap-1.5">
                              <Sparkles className="w-3 h-3" />
                              <span>Worked Demonstration on {report.reference}</span>
                            </div>
                            <p>{curriculum.workedDemonstration}</p>
                          </div>

                          {coachProfile.proficiencyTier !== "independent" && (
                            <div
                              className={`flex items-start gap-2 text-[11.5px] px-3 py-2 rounded-lg ${
                                theme === "dark"
                                  ? "bg-amber-500/10 text-amber-200/90 border border-amber-500/20"
                                  : "bg-amber-50 text-amber-900 border border-amber-200"
                              }`}
                            >
                              <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                              <span>{curriculum.scaffoldingHint}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* BLOCK B: REQUIRED STRUCTURED REFLECTION & KEY-TERM GATE */}
                    <div
                      className={`p-4 rounded-xl border space-y-3.5 ${
                        savedSubmission && !isEditing
                          ? theme === "dark"
                            ? "bg-[#13221D]/70 border-emerald-500/40"
                            : "bg-emerald-50/50 border-emerald-300"
                          : theme === "dark"
                            ? "bg-[#1B2330] border-[#C9973A]/45"
                            : "bg-white border-[#C9973A]/50 shadow-xs"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          {savedSubmission && !isEditing ? (
                            <Unlock className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <PenLine className="w-4 h-4 text-[#C9973A]" />
                          )}
                          <h5
                            className={`text-xs font-mono uppercase tracking-wider font-bold ${
                              savedSubmission && !isEditing
                                ? "text-emerald-400"
                                : "text-[#C9973A]"
                            }`}
                          >
                            {savedSubmission && !isEditing
                              ? `Step ${curriculum.stepNum} Completed — Next Stage Unlocked`
                              : `Required Active Reflection (${tierMeta.shortLabel})`}
                          </h5>
                        </div>

                        {savedSubmission && !isEditing && (
                          <button
                            type="button"
                            onClick={() => setEditingStepIdx(idx)}
                            className={`text-[11px] font-mono px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                              theme === "dark"
                                ? "border-[#2C3748] text-gray-300 hover:text-amber-300 hover:bg-white/5"
                                : "border-stone-300 text-stone-700 hover:bg-stone-100"
                            }`}
                          >
                            Revise Reflection
                          </button>
                        )}
                      </div>

                      {savedSubmission && !isEditing ? (
                        <div className="space-y-3 text-[18px]">
                          <div
                            className={`p-3 rounded-lg border ${
                              theme === "dark" ? "bg-[#0F1722]/80 border-[#283546] text-gray-200" : "bg-white border-stone-200 text-stone-800"
                            }`}
                          >
                            <div className="text-[10px] font-mono uppercase tracking-wider text-[#C9973A] mb-1">
                              Your Observation
                            </div>
                            <p className="leading-relaxed whitespace-pre-line">{savedSubmission.observation}</p>
                          </div>

                          <div
                            className={`p-3 rounded-lg border ${
                              theme === "dark" ? "bg-[#0F1722]/80 border-[#283546] text-gray-200" : "bg-white border-stone-200 text-stone-800"
                            }`}
                          >
                            <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 mb-1">
                              Your Key Term Definition — {savedSubmission.keyTerm}
                            </div>
                            <p className="leading-relaxed">{savedSubmission.keyTermDefinition}</p>
                          </div>

                          {savedSubmission.growthFocus && (
                            <div
                              className={`text-[11.5px] px-3 py-2 rounded-lg border ${
                                theme === "dark"
                                  ? "bg-sky-500/10 border-sky-500/25 text-sky-200"
                                  : "bg-sky-50 border-sky-200 text-sky-900"
                              }`}
                            >
                              <strong>Coach Growth Focus:</strong> {savedSubmission.growthFocus}
                            </div>
                          )}

                          {idx < 6 && (
                            <div className="pt-1 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setActiveStepIndex(idx + 1)}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C9973A] hover:bg-[#B2822B] text-white font-semibold text-xs transition-colors cursor-pointer shadow-sm"
                              >
                                <span>Proceed to Step {idx + 2}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-3.5">
                          {/* Structured Field 1: Observation / Reflection */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className={`text-sm sm:text-[15px] font-semibold ${theme === "dark" ? "text-gray-100" : "text-stone-900"}`}>
                                1. {curriculum.observationLabel}
                              </label>
                              <button
                                type="button"
                                onClick={() => handleToggleDictation(idx, "observation")}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors ${
                                  listeningTarget?.stepIdx === idx && listeningTarget?.field === "observation"
                                    ? "bg-rose-500/20 border-rose-500 text-rose-400 animate-pulse"
                                    : theme === "dark"
                                      ? "bg-[#141B25] border-[#2C3748] text-gray-300 hover:text-amber-300"
                                      : "bg-stone-100 border-stone-300 text-stone-700 hover:text-amber-700"
                                }`}
                                title="Dictate your observation by voice"
                              >
                                <Mic className="w-3 h-3" />
                                <span>
                                  {transcribingTarget?.stepIdx === idx && transcribingTarget?.field === "observation"
                                    ? "..."
                                    : listeningTarget?.stepIdx === idx && listeningTarget?.field === "observation"
                                      ? "Stop"
                                      : "Dictate"}
                                </span>
                              </button>
                            </div>
                            <p className={`text-[16px] leading-relaxed ${theme === "dark" ? "text-gray-300" : "text-stone-600"}`}>
                              {curriculum.reflectionPrompt}
                            </p>
                            <textarea
                              rows={3}
                              value={currentDraft.observation}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (
                                  dictationSessionRef.current?.active &&
                                  dictationSessionRef.current.stepIdx === idx &&
                                  dictationSessionRef.current.field === "observation"
                                ) {
                                  dictationSessionRef.current.committedText = val.trim();
                                }
                                setDrafts((prev) => ({
                                  ...prev,
                                  [idx]: { ...currentDraft, observation: val }
                                }));
                              }}
                              placeholder={curriculum.observationPlaceholder}
                              className={`w-full rounded-lg px-3 py-2 text-[15px] sm:text-base outline-none transition-colors resize-y min-h-[82px] leading-relaxed ${
                                theme === "dark"
                                  ? "bg-[#111722] text-white border border-[#2D394C] focus:border-[#C9973A]"
                                  : "bg-[#FCFBF8] text-stone-900 border border-stone-300 focus:border-[#C9973A]"
                              }`}
                            />
                          </div>

                          {/* Structured Field 2: Key Term & Definition */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <label className={`text-sm sm:text-[15px] font-semibold ${theme === "dark" ? "text-gray-100" : "text-stone-900"}`}>
                                2. {curriculum.keyTermLabel}
                              </label>
                              <div className="flex items-center gap-2">
                                {onNavigateTab && (
                                  <button
                                    type="button"
                                    onClick={() => onNavigateTab("word")}
                                    className="text-[10.5px] font-mono text-[#C9973A] hover:underline cursor-pointer flex items-center gap-1"
                                  >
                                    <BookOpen className="w-3 h-3" />
                                    <span>Verify Root in Word Study</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleToggleDictation(idx, "definition")}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors ${
                                    listeningTarget?.stepIdx === idx && listeningTarget?.field === "definition"
                                      ? "bg-rose-500/20 border-rose-500 text-rose-400 animate-pulse"
                                      : theme === "dark"
                                        ? "bg-[#141B25] border-[#2C3748] text-gray-300 hover:text-amber-300"
                                        : "bg-stone-100 border-stone-300 text-stone-700 hover:text-amber-700"
                                  }`}
                                  title="Dictate your key term definition by voice"
                                >
                                  <Mic className="w-3 h-3" />
                                  <span>
                                    {transcribingTarget?.stepIdx === idx && transcribingTarget?.field === "definition"
                                      ? "..."
                                      : listeningTarget?.stepIdx === idx && listeningTarget?.field === "definition"
                                        ? "Stop"
                                        : "Dictate"}
                                  </span>
                                </button>
                              </div>
                            </div>
                            <p className={`text-[16px] leading-relaxed ${theme === "dark" ? "text-gray-300" : "text-stone-600"}`}>
                              {curriculum.keyTermPrompt}
                            </p>
                            <div className="grid grid-cols-1 gap-2">
                              <input
                                type="text"
                                value={currentDraft.keyTerm}
                                onChange={(e) =>
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [idx]: { ...currentDraft, keyTerm: e.target.value }
                                  }))
                                }
                                placeholder="Key biblical or hermeneutical term..."
                                className={`w-full rounded-lg px-3 py-1.5 text-sm sm:text-[15px] font-mono font-semibold outline-none ${
                                  theme === "dark"
                                    ? "bg-[#111722] text-amber-300 border border-[#2D394C] focus:border-[#C9973A]"
                                    : "bg-amber-50/50 text-amber-900 border border-stone-300 focus:border-[#C9973A]"
                                }`}
                              />
                              <textarea
                                rows={2}
                                value={currentDraft.keyTermDefinition}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  if (
                                    dictationSessionRef.current?.active &&
                                    dictationSessionRef.current.stepIdx === idx &&
                                    dictationSessionRef.current.field === "definition"
                                  ) {
                                    dictationSessionRef.current.committedText = val.trim();
                                  }
                                  setDrafts((prev) => ({
                                    ...prev,
                                    [idx]: { ...currentDraft, keyTermDefinition: val }
                                  }));
                                }}
                                placeholder={curriculum.keyTermPlaceholder}
                                className={`w-full rounded-lg px-3 py-2 text-[15px] sm:text-base outline-none transition-colors resize-y min-h-[60px] leading-relaxed ${
                                  theme === "dark"
                                    ? "bg-[#111722] text-white border border-[#2D394C] focus:border-[#C9973A]"
                                    : "bg-[#FCFBF8] text-stone-900 border border-stone-300 focus:border-[#C9973A]"
                                }`}
                              />
                            </div>
                          </div>

                          {validationError && activeStepIndex === idx && (
                            <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs flex items-center gap-2">
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{validationError}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            {savedSubmission && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingStepIdx(null);
                                  setValidationError("");
                                }}
                                className="text-xs font-mono text-gray-400 hover:text-gray-200 cursor-pointer"
                              >
                                Cancel Edit
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isEvaluatingThisStep || Boolean(chatLoading)}
                              onClick={() => handleSubmitStepReflection(idx)}
                              className="ml-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#C9973A] hover:bg-[#B2822B] disabled:opacity-50 text-white font-semibold text-xs transition-all cursor-pointer shadow-sm"
                            >
                              {isEvaluatingThisStep ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  <span>Coach Evaluating Reflection…</span>
                                </>
                              ) : (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  <span>
                                    {idx < 6
                                      ? `Evaluate Reflection & Unlock Step ${idx + 2}`
                                      : "Evaluate Final Synthesis & Complete Study"}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* BLOCK C: GATED SCHOLAR'S EXEGETICAL REFERENCE (UNLOCKS ONLY AFTER USER REFLECTION) */}
                    <div
                      className={`rounded-xl border overflow-hidden ${
                        theme === "dark" ? "bg-[#151C26] border-[#2A3445]" : "bg-[#FAF8F3] border-stone-200"
                      }`}
                    >
                      {!savedSubmission ? (
                        <div className="px-4 py-3 flex items-center gap-2.5 text-sm opacity-85">
                          <Lock className="w-4 h-4 text-[#C9973A] shrink-0" />
                          <span className={theme === "dark" ? "text-gray-300" : "text-stone-600"}>
                            <strong className="font-semibold">Scholar's Exegetical Reference Locked:</strong>{" "}
                            Submit your own observation and key-term definition above first to unlock and compare against scholar notes.
                          </span>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setScholarRefOpenByStep((prev) => ({ ...prev, [idx]: !scholarOpen }))
                            }
                            className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-mono font-bold cursor-pointer transition-colors ${
                              theme === "dark"
                                ? "text-[#F6E29B] hover:bg-white/5"
                                : "text-stone-800 hover:bg-stone-100"
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              {scholarOpen ? <EyeOff className="w-3.5 h-3.5 text-[#C9973A]" /> : <Eye className="w-3.5 h-3.5 text-[#C9973A]" />}
                              <span>Compare with Scholar's Exegetical Reference (Unlocked)</span>
                            </span>
                            {scholarOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                          {scholarOpen && (
                            <div className={`px-4 pb-4 pt-2 border-t ${theme === "dark" ? "border-[#2A3445]" : "border-stone-200"}`}>
                              {renderScholarReferenceContent(idx)}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* BLOCK D: INTERACTIVE EXEGETICAL COACH DIALOGUE */}
                    <div className="flex flex-col pt-2 border-t border-gray-200/50 dark:border-[#2C3545]">
                      <div className="flex items-center justify-between gap-2 mb-2.5">
                        <h5 className="text-[10px] uppercase tracking-wider text-amber-500/80 font-mono font-bold flex items-center gap-1.5">
                          <Compass className="w-3 h-3" />
                          <span>Exegetical Coach Dialogue — Step {curriculum.stepNum}</span>
                        </h5>
                        {chatLoading && activeStepIndex === idx && (
                          <span className="text-[10px] font-mono text-amber-400 flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Coach responding…
                          </span>
                        )}
                      </div>

                      {currentChats.length > 0 ? (
                        <div className="space-y-3 mb-3">
                          {currentChats.map((msg, mIdx) => {
                            const isUser = msg.sender !== "ai";
                            return (
                              <div key={mIdx} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                                <div
                                  className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[18px] leading-relaxed ${
                                    isUser
                                      ? "bg-[#C9973A] text-white rounded-br-none"
                                      : theme === "dark"
                                        ? "bg-[#1E2530] text-gray-100 border border-[#2C3545] rounded-bl-none"
                                        : "bg-[#F3EFE9] text-gray-900 border border-[#E5DFD5] rounded-bl-none"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-4 font-mono text-[9px] uppercase tracking-wider mb-1.5 opacity-80">
                                    <span>{isUser ? "Your Reflection" : `Elder Stephen • ${tierMeta.shortLabel}`}</span>
                                    {!isUser && (
                                      <button
                                        type="button"
                                        onClick={() => speak(msg.text, mIdx)}
                                        className="p-1 -mr-1 rounded hover:bg-stone-500/10 transition-colors cursor-pointer flex items-center gap-1 text-[8.5px] font-mono"
                                        title={currentlySpeakingChatIdx === mIdx ? "Mute Readback" : "Listen Aloud (Microsoft Andrew)"}
                                      >
                                        {currentlySpeakingChatIdx === mIdx && isSpeechActive ? (
                                          <>
                                            <VolumeX className="w-3 h-3 animate-pulse text-amber-400" />
                                            <span>MUTE</span>
                                          </>
                                        ) : (
                                          <>
                                            <Volume2 className="w-3 h-3 text-amber-500" />
                                            <span>LISTEN</span>
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </div>
                                  <div className="whitespace-pre-line select-text">
                                    <ScriptureLinkedText text={msg.text} onNavigateRef={onReferenceChange} />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className={`text-sm mb-3 leading-relaxed ${theme === "dark" ? "text-gray-300" : "text-stone-600"}`}>
                          Submit your structured reflection above to receive personalized {tierMeta.label} coaching feedback, or ask a clarifying question below.
                        </p>
                      )}

                      {/* Follow-Up Question Input */}
                      <div className="flex items-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleDictation(idx, "chat")}
                          className={`p-2 rounded-lg transition-all cursor-pointer flex items-center justify-center shrink-0 border h-[38px] w-[38px] ${
                            listeningTarget?.stepIdx === idx && listeningTarget?.field === "chat"
                              ? "bg-rose-500/15 border-rose-500 text-rose-500 animate-pulse"
                              : theme === "dark"
                                ? "bg-[#1C2028] border-[#2C3545] text-gray-400 hover:text-amber-400"
                                : "bg-stone-100 border-gray-300 text-stone-600 hover:text-[#C9973A]"
                          }`}
                          title={
                            listeningTarget?.stepIdx === idx && listeningTarget?.field === "chat"
                              ? "Stop dictation"
                              : "Dictate follow-up question"
                          }
                        >
                          {transcribingTarget?.stepIdx === idx && transcribingTarget?.field === "chat" ? (
                            <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
                          ) : (
                            <Mic className="w-4 h-4" />
                          )}
                        </button>

                        <textarea
                          rows={2}
                          value={chatInputs[idx] || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (
                              dictationSessionRef.current?.active &&
                              dictationSessionRef.current.stepIdx === idx &&
                              dictationSessionRef.current.field === "chat"
                            ) {
                              dictationSessionRef.current.committedText = val.trim();
                            }
                            setChatInputs((prev) => {
                              const copy = [...prev];
                              copy[idx] = val;
                              return copy;
                            });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey) {
                              e.preventDefault();
                              stopDictation();
                              handleSendChat({
                                stepIndex: idx,
                                stepName: curriculum.title,
                                coachProfile
                              });
                            }
                          }}
                          placeholder={`Ask your exegetical coach a follow-up question on Step ${curriculum.stepNum}...`}
                          className={`flex-1 rounded-lg px-3 py-2 text-[15px] sm:text-base outline-none resize-none min-h-[54px] max-h-32 leading-relaxed ${
                            theme === "dark"
                              ? "bg-[#1C2028] text-white border border-[#2C3545] focus:border-amber-500"
                              : "bg-white text-gray-800 border border-gray-300 focus:border-[#C9973A]"
                          }`}
                        />

                        <button
                          type="button"
                          onClick={() => {
                            stopDictation();
                            handleSendChat({
                              stepIndex: idx,
                              stepName: curriculum.title,
                              coachProfile
                            });
                          }}
                          disabled={!chatInputs[idx]?.trim() || Boolean(chatLoading)}
                          className="bg-[#C9973A] hover:bg-[#B2822B] text-white px-3 py-2.5 rounded-lg transition-colors cursor-pointer shrink-0 h-[38px] w-[38px] flex items-center justify-center disabled:opacity-40"
                          title="Send follow-up question to coach"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-12 text-gray-400 text-sm sm:text-base">
                    <Feather className="w-8 h-8 opacity-40 mx-auto mb-2 text-[#C9973A]" />
                    Select or enter a Scripture passage first to launch your interactive 7-step CSMS Exegetical Coach.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
