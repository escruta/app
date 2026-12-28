import { useEffect, useState } from "react";

import { BellIcon, CheckIcon, CloseIcon } from "@/components/icons";
import { Button, Spinner } from "@/components/ui";
import { useNotifications } from "@/hooks/useNotifications";

import { SETTINGS_IDS } from "../lib/search";
import { SettingsSection, SettingsSwitchRow } from "../shared/SettingsSection";

type TestButtonState = "idle" | "sending" | "sent" | "error";

export function NotificationsSection() {
  const { settings, updateSettings, sendTestNotification } = useNotifications();

  const [testState, setTestState] = useState<TestButtonState>("idle");

  useEffect(() => {
    if (testState !== "sent" && testState !== "error") return;
    const timeout = window.setTimeout(() => setTestState("idle"), 2_000);
    return () => window.clearTimeout(timeout);
  }, [testState]);

  const handleTestNotification = async () => {
    setTestState("sending");
    try {
      const sent = await sendTestNotification();
      setTestState(sent ? "sent" : "error");
    } catch {
      setTestState("error");
    }
  };

  const testButtonContent = {
    idle: { label: "Send test notification", icon: <BellIcon /> },
    sending: { label: "Sending...", icon: <Spinner size={14} /> },
    sent: { label: "Sent", icon: <CheckIcon className="text-green-600 dark:text-green-400" /> },
    error: {
      label: "Failed to send",
      icon: <CloseIcon className="text-red-500 dark:text-red-400" />,
    },
  }[testState];

  return (
    <SettingsSection
      title="Notifications"
      description="Sent through your operating system while Escruta is running. Alert style, sound, and Do Not Disturb follow your system settings."
    >
      <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
        <SettingsSwitchRow
          title="Learning tools"
          description="Study guides, flashcards, mind maps, and questionnaires when generation finishes or fails."
          checked={settings.toolsEnabled}
          onChange={(checked) => updateSettings({ toolsEnabled: checked })}
          settingId={SETTINGS_IDS.notificationsLearningTools}
        />

        <SettingsSwitchRow
          title="Source processing"
          description="When sources finish processing or fail to process or summarize."
          checked={settings.sourcesEnabled}
          onChange={(checked) => updateSettings({ sourcesEnabled: checked })}
          settingId={SETTINGS_IDS.notificationsSourceProcessing}
        />

        <SettingsSwitchRow
          title="Chat responses"
          description="When a reply finishes or fails in a conversation."
          checked={settings.chatEnabled}
          onChange={(checked) => updateSettings({ chatEnabled: checked })}
          settingId={SETTINGS_IDS.notificationsChatResponses}
        />

        <SettingsSwitchRow
          title="Only when app is in background"
          description="Send notifications only when the Escruta window isn't focused."
          checked={settings.onlyWhenUnfocused}
          onChange={(checked) => updateSettings({ onlyWhenUnfocused: checked })}
          settingId={SETTINGS_IDS.notificationsBackgroundOnly}
        />

        <div
          data-setting-id={SETTINGS_IDS.notificationsTest}
          className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
        >
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              Test notification
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              Check that your operating system displays notifications from Escruta.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="w-48 shrink-0"
            icon={testButtonContent.icon}
            disabled={testState === "sending"}
            onClick={() => void handleTestNotification()}
            aria-live="polite"
          >
            {testButtonContent.label}
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}
