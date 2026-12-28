import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";

import {
  BellIcon,
  DevicesIcon,
  KeyboardIcon,
  PaletteIcon,
  StarsIcon,
  UserIcon,
} from "@/components/icons";
import { TextField } from "@/components/ui";
import { isSettingsSectionId, type SettingsSectionId } from "@/contexts/SettingsContext";
import { useAccessibility } from "@/hooks";
import { cn } from "@/lib/utils";

import { AccountSection } from "./account/AccountSection";
import { AISection } from "./ai/AISection";
import { searchSettings, type SettingsSearchEntry } from "./lib/search";
import { NotificationsSection } from "./notifications/NotificationsSection";
import { PreferencesSection } from "./preferences/PreferencesSection";
import { SessionsSection } from "./sessions/SessionsSection";
import { SettingsSearchResults } from "./SettingsSearchResults";
import { ShortcutsSection } from "./shortcuts/ShortcutsSection";

interface SectionItem {
  id: SettingsSectionId;
  label: string;
  icon: React.ReactNode;
}

const SECTION_GROUPS: { id: string; label: string; items: SectionItem[] }[] = [
  {
    id: "general",
    label: "General",
    items: [
      { id: "preferences", label: "Preferences", icon: <PaletteIcon className="size-4" /> },
      { id: "notifications", label: "Notifications", icon: <BellIcon className="size-4" /> },
      { id: "ai", label: "AI", icon: <StarsIcon className="size-4" /> },
      { id: "shortcuts", label: "Shortcuts", icon: <KeyboardIcon className="size-4" /> },
    ],
  },
  {
    id: "account",
    label: "Account & Security",
    items: [
      { id: "account", label: "Account", icon: <UserIcon className="size-4" /> },
      { id: "sessions", label: "Sessions", icon: <DevicesIcon className="size-4" /> },
    ],
  },
];

const SEARCH_HIGHLIGHT_CLASS = "settings-search-highlight";
const SEARCH_HIGHLIGHT_DURATION = 1800;

export function SettingsContent() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get("section");
  const activeSection: SettingsSectionId = isSettingsSectionId(sectionParam)
    ? sectionParam
    : "preferences";
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const highlightTimeoutRef = useRef<number | null>(null);
  const { effectiveReducedMotion } = useAccessibility();

  const [query, setQuery] = useState("");
  const [pendingTarget, setPendingTarget] = useState<{
    section: SettingsSectionId;
    id: string;
  } | null>(null);

  const trimmedQuery = query.trim();
  const isSearching = trimmedQuery.length > 0;
  const searchResults = useMemo(
    () => (isSearching ? searchSettings(trimmedQuery) : []),
    [isSearching, trimmedQuery],
  );

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [activeSection]);

  useEffect(() => {
    if (!isSearching) return;
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "instant" });
  }, [isSearching, trimmedQuery]);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!pendingTarget || pendingTarget.section !== activeSection) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const frame = window.requestAnimationFrame(() => {
      const target = container.querySelector<HTMLElement>(
        `[data-setting-id="${pendingTarget.id}"]`,
      );
      setPendingTarget(null);
      if (!target) return;

      if (highlightTimeoutRef.current !== null) {
        window.clearTimeout(highlightTimeoutRef.current);
        highlightTimeoutRef.current = null;
      }
      container
        .querySelectorAll(`.${SEARCH_HIGHLIGHT_CLASS}`)
        .forEach((element) => element.classList.remove(SEARCH_HIGHLIGHT_CLASS));

      target.scrollIntoView({
        behavior: effectiveReducedMotion ? "auto" : "smooth",
        block: "center",
      });
      void target.offsetWidth;
      target.classList.add(SEARCH_HIGHLIGHT_CLASS);
      highlightTimeoutRef.current = window.setTimeout(() => {
        target.classList.remove(SEARCH_HIGHLIGHT_CLASS);
        highlightTimeoutRef.current = null;
      }, SEARCH_HIGHLIGHT_DURATION);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeSection, effectiveReducedMotion, pendingTarget]);

  const handleSelectSection = (sectionId: SettingsSectionId) => {
    setQuery("");
    setPendingTarget(null);
    setSearchParams(sectionId === "preferences" ? {} : { section: sectionId }, { replace: true });
  };

  const handleSelectSearchResult = (entry: SettingsSearchEntry) => {
    setQuery("");
    setPendingTarget({ section: entry.section, id: entry.id });
    if (entry.section !== activeSection) {
      setSearchParams(entry.section === "preferences" ? {} : { section: entry.section }, {
        replace: true,
      });
    }
  };

  return (
    <div ref={scrollContainerRef} className="relative z-10 h-full w-full overflow-y-scroll">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col border-gray-200 bg-white md:flex-row md:border-x dark:border-gray-800 dark:bg-gray-950">
        <aside className="sticky top-0 z-20 flex shrink-0 flex-col gap-2 border-b border-gray-200 bg-white p-2 md:w-56 md:gap-4 md:self-start md:border-b-0 md:p-3 dark:border-gray-800 dark:bg-gray-950">
          <TextField
            id="settings-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.preventDefault();
                setQuery("");
              } else if (e.key === "Enter" && isSearching && searchResults[0]) {
                e.preventDefault();
                handleSelectSearchResult(searchResults[0]);
              }
            }}
            placeholder="Search settings..."
            ariaLabel="Search settings"
            autoComplete="off"
            className="h-8 py-1 text-xs"
            search
          />

          <nav
            aria-label="Settings sections"
            className="flex items-center gap-1 overflow-x-auto md:flex-col md:items-stretch md:gap-4"
          >
            {SECTION_GROUPS.map((group, groupIndex) => (
              <div
                key={group.id}
                className="flex shrink-0 items-center gap-1 md:flex-col md:items-stretch"
              >
                {groupIndex > 0 && (
                  <div
                    aria-hidden="true"
                    className="mx-1 h-5 w-px shrink-0 bg-gray-200 md:hidden dark:bg-gray-800"
                  />
                )}
                <span className="hidden px-3 pb-1 text-[11px] font-semibold tracking-wider text-gray-400 uppercase md:block dark:text-gray-500">
                  {group.label}
                </span>
                {group.items.map((section) => {
                  const active = activeSection === section.id && !isSearching;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => handleSelectSection(section.id)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xs px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                        active
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-gray-100",
                      )}
                    >
                      {section.icon}
                      {section.label}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 flex-1 p-4 md:border-l md:border-gray-200 md:p-6 dark:border-gray-800">
          {isSearching ? (
            <SettingsSearchResults
              query={trimmedQuery}
              results={searchResults}
              onSelect={handleSelectSearchResult}
            />
          ) : (
            <>
              {activeSection === "preferences" && <PreferencesSection />}
              {activeSection === "notifications" && <NotificationsSection />}
              {activeSection === "ai" && <AISection />}
              {activeSection === "shortcuts" && <ShortcutsSection />}
              {activeSection === "account" && <AccountSection />}
              {activeSection === "sessions" && <SessionsSection />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
