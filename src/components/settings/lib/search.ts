import type { SettingsSectionId } from "@/contexts/SettingsContext";
import { SHORTCUT_CATEGORIES, SHORTCUTS } from "@/lib/shortcuts";

export const SETTINGS_IDS = {
  preferencesTheme: "preferences-theme",
  preferencesDisplay: "preferences-display",
  preferencesShowFolderNotebooks: "preferences-show-folder-notebooks",
  preferencesDensity: "preferences-density",
  preferencesDefaultSidebarPanel: "preferences-default-sidebar-panel",
  preferencesSidebarOnOpen: "preferences-sidebar-on-open",
  preferencesRestoreOpenTabs: "preferences-restore-open-tabs",
  preferencesSplitView: "preferences-split-view",
  preferencesMotion: "preferences-motion",
  preferencesReduceTransparency: "preferences-reduce-transparency",
  preferencesEnhancedFocus: "preferences-enhanced-focus",
  notificationsLearningTools: "notifications-learning-tools",
  notificationsSourceProcessing: "notifications-source-processing",
  notificationsChatResponses: "notifications-chat-responses",
  notificationsBackgroundOnly: "notifications-background-only",
  notificationsTest: "notifications-test",
  aiDefaultChatMode: "ai-default-chat-mode",
  aiResponseDetail: "ai-response-detail",
  aiCustomInstructions: "ai-custom-instructions",
  aiStarterQuestions: "ai-starter-questions",
  aiShowCitedSources: "ai-show-cited-sources",
  aiAutoOverview: "ai-auto-overview",
  aiAutoSelectNewSources: "ai-auto-select-new-sources",
  aiReasoningEffort: "ai-reasoning-effort",
  aiShowThinking: "ai-show-thinking",
  aiAutoExpandThinking: "ai-auto-expand-thinking",
  aiWebSearch: "ai-web-search",
  aiAutoAdvanceFlashcards: "ai-auto-advance-flashcards",
  shortcuts: "shortcuts",
  accountChangeName: "account-change-name",
  accountSignOut: "account-sign-out",
  accountDelete: "account-delete",
  sessionsActive: "sessions-active",
  sessionsSignOutOthers: "sessions-sign-out-others",
} as const;

export function getShortcutSettingId(shortcutId: string): string {
  return `shortcut-${shortcutId}`;
}

export const SETTINGS_SECTION_LABELS: Record<SettingsSectionId, string> = {
  preferences: "Preferences",
  notifications: "Notifications",
  ai: "AI",
  shortcuts: "Shortcuts",
  account: "Account",
  sessions: "Sessions",
};

export interface SettingsSearchEntry {
  id: string;
  section: SettingsSectionId;
  group: string;
  title: string;
  description: string;
  keywords?: readonly string[];
}

