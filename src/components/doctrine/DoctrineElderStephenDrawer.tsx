import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Send,
  Trash2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Zap,
  Sparkles,
  Compass,
  X,
  ChevronDown,
  ChevronUp,
  BookOpen
} from "lucide-react";
import {
  ConstellationDoctrineNode,
  getSdaConceptsForNode
} from "../../data/doctrineBlueprintGraph";
import { useElderStephen } from "../../context/ElderStephenContext";
import { extractScriptureReference } from "../../utils/elderSpacing";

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
    eraseTopMessage,
    toggleDictation,
    isDictating
  } = useElderStephen();

  const [inputText, setInputText] = useState("");
  const [selectedMode, setSelectedMode] = useState<"velocity" | "prestige">("velocity");
  const [insightsExpanded, setInsightsExpanded] = useState<boolean>(true);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const concepts = useMemo(() => getSdaConceptsForNode(focusedNode), [focusedNode]);

  const doctrineMessages = useMemo(
    () => messages.filter((m) => m.modeOrigin === "Doctrine"),
    [messages]
  );

  // Auto-resize composer textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.max(44, Math.min(116, textareaRef.current.scrollHeight))}px`;
    }
  }, [inputText]);

  // Smooth scroll chat on new messages
  useEffect(() => {
    if (isOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [doctrineMessages.length, isLoading, isOpen]);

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

  const nodeBrief = useMemo(() => {
    const primaryRefs = focusedNode.anchorRefs.slice(0, 3).join(", ");
    const connSample = connectedNodeLabels.slice(0, 3).join(", ");
    const leadConcept = concepts[0];
    const secondaryConcept = concepts[1];

    const whyImportant =
      focusStep >= 2 && connSample
        ? `${leadConcept?.explanation || ""} Together with ${connSample}, ${focusedNode.label} forms an unbreakable link in the Great Controversy framework.`
        : `${leadConcept?.explanation || focusedNode.summary}`;

    const whatToUnderstand =
      focusStep >= 3 && secondaryConcept
        ? `${secondaryConcept.label}: ${secondaryConcept.explanation}`
        : `Verify ${focusedNode.label} directly from ${primaryRefs || "Scripture"}—allowing the Bible to interpret itself before exploring its surrounding connections.`;

    return {
      overview: focusedNode.summary,
      whyImportant,
      whatToUnderstand
    };
  }, [focusedNode, connectedNodeLabels, concepts, focusStep]);

  // Three contextual pre-questions adapted dynamically to the active node + user click journey
  const preQuestions = useMemo<PreQuestionItem[]>(() => {
    const refsSample = focusedNode.anchorRefs.slice(0, 3).join(", ") || "Scripture";
    const firstConnected = connectedNodeLabels[0] || "neighboring truths";
    const connSample = connectedNodeLabels.slice(0, 3).join(", ") || "connected Adventist doctrines";
    const conceptNames = concepts.slice(0, 2).map((c) => c.label).join(" & ") || "core sanctuary truth";
    const firstConcept = concepts[0]?.label || focusedNode.label;

    if (focusStep >= 3) {
      return [
        {
          id: `${focusedNode.id}-s3-q1`,
          tag: "Biblical Synthesis",
          label: `How do ${conceptNames} grow out of ${focusedNode.label}?`,
          prompt: `As Elder Stephen, explain clearly from Scripture how ${conceptNames} harmonize with ${focusedNode.label} inside ${trackTitle}, and why these connections matter in Seventh-day Adventist theology.`
        },
        {
          id: `${focusedNode.id}-s3-q2`,
          tag: "Ellen G. White",
          label: `Ellen White's writings on ${focusedNode.label} & ${firstConcept}`,
          prompt: `Share insightful quotes and theological principles from Ellen G. White's writings (such as The Great Controversy, Patriarchs and Prophets, or Steps to Christ) explaining the importance of ${focusedNode.label} and ${firstConcept}.`
        },
        {
          id: `${focusedNode.id}-s3-q3`,
          tag: "Teach & Apply",
          label: `What must I understand to live & teach ${focusedNode.label}?`,
          prompt: `What are the essential truths a disciple must understand about ${focusedNode.label} (${refsSample}) to apply it faithfully and teach its biblical connections to others?`
        }
      ];
    }

    if (focusStep === 2) {
      return [
        {
          id: `${focusedNode.id}-s2-q1`,
          tag: "Doctrine Links",
          label: `How does ${focusedNode.label} connect with ${firstConnected}?`,
          prompt: `Biblically and theologically, show how ${focusedNode.label} connects with ${connSample} so they function together as one cohesive system in ${trackTitle}.`
        },
        {
          id: `${focusedNode.id}-s2-q2`,
          tag: "Importance",
          label: `Why are these links vital to understand together?`,
          prompt: `Why is it spiritually crucial to study ${focusedNode.label} alongside ${connSample} instead of treating it as an isolated point? Include supporting anchor verses from ${refsSample}.`
        },
        {
          id: `${focusedNode.id}-s2-q3`,
          tag: "Spirit of Prophecy",
          label: `How does Ellen White illuminate this connection?`,
          prompt: `Share verified themes and passages from Ellen G. White's writings that illuminate how ${focusedNode.label} and ${firstConnected} reveal God's character in the Great Controversy.`
        }
      ];
    }

    return [
      {
        id: `${focusedNode.id}-s1-q1`,
        tag: "Overview",
        label: `Overview of ${focusedNode.label} & why it matters`,
        prompt: `Provide a clear biblical overview of ${focusedNode.label}, explaining why it is foundational in Seventh-day Adventist belief and what I need to understand first.`
      },
      {
        id: `${focusedNode.id}-s1-q2`,
        tag: "Scripture Chain",
        label: `How do ${focusedNode.anchorRefs.slice(0, 2).join(" & ") || "these verses"} prove it?`,
        prompt: `Walk me line upon line through ${refsSample}, showing how Scripture interprets Scripture to establish ${focusedNode.label}.`
      },
      {
        id: `${focusedNode.id}-s1-q3`,
        tag: "Ellen White",
        label: `Ellen G. White insights on ${focusedNode.label}`,
        prompt: `What illuminating statements and Spirit of Prophecy themes from Ellen G. White highlight the vital importance of ${focusedNode.label} for last-day discipleship?`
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
                    {focusedNode.label} • {stepLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => eraseTopMessage()}
                disabled={messages.length === 0}
                title="Erase oldest message"
                className="p-1.5 rounded-lg text-[#8FA2C2] hover:text-rose-300 hover:bg-rose-500/10 disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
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

          {/* Dynamic Active Node Insight Overview (Updates automatically per node & click progress) */}
          <div className="border-b border-[#D4AF37]/25 bg-[#081730]/90 shrink-0">
            <button
              type="button"
              onClick={() => setInsightsExpanded((prev) => !prev)}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-3.5 h-3.5 text-[#E5C158] shrink-0" />
                <span className="font-serif text-xs font-bold tracking-wide text-[#FDF0BE] truncate">
                  {focusedNode.label} — Node Study Brief
                </span>
              </div>
              {insightsExpanded ? (
                <ChevronUp className="w-3.5 h-3.5 text-[#9FB0CD] shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[#9FB0CD] shrink-0" />
              )}
            </button>

            {insightsExpanded && (
              <div className="px-4 pb-3 space-y-2 text-[11.5px] leading-relaxed">
                <div className="p-2 rounded-lg bg-[#050E20]/80 border border-[#D4AF37]/25">
                  <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#E5C158] block mb-0.5">
                    Overview
                  </span>
                  <p className="text-[#E6ECF7]">{nodeBrief.overview}</p>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  <div className="p-2 rounded-lg bg-[#050E20]/65 border border-[#D4AF37]/20">
                    <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#6EE7B7] block mb-0.5">
                      Why It Is Important
                    </span>
                    <p className="text-[#CFD9EC]">{nodeBrief.whyImportant}</p>
                  </div>

                  <div className="p-2 rounded-lg bg-[#050E20]/65 border border-[#D4AF37]/20">
                    <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#93C5FD] block mb-0.5">
                      What You Need To Understand
                    </span>
                    <p className="text-[#CFD9EC]">{nodeBrief.whatToUnderstand}</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Three Contextual Pre-Questions Based on Current Click Journey */}
          <div className="px-4 py-2.5 bg-[#071429]/95 border-b border-[#D4AF37]/25 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C158]">
                3 Guided Questions • {stepLabel}
              </span>
              <span className="text-[9.5px] font-mono text-[#9FB0CD]">Click to ask</span>
            </div>

            <div className="space-y-1.5">
              {preQuestions.map((pq) => (
                <button
                  key={pq.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => dispatchDoctrineQuery(pq.prompt, undefined, pq.tag)}
                  className="w-full text-left px-2.5 py-2 rounded-xl bg-[#0B1E3D]/85 hover:bg-[#132C54] border border-[#D4AF37]/30 hover:border-[#E5C158]/75 transition-all cursor-pointer disabled:opacity-50 group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#F6E29B] border border-[#D4AF37]/30">
                      {pq.tag}
                    </span>
                    <Sparkles className="w-3 h-3 text-[#E5C158]/70 group-hover:text-[#FDF0BE] shrink-0" />
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#F4EFE4] group-hover:text-[#FDF0BE] leading-snug">
                    {pq.label}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Chat Message Stream */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5 text-xs">
            {doctrineMessages.length === 0 && !isLoading && (
              <div className="flex flex-col items-center justify-center py-6 px-3 text-center text-[#9FB0CD]">
                <Compass className="w-6 h-6 text-[#E5C158]/60 mb-2" />
                <p className="font-serif text-sm text-[#FDF0BE]">
                  Ready to Explore {focusedNode.label}
                </p>
                <p className="text-[11px] text-[#9FB0CD] mt-1 leading-relaxed">
                  Select one of the three guided questions above or ask Elder Stephen how Scripture and Ellen G. White harmonize these doctrine connections.
                </p>
              </div>
            )}

            {doctrineMessages.map((msg) => {
              const isElder = msg.role === "elder" || msg.sender === "elder";
              const isVelocity = msg.commentaryMode === "velocity";
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col max-w-[92%] ${isElder ? "self-start mr-auto" : "self-end ml-auto items-end"}`}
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
                    className={`px-3 py-2.5 rounded-xl text-[12.5px] leading-relaxed ${
                      isElder
                        ? "bg-[#0D2142] text-[#EFF3FA] border border-[#D4AF37]/30 rounded-tl-none"
                        : "bg-[#D4AF37]/20 text-[#FDF0BE] border border-[#E5C158]/50 rounded-tr-none"
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{msg.text}</div>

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
