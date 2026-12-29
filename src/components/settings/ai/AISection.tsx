import { useId } from "react";

import { ChatIcon, StudyIcon } from "@/components/icons";
import { Button, RadioGroup, Select, TextField } from "@/components/ui";
import { useStoredValue } from "@/hooks";
import type { ChatMode } from "@/interfaces";
import { cn } from "@/lib/utils";

import {
  AI_AUTO_ADVANCE_FLASHCARDS_KEY,
  AI_AUTO_OVERVIEW_KEY,
  AI_AUTO_SELECT_NEW_SOURCES_KEY,
  AI_CUSTOM_INSTRUCTIONS_KEY,
  AI_DEFAULT_CHAT_MODE_KEY,
  AI_MAX_CUSTOM_INSTRUCTIONS_LENGTH,
  AI_REASONING_EFFORT_KEY,
  AI_RESPONSE_DETAIL_KEY,
  AI_SHOW_CITED_SOURCES_KEY,
  AI_SHOW_EXAMPLE_QUESTIONS_KEY,
  AI_SHOW_THINKING_KEY,
  AI_AUTO_EXPAND_THINKING_KEY,
  AI_WEB_SEARCH_ENABLED_KEY,
  CHAT_MODE_OPTIONS,
  DEFAULT_AI_SETTINGS,
  REASONING_EFFORT_OPTIONS,
  RESPONSE_DETAIL_OPTIONS,
  type ReasoningEffort,
  type ResponseDetail,
} from "../lib/ai";
import { SETTINGS_IDS } from "../lib/search";
import { PreferenceOptionButton, SelectionIndicator } from "../preferences/PreferenceCard";
import {
  SettingsDivider,
  SettingsGroup,
  SettingsSection,
  SettingsSwitchRow,
} from "../shared/SettingsSection";

const CHAT_MODE_ICONS: Record<ChatMode, React.ReactNode> = {
  NORMAL: <ChatIcon className="size-4" />,
  LEARNING: <StudyIcon className="size-4" />,
};

