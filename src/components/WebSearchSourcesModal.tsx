import { useEffect, useMemo, useRef, useState } from "react";

import { AddIcon, SearchIcon } from "@/components/icons";
import {
  Alert,
  Button,
  Checkbox,
  MenuLabel,
  Modal,
  SelectList,
  Spinner,
  TextField,
} from "@/components/ui";
import { AUTH_TOKEN_KEY, BACKEND_BASE_URL } from "@/config";
import { useFetch, useStoredValue } from "@/hooks";
import type { SourceGroup, Token, WebSearchResponse } from "@/interfaces";
import { appFetch } from "@/lib/http";
import { cn, getHttpErrorMessage, getSourceCreationErrorMessage } from "@/lib/utils";

const WEB_SEARCH_RESULT_LIMIT = 10;

interface WebSearchSourcesModalProps {
  isOpen: boolean;
  notebookId: string;
  groups?: SourceGroup[];
  existingLinks?: string[];
  onClose: () => void;
  onSourcesAdded?: () => void;
}

function normalizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "").toLowerCase();
}

async function readResponseError(response: Response): Promise<string> {
  const text = await response.text().catch(() => "");
  if (!text.trim()) return "";
  try {
    const parsed = JSON.parse(text) as { message?: string; detail?: string };
    return parsed.message?.trim() || parsed.detail?.trim() || text.trim();
  } catch {
    return text.trim();
  }
}

function getWebSearchErrorMessage(status: number): string {
  if (status === 400) return "Enter a valid search query.";
  if (status === 401) return "Your session expired. Please sign in again.";
  if (status === 403) return "You don't have permission to search the web.";
  if (status === 502) {
    return "We couldn't reach the web search service. Please try again in a moment.";
  }
  if (status === 503) return "Web search isn't available right now.";
  return getHttpErrorMessage(status);
}

