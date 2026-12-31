import { motion, AnimatePresence } from "motion/react";
import { useEffect, useState, useRef, useMemo, useCallback, useLayoutEffect } from "react";

import { LinkIcon, RestartIcon, SendIcon, StudyIcon } from "@/components/icons";
import { Alert, Button, Divider, TextField, IconButton, Tooltip, Spinner } from "@/components/ui";
import { AUTH_TOKEN_KEY, BACKEND_BASE_URL } from "@/config";
import {
  useFetch,
  useStoredValue,
  useChatStream,
  useRealtimeEvent,
  useRealtimeReconnect,
  useShortcut,
  useAccessibility,
} from "@/hooks";
import type {
  AgentStep,
  ChatMode,
  ConversationMessages,
  ConversationStatus,
  Note,
  Source,
  Token,
} from "@/interfaces";
import { appFetch } from "@/lib/http";
import { cn, getHttpErrorMessage } from "@/lib/utils";

import { ChatMessage, type Message } from "./chat/ChatMessage";
import { ChatOptionsButton } from "./chat/ChatOptionsButton";
import { ExampleQuestions } from "./chat/ExampleQuestions";
import { DitherHalftoneBackground } from "./DitherHalftoneBackground";
import {
  AI_CUSTOM_INSTRUCTIONS_KEY,
  AI_DEFAULT_CHAT_MODE_KEY,
  AI_REASONING_EFFORT_KEY,
  AI_RESPONSE_DETAIL_KEY,
  AI_SHOW_CITED_SOURCES_KEY,
  AI_SHOW_EXAMPLE_QUESTIONS_KEY,
  AI_SHOW_THINKING_KEY,
  AI_AUTO_EXPAND_THINKING_KEY,
  AI_WEB_SEARCH_ENABLED_KEY,
  DEFAULT_AI_SETTINGS,
  type ReasoningEffort,
  type ResponseDetail,
} from "./settings/lib/ai";

type Sender = "user" | "ai";

interface ChatCardProps {
  notebookId: string;
  sources: Source[];
  selectedSourceIds?: string[];
  isOverviewGenerating?: boolean;
  onSourceSelect?: (sourceId: string) => void;
  autoFocus?: boolean;
  initialConversationId?: string | null;
  initialConversationTitle?: string | null;
  initialMode?: ChatMode;
  initialPrompt?: string | null;
  onConversationCreated?: (conversationId: string) => void;
  onTitleChange?: (title: string) => void;
  onConversationCompleted?: () => void;
  onConversationSeen?: (conversationId: string) => void;
  onConversationStateChange?: (
    conversationId: string,
    state: { status: ConversationStatus; hasUnseenReply: boolean },
  ) => void;
  onNoteCreated?: (note: Note) => void;
}

function mapConversationMessages(
  conversationId: string | null,
  data: ConversationMessages,
): Message[] {
  return data.messages
    .filter((m) => m.type === "USER" || m.type === "ASSISTANT")
    .map((m, index) => ({
      id: m.id !== undefined ? `${conversationId}-${m.id}` : `${conversationId}-${index}`,
      messageId: m.id,
      parentId: m.parentId ?? null,
      siblingIds: m.siblingIds,
      text: m.content,
      sender: m.type === "USER" ? ("user" as Sender) : ("ai" as Sender),
      citedSources: m.citedSources?.length ? m.citedSources : undefined,
      selectedSourcesCount: m.selectedSourcesCount ?? undefined,
      thinkingSteps: m.thinkingSteps?.length ? m.thinkingSteps : undefined,
      thinkingDurationMs: m.thinkingDurationMs ?? undefined,
    }));
}

