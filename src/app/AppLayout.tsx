import { Outlet } from "react-router";

import { GlobalContextMenu } from "@/components/ui";
import { SettingsProvider } from "@/providers";

export function AppLayout() {
  return (
    <SettingsProvider>
      <div className="flex h-screen flex-col bg-white text-black select-none dark:bg-gray-950 dark:text-white">
        <div className="grow overflow-hidden">
          <Outlet />
        </div>
        <GlobalContextMenu />
      </div>
    </SettingsProvider>
  );
}
