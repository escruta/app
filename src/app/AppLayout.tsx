import { Outlet } from "react-router";

import { GlobalContextMenu } from "@/components/ui";
import { NotificationProvider, SettingsProvider } from "@/providers";

export function AppLayout() {
  return (
    <SettingsProvider>
      <NotificationProvider>
        <div className="flex h-screen flex-col bg-white text-black select-none dark:bg-gray-950 dark:text-white">
          <div className="grow overflow-hidden">
            <Outlet />
          </div>
          <GlobalContextMenu />
        </div>
      </NotificationProvider>
    </SettingsProvider>
  );
}
