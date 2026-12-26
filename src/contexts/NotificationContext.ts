import { createContext } from "react";

import type { NotificationSettings } from "@/interfaces";

export interface NotificationContextValue {
  settings: NotificationSettings;
  updateSettings: (patch: Partial<NotificationSettings>) => void;
  sendTestNotification: () => Promise<boolean>;
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);
