import { Fragment, useMemo } from "react";

import { ChevronIcon, SearchIcon } from "@/components/icons";
import type { SettingsSectionId } from "@/contexts/SettingsContext";

import {
  SETTINGS_SECTION_LABELS,
  tokenizeSettingsQuery,
  type SettingsSearchEntry,
} from "./lib/search";

interface SettingsSearchResultsProps {
  query: string;
  results: readonly SettingsSearchEntry[];
  onSelect: (entry: SettingsSearchEntry) => void;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedText({ text, tokens }: { text: string; tokens: readonly string[] }) {
  if (tokens.length === 0) return text;

  const pattern = new RegExp(
    `(${[...tokens]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join("|")})`,
    "gi",
  );
  const parts = text.split(pattern);

  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark
        key={index}
        className="rounded-[2px] bg-blue-100 px-0.5 text-inherit dark:bg-blue-900/60"
      >
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

export function SettingsSearchResults({ query, results, onSelect }: SettingsSearchResultsProps) {
  const tokens = useMemo(() => tokenizeSettingsQuery(query), [query]);

  const groups = useMemo(() => {
    const grouped = new Map<SettingsSectionId, SettingsSearchEntry[]>();
    for (const entry of results) {
      const entries = grouped.get(entry.section);
      if (entries) entries.push(entry);
      else grouped.set(entry.section, [entry]);
    }
    return Array.from(grouped, ([section, entries]) => ({
      section,
      label: SETTINGS_SECTION_LABELS[section],
      entries,
    }));
  }, [results]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">Search results</h2>
        <p className="text-sm leading-relaxed text-gray-500 dark:text-gray-400" aria-live="polite">
          {results.length === 0
            ? `No settings match “${query}”.`
            : `${results.length} ${results.length === 1 ? "setting matches" : "settings match"} “${query}”.`}
        </p>
      </header>

      {results.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xs border border-dashed border-gray-300 px-6 py-10 text-center dark:border-gray-700">
          <SearchIcon aria-hidden="true" className="size-5 text-gray-400 dark:text-gray-500" />
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">No settings found</p>
          <p className="max-w-md text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            Try a different keyword or browse the sections from the navigation.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map(({ section, label, entries }) => (
            <section
              key={section}
              aria-labelledby={`settings-search-section-${section}`}
              className="flex flex-col gap-2"
            >
              <h3
                id={`settings-search-section-${section}`}
                className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase dark:text-gray-500"
              >
                {label}
              </h3>
              <div className="divide-y divide-gray-200 overflow-hidden rounded-xs border border-gray-200 bg-white dark:divide-gray-800 dark:border-gray-800 dark:bg-gray-900/50">
                {entries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onSelect(entry)}
                    className="group flex w-full cursor-pointer items-start justify-between gap-4 px-4 py-3.5 text-left transition-colors duration-150 select-none hover:bg-gray-50 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:hover:bg-gray-900/70 dark:focus-visible:ring-blue-400"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium text-gray-900 dark:text-gray-100">
                          <HighlightedText text={entry.title} tokens={tokens} />
                        </span>
                        {entry.group !== label && (
                          <span className="rounded-xs bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                            {entry.group}
                          </span>
                        )}
                      </span>
                      <span className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                        <HighlightedText text={entry.description} tokens={tokens} />
                      </span>
                    </span>
                    <ChevronIcon
                      aria-hidden="true"
                      direction="right"
                      className="mt-0.5 size-4 shrink-0 text-gray-400 transition-transform duration-150 group-hover:translate-x-0.5 dark:text-gray-500"
                    />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
