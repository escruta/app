import type { ChatMode } from "@/interfaces";

export type ResponseDetail = "concise" | "balanced" | "detailed";
export type ReasoningEffort = "low" | "medium" | "high";

export const AI_DEFAULT_CHAT_MODE_KEY = "aiDefaultChatMode";
export const AI_RESPONSE_DETAIL_KEY = "aiResponseDetail";
export const AI_REASONING_EFFORT_KEY = "aiReasoningEffort";
export const AI_CUSTOM_INSTRUCTIONS_KEY = "aiCustomInstructions";
export const AI_SHOW_EXAMPLE_QUESTIONS_KEY = "aiShowExampleQuestions";
export const AI_SHOW_CITED_SOURCES_KEY = "aiShowCitedSources";
export const AI_SHOW_THINKING_KEY = "aiShowThinking";
export const AI_AUTO_EXPAND_THINKING_KEY = "aiAutoExpandThinking";
export const AI_AUTO_OVERVIEW_KEY = "aiAutoOverview";
export const AI_AUTO_SELECT_NEW_SOURCES_KEY = "aiAutoSelectNewSources";
export const AI_AUTO_ADVANCE_FLASHCARDS_KEY = "aiAutoAdvanceFlashcards";
export const AI_WEB_SEARCH_ENABLED_KEY = "aiWebSearchEnabled";

export const AI_MAX_CUSTOM_INSTRUCTIONS_LENGTH = 500;

export const CHAT_MODE_OPTIONS: {
  value: ChatMode;
  label: string;
  description: string;
}[] = [
  {
    value: "NORMAL",
    label: "Normal",
    description: "Direct, clear answers grounded in your sources",
  },
  {
    value: "LEARNING",
    label: "Learning",
    description: "Socratic tutor that guides you step by step",
  },
];

export const RESPONSE_DETAIL_OPTIONS: { value: ResponseDetail; label: string }[] = [
  { value: "concise", label: "Concise" },
  { value: "balanced", label: "Balanced" },
  { value: "detailed", label: "Detailed" },
];

export const REASONING_EFFORT_OPTIONS: {
  value: ReasoningEffort;
  label: string;
  description: string;
}[] = [
  {
    value: "low",
    label: "Low",
    description: "Fast responses with concise reasoning and fewer searches.",
  },
  {
    value: "medium",
    label: "Medium",
    description: "Balanced depth and speed for multi-source questions.",
  },
  {
    value: "high",
    label: "High",
    description: "Deeper reasoning and more search steps for complex questions.",
  },
];

export const DEFAULT_AI_SETTINGS = {
  defaultChatMode: "NORMAL" as ChatMode,
  responseDetail: "balanced" as ResponseDetail,
  reasoningEffort: "low" as ReasoningEffort,
  customInstructions: "",
  showExampleQuestions: true,
  showCitedSources: true,
  showThinking: true,
  autoExpandThinking: true,
  autoGenerateOverview: true,
  autoSelectNewSources: true,
  autoAdvanceFlashcards: true,
  webSearchEnabled: true,
};
