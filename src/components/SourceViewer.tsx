import {
  memo,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from "react";
import { motion, AnimatePresence } from "motion/react";
import { useFetch, useRealtimeEvent, useAccessibility } from "@/hooks";
import type { Source } from "@/interfaces";
import {
  DeleteIcon,
  LinkIcon,
  CopyIcon,
  RestartIcon,
  StarsIcon,
  DotsVerticalIcon,
} from "@/components/icons";
import {
  Alert,
  Button,
  Card,
  IconButton,
  Modal,
  Divider,
  Spinner,
  Skeleton,
  Menu,
  MenuTrigger,
  MenuContent,
  MenuItem,
  ViewerFrame,
} from "@/components/ui";
import { writeClipboardText } from "@/lib/clipboard";
import { getYouTubeVideoId, getHttpErrorMessage } from "@/lib/utils";
import { Markdown } from "./Markdown";

const TARGET_CHUNK_SIZE = 2200;
const HARD_MAX_CHUNK_SIZE = 4500;
const MAX_DIRECT_CHUNKS = 12;
const INITIAL_WINDOW_SIZE = 6;
const OVERSCAN_PX = 900;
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

const SourceChunkItem = memo(function SourceChunkItem({
  chunk,
  baseUrl,
}: {
  chunk: string;
  baseUrl?: string;
}) {
  return <Markdown text={chunk} baseUrl={baseUrl} />;
});

interface VirtualizedSourceChunksProps {
  chunks: string[];
  baseUrl?: string;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  isActive: boolean;
}

function VirtualizedSourceChunks({
  chunks,
  baseUrl,
  scrollContainerRef,
  isActive,
}: VirtualizedSourceChunksProps) {
  const shouldVirtualize = chunks.length > MAX_DIRECT_CHUNKS;
  const listRef = useRef<HTMLDivElement>(null);
  const heightsRef = useRef<Float64Array>(new Float64Array(0));
  const offsetsRef = useRef<Float64Array>(new Float64Array(1));
  const savedScrollTopRef = useRef<number>(0);
  const listOffsetTopRef = useRef<number>(0);
  const observedNodesRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const chunkObserverRef = useRef<ResizeObserver | null>(null);
  const rafIdRef = useRef<number>(0);

  const [range, setRange] = useState<{ start: number; end: number }>(() => ({
    start: 0,
    end: Math.min(Math.max(0, chunks.length - 1), INITIAL_WINDOW_SIZE - 1),
  }));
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

  const computeRange = useCallback(
    (scrollTop: number, clientHeight: number) => {
      const count = chunks.length;
      if (count === 0) return { start: 0, end: -1 };
      const offsets = offsetsRef.current;
      const listTop = listOffsetTopRef.current;
      const relTop = Math.max(0, scrollTop - listTop - OVERSCAN_PX);
      const relBottom = Math.max(
        relTop,
        scrollTop - listTop + Math.max(clientHeight, 600) + OVERSCAN_PX,
      );
      const start = findOffsetIndex(offsets, count, relTop);
      const end = Math.min(count - 1, Math.max(start, findOffsetIndex(offsets, count, relBottom)));
      return { start, end };
    },
    [chunks.length],
  );

  const syncRange = useCallback(() => {
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl || !shouldVirtualize) return;
    const scrollTop = scrollEl.scrollTop;
    savedScrollTopRef.current = scrollTop;
    const next = computeRange(scrollTop, scrollEl.clientHeight);
    setRange((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, [scrollContainerRef, shouldVirtualize, computeRange]);

  const scheduleSync = useCallback(
    (bumpLayout = false) => {
      if (rafIdRef.current) return;
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = 0;
        if (bumpLayout) {
          setLayoutVersion((v) => v + 1);
        }
        syncRange();
      });
    },
    [syncRange],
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

    measureListOffsetTop();
    const next = computeRange(targetScrollTop, scrollEl.clientHeight);
    setRange((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, [shouldVirtualize, isActive, chunks, scrollContainerRef, measureListOffsetTop, computeRange]);

  useEffect(() => {
    if (!shouldVirtualize || !isActive) return;
    const scrollEl = scrollContainerRef.current;
    if (!scrollEl) return;

    const handleScroll = () => {
      savedScrollTopRef.current = scrollEl.scrollTop;
      scheduleSync(false);
    };

    const containerResizeObserver = new ResizeObserver(() => {
      measureListOffsetTop();
      scheduleSync(false);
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
  }, [shouldVirtualize, isActive, scrollContainerRef, measureListOffsetTop, scheduleSync]);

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

        scheduleSync(true);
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
  }, [shouldVirtualize, isActive, scrollContainerRef, scheduleSync]);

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
          <div key={index}>
            <SourceChunkItem chunk={chunk} baseUrl={baseUrl} />
          </div>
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
      <div
        key={i}
        data-chunk-index={i}
        ref={(node) => setChunkNodeRef(i, node)}
        className="flow-root"
      >
        <SourceChunkItem chunk={chunks[i]} baseUrl={baseUrl} />
      </div>,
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
  className?: string;
}

export const SourceViewer = memo(function SourceViewer({
  notebookId,
  source,
  handleCloseSource,
  onSourceDelete,
  isActive = true,
  className,
}: SourceViewerProps) {
  const [summaryGenerateError, setSummaryGenerateError] = useState<FetchError | null>(null);
  const [isSummaryGenerating, setIsSummaryGenerating] = useState(false);

  const {
    data: fullSource,
    loading,
    error,
    refetch: refetchSource,
  } = useFetch<Source>(`notebooks/${notebookId}/sources/${source.id}`);

  const { effectiveReducedMotion } = useAccessibility();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const youtubeVideoId =
    source.type === "YouTube Video" ? getYouTubeVideoId(fullSource?.link || source.link) : null;

  const contentChunks = useMemo(() => {
    if (!fullSource?.content) return [];
    return getOrSplitChunks(source.id, fullSource.content);
  }, [source.id, fullSource?.content]);

  const {
    loading: deletingSource,
    error: deleteError,
    refetch: deleteSource,
  } = useFetch<Source>(
    `notebooks/${notebookId}/sources/${source.id}`,
    {
      method: "DELETE",
      onSuccess: () => {
        setIsDeleteModalOpen(false);
        onSourceDelete();
        handleCloseSource();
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
    (event: { notebookId?: string; sourceId?: string; status?: string }) => {
      if (event?.sourceId !== source.id) return;
      setIsSummaryGenerating(false);
      setSummaryGenerateError(null);
      useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
      refetchSummary(true);
      refetchSource(true);
    },
    [source.id, notebookId, refetchSummary, refetchSource],
  );

  useRealtimeEvent("source.updated", handleSourceUpdated);

  const { loading: isRegeneratingSummary, refetch: regenerateSummary } = useFetch<{
    summary: string;
  }>(
    `notebooks/${notebookId}/sources/${source.id}/summary`,
    {
      method: "POST",
      onSuccess: () => {
        setSummaryGenerateError(null);
        setIsSummaryGenerating(true);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
      },
      onError: (error) => {
        console.error("Error regenerating source summary:", error.message);
        setIsSummaryGenerating(false);
        useFetch.clearCache(`notebooks/${notebookId}/sources/${source.id}/summary`);
        refetchSummary(true);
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
        refetchSummary(true);
      },
      onError: (error) => {
        console.error("Error deleting source summary:", error.message);
      },
    },
    false,
  );

  useEffect(() => {
    refetchSummary(true);
  }, [source.id]);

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
                  label={source.type === "YouTube Video" ? "Copy video URL" : "Copy source content"}
                  onClick={() => {
                    const textToCopy =
                      source.type === "YouTube Video"
                        ? fullSource?.link || source.link
                        : fullSource?.content || "";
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
          <div className="p-4">
            <Alert variant="danger" message={`We couldn't load this source: ${error.message}`} />
          </div>
        )}
        {fullSource && !loading && !error && (
          <div ref={scrollContainerRef} className="w-full flex-1 overflow-y-auto">
            <div className="mx-auto flex w-full max-w-3xl flex-col">
              <div className="px-6 pt-4">
                <Card className="bg-gray-50/70 dark:bg-gray-800/50">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                      Summary of this source
                    </h3>
                    <div className="flex gap-2">
                      {sourceSummary && (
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
                              disabled={
                                isSummaryLoading || isRegeneratingSummary || isSummaryGenerating
                              }
                            />
                            <MenuItem
                              icon={
                                isRegeneratingSummary || isSummaryGenerating ? (
                                  <Spinner size={16} />
                                ) : (
                                  <RestartIcon />
                                )
                              }
                              label="Regenerate summary"
                              onClick={regenerateSummary}
                              disabled={isRegeneratingSummary || isSummaryGenerating}
                            />
                            <MenuItem
                              icon={<DeleteIcon />}
                              label="Delete summary"
                              variant="danger"
                              onClick={deleteSummary}
                              disabled={
                                isDeletingSummary || isSummaryLoading || isRegeneratingSummary
                              }
                            />
                          </MenuContent>
                        </Menu>
                      )}
                    </div>
                  </div>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={
                        isSummaryLoading || isRegeneratingSummary || isSummaryGenerating
                          ? "loading"
                          : summaryGenerateError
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
                      {isSummaryLoading || isRegeneratingSummary || isSummaryGenerating ? (
                        <Skeleton lines={6} />
                      ) : summaryGenerateError ? (
                        <div className="flex flex-col gap-3">
                          <Alert
                            message={getHttpErrorMessage(summaryGenerateError.status)}
                            variant="danger"
                          />
                          <Button
                            onClick={regenerateSummary}
                            disabled={isRegeneratingSummary || isSummaryGenerating}
                            variant="ghost"
                            size="sm"
                            icon={<RestartIcon className="h-4 w-4" />}
                          >
                            Regenerate summary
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
                        <Button onClick={regenerateSummary} icon={<StarsIcon />}>
                          Generate summary
                        </Button>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </Card>
              </div>
              <div className="flex-1">
                {source.type === "YouTube Video" && youtubeVideoId ? (
                  <div className="h-auto min-h-[80%] w-full px-6 py-8">
                    <div className="mb-6 aspect-video w-full">
                      <iframe
                        src={`https://www.youtube.com/embed/${youtubeVideoId}`}
                        title={fullSource.title || "YouTube Video"}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        className="size-full"
                      />
                    </div>
                    {fullSource.content && (
                      <div className="overflow-x-hidden wrap-break-word select-text">
                        <div className="max-w-none leading-relaxed">
                          {contentChunks.length > 0 ? (
                            <VirtualizedSourceChunks
                              chunks={contentChunks}
                              baseUrl={fullSource?.link || source.link}
                              scrollContainerRef={scrollContainerRef}
                              isActive={isActive}
                            />
                          ) : (
                            <Skeleton
                              lines={10}
                              className="[&>div]:bg-gray-200! dark:[&>div]:bg-gray-800!"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="h-auto min-h-[80%] w-full overflow-x-hidden px-6 py-8 wrap-break-word select-text">
                    <div className="max-w-none leading-relaxed">
                      {contentChunks.length > 0 ? (
                        <VirtualizedSourceChunks
                          chunks={contentChunks}
                          baseUrl={fullSource?.link || source.link}
                          scrollContainerRef={scrollContainerRef}
                          isActive={isActive}
                        />
                      ) : (
                        <Skeleton
                          lines={10}
                          className="[&>div]:bg-gray-200! dark:[&>div]:bg-gray-800!"
                        />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </ViewerFrame>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        title="Delete source"
        actions={
          <>
            <Button variant="secondary" onClick={() => setIsDeleteModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deletingSource}
              onClick={async () => {
                await deleteSource();
              }}
              icon={deletingSource ? <Spinner /> : <DeleteIcon />}
            >
              {deletingSource ? "Deleting" : "Delete"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">
            This will permanently delete the source, and you won't be able to undo it.
          </p>
          {deleteError && (
            <div className="text-sm text-red-500">
              We couldn't delete this source: {deleteError.message}
            </div>
          )}
        </div>
      </Modal>
    </>
  );
});