export function WebSearchSourcesModal({
  isOpen,
  notebookId,
  groups = [],
  existingLinks = [],
  onClose,
  onSourcesAdded,
}: WebSearchSourcesModalProps) {
  const { value: token } = useStoredValue<Token>(AUTH_TOKEN_KEY);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState("");
  const [lastSearchedQuery, setLastSearchedQuery] = useState("");
  const [results, setResults] = useState<WebSearchResponse["results"] | null>(null);
  const [selectedUrls, setSelectedUrls] = useState<string[]>([]);
  const [locallyAddedUrls, setLocallyAddedUrls] = useState<string[]>([]);
  const [targetGroupId, setTargetGroupId] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [addError, setAddError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
    };
  }, []);

  const existingUrlSet = useMemo(() => {
    const urls = new Set<string>();
    for (const link of [...existingLinks, ...locallyAddedUrls]) {
      if (link?.trim()) urls.add(normalizeUrl(link));
    }
    return urls;
  }, [existingLinks, locallyAddedUrls]);

  const visibleResults = useMemo(() => {
    if (!results) return null;
    const seen = new Set<string>();
    return results.filter((result) => {
      if (!result.url?.trim()) return false;
      const normalized = normalizeUrl(result.url);
      if (existingUrlSet.has(normalized) || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
  }, [results, existingUrlSet]);

  const selectableUrls = useMemo(
    () => visibleResults?.map((result) => result.url) ?? [],
    [visibleResults],
  );

  const isAllSelected =
    selectableUrls.length > 0 && selectableUrls.every((url) => selectedUrls.includes(url));

  const toggleUrl = (url: string) => {
    setSelectedUrls((prev) =>
      prev.includes(url) ? prev.filter((item) => item !== url) : [...prev, url],
    );
  };

  const handleSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || isSearching || isAdding) return;

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setIsSearching(true);
    setSearchError(null);
    setAddError(null);
    setResults(null);
    setLastSearchedQuery("");
    setSelectedUrls([]);

    try {
      const url = new URL("/web-search", BACKEND_BASE_URL);
      url.searchParams.set("query", trimmed);
      url.searchParams.set("limit", String(WEB_SEARCH_RESULT_LIMIT));

      const response = await appFetch(url.toString(), {
        headers: {
          Authorization: token?.token ? `Bearer ${token.token}` : "",
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        await response.text().catch(() => "");
        setSearchError(getWebSearchErrorMessage(response.status));
        return;
      }

      const data = (await response.json()) as WebSearchResponse;
      if (controller.signal.aborted) return;
      setResults(Array.isArray(data.results) ? data.results : []);
      setLastSearchedQuery(trimmed);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      console.error("Error searching the web:", error);
      setSearchError("We couldn't search the web. Check your connection and try again.");
    } finally {
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
        setIsSearching(false);
      }
    }
  };

  const handleAddSelected = async () => {
    if (selectedUrls.length === 0 || isAdding) return;

    setIsAdding(true);
    setAddError(null);

    const addedUrls: string[] = [];
    const failed: { url: string; message: string }[] = [];

    for (const url of selectedUrls) {
      let response: Response;
      try {
        response = await appFetch(
          new URL(`/notebooks/${notebookId}/sources`, BACKEND_BASE_URL).toString(),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: token?.token ? `Bearer ${token.token}` : "",
            },
            body: JSON.stringify({ link: url, groupId: targetGroupId }),
          },
        );
      } catch (error) {
        console.error("Error adding source:", error);
        failed.push({
          url,
          message: "We couldn't connect to the server. Please try again.",
        });
        continue;
      }

      if (!response.ok) {
        const rawMessage = await readResponseError(response);
        failed.push({
          url,
          message: getSourceCreationErrorMessage(response.status, rawMessage),
        });
        continue;
      }

      addedUrls.push(url);
    }

    if (addedUrls.length > 0) {
      setLocallyAddedUrls((prev) => [...prev, ...addedUrls]);
      useFetch.clearCache(`/notebooks/${notebookId}`);
      onSourcesAdded?.();
    }

    setSelectedUrls(failed.map((item) => item.url));

    if (failed.length > 0) {
      const first = failed[0];
      const reason = first?.message ?? "Please try again.";
      if (addedUrls.length > 0) {
        setAddError(
          `Added ${addedUrls.length} source${addedUrls.length === 1 ? "" : "s"}, but ${failed.length} couldn't be added. ${reason}`,
        );
      } else if (failed.length === 1) {
        setAddError(reason);
      } else {
        setAddError(`Couldn't add ${failed.length} sources. ${reason}`);
      }
    }

    setIsAdding(false);
    if (failed.length === 0) {
      onClose();
    }
  };

  const handleClose = () => {
    if (isAdding) return;
    onClose();
  };

  const canSearch = Boolean(query.trim()) && !isSearching && !isAdding;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Search the web"
      subtitle="Find web pages and add them as sources to this notebook."
      width="lg"
      contentClassname="max-h-[68vh]"
      closeOnOutsideClick={!isAdding}
      closeOnEscape={!isAdding}
      onSubmit={() => {
        void handleSearch();
      }}
      actions={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-xs font-medium text-gray-500 select-none dark:text-gray-400">
            {results === null
              ? "Search the web to find sources"
              : `${selectedUrls.length} of ${selectableUrls.length} selected`}
          </span>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" onClick={handleClose} disabled={isAdding}>
              Cancel
            </Button>
            <Button
              variant="primary"
              icon={isAdding ? <Spinner /> : <AddIcon />}
              disabled={selectedUrls.length === 0 || isAdding}
              onClick={() => void handleAddSelected()}
            >
              {isAdding
                ? "Adding..."
                : selectedUrls.length > 1
                  ? `Add ${selectedUrls.length} sources`
                  : "Add source"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              id="web-source-search"
              search
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for articles, papers, or references..."
              onClear={() => setQuery("")}
              disabled={isSearching || isAdding}
              autoFocus
            />
          </div>
          <Button
            variant="secondary"
            icon={isSearching ? <Spinner /> : <SearchIcon />}
            onClick={() => void handleSearch()}
            disabled={!canSearch}
          >
            {isSearching ? "Searching" : "Search"}
          </Button>
        </div>

        {searchError && <Alert variant="danger" message={searchError} />}
        {addError && <Alert variant="danger" message={addError} />}

        {isSearching ? (
          <div className="flex items-center justify-center gap-2 rounded-xs border border-gray-200 px-4 py-10 text-sm text-gray-500 dark:border-gray-800 dark:text-gray-400">
            <Spinner />
            <span>Searching the web...</span>
          </div>
        ) : visibleResults === null ? (
          !searchError && (
            <div className="flex flex-col items-center justify-center rounded-xs border border-dashed border-gray-200 px-6 py-10 text-center dark:border-gray-800">
              <div className="mb-3 flex size-10 items-center justify-center rounded-xs border border-blue-200 bg-blue-50 text-blue-500 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-400">
                <SearchIcon className="size-4" />
              </div>
              <p className="text-sm font-medium text-gray-700 dark:text-gray-200">
                Search the web for sources
              </p>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                Find articles, papers, and references, then select the results you want to add to
                this notebook.
              </p>
            </div>
          )
        ) : visibleResults.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xs border border-dashed border-gray-200 px-6 py-10 text-center dark:border-gray-800">
            <p className="text-sm font-medium text-gray-700 dark:text-gray-200">No results found</p>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              No web results matched “{lastSearchedQuery}”. Try different keywords or a more
              specific query.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                {`${visibleResults.length} ${visibleResults.length === 1 ? "result" : "results"} for “${lastSearchedQuery}”`}
              </p>
              {selectableUrls.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-[11px]"
                  onClick={() => setSelectedUrls(isAllSelected ? [] : selectableUrls)}
                  disabled={isAdding}
                >
                  {isAllSelected ? "Clear" : "Select all"}
                </Button>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              {visibleResults.map((result, index) => {
                const checked = selectedUrls.includes(result.url);
                const meta = [result.siteName, result.publishedDate].filter(Boolean).join(" · ");

                return (
                  <div
                    key={`${result.url}-${index}`}
                    role="checkbox"
                    aria-checked={checked}
                    tabIndex={0}
                    onClick={() => toggleUrl(result.url)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleUrl(result.url);
                      }
                    }}
                    className={cn(
                      "flex cursor-pointer gap-3 rounded-xs border p-3 transition-colors duration-150 select-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none focus-visible:ring-inset dark:focus-visible:ring-blue-400",
                      checked
                        ? "border-blue-500 bg-blue-50/60 dark:border-blue-400 dark:bg-blue-950/30"
                        : "border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50/60 dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-600 dark:hover:bg-gray-800/60",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium text-gray-900 dark:text-gray-100">
                        {result.title || "Untitled"}
                      </p>
                      {meta && (
                        <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{meta}</p>
                      )}
                      <p className="mt-0.5 truncate text-xs text-gray-500 dark:text-gray-400">
                        {result.url}
                      </p>
                      {result.snippet && (
                        <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-gray-600 dark:text-gray-300">
                          {result.snippet}
                        </p>
                      )}
                    </div>
                    <div
                      className="shrink-0 pt-0.5"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={isAdding}
                        onChange={() => toggleUrl(result.url)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {groups.length > 0 && (
          <div className="flex flex-col gap-2">
            <MenuLabel className="px-0">Add to group</MenuLabel>
            <SelectList
              options={groups.map((group) => ({
                id: group.id,
                label: group.title,
              }))}
              selectedId={targetGroupId}
              onSelect={setTargetGroupId}
              emptyText="No groups available"
            />
          </div>
        )}
      </div>
    </Modal>
  );
}
