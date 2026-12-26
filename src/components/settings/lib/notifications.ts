import type { NotificationSettings } from "@/interfaces";

export const NOTIFICATION_SETTINGS_KEY = "notificationSettings";

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  onlyWhenUnfocused: true,
  toolsEnabled: true,
  sourcesEnabled: true,
  chatEnabled: true,
};

const CATEGORY_KEYS = [
  "toolsEnabled",
  "sourcesEnabled",
  "chatEnabled",
] as const satisfies readonly (keyof NotificationSettings)[];

export function normalizeNotificationSettings(value: unknown): NotificationSettings {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const normalized: NotificationSettings = { ...DEFAULT_NOTIFICATION_SETTINGS };

  for (const key of [...CATEGORY_KEYS, "onlyWhenUnfocused"] as const) {
    if (typeof raw[key] === "boolean") {
      normalized[key] = raw[key];
    }
  }

  // Migrate the removed master toggle without persisting it again.
  if (raw.enabled === false) {
    for (const key of CATEGORY_KEYS) {
      normalized[key] = false;
    }
  }

  return normalized;
}
