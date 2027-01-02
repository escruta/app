import { motion, AnimatePresence } from "motion/react";
import {
  memo,
  type RefObject,
  startTransition,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";

import {
  CloseIcon,
  DeleteIcon,
  LinkIcon,
  CopyIcon,
  RestartIcon,
  SearchIcon,
  StarsIcon,
  DotsVerticalIcon,
} from "@/components/icons";
import {
  Alert,
  Button,
  Card,
  ConfirmDialog,
  IconButton,
  Divider,
  Spinner,
  Skeleton,
  Menu,
  MenuTrigger,
  MenuContent,
  MenuItem,
  Tooltip,
  ViewerFrame,
} from "@/components/ui";
import {
  useFetch,
  useRealtimeEvent,
  useRealtimeReconnect,
  useAccessibility,
  useShortcut,
} from "@/hooks";
import type { Source } from "@/interfaces";
import { writeClipboardText } from "@/lib/clipboard";
import {
  buildSourceSearchIndex,
  clearSourceChunkHighlights,
  findSourceSearchRanges,
  locateSourceSearchMatch,
  setSourceChunkHighlights,
  type SourceSearchFocusMatch,
} from "@/lib/sourceSearch";
import { getHttpErrorMessage } from "@/lib/utils";

import { Markdown, prewarmMarkdownChunk } from "./Markdown";
import { SourceSearchBar } from "./SourceSearchBar";

const TARGET_CHUNK_SIZE = 1500;
const HARD_MAX_CHUNK_SIZE = 2800;
const MAX_DIRECT_CHUNKS = 12;
const INITIAL_WINDOW_SIZE = 8;
const VIEWPORT_PAD_PX = 360;
const OVERSCAN_AHEAD_BASE_PX = 2400;
const OVERSCAN_AHEAD_FAST_PX = 4200;
const OVERSCAN_BEHIND_PX = 1000;
const FAST_SCROLL_VELOCITY_PX_PER_MS = 1.6;
const PREWARM_AHEAD_CHUNKS = 24;
const PREWARM_BEHIND_CHUNKS = 12;
const PREWARM_IDLE_DELAY_MS = 140;
const MAX_CACHED_SOURCES = 60;

const chunksCache = new Map<string, { raw: string; chunks: string[] }>();

function estimateChunkHeight(chunk: string): number {
  let lineBreaks = 1;
  for (let i = 0; i < chunk.length; i++) {
    if (chunk.charCodeAt(i) === 10) lineBreaks++;
  }
  const wrappedLines = Math.ceil(chunk.length / 78);
  return Math.max(120, Math.min(1800, Math.round(Math.max(lineBreaks, wrappedLines) * 24 + 24)));
}

function findOffsetIndex(offsets: Float64Array, count: number, target: number): number {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (offsets[mid] <= target) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

function scrollSearchRangeIntoView(container: HTMLDivElement, range: Range): void {
  const rect = range.getBoundingClientRect();
  if (!Number.isFinite(rect.top) || (rect.width === 0 && rect.height === 0)) return;
  const containerRect = container.getBoundingClientRect();
  const margin = Math.min(120, container.clientHeight * 0.2);
  if (rect.top >= containerRect.top + margin && rect.bottom <= containerRect.bottom - margin) {
    return;
  }
  const targetScrollTop =
    container.scrollTop +
    (rect.top - containerRect.top) -
    container.clientHeight / 2 +
    rect.height / 2;
  container.scrollTo({ top: Math.max(0, targetScrollTop), behavior: "auto" });
}

function useSourceChunkSearch({
  rootRef,
  chunkIndex,
  chunk,
  query,
  activeLocalIndex,
  scrollRequestId,
  ownerId,
  scrollContainerRef,
  isActive,
}: {
  rootRef: RefObject<HTMLDivElement | null>;
  chunkIndex: number;
  chunk: string;
  query: string;
  activeLocalIndex: number | null;
  scrollRequestId: number;
  ownerId: string;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  isActive: boolean;
}) {
  useLayoutEffect(() => {
    if (!isActive || !query) {
      clearSourceChunkHighlights(ownerId, chunkIndex);
      return;
    }

    const root = rootRef.current;
    if (!root) return;

    const ranges = findSourceSearchRanges(root, query);
    const resolvedIndex =
      activeLocalIndex === null ? -1 : Math.min(activeLocalIndex, ranges.length - 1);
    const activeRange = resolvedIndex >= 0 ? (ranges[resolvedIndex] ?? null) : null;

    setSourceChunkHighlights(ownerId, chunkIndex, ranges, activeRange);

    if (activeRange && scrollContainerRef.current) {
      scrollSearchRangeIntoView(scrollContainerRef.current, activeRange);
    }

    return () => {
      clearSourceChunkHighlights(ownerId, chunkIndex);
    };
  }, [
    rootRef,
    chunkIndex,
    chunk,
    query,
    activeLocalIndex,
    scrollRequestId,
    ownerId,
    scrollContainerRef,
    isActive,
  ]);
}

const SourceChunkItem = memo(function SourceChunkItem({
  chunk,
  chunkIndex,
  baseUrl,
  className,
  registerNode,
  searchQuery,
  activeLocalMatchIndex,
  searchFocusRequestId,
  highlightOwnerId,
  scrollContainerRef,
  isActive,
}: {
  chunk: string;
  chunkIndex: number;
  baseUrl?: string;
  className?: string;
  registerNode?: (index: number, node: HTMLDivElement | null) => void;
  searchQuery: string;
  activeLocalMatchIndex: number | null;
  searchFocusRequestId: number;
  highlightOwnerId: string;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  isActive: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const registerChunkNode = useCallback(
    (node: HTMLDivElement | null) => {
      rootRef.current = node;
      registerNode?.(chunkIndex, node);
    },
    [registerNode, chunkIndex],
  );

  useSourceChunkSearch({
    rootRef,
    chunkIndex,
    chunk,
    query: searchQuery,
    activeLocalIndex: activeLocalMatchIndex,
    scrollRequestId: searchFocusRequestId,
    ownerId: highlightOwnerId,
    scrollContainerRef,
    isActive,
  });

  return (
    <div
      ref={registerChunkNode}
      data-chunk-index={registerNode ? chunkIndex : undefined}
      className={className}
    >
      <Markdown text={chunk} baseUrl={baseUrl} />
    </div>
  );
});

interface VirtualizedSourceChunksProps {
  chunks: string[];
  baseUrl?: string;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  isActive: boolean;
  searchQuery: string;
  activeSearchMatch: SourceSearchFocusMatch | null;
  searchFocusRequestId: number;
  highlightOwnerId: string;
}

function VirtualizedSourceChunks({
  chunks,
  baseUrl,
  scrollContainerRef,
  isActive,
  searchQuery,
  activeSearchMatch,
  searchFocusRequestId,
  highlightOwnerId,
}: VirtualizedSourceChunksProps) {
  const shouldVirtualize = chunks.length > MAX_DIRECT_CHUNKS;
  const listRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef<Float64Array>(new Float64Array(0));
  const offsetsRef = useRef<Float64Array>(new Float64Array(1));
  const savedScrollTopRef = useRef<number>(0);
  const lastScrollTopRef = useRef<number>(0);
  const lastScrollTimeRef = useRef<number>(0);
  const scrollDirectionRef = useRef<1 | -1>(1);
  const listOffsetTopRef = useRef<number>(0);
  const observedNodesRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const chunkObserverRef = useRef<ResizeObserver | null>(null);
  const rafIdRef = useRef<number>(0);
  const prewarmCancelRef = useRef<(() => void) | null>(null);

  const [range, setRange] = useState<{ start: number; end: number }>(() => ({
    start: 0,
    end: Math.min(Math.max(0, chunks.length - 1), INITIAL_WINDOW_SIZE - 1),
  }));
  const rangeRef = useRef(range);
  rangeRef.current = range;
  const [, setLayoutVersion] = useState(0);

  const chunksIdentityRef = useRef<string[] | null>(null);
  if (chunksIdentityRef.current !== chunks) {
    chunksIdentityRef.current = chunks;
    const count = chunks.length;
    const heights = new Float64Array(count);
    const offsets = new Float64Array(count + 1);
    let acc = 0;
    for (let i = 0; i < count; i++) {
      const est = estimateChunkHeight(chunks[i]);
      heights[i] = est;
      offsets[i] = acc;
      acc += est;
    }
    offsets[count] = acc;
    heightsRef.current = heights;
    offsetsRef.current = offsets;
    savedScrollTopRef.current = 0;
  }

  const measureListOffsetTop = useCallback(() => {
    const scrollEl = scrollContainerRef.current;
    const listEl = listRef.current;
    if (!scrollEl || !listEl) return listOffsetTopRef.current;
    const offset =
      listEl.getBoundingClientRect().top -
      scrollEl.getBoundingClientRect().top +
      scrollEl.scrollTop;
    listOffsetTopRef.current = Number.isFinite(offset) ? offset : 0;
    return listOffsetTopRef.current;
  }, [scrollContainerRef]);

  const computeBounds = useCallback(
    (scrollTop: number, clientHeight: number, topPad: number, bottomPad: number) => {
      const count = chunks.length;
      if (count === 0) return { start: 0, end: -1 };
      const offsets = offsetsRef.current;
      const listTop = listOffsetTopRef.current;
      const relTop = Math.max(0, scrollTop - listTop - topPad);
      const relBottom = Math.max(
        relTop,
        scrollTop - listTop + Math.max(clientHeight, 600) + bottomPad,
      );
      const start = findOffsetIndex(offsets, count, relTop);
      const end = Math.min(count - 1, Math.max(start, findOffsetIndex(offsets, count, relBottom)));
      return { start, end };
    },
    [chunks.length],
  );

  const syncRangeWithVelocity = useCallback(
    (scrollTop: number, clientHeight: number, velocity: number, allowDeferred: boolean) => {
      const visible = computeBounds(scrollTop, clientHeight, VIEWPORT_PAD_PX, VIEWPORT_PAD_PX);
      const aheadPx =
        velocity >= FAST_SCROLL_VELOCITY_PX_PER_MS
          ? OVERSCAN_AHEAD_FAST_PX
          : OVERSCAN_AHEAD_BASE_PX;
      const topPad = scrollDirectionRef.current < 0 ? aheadPx : OVERSCAN_BEHIND_PX;
      const bottomPad = scrollDirectionRef.current > 0 ? aheadPx : OVERSCAN_BEHIND_PX;
      const overscan = computeBounds(scrollTop, clientHeight, topPad, bottomPad);

      if (!allowDeferred) {
        setRange((prev) =>
          prev.start === overscan.start && prev.end === overscan.end ? prev : overscan,
        );
        return;
      }

      const current = rangeRef.current;
      const viewportUncovered = visible.start < current.start || visible.end > current.end;

      if (viewportUncovered) {
        setRange((prev) =>
          prev.start === visible.start && prev.end === visible.end ? prev : visible,
        );
        if (overscan.start !== visible.start || overscan.end !== visible.end) {
          startTransition(() => {
            setRange((prev) =>
              prev.start === overscan.start && prev.end === overscan.end ? prev : overscan,
            );
          });
        }
      } else if (overscan.start !== current.start || overscan.end !== current.end) {
        startTransition(() => {
          setRange((prev) =>
            prev.start === overscan.start && prev.end === overscan.end ? prev : overscan,
          );
        });
      }
    },
    [computeBounds],
  );

  const scheduleLayoutSync = useCallback(
    (bumpLayout = false) => {
      if (rafIdRef.current) return;
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = 0;
        if (bumpLayout) {
          setLayoutVersion((v) => v + 1);
        }
        const scrollEl = scrollContainerRef.current;
        if (!scrollEl || !shouldVirtualize) return;
        const scrollTop = scrollEl.scrollTop;
        savedScrollTopRef.current = scrollTop;
        syncRangeWithVelocity(scrollTop, scrollEl.clientHeight, 0, true);
      });
    },
    [scrollContainerRef, shouldVirtualize, syncRangeWithVelocity],
  );

  useLayoutEffect(() => {
    if (!shouldVirtualize) return;
    if (!isActive) return;

    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    const targetScrollTop = savedScrollTopRef.current;
    if (Math.abs(scrollEl.scrollTop - targetScrollTop) > 1) {
      scrollEl.scrollTop = targetScrollTop;
    }

    lastScrollTopRef.current = targetScrollTop;
    measureListOffsetTop();
    syncRangeWithVelocity(targetScrollTop, scrollEl.clientHeight, 0, false);
  }, [
    shouldVirtualize,
    isActive,
    chunks,
    scrollContainerRef,
    measureListOffsetTop,
    syncRangeWithVelocity,
  ]);

  useLayoutEffect(() => {
    if (!shouldVirtualize || !isActive || !activeSearchMatch) return;
    const focusChunk = activeSearchMatch.chunkIndex;
    if (focusChunk < 0 || focusChunk >= chunks.length) return;

    setRange((prev) => {
      if (focusChunk >= prev.start && focusChunk <= prev.end) return prev;
      const padding = 2;
      return {
        start: Math.max(0, focusChunk - padding),
        end: Math.min(chunks.length - 1, focusChunk + padding),
      };
    });
  }, [shouldVirtualize, isActive, activeSearchMatch, searchFocusRequestId, chunks.length]);

  useEffect(() => {
    if (!shouldVirtualize || !isActive) return;
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    const handleScroll = () => {
      prewarmCancelRef.current?.();
      prewarmCancelRef.current = null;

      const now = performance.now();
      const scrollTop = scrollEl.scrollTop;
      const delta = scrollTop - lastScrollTopRef.current;
      const dt = Math.max(1, now - lastScrollTimeRef.current);
      const velocity = Math.abs(delta) / dt;

      if (Math.abs(delta) > 2) {
        scrollDirectionRef.current = delta > 0 ? 1 : -1;
      }

      lastScrollTopRef.current = scrollTop;
      lastScrollTimeRef.current = now;
      savedScrollTopRef.current = scrollTop;

      syncRangeWithVelocity(scrollTop, scrollEl.clientHeight, velocity, true);
    };

    const containerResizeObserver = new ResizeObserver(() => {
      measureListOffsetTop();
      scheduleLayoutSync(false);
    });

    scrollEl.addEventListener("scroll", handleScroll, { passive: true });
    containerResizeObserver.observe(scrollEl);

    return () => {
      scrollEl.removeEventListener("scroll", handleScroll);
      containerResizeObserver.disconnect();
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
    };
  }, [
    shouldVirtualize,
    isActive,
    scrollContainerRef,
    measureListOffsetTop,
    syncRangeWithVelocity,
    scheduleLayoutSync,
  ]);

  useEffect(() => {
    if (!shouldVirtualize || !isActive || chunks.length === 0) return;

    let cancelled = false;
    let idleId = 0;
    let timeoutId = 0;

    const win = window as Window & {
      requestIdleCallback?: (
        cb: (deadline: { timeRemaining: () => number }) => void,
        opts?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const cancelAll = () => {
      cancelled = true;
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = 0;
      }
      if (idleId) {
        if (typeof win.cancelIdleCallback === "function") {
          win.cancelIdleCallback(idleId);
        } else {
          window.clearTimeout(idleId);
        }
        idleId = 0;
      }
    };
    prewarmCancelRef.current = cancelAll;

    const queue: number[] = [];
    const dir = scrollDirectionRef.current;
    const primaryCount = PREWARM_AHEAD_CHUNKS;
    const secondaryCount = PREWARM_BEHIND_CHUNKS;

    for (let step = 1; step <= Math.max(primaryCount, secondaryCount); step++) {
      if (step <= primaryCount) {
        const idx = dir > 0 ? range.end + step : range.start - step;
        if (idx >= 0 && idx < chunks.length) queue.push(idx);
      }
      if (step <= secondaryCount) {
        const idx = dir > 0 ? range.start - step : range.end + step;
        if (idx >= 0 && idx < chunks.length) queue.push(idx);
      }
    }

    let cursor = 0;

    const runSlice = (deadline?: { timeRemaining: () => number }) => {
      idleId = 0;
      if (cancelled) return;

      const start = performance.now();
      while (cursor < queue.length && !cancelled) {
        prewarmMarkdownChunk(chunks[queue[cursor]], baseUrl);
        cursor++;

        const remaining = deadline ? deadline.timeRemaining() : 8 - (performance.now() - start);
        if (remaining < 5) break;
      }

      if (cursor < queue.length && !cancelled) {
        scheduleNext();
      }
    };

    const scheduleNext = () => {
      if (typeof win.requestIdleCallback === "function") {
        idleId = win.requestIdleCallback(runSlice, { timeout: 250 });
      } else {
        idleId = window.setTimeout(() => runSlice(), 32);
      }
    };

    timeoutId = window.setTimeout(() => {
      timeoutId = 0;
      if (!cancelled && queue.length > 0) {
        scheduleNext();
      }
    }, PREWARM_IDLE_DELAY_MS);

    return () => {
      cancelAll();
      if (prewarmCancelRef.current === cancelAll) {
        prewarmCancelRef.current = null;
      }
    };
  }, [shouldVirtualize, isActive, chunks, baseUrl, range.start, range.end]);

  useEffect(() => {
    if (!shouldVirtualize || !isActive) {
      chunkObserverRef.current?.disconnect();
      chunkObserverRef.current = null;
      return;
    }

    const observer = new ResizeObserver((entries) => {
      const heights = heightsRef.current;
      const offsets = offsetsRef.current;
      const count = heights.length;
      if (count === 0) return;

      const scrollEl = scrollContainerRef.current;
      const viewportTopRel = scrollEl ? scrollEl.scrollTop - listOffsetTopRef.current : 0;
      let minChanged = count;
      let scrollDelta = 0;

      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        const idx = Number(el.dataset.chunkIndex);
        if (!Number.isInteger(idx) || idx < 0 || idx >= count) continue;

        const measured =
          entry.borderBoxSize?.[0]?.blockSize ??
          entry.contentRect.height ??
          el.getBoundingClientRect().height;
        if (measured <= 0) continue;

        const prevHeight = heights[idx];
        const delta = measured - prevHeight;
        if (Math.abs(delta) <= 0.5) continue;

        if (offsets[idx] + prevHeight <= viewportTopRel + 1) {
          scrollDelta += delta;
        }
        heights[idx] = measured;
        if (idx < minChanged) minChanged = idx;
      }

      if (minChanged < count) {
        let acc = offsets[minChanged];
        for (let i = minChanged; i < count; i++) {
          offsets[i] = acc;
          acc += heights[i];
        }
        offsets[count] = acc;

        if (scrollDelta !== 0 && scrollEl && scrollEl.scrollTop > 0) {
          scrollEl.scrollTop += scrollDelta;
          savedScrollTopRef.current = scrollEl.scrollTop;
        }

        scheduleLayoutSync(true);
      }
    });

    chunkObserverRef.current = observer;
    for (const node of observedNodesRef.current.values()) {
      observer.observe(node);
    }

    return () => {
      observer.disconnect();
      if (chunkObserverRef.current === observer) {
        chunkObserverRef.current = null;
      }
    };
  }, [shouldVirtualize, isActive, scrollContainerRef, scheduleLayoutSync]);

  const setChunkNodeRef = useCallback((index: number, node: HTMLDivElement | null) => {
    const prev = observedNodesRef.current.get(index);
    if (prev && prev !== node) {
      chunkObserverRef.current?.unobserve(prev);
      observedNodesRef.current.delete(index);
    }
    if (node) {
      observedNodesRef.current.set(index, node);
      chunkObserverRef.current?.observe(node);
    }
  }, []);

  if (!shouldVirtualize) {
    return (
      <>
        {chunks.map((chunk, index) => (
          <SourceChunkItem
            key={index}
            chunk={chunk}
            chunkIndex={index}
            baseUrl={baseUrl}
            searchQuery={searchQuery}
            activeLocalMatchIndex={
              activeSearchMatch?.chunkIndex === index ? activeSearchMatch.localIndex : null
            }
            searchFocusRequestId={
              activeSearchMatch?.chunkIndex === index ? searchFocusRequestId : 0
            }
            highlightOwnerId={highlightOwnerId}
            scrollContainerRef={scrollContainerRef}
            isActive={isActive}
          />
        ))}
      </>
    );
  }

  const count = chunks.length;
  const offsets = offsetsRef.current;
  const totalHeight = offsets[count] ?? 0;

  if (!isActive) {
    return <div ref={listRef} style={{ height: `${totalHeight}px` }} aria-hidden="true" />;
  }

  const safeStart = Math.max(0, Math.min(range.start, count - 1));
  const safeEnd = Math.max(safeStart, Math.min(range.end, count - 1));
  const topPad = offsets[safeStart] ?? 0;
  const bottomPad = Math.max(0, totalHeight - (offsets[safeEnd + 1] ?? totalHeight));

  const visibleItems: React.ReactNode[] = [];
  for (let i = safeStart; i <= safeEnd; i++) {
    visibleItems.push(
      <SourceChunkItem
        key={i}
        chunk={chunks[i]}
        chunkIndex={i}
        baseUrl={baseUrl}
        className="flow-root"
        registerNode={setChunkNodeRef}
        searchQuery={searchQuery}
        activeLocalMatchIndex={
          activeSearchMatch?.chunkIndex === i ? activeSearchMatch.localIndex : null
        }
        searchFocusRequestId={activeSearchMatch?.chunkIndex === i ? searchFocusRequestId : 0}
        highlightOwnerId={highlightOwnerId}
        scrollContainerRef={scrollContainerRef}
        isActive={isActive}
      />,
    );
  }

  return (
    <div ref={listRef}>
      {topPad > 0 && <div style={{ height: `${topPad}px` }} aria-hidden="true" />}
      {visibleItems}
      {bottomPad > 0 && <div style={{ height: `${bottomPad}px` }} aria-hidden="true" />}
    </div>
  );
}

function getOrSplitChunks(sourceId: string, text: string): string[] {
  if (!text) return [];
  const cached = chunksCache.get(sourceId);
  if (cached && cached.raw === text) {
    return cached.chunks;
  }

  const chunks: string[] = [];
  let currentChunk = "";
  let inCodeBlock = false;
  let inMathBlock = false;

  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      inCodeBlock = !inCodeBlock;
    }
    if (trimmed.startsWith("$$")) {
      inMathBlock = !inMathBlock;
    }

    currentChunk += line + "\n";

    if (!inCodeBlock && !inMathBlock) {
      const nextLineTrimmed = i + 1 < lines.length ? lines[i + 1].trim() : "";
      const inTable = trimmed.startsWith("|") || nextLineTrimmed.startsWith("|");

      if (
        (currentChunk.length >= TARGET_CHUNK_SIZE && trimmed === "" && !inTable) ||
        (currentChunk.length >= HARD_MAX_CHUNK_SIZE && !inTable)
      ) {
        chunks.push(currentChunk);
        currentChunk = "";
      }
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  if (chunksCache.size >= MAX_CACHED_SOURCES) {
    const oldestKey = chunksCache.keys().next().value;
    if (oldestKey !== undefined) chunksCache.delete(oldestKey);
  }
  chunksCache.set(sourceId, { raw: text, chunks });

  return chunks;
}

interface SourceViewerProps {
  notebookId: string;
  source: Source;
  handleCloseSource: () => void;
  onSourceDelete: () => void;
  isActive?: boolean;
  isFocused?: boolean;
  className?: string;
}

export const SourceViewer = memo(function SourceViewer({
  notebookId,
  source,
  onSourceDelete,
  isActive = true,
  isFocused = true,
  className,
}: SourceViewerProps) {
  const [summaryGenerateError, setSummaryGenerateError] = useState<FetchError | null>(null);
  const [summaryDeleteError, setSummaryDeleteError] = useState<FetchError | null>(null);
  const [isSummaryGenerating, setIsSummaryGenerating] = useState(false);
  const isSummaryGeneratingRef = useRef(false);
  isSummaryGeneratingRef.current = isSummaryGenerating;

  const {
    data: fullSource,
    loading,
    error,
    refetch: refetchSource,
  } = useFetch<Source>(`notebooks/${notebookId}/sources/${source.id}`);

  const { effectiveReducedMotion } = useAccessibility();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const searchHighlightOwnerId = useId();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [searchFocusRequestId, setSearchFocusRequestId] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const contentChunks = useMemo(() => {
    if (!fullSource?.content) return [];
    return getOrSplitChunks(source.id, fullSource.content);
  }, [source.id, fullSource?.content]);

  const searchTerm = searchQuery.trim();
  const searchIndex = useMemo(
    () => buildSourceSearchIndex(contentChunks, searchTerm),
    [contentChunks, searchTerm],
  );
  const totalMatches = searchIndex.total;
  const safeActiveMatchIndex =
    totalMatches > 0 ? ((activeMatchIndex % totalMatches) + totalMatches) % totalMatches : -1;
  const activeSearchLocation = useMemo(
    () =>
      safeActiveMatchIndex >= 0
        ? locateSourceSearchMatch(searchIndex.cumulative, safeActiveMatchIndex)
        : null,
    [safeActiveMatchIndex, searchIndex.cumulative],
  );
  const activeSearchMatch = useMemo<SourceSearchFocusMatch | null>(
    () =>
      activeSearchLocation && safeActiveMatchIndex >= 0
        ? { ...activeSearchLocation, globalIndex: safeActiveMatchIndex }
        : null,
    [activeSearchLocation, safeActiveMatchIndex],
  );
  const canSearchContent = contentChunks.length > 0 && Boolean(fullSource) && !loading && !error;

  const focusSearchInput = useCallback(() => {
    const input = searchInputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  const openSearch = useCallback(() => {
    if (!canSearchContent) return;
    if (isSearchOpen) {
      focusSearchInput();
      return;
    }
    setIsSearchOpen(true);
  }, [canSearchContent, focusSearchInput, isSearchOpen]);

  const closeSearch = useCallback(() => {
    setIsSearchOpen(false);
  }, []);

  const toggleSearch = useCallback(() => {
    if (isSearchOpen) {
      closeSearch();
    } else {
      openSearch();
    }
  }, [closeSearch, isSearchOpen, openSearch]);

  useEffect(() => {
    if (!isSearchOpen) return;
    focusSearchInput();
  }, [focusSearchInput, isSearchOpen]);

  const handleSearchQueryChange = useCallback((value: string) => {
    setSearchQuery(value);
    setActiveMatchIndex(0);
  }, []);

  const goToPreviousMatch = useCallback(() => {
    if (totalMatches <= 0) return;
    setActiveMatchIndex((prev) => {
      const current = ((prev % totalMatches) + totalMatches) % totalMatches;
      return (current - 1 + totalMatches) % totalMatches;
    });
    setSearchFocusRequestId((id) => id + 1);
  }, [totalMatches]);

  const goToNextMatch = useCallback(() => {
    if (totalMatches <= 0) return;
    setActiveMatchIndex((prev) => {
      const current = ((prev % totalMatches) + totalMatches) % totalMatches;
      return (current + 1) % totalMatches;
    });
    setSearchFocusRequestId((id) => id + 1);
  }, [totalMatches]);

  useShortcut("find-in-source", toggleSearch, {
    global: true,
    enabled: isActive && isFocused && canSearchContent,
    stopPropagation: true,
  });

  useEffect(() => {
    setIsSearchOpen(false);
    setSearchQuery("");
    setActiveMatchIndex(0);
    setSearchFocusRequestId(0);
  }, [source.id]);

  const {
    loading: deletingSource,
    error: deleteError,
    clearError: clearDeleteError,
    refetch: deleteSource,
  } = useFetch<Source>(
    `notebooks/${notebookId}/sources/${source.id}`,
    {
      method: "DELETE",
      onSuccess: () => {
        setIsDeleteModalOpen(false);
        onSourceDelete();
      },
      onError: (error) => {
        console.error("Error deleting source:", error.message);
      },
    },
    false,
  );

  const {
    data: sourceSummaryData,
    loading: isSummaryLoading,
    error: summaryFetchError,
    refetch: refetchSummary,
  } = useFetch<{ summary: string }>(
    `notebooks/${notebookId}/sources/${source.id}/summary`,
    {
      method: "GET",
      onError: (error) => {
        console.error("Error fetching source summary:", error.message);
      },
    },
    false,
  );

  const sourceSummary = sourceSummaryData?.summary;

  const handleSourceUpdated = useCallback(
    async (event: {
      notebookId?: string;
      sourceId?: string;
      status?: string;
      summary?: string;
      error?: string;
    }) => {
      if (event?.sourceId !== source.id) return;

      const summaryFailed =
        Boolean(event.error?.trim()) || (isSummaryGeneratingRef.current && !event.summary?.trim());

      if (summaryFailed) {
        setIsSummaryGenerating(false);
        const message =
          event.error?.trim() || "We couldn't generate the summary. Please try again.";
        setSummaryGenerateError(
          Object.assign(new Error(message), { status: 500, message }) as FetchError,
        );
        if (event.status === "FAILED") {
          void refetchSource(true, false);
        }
        return;
      }

      setSummaryGenerateError(null);
      setSummaryDeleteError(null);
      useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
      const result = await refetchSummary(true);
      setIsSummaryGenerating(false);
      if (!result.ok && result.error) {
        setSummaryGenerateError(result.error);
      }
      void refetchSource(true, false);
    },
    [source.id, notebookId, refetchSummary, refetchSource],
  );

  useRealtimeEvent("source.updated", handleSourceUpdated);

  useRealtimeReconnect(() => {
    if (!isSummaryGeneratingRef.current) return;
    useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
    void refetchSummary(true, false).then((result) => {
      if (result.ok && result.data?.summary?.trim()) {
        setIsSummaryGenerating(false);
        setSummaryGenerateError(null);
      }
    });
  });

  const { loading: isRegeneratingSummary, refetch: regenerateSummary } = useFetch<{
    summary: string;
  }>(
    `notebooks/${notebookId}/sources/${source.id}/summary`,
    {
      method: "POST",
      onSuccess: () => {
        setSummaryGenerateError(null);
        setSummaryDeleteError(null);
        setIsSummaryGenerating(true);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
      },
      onError: (error) => {
        console.error("Error regenerating source summary:", error.message);
        setIsSummaryGenerating(false);
        setSummaryGenerateError(error);
      },
    },
    false,
  );

  const { loading: isDeletingSummary, refetch: deleteSummary } = useFetch<void>(
    `notebooks/${notebookId}/sources/${source.id}/summary`,
    {
      method: "DELETE",
      onSuccess: () => {
        setSummaryDeleteError(null);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
        void refetchSummary(true);
      },
      onError: (error) => {
        console.error("Error deleting source summary:", error.message);
        setSummaryDeleteError(error);
      },
    },
    false,
  );

  const handleRegenerateSummary = useCallback(() => {
    setSummaryGenerateError(null);
    setSummaryDeleteError(null);
    void regenerateSummary(true);
  }, [regenerateSummary]);

  const handleDeleteSummary = useCallback(() => {
    setSummaryDeleteError(null);
    void deleteSummary(true);
  }, [deleteSummary]);

  useEffect(() => {
    setSummaryGenerateError(null);
    setSummaryDeleteError(null);
    setIsSummaryGenerating(false);
    void refetchSummary(true);
  }, [source.id, refetchSummary]);

  const isSummaryBusy =
    isSummaryLoading || isRegeneratingSummary || isSummaryGenerating || isDeletingSummary;
  const activeSummaryError = summaryGenerateError ?? summaryFetchError;

  return (
    <>
      <ViewerFrame className={className}>
        <div className="flex h-15 shrink-0 items-center px-4 pt-4 pb-3">
          <h2 className="flex min-w-0 flex-1 items-baseline gap-1.5 select-text">
            <span className="shrink-0 text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">
              Source /{" "}
            </span>
            <span className="truncate text-lg font-semibold select-text">
              {fullSource?.title || source.title || "Viewing source"}
            </span>
          </h2>
          <div className="flex items-center gap-1">
            {canSearchContent && (
              <Tooltip text="Search in source" position="bottom">
                <IconButton
                  icon={<SearchIcon className="size-4" />}
                  onClick={toggleSearch}
                  variant={isSearchOpen ? "secondary" : "ghost"}
                  size="sm"
                  ariaLabel="Search in source"
                  aria-expanded={isSearchOpen}
                />
              </Tooltip>
            )}
            <Menu>
              <MenuTrigger>
                <IconButton
                  icon={<DotsVerticalIcon />}
                  variant="ghost"
                  size="sm"
                  ariaLabel="More options"
                />
              </MenuTrigger>
              <MenuContent>
                <MenuItem
                  icon={<CopyIcon />}
                  label="Copy source content"
                  onClick={() => {
                    const textToCopy = fullSource?.content || "";
                    void writeClipboardText(textToCopy).catch((err) => {
                      console.warn("Clipboard write failed:", err);
                    });
                  }}
                />
                {source.type === "Website" && (
                  <MenuItem
                    icon={<LinkIcon />}
                    label="Open source"
                    onClick={() => {
                      window.open(fullSource?.link, "_blank", "noopener noreferrer");
                    }}
                  />
                )}
                <MenuItem
                  icon={<DeleteIcon />}
                  label="Delete source"
                  variant="danger"
                  onClick={() => setIsDeleteModalOpen(true)}
                />
              </MenuContent>
            </Menu>
          </div>
        </div>
        <Divider className="my-0" />
        {loading && (
          <div className="flex size-full items-center justify-center">
            <Spinner />
          </div>
        )}
        {error && (
          <div className="flex flex-col items-start gap-3 p-4">
            <Alert variant="danger" message={`We couldn't load this source: ${error.message}`} />
            <Button
              variant="ghost"
              size="sm"
              icon={<RestartIcon className="h-4 w-4" />}
              onClick={() => void refetchSource(true)}
            >
              Try again
            </Button>
          </div>
        )}
        {fullSource && !loading && !error && (
          <>
            <AnimatePresence initial={false}>
              {isSearchOpen && (
                <motion.div
                  key="source-search-bar"
                  initial={effectiveReducedMotion ? false : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={effectiveReducedMotion ? undefined : { opacity: 0, height: 0 }}
                  transition={
                    effectiveReducedMotion ? { duration: 0 } : { duration: 0.16, ease: "easeOut" }
                  }
                  className="shrink-0 overflow-hidden border-b border-gray-200 bg-gray-50/50 dark:border-gray-800 dark:bg-gray-900/30"
                >
                  <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-6 py-2.5">
                    <div className="min-w-0 flex-1">
                      <SourceSearchBar
                        query={searchQuery}
                        onQueryChange={handleSearchQueryChange}
                        activeMatchNumber={totalMatches > 0 ? safeActiveMatchIndex + 1 : 0}
                        totalMatches={totalMatches}
                        inputRef={searchInputRef}
                        onPrevious={goToPreviousMatch}
                        onNext={goToNextMatch}
                        onClose={closeSearch}
                        disabled={!canSearchContent}
                      />
                    </div>
                    <Tooltip text="Close search" position="bottom">
                      <IconButton
                        icon={<CloseIcon className="size-4" />}
                        onClick={closeSearch}
                        variant="ghost"
                        size="sm"
                        ariaLabel="Close search"
                      />
                    </Tooltip>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={scrollContainerRef} className="w-full flex-1 overflow-y-auto">
              <div className="mx-auto flex w-full max-w-3xl flex-col">
                <div className="px-6 pt-6">
                  <Card className="bg-gray-50/70 dark:bg-gray-800/50">
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                        Summary of this source
                      </h3>
                      <div className="flex gap-2">
                        {sourceSummary && !isSummaryBusy && !activeSummaryError && (
                          <Menu>
                            <MenuTrigger>
                              <IconButton
                                icon={<DotsVerticalIcon />}
                                variant="ghost"
                                size="sm"
                                ariaLabel="More options"
                              />
                            </MenuTrigger>
                            <MenuContent>
                              <MenuItem
                                icon={<CopyIcon />}
                                label="Copy summary"
                                onClick={() => {
                                  void writeClipboardText(sourceSummary).catch((err) => {
                                    console.warn("Clipboard write failed:", err);
                                  });
                                }}
                                disabled={isSummaryBusy}
                              />
                              <MenuItem
                                icon={<RestartIcon />}
                                label="Regenerate summary"
                                onClick={handleRegenerateSummary}
                                disabled={isSummaryBusy}
                              />
                              <MenuItem
                                icon={<DeleteIcon />}
                                label="Delete summary"
                                variant="danger"
                                onClick={handleDeleteSummary}
                                disabled={isSummaryBusy}
                              />
                            </MenuContent>
                          </Menu>
                        )}
                      </div>
                    </div>
                    {summaryDeleteError && (
                      <div className="mb-3">
                        <Alert
                          message={getHttpErrorMessage(summaryDeleteError.status)}
                          variant="danger"
                        />
                      </div>
                    )}
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={
                          isSummaryBusy
                            ? "loading"
                            : activeSummaryError
                              ? "generateError"
                              : sourceSummary?.trim()
                                ? "summary"
                                : "empty"
                        }
                        initial={effectiveReducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={effectiveReducedMotion ? undefined : { opacity: 0 }}
                        transition={
                          effectiveReducedMotion
                            ? { duration: 0 }
                            : { duration: 0.15, ease: "easeInOut" }
                        }
                      >
                        {isSummaryBusy ? (
                          <Skeleton lines={6} />
                        ) : activeSummaryError ? (
                          <div className="flex flex-col items-start gap-3">
                            <Alert
                              message={getHttpErrorMessage(activeSummaryError.status)}
                              variant="danger"
                            />
                            <Button
                              onClick={
                                summaryGenerateError
                                  ? handleRegenerateSummary
                                  : () => void refetchSummary(true)
                              }
                              disabled={isSummaryBusy}
                              variant="ghost"
                              size="sm"
                              icon={<RestartIcon className="h-4 w-4" />}
                            >
                              {summaryGenerateError ? "Regenerate summary" : "Try again"}
                            </Button>
                          </div>
                        ) : sourceSummary?.trim() ? (
                          <div className="max-w-none text-base leading-relaxed font-medium text-gray-900 select-text dark:text-gray-100">
                            <Markdown
                              text={sourceSummary}
                              baseUrl={fullSource?.link || source.link}
                            />
                          </div>
                        ) : (
                          <Button onClick={handleRegenerateSummary} icon={<StarsIcon />}>
                            Generate summary
                          </Button>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </Card>
                </div>
                <div className="flex-1">
                  <div className="h-auto min-h-[80%] w-full overflow-x-hidden px-6 py-8 wrap-break-word select-text">
                    <div className="max-w-none leading-relaxed">
                      {contentChunks.length > 0 ? (
                        <VirtualizedSourceChunks
                          chunks={contentChunks}
                          baseUrl={fullSource?.link || source.link}
                          scrollContainerRef={scrollContainerRef}
                          isActive={isActive}
                          searchQuery={isSearchOpen ? searchIndex.query : ""}
                          activeSearchMatch={isSearchOpen ? activeSearchMatch : null}
                          searchFocusRequestId={searchFocusRequestId}
                          highlightOwnerId={searchHighlightOwnerId}
                        />
                      ) : fullSource.status === "PENDING" ? (
                        <Skeleton
                          lines={10}
                          className="[&>div]:bg-gray-200! dark:[&>div]:bg-gray-800!"
                        />
                      ) : fullSource.status === "FAILED" ? (
                        <Alert
                          variant="danger"
                          message="We couldn't extract readable content from this source."
                        />
                      ) : (
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          No readable content is available for this source.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </ViewerFrame>

      <ConfirmDialog
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (deletingSource) return;
          setIsDeleteModalOpen(false);
          clearDeleteError();
        }}
        onConfirm={() => void deleteSource()}
        closeOnOutsideClick={!deletingSource}
        closeOnEscape={!deletingSource}
        title="Delete source"
        description="This will permanently delete the source, and you won't be able to undo it."
        confirmLabel="Delete"
        pendingLabel="Deleting..."
        confirmVariant="danger"
        isPending={deletingSource}
      >
        {deleteError && (
          <Alert
            variant="danger"
            message={`We couldn't delete this source: ${deleteError.message}`}
          />
        )}
      </ConfirmDialog>
    </>
  );
});
