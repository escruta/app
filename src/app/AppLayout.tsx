import { useEffect } from "react";
import { Outlet } from "react-router";

import { GlobalContextMenu } from "@/components/ui";
import { useAuth, useCookie } from "@/hooks";
import type { User } from "@/interfaces";
import { SettingsProvider } from "@/providers";

export function AppLayout() {
  const { currentUser, fetchUserData } = useAuth();
  const { setValue: setUserData } = useCookie<User | null>("user", null);

  useEffect(() => {
    if (currentUser) {
      setUserData(currentUser);
    }
  }, [currentUser, setUserData]);

  useEffect(() => {
    fetchUserData();
  }, [fetchUserData]);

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
