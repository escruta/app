import { useCallback, useMemo } from "react";
import { useNavigate } from "react-router";

import { SettingsContext, type SettingsSectionId } from "@/contexts";

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  const openSettings = useCallback(
    (section?: SettingsSectionId) =>
      navigate(section ? `/settings?section=${encodeURIComponent(section)}` : "/settings"),
    [navigate],
  );
  const closeSettings = useCallback(() => navigate(-1), [navigate]);

  const value = useMemo(() => ({ openSettings, closeSettings }), [openSettings, closeSettings]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
