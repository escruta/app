import { NavLink, useLocation, useNavigate } from "react-router";

import { ChevronIcon, SettingsIcon } from "@/components/icons";
import { Tooltip, IconButton } from "@/components/ui";
import { useSettings } from "@/hooks";
import { isMacDesktop } from "@/lib/desktop";
import { cn } from "@/lib/utils";

import { AppIcon } from "./AppIcon";

interface TopBarProps {
  title?: React.ReactNode;
}

export function TopBar({ title }: TopBarProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { openSettings } = useSettings();

  const hasWindowControls = !isMacDesktop;

  return (
    <div
      data-tauri-drag-region
      className={cn(
        "z-50 flex h-14 w-full shrink-0 flex-row items-center justify-between border-b border-gray-200 bg-white app-region-drag dark:border-gray-800 dark:bg-gray-950",
        {
          "pl-20": isMacDesktop,
          "pr-36": hasWindowControls,
          "pr-4 md:pr-6": !hasWindowControls,
        },
      )}
    >
      <div data-tauri-drag-region className="flex h-full min-w-0 flex-1 items-center">
        <div className="flex h-full w-18 shrink-0 items-center justify-center">
          {location.pathname !== "/" ? (
            <Tooltip text="Previous page" position="bottom" className="shrink-0 app-region-no-drag">
              <IconButton
                icon={<ChevronIcon direction="left" className="size-5" />}
                onClick={() => navigate(-1)}
                variant="ghost"
                size="sm"
                ariaLabel="Previous page"
              />
            </Tooltip>
          ) : (
            <NavLink
              to="/"
              aria-label="Home"
              className="group grid size-10 shrink-0 place-items-center rounded-xs app-region-no-drag focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none dark:focus-visible:ring-blue-400"
            >
              <AppIcon className="size-4.5 fill-gray-800 transition-colors duration-150 group-hover:fill-blue-500 dark:fill-gray-50 dark:group-hover:fill-blue-400" />
            </NavLink>
          )}
        </div>

        {title && (
          <>
            <div className="h-full w-px shrink-0 bg-gray-200 dark:bg-gray-800" />
            <div className="ml-5 flex min-w-0 items-center app-region-no-drag">
              <h1 className="truncate text-lg font-bold text-gray-900 dark:text-white">{title}</h1>
            </div>
          </>
        )}
      </div>

      <div className="flex h-full shrink-0 items-center app-region-no-drag">
        <Tooltip text="Settings" position="bottom">
          <IconButton
            icon={<SettingsIcon className="size-4" />}
            onClick={openSettings}
            variant="ghost"
            size="sm"
            ariaLabel="Settings"
          />
        </Tooltip>
      </div>
    </div>
  );
}