const BASE_SETTINGS_SEARCH_ENTRIES: SettingsSearchEntry[] = [
  {
    id: SETTINGS_IDS.preferencesTheme,
    section: "preferences",
    group: "Theme",
    title: "Theme",
    description: "Choose how Escruta looks on this device.",
    keywords: ["appearance", "system", "light", "dark", "color scheme", "mode"],
  },
  {
    id: SETTINGS_IDS.preferencesDisplay,
    section: "preferences",
    group: "Display",
    title: "Display",
    description: "Choose how notebooks are displayed across the application.",
    keywords: ["view mode", "grid", "list", "layout", "notebooks", "cards", "rows"],
  },
  {
    id: SETTINGS_IDS.preferencesShowFolderNotebooks,
    section: "preferences",
    group: "Display",
    title: "Show notebooks in folders on Home",
    description:
      "Include notebooks that belong to a folder in the Home notebooks list. Turn off to only show notebooks outside of folders.",
    keywords: ["folders", "notebooks", "home", "hide", "include"],
  },
  {
    id: SETTINGS_IDS.preferencesDensity,
    section: "preferences",
    group: "Density",
    title: "Density",
    description: "Adjust the spacing of lists, cards, and controls across the application.",
    keywords: ["compact", "comfortable", "spacious", "spacing", "size", "layout"],
  },
  {
    id: SETTINGS_IDS.preferencesDefaultSidebarPanel,
    section: "preferences",
    group: "Workspace",
    title: "Default sidebar panel",
    description: "Choose which section is active when you open a notebook.",
    keywords: [
      "overview",
      "history",
      "conversations",
      "sources",
      "notes",
      "tools",
      "sidebar",
      "tab",
      "panel",
      "default",
    ],
  },
  {
    id: SETTINGS_IDS.preferencesSidebarOnOpen,
    section: "preferences",
    group: "Workspace",
    title: "Sidebar on open",
    description: "Remember the last collapsed state or always start expanded or collapsed.",
    keywords: ["sidebar", "expanded", "collapsed", "remember", "last state", "panel"],
  },
  {
    id: SETTINGS_IDS.preferencesRestoreOpenTabs,
    section: "preferences",
    group: "Workspace",
    title: "Restore open tabs",
    description: "Reopen your previous tabs and split layout when returning to a notebook.",
    keywords: ["tabs", "split layout", "reopen", "return", "workspace"],
  },
  {
    id: SETTINGS_IDS.preferencesSplitView,
    section: "preferences",
    group: "Workspace",
    title: "Open content in split view",
    description:
      "Automatically open sources, notes, and learning tools in a right pane beside your active tab.",
    keywords: [
      "split",
      "pane",
      "right pane",
      "sources",
      "notes",
      "learning tools",
      "auto split",
      "sidebar",
    ],
  },
  {
    id: SETTINGS_IDS.preferencesMotion,
    section: "preferences",
    group: "Accessibility & Motion",
    title: "Motion",
    description:
      "Choose how animations and transitions behave, or reduce motion across the application.",
    keywords: [
      "animations",
      "transitions",
      "accessibility",
      "system",
      "full",
      "reduced",
      "minimal",
    ],
  },
  {
    id: SETTINGS_IDS.preferencesReduceTransparency,
    section: "preferences",
    group: "Accessibility & Motion",
    title: "Reduce transparency",
    description: "Disable backdrop blur on modals, tooltips, and overlays for sharper contrast.",
    keywords: ["blur", "backdrop", "contrast", "modals", "tooltips", "overlays", "transparency"],
  },
  {
    id: SETTINGS_IDS.preferencesEnhancedFocus,
    section: "preferences",
    group: "Accessibility & Motion",
    title: "Enhanced focus outlines",
    description: "Display stronger high-contrast outlines when navigating with the keyboard.",
    keywords: ["focus", "keyboard navigation", "outline", "high contrast", "accessibility"],
  },

  {
    id: SETTINGS_IDS.notificationsLearningTools,
    section: "notifications",
    group: "Notifications",
    title: "Learning tools",
    description:
      "Study guides, flashcards, mind maps, and questionnaires when generation finishes or fails.",
    keywords: ["study guides", "flashcards", "mind maps", "questionnaires", "generation"],
  },
  {
    id: SETTINGS_IDS.notificationsSourceProcessing,
    section: "notifications",
    group: "Notifications",
    title: "Source processing",
    description: "When sources finish processing or fail to process or summarize.",
    keywords: ["sources", "processing", "summarize", "fail"],
  },
  {
    id: SETTINGS_IDS.notificationsChatResponses,
    section: "notifications",
    group: "Notifications",
    title: "Chat responses",
    description: "When a reply finishes or fails in a conversation.",
    keywords: ["chat", "replies", "conversation", "assistant"],
  },
  {
    id: SETTINGS_IDS.notificationsBackgroundOnly,
    section: "notifications",
    group: "Notifications",
    title: "Only when app is in background",
    description: "Send notifications only when the Escruta window isn't focused.",
    keywords: ["unfocused", "focus", "background", "window", "only"],
  },
  {
    id: SETTINGS_IDS.notificationsTest,
    section: "notifications",
    group: "Notifications",
    title: "Test notification",
    description: "Check that your operating system displays notifications from Escruta.",
    keywords: ["test", "send", "check", "alert", "notification"],
  },

  {
    id: SETTINGS_IDS.aiDefaultChatMode,
    section: "ai",
    group: "Chat & Assistant",
    title: "Default chat mode",
    description: "Set the default tutoring style used in new conversations.",
    keywords: ["normal", "learning", "tutor", "socratic", "chat", "mode", "assistant"],
  },
  {
    id: SETTINGS_IDS.aiResponseDetail,
    section: "ai",
    group: "Chat & Assistant",
    title: "Response detail",
    description: "Adjust how concise or thorough assistant answers should be by default.",
    keywords: ["concise", "balanced", "detailed", "length", "verbosity", "answers"],
  },
  {
    id: SETTINGS_IDS.aiCustomInstructions,
    section: "ai",
    group: "Chat & Assistant",
    title: "Custom instructions",
    description:
      "Optional guidance appended to chat prompts without overriding source grounding or citations.",
    keywords: ["prompt", "guidance", "personalize", "assistant", "chat"],
  },
  {
    id: SETTINGS_IDS.aiStarterQuestions,
    section: "ai",
    group: "Sources & Citations",
    title: "Suggested starter questions",
    description: "Show AI-generated starter questions above the input in empty conversations.",
    keywords: ["example questions", "prompts", "suggestions", "empty conversations", "starter"],
  },
  {
    id: SETTINGS_IDS.aiShowCitedSources,
    section: "ai",
    group: "Sources & Citations",
    title: "Show cited sources",
    description:
      "Display inline citation links and a cited sources toggle in assistant message actions.",
    keywords: ["citations", "references", "inline", "assistant message"],
  },
  {
    id: SETTINGS_IDS.aiAutoOverview,
    section: "ai",
    group: "Sources & Citations",
    title: "Auto-generate notebook overview",
    description:
      "Automatically generate or refresh the overview summary when sources finish processing.",
    keywords: ["overview", "summary", "automatic", "generate", "notebook", "sources"],
  },
  {
    id: SETTINGS_IDS.aiAutoSelectNewSources,
    section: "ai",
    group: "Sources & Citations",
    title: "Auto-select new sources",
    description:
      "Automatically select a source once it finishes processing and becomes ready to use.",
    keywords: ["sources", "select", "selected", "automatic", "new", "checkbox", "context"],
  },
  {
    id: SETTINGS_IDS.aiReasoningEffort,
    section: "ai",
    group: "Agent Reasoning",
    title: "Reasoning effort",
    description: "Control how deeply the assistant thinks and how many search steps it can take.",
    keywords: ["low", "medium", "high", "thinking", "depth", "search steps", "agent"],
  },
  {
    id: SETTINGS_IDS.aiShowThinking,
    section: "ai",
    group: "Agent Reasoning",
    title: "Show agent thinking & steps",
    description:
      "Display the model's reasoning process and source search steps during conversations.",
    keywords: ["reasoning process", "thinking", "steps", "agent"],
  },
  {
    id: SETTINGS_IDS.aiAutoExpandThinking,
    section: "ai",
    group: "Agent Reasoning",
    title: "Auto-expand thinking while generating",
    description:
      "Automatically expand thinking blocks while generating a response. Turn off to keep them collapsed unless opened manually.",
    keywords: ["thinking", "reasoning", "expand", "collapse", "generating"],
  },
  {
    id: SETTINGS_IDS.aiWebSearch,
    section: "ai",
    group: "Web Research",
    title: "Web search",
    description:
      "Allow the assistant to search the web and read external pages during conversations. Notebook sources remain the primary grounding.",
    keywords: ["internet", "external", "research", "browse", "online", "web"],
  },
  {
    id: SETTINGS_IDS.aiAutoAdvanceFlashcards,
    section: "ai",
    group: "Learning Tools",
    title: "Auto-advance flashcards",
    description: "Automatically move to the next card after marking a flashcard as known.",
    keywords: ["flashcards", "next card", "known", "study", "learning tools"],
  },

  {
    id: SETTINGS_IDS.shortcuts,
    section: "shortcuts",
    group: "Shortcuts",
    title: "Keyboard shortcuts",
    description:
      "Browse every shortcut available. Combinations adapt automatically to your operating system.",
    keywords: ["shortcuts", "keys", "hotkeys", "keybindings", "bindings", "keyboard"],
  },

  {
    id: SETTINGS_IDS.accountChangeName,
    section: "account",
    group: "Profile",
    title: "Change name",
    description: "Update your profile name associated with this account.",
    keywords: ["profile", "name", "username", "account"],
  },
  {
    id: SETTINGS_IDS.accountSignOut,
    section: "account",
    group: "Session",
    title: "Sign out",
    description: "End your current session on this device.",
    keywords: ["logout", "log out", "session", "account"],
  },
  {
    id: SETTINGS_IDS.accountDelete,
    section: "account",
    group: "Danger zone",
    title: "Delete account",
    description: "Permanently delete your account and all associated data.",
    keywords: ["danger zone", "remove account", "erase", "data", "permanent"],
  },

  {
    id: SETTINGS_IDS.sessionsActive,
    section: "sessions",
    group: "Devices",
    title: "Active sessions",
    description:
      "Devices currently signed in to your account. Revoke any session you don't recognize.",
    keywords: ["devices", "sessions", "signed in", "revoke", "security", "login"],
  },
  {
    id: SETTINGS_IDS.sessionsSignOutOthers,
    section: "sessions",
    group: "Security",
    title: "Sign out other sessions",
    description: "Sign out of every other session if you notice unfamiliar activity.",
    keywords: ["revoke sessions", "devices", "security", "logout", "all other sessions"],
  },
];

