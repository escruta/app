import { createContext } from "react";

export const SETTINGS_SECTION_IDS = [
  "preferences",
  "notifications",
  "ai",
  "shortcuts",
  "account",
  "sessions",
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTION_IDS)[number];

export function isSettingsSectionId(value: string | null): value is SettingsSectionId {
  return value !== null && (SETTINGS_SECTION_IDS as readonly string[]).includes(value);
}

interface SettingsContextType {
  openSettings(): void;
  openSettings(section: SettingsSectionId): void;
  closeSettings: () => void;
}

export const SettingsContext = createContext<SettingsContextType | undefined>(undefined);