function deriveNoteTitle(messages: Message[], messageIndex: number, content: string): string {
  const prevUserMessage = messages
    .slice(0, messageIndex)
    .reverse()
    .find((m) => m.sender === "user" && m.text.trim().length > 0);

  const rawSource =
    prevUserMessage?.text ??
    content
      .split("\n")
      .map((line) =>
        line
          .replace(/^#{1,6}\s+/, "")
          .replace(/[*_`~>-]/g, "")
          .trim(),
      )
      .find((line) => line.length > 0) ??
    "";

  const cleaned = rawSource.replace(/\s+/g, " ").trim();
  if (!cleaned) return "Note from chat";
  if (cleaned.length <= 60) return cleaned;
  const lastSpace = cleaned.lastIndexOf(" ", 60);
  const cutoff = lastSpace > 20 ? lastSpace : 60;
  return `${cleaned.slice(0, cutoff).trim()}...`;
}

export function ChatCard({
  notebookId,
  sources,
  selectedSourceIds = [],
  isOverviewGenerating = false,
  onSourceSelect,
  autoFocus = true,
  initialConversationId,
  initialConversationTitle,
  initialMode,
  initialPrompt,
  onConversationCreated,
  onTitleChange,
  onConversationCompleted,
  onConversationSeen,
  onConversationStateChange,
  onNoteCreated,
}: ChatCardProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const { value: token } = useStoredValue<Token>(AUTH_TOKEN_KEY);
  const { value: defaultChatMode } = useStoredValue<ChatMode>(
    AI_DEFAULT_CHAT_MODE_KEY,
    DEFAULT_AI_SETTINGS.defaultChatMode,
  );
  const { value: responseDetail, setValue: setResponseDetail } = useStoredValue<ResponseDetail>(
    AI_RESPONSE_DETAIL_KEY,
    DEFAULT_AI_SETTINGS.responseDetail,
  );
  const { value: reasoningEffort, setValue: setReasoningEffort } = useStoredValue<ReasoningEffort>(
    AI_REASONING_EFFORT_KEY,
    DEFAULT_AI_SETTINGS.reasoningEffort,
  );
  const { value: customInstructions } = useStoredValue<string>(
    AI_CUSTOM_INSTRUCTIONS_KEY,
    DEFAULT_AI_SETTINGS.customInstructions,
  );
  const { value: showExampleQuestions } = useStoredValue<boolean>(
    AI_SHOW_EXAMPLE_QUESTIONS_KEY,
    DEFAULT_AI_SETTINGS.showExampleQuestions,
  );
  const { value: showCitedSources } = useStoredValue<boolean>(
    AI_SHOW_CITED_SOURCES_KEY,
    DEFAULT_AI_SETTINGS.showCitedSources,
  );
  const { value: showThinking } = useStoredValue<boolean>(
    AI_SHOW_THINKING_KEY,
    DEFAULT_AI_SETTINGS.showThinking,
  );
  const { value: autoExpandThinking } = useStoredValue<boolean>(
    AI_AUTO_EXPAND_THINKING_KEY,
    DEFAULT_AI_SETTINGS.autoExpandThinking,
  );
  const { value: webSearchEnabled, setValue: setWebSearchEnabled } = useStoredValue<boolean>(
    AI_WEB_SEARCH_ENABLED_KEY,
    DEFAULT_AI_SETTINGS.webSearchEnabled,
  );

  const sourcesCount = sources.length;
  const readySourceIds = useMemo(
    () => new Set(sources.filter((s) => s.status === "READY").map((s) => s.id)),
    [sources],
  );
  const readySourcesCount = readySourceIds.size;
  const pendingSourcesCount = useMemo(
    () => sources.filter((s) => s.status === "PENDING").length,
    [sources],
  );
  const readySelectedSourceIds = useMemo(
    () => selectedSourceIds.filter((id) => readySourceIds.has(id)),
    [selectedSourceIds, readySourceIds],
  );

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState<string>(initialPrompt?.trim() ?? "");
  const [mode, setMode] = useState<ChatMode>(initialMode ?? defaultChatMode ?? "NORMAL");
  const appliedPromptRef = useRef<string | null>(initialPrompt?.trim() || null);
  const [conversationId, setConversationId] = useState<string | null>(
    initialConversationId ?? null,
  );
  const [conversationTitle, setConversationTitle] = useState<string | null>(
    initialConversationTitle ?? null,
  );
  const [conversationToLoadId, setConversationToLoadId] = useState<string | null>(null);
  const [pendingConversationTitle, setPendingConversationTitle] = useState<string | null>(null);
  const [loadConversationError, setLoadConversationError] = useState<FetchError | null>(null);
  const [isBackendGenerating, setIsBackendGenerating] = useState<boolean>(false);
  const [isSwitchingVersion, setIsSwitchingVersion] = useState<boolean>(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const isBackendGeneratingRef = useRef(false);
  isBackendGeneratingRef.current = isBackendGenerating;
  const hasUnseenReplyRef = useRef(false);
  const lastStreamFinishedAtRef = useRef(0);
  const autoFocusRef = useRef(autoFocus);
  autoFocusRef.current = autoFocus;

  const { value: cachedExampleQuestions, setValue: setCachedExampleQuestions } = useStoredValue<{
    questions: string[];
    count: number;
  }>(`notebookExampleQuestions-${notebookId}`);

  const canShowExampleQuestions =
    showExampleQuestions &&
    !initialConversationId &&
    !conversationId &&
    messages.length === 0 &&
    !loadConversationError;

  const exampleQuestionsOptions = useMemo(
    () => ({
      method: "GET" as const,
      onSuccess: (data: { questions: string[] }) => {
        if (data.questions?.length > 0) {
          setCachedExampleQuestions({ questions: data.questions, count: readySourcesCount });
        }
      },
      onError: (error: FetchError) => {
        console.error("Error fetching example questions:", error.message);
      },
    }),
    [readySourcesCount, setCachedExampleQuestions],
  );

  const hasValidCachedQuestions =
    Boolean(cachedExampleQuestions?.questions?.length) &&
    cachedExampleQuestions?.count === readySourcesCount;

  const {
    data: fetchedExampleQuestions,
    loading: isExampleQuestionsLoading,
    error: exampleQuestionsError,
    refetch: refetchExampleQuestions,
  } = useFetch<{
    questions: string[];
  }>(
    `notebooks/${notebookId}/example-questions`,
    exampleQuestionsOptions,
    canShowExampleQuestions && readySourcesCount > 0 && !hasValidCachedQuestions,
  );

  const exampleQuestions = hasValidCachedQuestions
    ? cachedExampleQuestions
    : fetchedExampleQuestions;

  const cachedExampleQuestionsRef = useRef(cachedExampleQuestions);
  cachedExampleQuestionsRef.current = cachedExampleQuestions;
  const canShowExampleQuestionsRef = useRef(canShowExampleQuestions);
  canShowExampleQuestionsRef.current = canShowExampleQuestions;
  const readySourcesCountRef = useRef(readySourcesCount);
  readySourcesCountRef.current = readySourcesCount;

  const handleSummaryUpdated = useCallback(
    (event: { notebookId?: string; summary?: string; error?: string }) => {
      if (event?.notebookId !== notebookId) return;
      // Ignore failed summary notifications so we don't spam or clobber example questions.
      if (event.error?.trim() || !event.summary?.trim()) return;

      useFetch.clearCache(`notebooks/${notebookId}/example-questions`);
      const hadCache = Boolean(cachedExampleQuestionsRef.current);
      if (hadCache) {
        setCachedExampleQuestions(undefined);
      }

      // If there was no cached value, `immediate` didn't flip false->true, so trigger refetch explicitly.
      if (!hadCache && canShowExampleQuestionsRef.current && readySourcesCountRef.current > 0) {
        void refetchExampleQuestions(true);
      }
    },
    [notebookId, refetchExampleQuestions, setCachedExampleQuestions],
  );

  useRealtimeEvent("summary.updated", handleSummaryUpdated);
  const chatRootRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingMessageRef = useRef<string | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const inputObserverRef = useRef<ResizeObserver | null>(null);
  const [inputHeight, setInputHeight] = useState(0);
  const [extraBottomSpacer, setExtraBottomSpacer] = useState(0);
  const [pendingAlign, setPendingAlign] = useState(false);
  const scrollTargetRef = useRef<number | null>(null);
  const extraBottomSpacerRef = useRef(0);
  const savedScrollTopRef = useRef<number | null>(null);
  const anchorMessageIdRef = useRef<string | null>(null);

  const [conversationToMarkSeenId, setConversationToMarkSeenId] = useState<string | null>(null);

  const markAsSeenOptions = useMemo(
    () => ({
      method: "PATCH" as const,
      onSuccess: () => {
        if (conversationToMarkSeenId) {
          onConversationSeen?.(conversationToMarkSeenId);
        }
        setConversationToMarkSeenId(null);
      },
      onError: () => {
        setConversationToMarkSeenId(null);
      },
    }),
    [conversationToMarkSeenId, onConversationSeen],
  );

  useFetch<void>(
    `notebooks/${notebookId}/conversations/${conversationToMarkSeenId}/seen`,
    markAsSeenOptions,
    conversationToMarkSeenId !== null,
  );

  const markConversationSeen = useCallback(
    (id: string) => {
      onConversationSeen?.(id);
      setConversationToMarkSeenId(id);
    },
    [onConversationSeen],
  );

  useEffect(() => {
    extraBottomSpacerRef.current = extraBottomSpacer;
  }, [extraBottomSpacer]);

  const focusInput = useCallback(() => {
    const textarea = chatInputRef.current;
    if (!textarea || textarea.disabled) return;

    textarea.focus({ preventScroll: true });
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  const focusInputAfterRender = useCallback(() => {
    requestAnimationFrame(focusInput);
  }, [focusInput]);

  const inputContainerRef = useCallback((el: HTMLDivElement | null) => {
    if (inputObserverRef.current) {
      inputObserverRef.current.disconnect();
      inputObserverRef.current = null;
    }
    if (!el) {
      chatInputRef.current = null;
      return;
    }

    chatInputRef.current = el.querySelector<HTMLTextAreaElement>("#chat-input");
    setInputHeight(el.offsetHeight);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setInputHeight((entry.target as HTMLElement).offsetHeight);
      }
    });
    observer.observe(el);
    inputObserverRef.current = observer;
  }, []);

  const loadConversationOptions = useMemo(
    () => ({
      method: "GET" as const,
      skipCache: true,
      onSuccess: (data: ConversationMessages) => {
        const loadedMessages = mapConversationMessages(conversationToLoadId, data);

        setLoadConversationError(null);
        setExtraBottomSpacer(0);
        setPendingAlign(false);
        savedScrollTopRef.current = null;
        anchorMessageIdRef.current = null;
        setEditingMessageId(null);
        scrollTargetRef.current = null;

        setMessages(loadedMessages);
        setConversationId(conversationToLoadId);
        if (pendingConversationTitle) {
          setConversationTitle(pendingConversationTitle);
        }
        setMode(data.mode ?? defaultChatMode ?? "NORMAL");
        setIsBackendGenerating(data.status === "GENERATING");
        hasUnseenReplyRef.current = Boolean(data.hasUnseenReply);
        if (conversationToLoadId) {
          onConversationStateChange?.(conversationToLoadId, {
            status: data.status ?? "IDLE",
            hasUnseenReply: autoFocusRef.current ? false : Boolean(data.hasUnseenReply),
          });
        }
        if (data.hasUnseenReply && autoFocusRef.current && conversationToLoadId) {
          hasUnseenReplyRef.current = false;
          markConversationSeen(conversationToLoadId);
        }
        setConversationToLoadId(null);
        setPendingConversationTitle(null);
      },
      onError: (error: FetchError) => {
        console.error("Error loading conversation:", error.message);
        setLoadConversationError(error);
        setConversationToLoadId(null);
        setPendingConversationTitle(null);
      },
    }),
    [
      conversationToLoadId,
      pendingConversationTitle,
      defaultChatMode,
      markConversationSeen,
      onConversationStateChange,
    ],
  );

  const { loading: isLoadingConversation } = useFetch<ConversationMessages>(
    conversationToLoadId ? `notebooks/${notebookId}/conversations/${conversationToLoadId}` : "",
    loadConversationOptions,
    conversationToLoadId !== null,
  );

  const loadConversation = useCallback((selectedConversationId: string, title: string) => {
    setLoadConversationError(null);
    setConversationToLoadId(selectedConversationId);
    setPendingConversationTitle(title);
  }, []);

  const mountedRef = useRef(false);
  useEffect(() => {
    if (mountedRef.current) return;
    mountedRef.current = true;
    if (initialConversationId) {
      loadConversation(initialConversationId, initialConversationTitle ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSourceClick = (sourceId: string) => {
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(sourceId)) {
      console.warn("Invalid source ID format:", sourceId);
      return;
    }
    onSourceSelect?.(sourceId);
  };

  const streamingMessageIdRef = useRef<string | null>(null);
  const streamingUserMessageIdRef = useRef<string | null>(null);

  const {
    stream: streamChat,
    isStreaming: isChatLoading,
    abort: abortChatStream,
  } = useChatStream(`notebooks/${notebookId}/chat/stream`, {
    onConversation: (id) => {
      if (!conversationId) {
        setConversationId(id);
      }
      onConversationCreated?.(id);
    },
    onUserMessage: ({ id: userMessageId, siblingIds }) => {
      const userClientId = streamingUserMessageIdRef.current;
      if (!userClientId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === userClientId
            ? { ...m, messageId: userMessageId, siblingIds: siblingIds ?? m.siblingIds }
            : m,
        ),
      );
    },
    onStep: (step) => {
      const id = streamingMessageIdRef.current;
      if (!id) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== id) return m;
          const existing = (m.thinkingSteps ?? []).map((s) =>
            s.type === "text" && s.status === "running" && step.status === "running"
              ? { ...s, status: "done" as const }
              : s,
          );
          const idx = existing.findIndex((s) => s.id === step.id);
          let nextSteps: AgentStep[];
          if (idx >= 0) {
            const prevStep = existing[idx];
            const mergedDetail =
              step.type === "thought" && !step.detail && prevStep.detail
                ? prevStep.detail
                : step.detail;
            nextSteps = existing.map((s, i) => (i === idx ? { ...step, detail: mergedDetail } : s));
          } else {
            nextSteps = [...existing, step];
          }
          return { ...m, thinkingSteps: nextSteps };
        }),
      );
    },
    onThought: (stepId, delta) => {
      const id = streamingMessageIdRef.current;
      if (!id) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== id) return m;
          const existing = (m.thinkingSteps ?? []).map((s) =>
            s.type === "text" && s.status === "running" ? { ...s, status: "done" as const } : s,
          );
          const idx = existing.findIndex((s) => s.id === stepId);
          if (idx >= 0) {
            const nextSteps = existing.map((s, i) =>
              i === idx
                ? { ...s, detail: `${s.detail ?? ""}${delta}`, status: "running" as const }
                : s,
            );
            return { ...m, thinkingSteps: nextSteps };
          }
          const newStep: AgentStep = {
            id: stepId,
            type: "thought",
            title: "Thought",
            detail: delta,
            status: "running",
          };
          return { ...m, thinkingSteps: [...existing, newStep] };
        }),
      );
    },
    onToken: (chunk) => {
      const id = streamingMessageIdRef.current;
      if (!id) return;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== id) return m;
          const existing = (m.thinkingSteps ?? []).map((s) =>
            s.type === "thought" && s.status === "running" ? { ...s, status: "done" as const } : s,
          );
          const last = existing[existing.length - 1];
          let nextSteps: AgentStep[];
          if (last && last.type === "text") {
            nextSteps = [
              ...existing.slice(0, -1),
              { ...last, detail: `${last.detail ?? ""}${chunk}`, status: "running" as const },
            ];
          } else {
            nextSteps = [
              ...existing,
              {
                id: `text-${existing.length + 1}`,
                type: "text",
                title: "",
                detail: chunk,
                status: "running",
              },
            ];
          }
          return { ...m, text: m.text + chunk, thinkingSteps: nextSteps };
        }),
      );
    },
    onSources: (sources) => {
      const id = streamingMessageIdRef.current;
      if (!id) return;
      setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, citedSources: sources } : m)));
    },
    onTitle: (title) => {
      if (!conversationTitle) {
        setConversationTitle(title);
      }
      onTitleChange?.(title);
    },
    onDone: (result) => {
      const id = streamingMessageIdRef.current;
      const userClientId = streamingUserMessageIdRef.current;
      if (id || userClientId) {
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id === userClientId) {
              return {
                ...m,
                messageId: result?.userMessageId ?? m.messageId,
                siblingIds: result?.userSiblingIds ?? m.siblingIds,
              };
            }
            if (m.id === id) {
              return {
                ...m,
                messageId: result?.assistantMessageId ?? m.messageId,
                siblingIds: result?.assistantSiblingIds ?? m.siblingIds,
                isStreaming: false,
                thinkingDurationMs: result?.durationMs ?? m.thinkingDurationMs,
                thinkingSteps: m.thinkingSteps?.map((s) =>
                  s.status === "running" ? { ...s, status: "done" } : s,
                ),
              };
            }
            return m;
          }),
        );
      }
      pendingMessageRef.current = null;
      streamingMessageIdRef.current = null;
      streamingUserMessageIdRef.current = null;
      lastStreamFinishedAtRef.current = Date.now();
      setIsBackendGenerating(false);
      onConversationCompleted?.();
    },
    onError: (status, message) => {
      console.error("Error streaming chat:", status, message);
      const id = streamingMessageIdRef.current;
      const errorText =
        status === 0 && message?.trim() ? message.trim() : getHttpErrorMessage(status);
      if (id) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === id
              ? {
                  ...m,
                  text: errorText,
                  error: true,
                  isStreaming: false,
                }
              : m,
          ),
        );
      }
      streamingMessageIdRef.current = null;
      streamingUserMessageIdRef.current = null;
      lastStreamFinishedAtRef.current = Date.now();
      setIsBackendGenerating(false);
    },
  });

  const isBusy = isChatLoading || isBackendGenerating;

  const handleConversationUpdated = useCallback(
    (event: {
      notebookId?: string;
      conversationId?: string;
      title?: string;
      status?: string;
      hasUnseenReply?: boolean;
    }) => {
      if (event?.notebookId !== notebookId) return;
      if (!conversationId || event.conversationId !== conversationId) return;

      if (event.title && event.title !== conversationTitle) {
        setConversationTitle(event.title);
        onTitleChange?.(event.title);
      }

      if (event.status === "GENERATING") {
        setIsBackendGenerating(true);
        return;
      }

      if (event.status === "IDLE") {
        const wasBackgroundGenerating = isBackendGeneratingRef.current && !isChatLoading;
        const recentlyFinishedOwnStream = Date.now() - lastStreamFinishedAtRef.current < 3000;
        setIsBackendGenerating(false);

        if (event.hasUnseenReply) {
          hasUnseenReplyRef.current = true;
        }

        if (wasBackgroundGenerating && !recentlyFinishedOwnStream) {
          loadConversation(conversationId, event.title ?? conversationTitle ?? "");
        } else if (event.hasUnseenReply && autoFocusRef.current) {
          hasUnseenReplyRef.current = false;
          markConversationSeen(conversationId);
        }
      } else if (event.status === "FAILED") {
        const wasBackgroundGenerating = isBackendGeneratingRef.current && !isChatLoading;
        setIsBackendGenerating(false);
        if (wasBackgroundGenerating) {
          loadConversation(conversationId, event.title ?? conversationTitle ?? "");
        }
      }
    },
    [
      notebookId,
      conversationId,
      conversationTitle,
      isChatLoading,
      loadConversation,
      markConversationSeen,
      onTitleChange,
    ],
  );

  useRealtimeEvent("conversation.updated", handleConversationUpdated);

  useRealtimeReconnect(() => {
    if (isBackendGeneratingRef.current && !isChatLoading && conversationId) {
      loadConversation(conversationId, conversationTitle ?? "");
    }
  });

  useEffect(() => {
    if (
      autoFocus &&
      conversationId &&
      hasUnseenReplyRef.current &&
      !isBusy &&
      !isLoadingConversation
    ) {
      hasUnseenReplyRef.current = false;
      markConversationSeen(conversationId);
    }
  }, [autoFocus, conversationId, isBusy, isLoadingConversation, markConversationSeen]);

  useEffect(() => {
    if (!autoFocus || isBusy || isLoadingConversation) return;

    const frame = requestAnimationFrame(focusInput);
    return () => cancelAnimationFrame(frame);
  }, [autoFocus, isBusy, isLoadingConversation, conversationId, focusInput]);

  const handleCardClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;

      const target = event.target as HTMLElement;
      if (
        target.closest(
          "button, a, input, textarea, select, [contenteditable='true'], [role='button'], [role='textbox']",
        )
      ) {
        return;
      }
      if (!window.getSelection()?.isCollapsed) return;

      focusInput();
    },
    [focusInput],
  );

  const handleStreamChat = useCallback(
    async (overrideConversationId: string | null = conversationId) => {
      const aiMessageId = (Date.now() + 1).toString();
      streamingMessageIdRef.current = aiMessageId;
      const aiMessage: Message = {
        id: aiMessageId,
        text: "",
        sender: "ai",
        isStreaming: true,
        thinkingSteps: [],
      };
      setMessages((prev) => [...prev, aiMessage]);

      await streamChat({
        userInput: pendingMessageRef.current || "",
        conversationId: overrideConversationId,
        selectedSourceIds: readySelectedSourceIds,
        mode,
        responseDetail: responseDetail !== "balanced" ? responseDetail : undefined,
        customInstructions: customInstructions?.trim() ? customInstructions.trim() : undefined,
        reasoningEffort: reasoningEffort !== "low" ? reasoningEffort : undefined,
        webSearchEnabled: webSearchEnabled !== false,
      });
    },
    [
      conversationId,
      readySelectedSourceIds,
      streamChat,
      mode,
      responseDetail,
      customInstructions,
      reasoningEffort,
      webSearchEnabled,
    ],
  );

  const handleStopStream = useCallback(() => {
    abortChatStream();
    const id = streamingMessageIdRef.current;
    if (id) {
      setMessages((prev) =>
        prev.flatMap((m) => {
          if (m.id !== id) return [m];
          const hasContent = Boolean(m.text.trim()) || Boolean(m.thinkingSteps?.length);
          if (!hasContent) return [];
          return [
            {
              ...m,
              isStreaming: false,
              thinkingSteps: m.thinkingSteps?.map((s) =>
                s.status === "running" ? { ...s, status: "done" } : s,
              ),
            },
          ];
        }),
      );
    }
    streamingMessageIdRef.current = null;
    streamingUserMessageIdRef.current = null;
    lastStreamFinishedAtRef.current = Date.now();
    setIsBackendGenerating(false);
  }, [abortChatStream]);

  const handleSendMessage = async () => {
    if (!input.trim() || isBusy || isLoadingConversation || readySelectedSourceIds.length === 0) {
      return;
    }

    const userText = input.trim();
    const userMessage: Message = {
      id: Date.now().toString(),
      text: userText,
      sender: "user",
      selectedSourcesCount: readySelectedSourceIds.length,
    };

    setEditingMessageId(null);
    savedScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? null;
    anchorMessageIdRef.current = userMessage.id;
    setMessages((prevMessages) => [...prevMessages, userMessage]);
    setInput("");
    pendingMessageRef.current = userText;
    streamingUserMessageIdRef.current = userMessage.id;
    setPendingAlign(true);

    await handleStreamChat();
  };

  useEffect(() => {
    const trimmed = initialPrompt?.trim();
    if (!trimmed || initialConversationId) return;
    if (appliedPromptRef.current === trimmed) return;

    appliedPromptRef.current = trimmed;
    if (initialMode) {
      setMode(initialMode);
    }
    setInput(trimmed);
    focusInputAfterRender();
  }, [initialPrompt, initialMode, initialConversationId, focusInputAfterRender]);

  const handleInputKeyDown = useShortcut(
    "chat-send",
    () => {
      void handleSendMessage();
    },
    {
      enabled:
        !isBusy &&
        !isLoadingConversation &&
        !loadConversationError &&
        readySelectedSourceIds.length > 0 &&
        input.trim().length > 0,
    },
  );

  const handleStartEdit = useCallback(
    (messageIndex: number) => {
      if (isBusy) return;
      const target = messages[messageIndex];
      if (!target || target.sender !== "user") return;
      setEditingMessageId(target.id);
    },
    [isBusy, messages],
  );

  const handleCancelEdit = useCallback(() => {
    setEditingMessageId(null);
  }, []);

  const handleSubmitEdit = useCallback(
    async (messageIndex: number, newText: string) => {
      const trimmed = newText.trim();
      if (isBusy || !trimmed) return;
      const targetUserMessage = messages[messageIndex];
      if (!targetUserMessage || targetUserMessage.sender !== "user") return;

      setEditingMessageId(null);

      const effectiveSelectedCount =
        readySelectedSourceIds.length > 0
          ? readySelectedSourceIds.length
          : targetUserMessage.selectedSourcesCount;
      const updatedUserMessage: Message = {
        ...targetUserMessage,
        siblingIds: undefined,
        text: trimmed,
        selectedSourcesCount: effectiveSelectedCount,
      };

      const aiClientId = (Date.now() + 1).toString();
      streamingUserMessageIdRef.current = targetUserMessage.id;
      streamingMessageIdRef.current = aiClientId;
      pendingMessageRef.current = trimmed;

      savedScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? null;
      anchorMessageIdRef.current = targetUserMessage.id;
      setMessages((prev) => [
        ...prev.slice(0, messageIndex),
        updatedUserMessage,
        {
          id: aiClientId,
          text: "",
          sender: "ai",
          isStreaming: true,
          thinkingSteps: [],
        },
      ]);
      setPendingAlign(true);

      const preferences = {
        responseDetail: responseDetail !== "balanced" ? responseDetail : undefined,
        customInstructions: customInstructions?.trim() ? customInstructions.trim() : undefined,
        reasoningEffort: reasoningEffort !== "low" ? reasoningEffort : undefined,
        webSearchEnabled: webSearchEnabled !== false,
      };

      if (conversationId && targetUserMessage.messageId !== undefined) {
        await streamChat(
          {
            userInput: trimmed,
            selectedSourceIds: readySelectedSourceIds,
            mode,
            ...preferences,
          },
          {
            endpoint: `notebooks/${notebookId}/conversations/${conversationId}/messages/${targetUserMessage.messageId}/stream`,
            method: "PUT",
          },
        );
      } else {
        await streamChat({
          userInput: trimmed,
          conversationId,
          selectedSourceIds: readySelectedSourceIds,
          mode,
          ...preferences,
        });
      }
    },
    [
      isBusy,
      messages,
      readySelectedSourceIds,
      responseDetail,
      customInstructions,
      reasoningEffort,
      webSearchEnabled,
      conversationId,
      notebookId,
      mode,
      streamChat,
    ],
  );

  const regenerateAt = useCallback(
    async (aiIndex: number) => {
      if (isBusy) return;
      const targetAiMessage = messages[aiIndex];
      if (!targetAiMessage || targetAiMessage.sender !== "ai") return;

      let userIndex = -1;
      for (let i = aiIndex - 1; i >= 0; i--) {
        if (messages[i].sender === "user") {
          userIndex = i;
          break;
        }
      }
      if (userIndex < 0) return;

      const userMessage = messages[userIndex];
      setEditingMessageId(null);

      const effectiveSelectedCount =
        readySelectedSourceIds.length > 0
          ? readySelectedSourceIds.length
          : userMessage.selectedSourcesCount;
      const updatedUserMessage: Message = {
        ...userMessage,
        selectedSourcesCount: effectiveSelectedCount,
      };

      const aiClientId = (Date.now() + 1).toString();
      streamingUserMessageIdRef.current = userMessage.id;
      streamingMessageIdRef.current = aiClientId;
      pendingMessageRef.current = userMessage.text;

      savedScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? null;
      anchorMessageIdRef.current = userMessage.id;
      setMessages((prev) => [
        ...prev.slice(0, userIndex),
        updatedUserMessage,
        {
          id: aiClientId,
          text: "",
          sender: "ai",
          isStreaming: true,
          thinkingSteps: [],
        },
      ]);
      setPendingAlign(true);

      const preferences = {
        responseDetail: responseDetail !== "balanced" ? responseDetail : undefined,
        customInstructions: customInstructions?.trim() ? customInstructions.trim() : undefined,
        reasoningEffort: reasoningEffort !== "low" ? reasoningEffort : undefined,
        webSearchEnabled: webSearchEnabled !== false,
      };

      const targetBackendMessageId = targetAiMessage.messageId ?? userMessage.messageId;
      if (conversationId && targetBackendMessageId !== undefined) {
        await streamChat(
          {
            selectedSourceIds: readySelectedSourceIds,
            mode,
            ...preferences,
          },
          {
            endpoint: `notebooks/${notebookId}/conversations/${conversationId}/messages/${targetBackendMessageId}/regenerate/stream`,
            method: "POST",
          },
        );
      } else {
        await streamChat({
          userInput: userMessage.text,
          conversationId,
          selectedSourceIds: readySelectedSourceIds,
          mode,
          ...preferences,
        });
      }
    },
    [
      isBusy,
      messages,
      readySelectedSourceIds,
      responseDetail,
      customInstructions,
      reasoningEffort,
      webSearchEnabled,
      conversationId,
      notebookId,
      mode,
      streamChat,
    ],
  );

  const handleRetryFromError = useCallback(
    (messageIndex: number) => {
      void regenerateAt(messageIndex);
    },
    [regenerateAt],
  );

  const handleSelectVersion = useCallback(
    async (targetMessageId: number) => {
      if (!conversationId || isBusy || isSwitchingVersion) return;
      setIsSwitchingVersion(true);
      setEditingMessageId(null);
      try {
        const response = await appFetch(
          new URL(
            `notebooks/${notebookId}/conversations/${conversationId}/messages/${targetMessageId}/select`,
            BACKEND_BASE_URL,
          ).toString(),
          {
            method: "PATCH",
            headers: {
              Authorization: token?.token ? `Bearer ${token.token}` : "",
            },
          },
        );
        if (!response.ok) {
          throw new Error(`Failed to switch message version (${response.status})`);
        }
        const data = (await response.json()) as ConversationMessages;
        const nextMessages = mapConversationMessages(conversationId, data);
        const switchedIndex = nextMessages.findIndex((m) => m.messageId === targetMessageId);
        let anchorClientId: string | null = null;
        if (switchedIndex >= 0) {
          if (nextMessages[switchedIndex].sender === "user") {
            anchorClientId = nextMessages[switchedIndex].id;
          } else {
            for (let i = switchedIndex - 1; i >= 0; i--) {
              if (nextMessages[i].sender === "user") {
                anchorClientId = nextMessages[i].id;
                break;
              }
            }
          }
        }
        savedScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? null;
        anchorMessageIdRef.current = anchorClientId;
        setMessages(nextMessages);
        setPendingAlign(true);
      } catch (error) {
        console.error("Error switching message version:", error);
      } finally {
        setIsSwitchingVersion(false);
      }
    },
    [conversationId, isBusy, isSwitchingVersion, notebookId, token?.token],
  );

  const handleSaveAsNote = useCallback(
    async (content: string, messageIndex: number): Promise<boolean> => {
      const title = deriveNoteTitle(messages, messageIndex, content);
      try {
        const response = await appFetch(new URL("/notes", BACKEND_BASE_URL).toString(), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: token?.token ? `Bearer ${token.token}` : "",
          },
          body: JSON.stringify({
            notebookId,
            title,
            content,
          }),
        });
        if (!response.ok) {
          throw new Error(`Failed to save note (${response.status})`);
        }
        const createdNote = (await response.json()) as Note;
        useFetch.clearCache(`/notes?notebookId=${notebookId}`);
        onNoteCreated?.(createdNote);
        return true;
      } catch (error) {
        console.error("Error saving message as note:", error);
        return false;
      }
    },
    [messages, notebookId, onNoteCreated, token?.token],
  );

  const lastUserMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].sender === "user") return messages[i].id;
    }
    return null;
  }, [messages]);

  const lastUserMessageIdRef = useRef<string | null>(null);
  lastUserMessageIdRef.current = lastUserMessageId;

  const computeAlignMetrics = useCallback((currentSpacer: number) => {
    const container = scrollContainerRef.current;
    if (!container) return null;

    const anchorId = anchorMessageIdRef.current;
    let anchorElement: HTMLElement | null = anchorId
      ? container.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(anchorId)}"]`)
      : null;

    if (!anchorElement && lastUserMessageIdRef.current) {
      anchorElement = container.querySelector<HTMLElement>(
        `[data-message-id="${CSS.escape(lastUserMessageIdRef.current)}"]`,
      );
    }

    if (!anchorElement) {
      const userMessageElements = container.querySelectorAll<HTMLElement>('[data-sender="user"]');
      anchorElement = userMessageElements[userMessageElements.length - 1] ?? null;
    }
    if (!anchorElement) return null;

    const paddingTop = parseFloat(getComputedStyle(container).scrollPaddingTop) || 0;
    const target = Math.max(0, anchorElement.offsetTop - container.offsetTop - paddingTop);

    const contentHeight = container.scrollHeight - currentSpacer;
    const needed = Math.max(0, target - (contentHeight - container.clientHeight));

    return { target, needed };
  }, []);

  useLayoutEffect(() => {
    if (!pendingAlign) return;

    const metrics = computeAlignMetrics(extraBottomSpacer);
    if (!metrics) {
      setPendingAlign(false);
      return;
    }

    scrollTargetRef.current = metrics.target;

    if (metrics.needed !== extraBottomSpacer) {
      setExtraBottomSpacer(metrics.needed);
      return;
    }

    const container = scrollContainerRef.current;
    if (container && scrollTargetRef.current !== null) {
      if (savedScrollTopRef.current !== null) {
        container.scrollTo({ top: savedScrollTopRef.current, behavior: "instant" });
        savedScrollTopRef.current = null;
      }
      if (Math.abs(container.scrollTop - scrollTargetRef.current) > 1) {
        container.scrollTo({ top: scrollTargetRef.current, behavior: "smooth" });
      }
    }
    setPendingAlign(false);
  }, [pendingAlign, extraBottomSpacer, computeAlignMetrics]);

  const settleSpacer = useCallback(() => {
    const metrics = computeAlignMetrics(extraBottomSpacerRef.current);
    if (!metrics) return;
    if (metrics.needed !== extraBottomSpacerRef.current) {
      setExtraBottomSpacer(metrics.needed);
    }
  }, [computeAlignMetrics]);

  const streamStartedRef = useRef(false);
  useEffect(() => {
    if (isBusy) {
      streamStartedRef.current = true;
      return;
    }
    if (!streamStartedRef.current) return;
    streamStartedRef.current = false;
    settleSpacer();
  }, [isBusy, settleSpacer]);

  const isLearningMode = mode === "LEARNING";

  const isInputDisabled =
    isBusy ||
    isLoadingConversation ||
    Boolean(loadConversationError) ||
    readySelectedSourceIds.length === 0;

  const isExampleQuestionsAutoRegenerating = Boolean(
    isOverviewGenerating && (exampleQuestionsError || !exampleQuestions?.questions?.length),
  );

  const inputField = (
    <div
      ref={inputContainerRef}
      className="pointer-events-auto relative mx-auto my-6 flex w-[calc(100%-2rem)] max-w-2xl flex-col"
    >
      {canShowExampleQuestions && !isBusy && !isLoadingConversation && sourcesCount > 0 && (
        <ExampleQuestions
          exampleQuestionsError={exampleQuestionsError}
          skipExampleQuestionsFetch={false}
          isExampleQuestionsLoading={isExampleQuestionsLoading}
          isAutoRegenerating={isExampleQuestionsAutoRegenerating}
          readySourcesCount={readySourcesCount}
          pendingSourcesCount={pendingSourcesCount}
          exampleQuestions={exampleQuestions}
          refetchExampleQuestions={(forced) => {
            void refetchExampleQuestions(forced);
          }}
          onQuestionSelect={(q) => {
            setInput(q);
            focusInputAfterRender();
          }}
        />
      )}
      <div className="flex items-end gap-2">
        <ChatOptionsButton
          reasoningEffort={reasoningEffort}
          onReasoningEffortChange={setReasoningEffort}
          responseDetail={responseDetail}
          onResponseDetailChange={setResponseDetail}
          webSearchEnabled={webSearchEnabled}
          onWebSearchEnabledChange={setWebSearchEnabled}
          disabled={isBusy}
          onCloseFocus={focusInputAfterRender}
        />
        <div className="flex min-h-11 min-w-0 flex-1 items-end gap-2 rounded-xs border border-gray-300 bg-white py-1.5 pr-1.5 pl-3.5 shadow-xs transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 hover:border-gray-400 dark:border-gray-700 dark:bg-gray-900 dark:focus-within:border-blue-400 dark:focus-within:ring-blue-400/20 dark:hover:border-gray-600">
          <TextField
            id="chat-input"
            value={input}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setInput(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={
              sourcesCount === 0
                ? "Add sources to start chatting..."
                : readySourcesCount === 0
                  ? pendingSourcesCount > 0
                    ? "Waiting for sources to finish processing..."
                    : "Add a valid source to start chatting..."
                  : readySelectedSourceIds.length > 0
                    ? isLearningMode
                      ? `Ask to learn (${readySelectedSourceIds.length} source${readySelectedSourceIds.length !== 1 ? "s" : ""} selected)...`
                      : `Ask a question (${readySelectedSourceIds.length} source${readySelectedSourceIds.length !== 1 ? "s" : ""} selected)...`
                    : "Select sources to start chatting..."
            }
            className="my-0.75 min-h-0! min-w-0 flex-1 rounded-xs border-0 bg-transparent p-0 text-base leading-6 shadow-none transition-none focus:border-transparent focus:ring-0 dark:bg-transparent dark:focus:ring-0"
            disabled={isInputDisabled}
            autoFocus={autoFocus}
            minRows={1}
            maxRows={8}
            multiline
          />
          <Tooltip
            text={
              <div className="max-w-56 px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                    Learning mode
                  </span>
                  <span
                    className={cn(
                      "rounded-xs px-1.5 py-0.5 text-[10px] leading-none font-semibold tracking-wide uppercase",
                      isLearningMode
                        ? "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                        : "bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400",
                    )}
                  >
                    {isLearningMode ? "On" : "Off"}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  {isLearningMode
                    ? "Guiding you step by step. Click for direct answers."
                    : "Guides you step by step with Socratic questions."}
                </p>
              </div>
            }
            position="top"
            hideOnClick={false}
            className="flex shrink-0"
          >
            <button
              type="button"
              onClick={() => {
                setMode((prev) => (prev === "LEARNING" ? "NORMAL" : "LEARNING"));
                focusInputAfterRender();
              }}
              disabled={isBusy}
              aria-pressed={isLearningMode}
              aria-label={isLearningMode ? "Disable learning mode" : "Enable learning mode"}
              className={cn(
                "inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-xs border px-2 text-xs font-medium select-none",
                "transition-[background-color,border-color,color,box-shadow] duration-150",
                "focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:ring-blue-400/25",
                "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
                isLearningMode
                  ? "border-blue-200 bg-blue-50 text-blue-600 hover:border-blue-300 hover:bg-blue-100/70 active:bg-blue-100 dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-400 dark:hover:border-blue-500/50 dark:hover:bg-blue-950/80 dark:active:bg-blue-950"
                  : "border-transparent bg-transparent text-gray-500 hover:bg-gray-100 hover:text-gray-700 active:bg-gray-200/70 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200 dark:active:bg-gray-700",
              )}
            >
              <StudyIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Learning</span>
            </button>
          </Tooltip>
        </div>
        {isChatLoading ? (
          <Tooltip text="Stop generating" position="top" className="flex shrink-0">
            <IconButton
              icon={
                <svg viewBox="0 0 24 24" fill="currentColor" className="size-4.5">
                  <rect x="6" y="6" width="12" height="12" rx="1.5" />
                </svg>
              }
              onClick={handleStopStream}
              ariaLabel="Stop generating"
              size="md"
              className="size-11"
              variant="secondary"
            />
          </Tooltip>
        ) : (
          <Tooltip text="Send your question" position="top" className="flex shrink-0">
            <IconButton
              icon={<SendIcon className="size-4.5" />}
              onClick={handleSendMessage}
              disabled={isInputDisabled || !input.trim()}
              ariaLabel="Send your question"
              size="md"
              className="size-11 disabled:border-blue-300 disabled:bg-blue-300 disabled:text-white disabled:opacity-100 dark:disabled:border-blue-800 dark:disabled:bg-blue-900 dark:disabled:text-blue-400"
              variant="primary"
            />
          </Tooltip>
        )}
      </div>
    </div>
  );

  return (
    <div
      ref={chatRootRef}
      className="relative isolate flex h-full flex-col overflow-hidden"
      onClick={handleCardClick}
    >
      <DitherHalftoneBackground variant="chat" active={isBusy} interactionTargetRef={chatRootRef} />
      <div className="relative z-10 flex h-15 items-center px-4 pt-4 pb-3">
        <h2 className="flex min-w-0 flex-1 items-baseline gap-1.5">
          <span className="shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">
            Chat /{" "}
          </span>
          <span className="truncate text-lg font-semibold select-text">
            {conversationTitle || "New conversation"}
          </span>
        </h2>
      </div>
      <Divider className="relative z-10 my-0" />
      <div className="relative z-10 min-h-0 flex-1">
        {messages.length > 0 ? (
          <div
            ref={scrollContainerRef}
            className="absolute inset-0 scroll-pt-4 scrollbar-gutter-stable overflow-y-auto scroll-smooth px-4 py-4 md:px-6"
          >
            <div className="space-y-4 *:mx-auto *:max-w-3xl">
              <AnimatePresence initial={false} onExitComplete={settleSpacer}>
                {messages.map((message, index) => (
                  <ChatMessage
                    key={message.id}
                    message={message}
                    index={index}
                    showCitedSources={showCitedSources}
                    showThinking={showThinking}
                    autoExpandThinking={autoExpandThinking}
                    isEditing={!isBusy && !isSwitchingVersion && editingMessageId === message.id}
                    canEdit={!isBusy && !isSwitchingVersion}
                    canRegenerate={!isBusy && !isSwitchingVersion}
                    canSwitchVersion={!isBusy && !isSwitchingVersion}
                    onStartEdit={handleStartEdit}
                    onCancelEdit={handleCancelEdit}
                    onSubmitEdit={handleSubmitEdit}
                    onRegenerate={regenerateAt}
                    onSelectVersion={(targetId) => void handleSelectVersion(targetId)}
                    onRetryFromError={handleRetryFromError}
                    onSourceClick={handleSourceClick}
                    onSaveAsNote={handleSaveAsNote}
                  />
                ))}
              </AnimatePresence>
              {(isLoadingConversation || (isBackendGenerating && !isChatLoading)) && (
                <motion.div
                  initial={effectiveReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={effectiveReducedMotion ? undefined : { opacity: 0, scale: 0.9 }}
                  transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.2 }}
                  className="flex justify-start"
                >
                  <Spinner />
                </motion.div>
              )}
            </div>
            <div style={{ height: inputHeight + extraBottomSpacer + 48 }} className="shrink-0" />
          </div>
        ) : isLoadingConversation ? (
          <div className="flex size-full items-center justify-center">
            <Spinner />
          </div>
        ) : loadConversationError ? (
          <div className="flex size-full items-center justify-center px-6">
            <div className="flex w-full max-w-md flex-col items-start gap-3">
              <Alert
                variant="danger"
                message={
                  loadConversationError.status === 404
                    ? "This conversation couldn't be found. It may have been deleted."
                    : getHttpErrorMessage(loadConversationError.status)
                }
              />
              {loadConversationError.status !== 404 &&
                (conversationId || initialConversationId) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RestartIcon className="size-4" />}
                    onClick={() =>
                      loadConversation(
                        (conversationId || initialConversationId)!,
                        conversationTitle ?? initialConversationTitle ?? "",
                      )
                    }
                  >
                    Try again
                  </Button>
                )}
            </div>
          </div>
        ) : (
          <div
            className="absolute inset-0 flex overflow-y-auto px-4 pt-6 md:px-6"
            style={{ paddingBottom: inputHeight + 24 }}
          >
            <div className="m-auto w-full max-w-xl">
              {sourcesCount === 0 && (
                <div className="flex flex-col items-center px-4 pb-2 text-center">
                  <div className="mb-5 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
                    <div className="size-10 text-blue-500 dark:text-blue-400">
                      <LinkIcon />
                    </div>
                  </div>
                  <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                    No sources here yet
                  </h3>
                  <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                    Add sources to start chatting with them. Add web links, paste text, or search
                    the web.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 shrink-0">
        <div className="absolute inset-x-4 -top-12 bottom-0 bg-linear-to-t from-white from-50% to-transparent dark:from-gray-950/70 dark:from-50% dark:to-transparent" />
        {inputField}
      </div>
    </div>
  );
}
