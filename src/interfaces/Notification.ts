import type { JobType } from "./GenerationJob";

export type NotificationCategory = "tool" | "source" | "chat";

export type NotificationTargetKind = "tool" | "source" | "conversation";

export interface NotificationTarget {
  kind: NotificationTargetKind;
  notebookId: string;
  id: string;
  label?: string;
  toolType?: JobType;
}

export interface NotificationSettings {
  onlyWhenUnfocused: boolean;
  toolsEnabled: boolean;
  sourcesEnabled: boolean;
  chatEnabled: boolean;
}
