import React, { useState, useEffect, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Zap,
  Sparkles,
  Compass,
  X,
  CheckCircle2
} from "lucide-react";
import {
  ConstellationDoctrineNode,
  getSdaConceptsForNode
} from "../../data/doctrineBlueprintGraph";
import { useElderStephen } from "../../context/ElderStephenContext";
import { extractScriptureReference } from "../../utils/elderSpacing";
import { ElderDocumentRenderer } from "../stba/ElderDocumentRenderer";

interface DoctrineElderStephenDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  trackId: string;
  trackTitle: string;
  focusedNode: ConstellationDoctrineNode;
  connectedNodeLabels: string[];
  focusStep: 0 | 1 | 2 | 3;
  onPreQuestionAsked?: () => void;
}

interface PreQuestionItem {
  id: string;
  tag: string;
  label: string;
  prompt: string;
}

export const DoctrineElderStephenDrawer: React.FC<DoctrineElderStephenDrawerProps> = ({
  isOpen,
  onClose,
  trackTitle,
  focusedNode,
  connectedNodeLabels,
  focusStep,
  onPreQuestionAsked
}) => {
  const {
    messages,
    sendMessage,
    isLoading,
    speakMessage,
    stopSpeaking,
    speakingMsgId,
    toggleDictation,
    isDictating
  } = useElderStephen();

  const [inputText, setInputText] = useState("");
  const navigate = useNavigate();
  const handleNavigateToScripture = (ref: string) => {
    const cleanRef = (ref || "").trim();
    if (!cleanRef) return;
    try {
      localStorage.setItem("stba_last_studied_passage", cleanRef);
    } catch {}
    onClose();
    navigate(`/stba?ref=${encodeURIComponent(cleanRef)}`);
  };
  const [selectedMode, setSelectedMode] = useState<"velocity" | "prestige">("velocity");
  const [usedQuestionTags, setUsedQuestionTags] = useState<Set<string>>(() => new Set());
  const [questionsCompact, setQuestionsCompact] = useState<boolean>(false);
  const [showPriorHistory, setShowPriorHistory] = useState<boolean>(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoIntroducedNodeIdsRef = useRef<Set<string>>(new Set());

  // Reset the 3 guided questions & expand them whenever the user selects a new doctrine node
  useEffect(() => {
    setUsedQuestionTags(new Set());
    setQuestionsCompact(false);
    setShowPriorHistory(false);
  }, [focusedNode.id]);

  const concepts = useMemo(() => getSdaConceptsForNode(focusedNode), [focusedNode]);

  const doctrineMessages = useMemo(
    () => messages.filter((m) => m.modeOrigin === "Doctrine"),
    [messages]
  );

  const extractNodeTitleFromTopic = (topic?: string) => {
    if (!topic) return "";
    return topic.includes("•") ? topic.split("•").pop()?.trim() || topic : topic.trim();
  };

  const { activeNodeMessages, priorNodeMessages } = useMemo(() => {
    const activeLabelLower = focusedNode.label.toLowerCase().trim();
    const active: typeof doctrineMessages = [];
    const prior: typeof doctrineMessages = [];
    for (const msg of doctrineMessages) {
      const msgNodeTitle = extractNodeTitleFromTopic(msg.topic).toLowerCase();
      if (msgNodeTitle === activeLabelLower) {
        active.push(msg);
      } else {
        prior.push(msg);
      }
    }
    return { activeNodeMessages: active, priorNodeMessages: prior };
  }, [doctrineMessages, focusedNode.label]);

  // Auto-resize composer textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.max(44, Math.min(116, textareaRef.current.scrollHeight))}px`;
    }
  }, [inputText]);

  // Auto-introduce any doctrine node the very first time the user clicks/opens it,
  // giving Elder Stephen a concise 3-4 sentence introductory statement before the user dives deeper.
  useEffect(() => {
    if (!isOpen || !focusedNode?.id || isLoading) return;
    if (activeNodeMessages.length > 0) {
      autoIntroducedNodeIdsRef.current.add(focusedNode.id);
      return;
    }
    if (autoIntroducedNodeIdsRef.current.has(focusedNode.id)) return;

    autoIntroducedNodeIdsRef.current.add(focusedNode.id);
    const refsSample = focusedNode.anchorRefs.slice(0, 3).join(", ") || "Scripture";
    const introPrompt = `Briefly introduce ${focusedNode.label} (${refsSample}) in a warm, concise 3–4 sentence introductory statement—just enough to orient me to this doctrine before I explore the Outline, Why is it important?, and Ellen G. White insights.`;
    void dispatchDoctrineQuery(introPrompt, "velocity", "Introduction");
  }, [isOpen, focusedNode.id, activeNodeMessages.length, isLoading]);

  // Smooth scroll chat on new messages or when switching to a new doctrine node
  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [doctrineMessages.length, isLoading, isOpen, focusedNode.id]);

  // Stop active voice playback when drawer unmounts
  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, [stopSpeaking]);

  const stepLabel =
    focusStep >= 3
      ? "Click 3/4 • SDA Concepts"
      : focusStep === 2
        ? "Click 2/4 • Connected Doctrines"
        : "Click 1/4 • Anchor Scriptures";

  // Three contextual pre-questions adapted tightly to the active node + user click journey
  const preQuestions = useMemo<PreQuestionItem[]>(() => {
    const nodeLabel = focusedNode.label;
    const isPluralLabel = /messages|beliefs|commandments|prophecies|doctrines|angels|scriptures/i.test(nodeLabel);
    const whatIsPhrase = isPluralLabel ? `What are the ${nodeLabel}?` : `What is ${nodeLabel}?`;
    const refsSample = focusedNode.anchorRefs.slice(0, 3).join(", ") || "Scripture";
    const firstConnected = connectedNodeLabels[0] || "neighboring truths";
    const connSample = connectedNodeLabels.slice(0, 3).join(", ") || "its connected truths";
    const conceptNames = concepts.slice(0, 2).map((c) => c.label).join(" & ") || nodeLabel;
    const firstConcept = concepts[0]?.label || nodeLabel;

    if (focusStep >= 3) {
      return [
        {
          id: `${focusedNode.id}-s3-q1`,
          tag: "Outline",
          label: `Outline ${nodeLabel} & ${conceptNames}`,
          prompt: `As Elder Stephen, stay strictly focused on ${nodeLabel} (${refsSample}). Provide a clear, structured biblical outline breaking down the core aspects of ${nodeLabel} and how ${conceptNames} unfold directly within it.`
        },
        {
          id: `${focusedNode.id}-s3-q2`,
          tag: "Why is it important?",
          label: `Why ${isPluralLabel ? "are" : "is"} ${nodeLabel} vital today?`,
          prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain why ${nodeLabel} and ${firstConcept} are urgent and vital in Seventh-day Adventist theology and the Great Controversy.`
        },
        {
          id: `${focusedNode.id}-s3-q3`,
          tag: "What You Need to Understand",
          label: `Ellen G. White insights on ${nodeLabel}`,
          prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain what a disciple needs to understand to live out and teach ${nodeLabel}, supported by verified quotes and themes from Ellen G. White's writings on ${nodeLabel}.`
        }
      ];
    }

    if (focusStep === 2) {
      return [
        {
          id: `${focusedNode.id}-s2-q1`,
          tag: "Outline",
          label: `Outline ${nodeLabel} & how it connects to ${firstConnected}`,
          prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Outline the core aspects of ${nodeLabel} and show specifically how it connects with ${connSample} inside ${trackTitle}.`
        },
        {
          id: `${focusedNode.id}-s2-q2`,
          tag: "Why is it important?",
          label: `Why study ${nodeLabel} alongside ${firstConnected}?`,
          prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain why it is spiritually important to understand ${nodeLabel} together with ${connSample} rather than in isolation.`
        },
        {
          id: `${focusedNode.id}-s2-q3`,
          tag: "What You Need to Understand",
          label: `Ellen G. White insights on ${nodeLabel} & ${firstConnected}`,
          prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain what we need to understand about how ${nodeLabel} and ${firstConnected} harmonize, sharing verified themes from Ellen G. White's writings.`
        }
      ];
    }

    return [
      {
        id: `${focusedNode.id}-s1-q1`,
        tag: "Outline",
        label: `Outline the core aspects of ${nodeLabel}`,
        prompt: `As Elder Stephen, directly answer "${whatIsPhrase}" by providing a clear, structured biblical outline of the key aspects and components of ${nodeLabel} (${refsSample})—staying strictly focused on ${nodeLabel} without drifting into unrelated doctrines.`
      },
      {
        id: `${focusedNode.id}-s1-q2`,
        tag: "Why is it important?",
        label: `How do ${focusedNode.anchorRefs.slice(0, 2).join(" & ") || "these verses"} prove why ${nodeLabel} matters?`,
        prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain why ${nodeLabel} is foundational in Seventh-day Adventist theology and the Great Controversy, walking line upon line through ${refsSample}.`
      },
      {
        id: `${focusedNode.id}-s1-q3`,
        tag: "What You Need to Understand",
        label: `Ellen G. White insights on ${nodeLabel}`,
        prompt: `Stay strictly focused on ${nodeLabel} (${refsSample}). Explain what every student needs to understand about ${nodeLabel}, supported by illuminating statements and Spirit of Prophecy insights from Ellen G. White for last-day discipleship.`
      }
    ];
  }, [focusedNode, connectedNodeLabels, concepts, focusStep, trackTitle]);

  const buildDoctrineContextNote = () => {
    const conceptsText = concepts.map((c) => `${c.label}: ${c.explanation}`).join(" | ");
    return [
      `Track: ${trackTitle}`,
      `Focused Node: ${focusedNode.label} (${focusedNode.shortTag})`,
      `Current Stage: ${stepLabel}`,
      `Summary: ${focusedNode.summary}`,
      `Anchor Scriptures: ${focusedNode.anchorRefs.join(", ")}`,
      connectedNodeLabels.length > 0 ? `Connected Doctrines: ${connectedNodeLabels.join(", ")}` : "",
      conceptsText ? `Interconnected SDA Concepts: ${conceptsText}` : ""
    ]
      .filter(Boolean)
      .join("\n");
  };

  const dispatchDoctrineQuery = async (promptText: string, modeOverride?: "velocity" | "prestige", badge = "Doctrine Insight") => {
    const trimmed = promptText.trim();
    if (!trimmed || isLoading) return;
    onPreQuestionAsked?.();
    const typedRef = extractScriptureReference(trimmed);
    const activePassage = typedRef || focusedNode.anchorRefs[0] || "2 Timothy 3:16";

    await sendMessage(trimmed, {
      mode: modeOverride || selectedMode,
      overrideMode: "Doctrine",
      passage: activePassage,
      topic: `${trackTitle} • ${focusedNode.label}`,
      badge,
      noteContent: buildDoctrineContextNote()
    });
  };

  const handlePreQuestionClick = async (pq: PreQuestionItem) => {
    if (isLoading || usedQuestionTags.has(pq.tag)) return;
    setUsedQuestionTags((prev) => {
      const next = new Set(prev);
      next.add(pq.tag);
      return next;
    });
    // Compact the guided buttons immediately so Elder Stephen's response has full visual space
    setQuestionsCompact(true);
    await dispatchDoctrineQuery(pq.prompt, undefined, pq.tag);
  };

  const remainingQuestionsCount = preQuestions.filter((pq) => !usedQuestionTags.has(pq.tag)).length;

  const handleSendForm = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || isLoading) return;
    const text = inputText.trim();
    setInputText("");
    await dispatchDoctrineQuery(text);
  };

  const handleDeepenToPrestige = async (snippet: string) => {
    if (isLoading) return;
    const detectedVerse = extractScriptureReference(snippet) || focusedNode.anchorRefs[0];
    const prompt = `Please deepen this study on ${focusedNode.label} (${detectedVerse}) with full 6-section exegetical depth, line-upon-line biblical cross-references, Sanctuary/Great Controversy harmony, and supporting Ellen G. White quotes.`;
    await dispatchDoctrineQuery(prompt, "prestige", "Prestige Commentary");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendForm();
    }
  };

  return (
    <>
      {/* Mobile/Tablet Backdrop when drawer is open */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/55 backdrop-blur-xs lg:hidden"
          aria-hidden="true"
        />
      )}

      <aside
        id="doctrine-elder-drawer"
        aria-label="Elder Stephen Doctrine Guide"
        className={`fixed lg:static inset-y-0 right-0 z-40 shrink-0 h-full flex flex-col bg-[#061226]/95 border-l border-[#D4AF37]/40 shadow-[-16px_0_45px_rgba(0,0,0,0.65)] backdrop-blur-xl transition-all duration-300 ease-out overflow-hidden ${
          isOpen
            ? "w-[min(92vw,410px)] lg:w-[410px] translate-x-0 opacity-100"
            : "w-0 translate-x-full lg:translate-x-0 lg:w-0 opacity-0 pointer-events-none border-l-0"
        }`}
      >
        <div className="w-[min(92vw,410px)] lg:w-[410px] h-full flex flex-col">
          {/* Top Elder Stephen Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-[#050E20]/95 border-b border-[#D4AF37]/30 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-full bg-[#D4AF37]/15 border border-[#E5C158]/60 flex items-center justify-center font-serif text-sm font-bold text-[#FDF0BE] shadow-[0_0_12px_rgba(212,175,55,0.25)] shrink-0">
                ES
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-serif text-sm font-bold text-[#F7F1E3]">Elder Stephen</span>
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" title="Connected" />
                </div>
                <div className="flex items-center gap-1 text-[10px] font-mono text-[#E5C158]/90 truncate">
                  <Compass className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">
                    {focusedNode.label}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                title="Collapse Elder Stephen guide"
                aria-label="Close Elder Stephen panel"
                className="p-1.5 rounded-lg text-[#9FB0CD] hover:text-[#FDF0BE] hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Three Contextual Pre-Questions Based on Current Click Journey (1 use each per node) */}
          <div className="px-4 py-2 bg-[#071429]/95 border-b border-[#D4AF37]/25 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C158]">
                3 Guided Questions
              </span>
              {remainingQuestionsCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setQuestionsCompact((prev) => !prev)}
                  className="text-[10px] font-mono text-[#F6E29B] hover:text-white px-2 py-0.5 rounded bg-white/5 border border-[#D4AF37]/30 transition-colors cursor-pointer"
                >
                  {questionsCompact
                    ? `Show Questions (${remainingQuestionsCount} left)`
                    : `${remainingQuestionsCount} left • Hide`}
                </button>
              ) : (
                <span className="text-[9.5px] font-mono text-emerald-300">All 3 explored</span>
              )}
            </div>

            {remainingQuestionsCount === 0 ? (
              <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-400/35 text-[11px] text-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>All 3 guided questions explored for {focusedNode.label}. Select another node to unlock fresh questions.</span>
              </div>
            ) : !questionsCompact ? (
              <div className="space-y-1.5">
                {preQuestions.map((pq) => {
                  const isUsed = usedQuestionTags.has(pq.tag);
                  return (
                    <button
                      key={pq.id}
                      type="button"
                      disabled={isLoading || isUsed}
                      onClick={() => handlePreQuestionClick(pq)}
                      className={`w-full text-left px-2.5 py-2 rounded-xl border transition-all group ${
                        isUsed
                          ? "bg-emerald-500/10 border-emerald-400/35 opacity-65 cursor-not-allowed"
                          : "bg-[#0B1E3D]/85 hover:bg-[#132C54] border-[#D4AF37]/30 hover:border-[#E5C158]/75 cursor-pointer disabled:opacity-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                            isUsed
                              ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/40"
                              : "bg-[#D4AF37]/15 text-[#F6E29B] border-[#D4AF37]/30"
                          }`}
                        >
                          {pq.tag}
                        </span>
                        {isUsed ? (
                          <span className="inline-flex items-center gap-1 text-[9.5px] font-mono text-emerald-300">
                            <CheckCircle2 className="w-3 h-3" />
                            Asked
                          </span>
                        ) : (
                          <Sparkles className="w-3 h-3 text-[#E5C158]/70 group-hover:text-[#FDF0BE] shrink-0" />
                        )}
                      </div>
                      <p
                        className={`mt-1 text-xs font-medium leading-snug ${
                          isUsed ? "text-[#9FB0CD] line-through" : "text-[#F4EFE4] group-hover:text-[#FDF0BE]"
                        }`}
                      >
                        {pq.label}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Chat Message Stream */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5 text-xs">
            {/* Collapsible Previous Node Discussions (preserves full study history without cluttering active node) */}
            {priorNodeMessages.length > 0 && (
              <div className="mb-1">
                <button
                  type="button"
                  onClick={() => setShowPriorHistory((prev) => !prev)}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#08152C] hover:bg-[#0D2142] border border-[#D4AF37]/25 text-[10px] font-mono uppercase tracking-wider text-[#9FB0CD] hover:text-[#F6E29B] flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>
                    {showPriorHistory ? "Hide" : "Show"} Previous Doctrine Discussions ({priorNodeMessages.length})
                  </span>
                  <span>{showPriorHistory ? "▲" : "▼"}</span>
                </button>
              </div>
            )}

            {activeNodeMessages.length === 0 && !showPriorHistory && !isLoading && (
              <div className="flex flex-col items-center justify-center py-6 px-3 text-center text-[#9FB0CD]">
                <Compass className="w-6 h-6 text-[#E5C158]/60 mb-2" />
                <p className="font-serif text-sm text-[#FDF0BE]">
                  Ready to Explore {focusedNode.label}
                </p>
                <p className="text-[11px] text-[#9FB0CD] mt-1 leading-relaxed">
                  Select one of the three guided questions above or ask Elder Stephen to outline {focusedNode.label}.
                </p>
              </div>
            )}

            {(showPriorHistory ? [...priorNodeMessages, ...activeNodeMessages] : activeNodeMessages).map((msg, idx, displayedList) => {
              const isElder = msg.role === "elder" || msg.sender === "elder";
              const isVelocity = msg.commentaryMode === "velocity";
              const prevMsg = idx > 0 ? displayedList[idx - 1] : null;
              const nodeTitleForMsg = extractNodeTitleFromTopic(msg.topic);
              const prevNodeTitle = extractNodeTitleFromTopic(prevMsg?.topic);
              const showNodeDivider = Boolean(nodeTitleForMsg) && nodeTitleForMsg !== prevNodeTitle;
              return (
                <React.Fragment key={msg.id}>
                  {showNodeDivider && (
                    <div className="flex items-center gap-2.5 py-1.5 select-none">
                      <div className="h-px flex-1 bg-gradient-to-r from-transparent via-[#D4AF37]/45 to-[#D4AF37]/20" />
                      <span className="px-2.5 py-0.5 rounded-full bg-[#091A36] border border-[#D4AF37]/45 text-[10px] font-serif font-bold tracking-wide text-[#F6E29B] shadow-xs">
                        {nodeTitleForMsg}
                      </span>
                      <div className="h-px flex-1 bg-gradient-to-l from-transparent via-[#D4AF37]/45 to-[#D4AF37]/20" />
                    </div>
                  )}
                  <div
                    className={`flex flex-col max-w-[96%] ${isElder ? "self-start mr-auto" : "self-end ml-auto items-end"}`}
                  >
                  {isElder && (
                    <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] font-mono">
                      {isVelocity ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                          <Zap className="w-2.5 h-2.5 text-sky-400" />
                          Quick Answer
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/35">
                          <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                          Comprehensive
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={`rounded-xl ${
                      isElder
                        ? "px-4 py-3.5 bg-[#0D2142] text-[#F5F7FC] border border-[#D4AF37]/35 rounded-tl-none shadow-md"
                        : "px-4 py-3 text-[14px] leading-[1.65] tracking-[0.01em] bg-[#D4AF37]/20 text-[#FDF0BE] border border-[#E5C158]/50 rounded-tr-none"
                    }`}
                  >
                    {isElder ? (
                      <ElderDocumentRenderer
                        text={msg.text}
                        onNavigateRef={handleNavigateToScripture}
                        theme="dark"
                        fontSize={15}
                      />
                    ) : (
                      <div className="whitespace-pre-wrap">{msg.text}</div>
                    )}

                    {isElder && isVelocity && (
                      <div className="mt-2 pt-2 border-t border-[#D4AF37]/20">
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => handleDeepenToPrestige(msg.text)}
                          className="text-[10.5px] font-mono text-[#F6E29B] hover:text-[#FDF0BE] flex items-center gap-1.5 bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 px-2 py-1 rounded-md border border-[#E5C158]/35 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3 text-[#E5C158]" />
                          <span>Deepen with Scriptural &amp; EGW Commentary</span>
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-1 px-1">
                    <span className="text-[9px] font-mono text-[#7E92B5]">
                      {new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </span>
                    {isElder && (
                      <button
                        type="button"
                        onClick={() => speakMessage(msg.id, msg.text)}
                        title={speakingMsgId === msg.id ? "Silence reader" : "Listen aloud"}
                        className="p-1 rounded hover:bg-white/10 text-[#9FB0CD] hover:text-[#FDF0BE] transition-colors cursor-pointer"
                      >
                        {speakingMsgId === msg.id ? (
                          <VolumeX className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                </React.Fragment>
              );
            })}

            {isLoading && (
              <div className="flex flex-col self-start mr-auto max-w-[85%]">
                <div className="px-3.5 py-2.5 bg-[#0D2142] border border-[#D4AF37]/30 rounded-xl rounded-tl-none flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E5C158] animate-bounce" style={{ animationDelay: "0ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E5C158] animate-bounce" style={{ animationDelay: "150ms" }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E5C158] animate-bounce" style={{ animationDelay: "300ms" }} />
                </div>
                <span className="text-[9.5px] font-mono text-[#9FB0CD] mt-1 px-1">
                  Searching Scriptures &amp; Spirit of Prophecy…
                </span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Bottom Composer (Quick Answer vs Deep + Dictate + Send) */}
          <form
            onSubmit={handleSendForm}
            className="p-3 bg-gradient-to-r from-[#050E20] via-[#0B1D3B] to-[#050E20] border-t border-[#D4AF37]/40 space-y-2 shrink-0"
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
              <span className="text-[#9FB0CD]">Depth:</span>
              <div className="flex items-center gap-1 bg-[#040B18] border border-[#D4AF37]/25 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMode("velocity")}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    selectedMode === "velocity"
                      ? "bg-[#D4AF37] text-[#081326] font-bold"
                      : "text-[#9FB0CD] hover:text-white"
                  }`}
                >
                  Quick
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMode("prestige")}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    selectedMode === "prestige"
                      ? "bg-[#D4AF37] text-[#081326] font-bold"
                      : "text-[#9FB0CD] hover:text-white"
                  }`}
                >
                  Deep Exegesis
                </button>
              </div>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() =>
                  toggleDictation((transcript) =>
                    setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript))
                  )
                }
                title={isDictating ? "Stop dictation" : "Voice dictation"}
                className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-center shrink-0 h-[42px] w-[42px] ${
                  isDictating
                    ? "bg-rose-500/20 border-rose-500/50 text-rose-300 animate-pulse"
                    : "bg-[#060E1F]/80 border-[#1B2B48] text-[#CFD9EC] hover:text-[#FDF0BE] hover:border-[#D4AF37]/50"
                }`}
              >
                {isDictating ? <MicOff className="w-4 h-4 text-rose-400" /> : <Mic className="w-4 h-4" />}
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Ask Elder Stephen about ${focusedNode.label}…`}
                className="flex-1 bg-[#050D1D] text-[13px] text-[#F4EFE4] placeholder-[#788BAE] rounded-xl border border-[#1E3357] py-2 px-3 focus:outline-none focus:border-[#D4AF37]/70 resize-none min-h-[42px] max-h-28 leading-relaxed"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || isLoading}
                title="Send question"
                className="p-2.5 rounded-xl bg-[#E5C158] hover:bg-[#F3D77D] disabled:bg-[#233554] text-[#081326] disabled:text-[#788BAE] font-bold transition-colors cursor-pointer disabled:cursor-not-allowed flex items-center justify-center shrink-0 h-[42px] w-[42px]"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      </aside>
    </>
  );
};