export function AISection() {
  const instructionsId = useId();

  const { value: defaultChatMode, setValue: setDefaultChatMode } = useStoredValue<ChatMode>(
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
  const { value: customInstructions, setValue: setCustomInstructions } = useStoredValue<string>(
    AI_CUSTOM_INSTRUCTIONS_KEY,
    DEFAULT_AI_SETTINGS.customInstructions,
  );
  const { value: showExampleQuestions, setValue: setShowExampleQuestions } =
    useStoredValue<boolean>(
      AI_SHOW_EXAMPLE_QUESTIONS_KEY,
      DEFAULT_AI_SETTINGS.showExampleQuestions,
    );
  const { value: showCitedSources, setValue: setShowCitedSources } = useStoredValue<boolean>(
    AI_SHOW_CITED_SOURCES_KEY,
    DEFAULT_AI_SETTINGS.showCitedSources,
  );
  const { value: showThinking, setValue: setShowThinking } = useStoredValue<boolean>(
    AI_SHOW_THINKING_KEY,
    DEFAULT_AI_SETTINGS.showThinking,
  );
  const { value: autoExpandThinking, setValue: setAutoExpandThinking } = useStoredValue<boolean>(
    AI_AUTO_EXPAND_THINKING_KEY,
    DEFAULT_AI_SETTINGS.autoExpandThinking,
  );
  const { value: autoGenerateOverview, setValue: setAutoGenerateOverview } =
    useStoredValue<boolean>(AI_AUTO_OVERVIEW_KEY, DEFAULT_AI_SETTINGS.autoGenerateOverview);
  const { value: autoSelectNewSources, setValue: setAutoSelectNewSources } =
    useStoredValue<boolean>(
      AI_AUTO_SELECT_NEW_SOURCES_KEY,
      DEFAULT_AI_SETTINGS.autoSelectNewSources,
    );
  const { value: autoAdvanceFlashcards, setValue: setAutoAdvanceFlashcards } =
    useStoredValue<boolean>(
      AI_AUTO_ADVANCE_FLASHCARDS_KEY,
      DEFAULT_AI_SETTINGS.autoAdvanceFlashcards,
    );
  const { value: webSearchEnabled, setValue: setWebSearchEnabled } = useStoredValue<boolean>(
    AI_WEB_SEARCH_ENABLED_KEY,
    DEFAULT_AI_SETTINGS.webSearchEnabled,
  );

  const normalizedInstructions = customInstructions ?? "";

  return (
    <SettingsSection
      title="AI"
      description="Configure how the assistant responds, cites your sources, and supports your study workflow."
      className="gap-6"
    >
      <SettingsGroup
        title="Chat & Assistant"
        description="Set the default tutoring style, response detail, and instructions used in new conversations."
      >
        <div data-setting-id={SETTINGS_IDS.aiDefaultChatMode} data-setting-highlight="block">
          <RadioGroup
            value={defaultChatMode}
            onChange={setDefaultChatMode}
            ariaLabel="Default chat mode"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          >
            {CHAT_MODE_OPTIONS.map((option) => {
              const isSelected = defaultChatMode === option.value;
              return (
                <PreferenceOptionButton key={option.value} value={option.value} className="gap-3">
                  <div className="flex w-full items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-xs transition-colors duration-200",
                          isSelected
                            ? "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400"
                            : "bg-gray-100 text-gray-500 group-hover:bg-blue-100/70 group-hover:text-blue-600 dark:bg-gray-800 dark:text-gray-400 dark:group-hover:bg-gray-700 dark:group-hover:text-gray-200",
                        )}
                      >
                        {CHAT_MODE_ICONS[option.value]}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={cn(
                            "text-sm font-semibold transition-colors",
                            isSelected
                              ? "text-blue-700 dark:text-blue-300"
                              : "text-gray-900 dark:text-gray-100",
                          )}
                        >
                          {option.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                          {option.description}
                        </p>
                      </div>
                    </div>
                    <SelectionIndicator selected={isSelected} className="mt-0.5" />
                  </div>
                </PreferenceOptionButton>
              );
            })}
          </RadioGroup>
        </div>

        <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
          <div
            data-setting-id={SETTINGS_IDS.aiResponseDetail}
            className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Response detail
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                Adjust how concise or thorough assistant answers should be by default.
              </p>
            </div>
            <div className="shrink-0 self-start sm:self-center">
              <Select
                variant="compact"
                size="sm"
                align="right"
                options={RESPONSE_DETAIL_OPTIONS}
                value={responseDetail}
                onChange={setResponseDetail}
                ariaLabel="Response detail"
              />
            </div>
          </div>

          <div
            data-setting-id={SETTINGS_IDS.aiCustomInstructions}
            className="flex flex-col gap-2.5 px-4 py-3.5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <label
                  htmlFor={instructionsId}
                  className="text-sm font-medium text-gray-900 dark:text-gray-100"
                >
                  Custom instructions
                </label>
                <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  Optional guidance appended to chat prompts without overriding source grounding or
                  citations.
                </p>
              </div>
              {normalizedInstructions.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCustomInstructions("")}
                  className="shrink-0"
                >
                  Clear
                </Button>
              )}
            </div>

            <TextField
              id={instructionsId}
              value={normalizedInstructions}
              onChange={(e) =>
                setCustomInstructions(e.target.value.slice(0, AI_MAX_CUSTOM_INSTRUCTIONS_LENGTH))
              }
              placeholder="e.g., Use concrete examples, define technical terms briefly, and end with a quick takeaway."
              multiline
              minRows={2}
              maxRows={5}
              className="text-sm"
            />
            <div className="flex justify-end">
              <span className="text-xs text-gray-400 dark:text-gray-500">
                {normalizedInstructions.length} / {AI_MAX_CUSTOM_INSTRUCTIONS_LENGTH}
              </span>
            </div>
          </div>
        </div>
      </SettingsGroup>

      <SettingsDivider />

      <SettingsGroup
        title="Sources & Citations"
        description="Control starter prompts, citation badges, and automatic summaries inside notebooks."
      >
        <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
          <SettingsSwitchRow
            title="Suggested starter questions"
            description="Show AI-generated starter questions above the input in empty conversations."
            checked={showExampleQuestions}
            onChange={setShowExampleQuestions}
            settingId={SETTINGS_IDS.aiStarterQuestions}
          />

          <SettingsSwitchRow
            title="Show cited sources"
            description="Display inline citation links and a cited sources toggle in assistant message actions."
            checked={showCitedSources}
            onChange={setShowCitedSources}
            settingId={SETTINGS_IDS.aiShowCitedSources}
          />

          <SettingsSwitchRow
            title="Auto-generate notebook overview"
            description="Automatically generate or refresh the overview summary when sources finish processing."
            checked={autoGenerateOverview}
            onChange={setAutoGenerateOverview}
            settingId={SETTINGS_IDS.aiAutoOverview}
          />

          <SettingsSwitchRow
            title="Auto-select new sources"
            description="Automatically select a source once it finishes processing and becomes ready to use."
            checked={autoSelectNewSources}
            onChange={setAutoSelectNewSources}
            settingId={SETTINGS_IDS.aiAutoSelectNewSources}
          />
        </div>
      </SettingsGroup>

      <SettingsDivider />

      <SettingsGroup
        title="Agent Reasoning"
        description="Control how the assistant's reasoning process and search steps are displayed."
      >
        <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
          <div
            data-setting-id={SETTINGS_IDS.aiReasoningEffort}
            className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                Reasoning effort
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                Control how deeply the assistant thinks and how many search steps it can take.
              </p>
            </div>
            <div className="shrink-0 self-start sm:self-center">
              <Select
                variant="compact"
                size="sm"
                align="right"
                options={REASONING_EFFORT_OPTIONS.map(({ value, label }) => ({ value, label }))}
                value={reasoningEffort}
                onChange={setReasoningEffort}
                ariaLabel="Reasoning effort"
              />
            </div>
          </div>

          <SettingsSwitchRow
            title="Show agent thinking & steps"
            description="Display the model's reasoning process and source search steps during conversations."
            checked={showThinking}
            onChange={setShowThinking}
            settingId={SETTINGS_IDS.aiShowThinking}
          />

          <SettingsSwitchRow
            title="Auto-expand thinking while generating"
            description="Automatically expand thinking blocks while generating a response. Turn off to keep them collapsed unless opened manually."
            checked={autoExpandThinking}
            onChange={setAutoExpandThinking}
            disabled={!showThinking}
            settingId={SETTINGS_IDS.aiAutoExpandThinking}
          />
        </div>
      </SettingsGroup>

      <SettingsDivider />

      <SettingsGroup
        title="Web Research"
        description="Control whether the assistant can go beyond your notebook sources by searching the public web."
      >
        <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
          <SettingsSwitchRow
            title="Web search"
            description="Allow the assistant to search the web and read external pages during conversations. Notebook sources remain the primary grounding."
            checked={webSearchEnabled}
            onChange={setWebSearchEnabled}
            settingId={SETTINGS_IDS.aiWebSearch}
          />
        </div>
      </SettingsGroup>

      <SettingsDivider />

      <SettingsGroup
        title="Learning Tools"
        description="Customize how generated study tools behave during review sessions."
      >
        <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
          <SettingsSwitchRow
            title="Auto-advance flashcards"
            description="Automatically move to the next card after marking a flashcard as known."
            checked={autoAdvanceFlashcards}
            onChange={setAutoAdvanceFlashcards}
            settingId={SETTINGS_IDS.aiAutoAdvanceFlashcards}
          />
        </div>
      </SettingsGroup>
    </SettingsSection>
  );
}