const SHORTCUT_CATEGORY_TITLES = new Map(
  SHORTCUT_CATEGORIES.map((category) => [category.id, category.title]),
);

function shortcutKeywords(keys: readonly string[]): string[] {
  return keys.flatMap((key) => {
    if (key === "Mod") return ["mod", "ctrl", "cmd", "command"];
    if (key === "Alt") return ["alt", "option"];
    if (key === "Ctrl") return ["ctrl", "control"];
    return [key];
  });
}

const SHORTCUT_SEARCH_ENTRIES: SettingsSearchEntry[] = SHORTCUTS.map((shortcut) => ({
  id: getShortcutSettingId(shortcut.id),
  section: "shortcuts",
  group: SHORTCUT_CATEGORY_TITLES.get(shortcut.category) ?? "Shortcuts",
  title: shortcut.label,
  description: shortcut.description,
  keywords: [...shortcutKeywords(shortcut.keys), ...shortcutKeywords(shortcut.alternateKeys ?? [])],
}));

export const SETTINGS_SEARCH_ENTRIES: readonly SettingsSearchEntry[] = [
  ...BASE_SETTINGS_SEARCH_ENTRIES,
  ...SHORTCUT_SEARCH_ENTRIES,
];

function normalizeSearchValue(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function tokenizeSettingsQuery(query: string): string[] {
  return normalizeSearchValue(query)
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function entryHaystack(entry: SettingsSearchEntry): string {
  return normalizeSearchValue(
    [
      entry.title,
      entry.description,
      entry.group,
      SETTINGS_SECTION_LABELS[entry.section],
      ...(entry.keywords ?? []),
    ].join(" "),
  );
}

export function searchSettings(query: string): SettingsSearchEntry[] {
  const tokens = tokenizeSettingsQuery(query);
  if (tokens.length === 0) return [];

  const phrase = tokens.join(" ");
  const scoredEntries: { entry: SettingsSearchEntry; score: number; index: number }[] = [];

  SETTINGS_SEARCH_ENTRIES.forEach((entry, index) => {
    const haystack = entryHaystack(entry);
    if (!tokens.every((token) => haystack.includes(token))) return;

    const title = normalizeSearchValue(entry.title);
    const description = normalizeSearchValue(entry.description);
    const group = normalizeSearchValue(entry.group);
    const section = normalizeSearchValue(SETTINGS_SECTION_LABELS[entry.section]);
    const keywords = normalizeSearchValue((entry.keywords ?? []).join(" "));

    let score = 0;
    if (title === phrase) score += 1000;
    else if (title.startsWith(phrase)) score += 700;
    else if (title.includes(phrase)) score += 500;
    if (tokens.every((token) => title.includes(token))) score += 150;
    if (tokens.some((token) => title.startsWith(token))) score += 80;
    if (group.includes(phrase) || section.includes(phrase)) score += 60;

    for (const token of tokens) {
      if (title.includes(token)) score += 20;
      else if (keywords.includes(token)) score += 10;
      else if (group.includes(token) || section.includes(token)) score += 5;
      else if (description.includes(token)) score += 2;
    }

    scoredEntries.push({ entry, score, index });
  });

  return scoredEntries
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ entry }) => entry);
}
