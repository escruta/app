import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState, useCallback, type ReactNode } from "react";

import { RestartIcon, StarsIcon, StudyIcon } from "@/components/icons";
import { AI_AUTO_OVERVIEW_COOKIE_KEY, DEFAULT_AI_SETTINGS } from "@/components/settings/lib/ai";
import {
  Alert,
  Button,
  Chip,
  IconButton,
  Tooltip,
  Skeleton,
  Spinner,
  CopyButton,
  SidePanel,
  PanelList,
  PanelListItem,
} from "@/components/ui";
import {
  useFetch,
  useRealtimeEvent,
  useRealtimeReconnect,
  useAccessibility,
  useCookie,
} from "@/hooks";
import type { GenerationJob, Source } from "@/interfaces";
import { panelSwitchTransition } from "@/lib/motion";
import { getHttpErrorMessage } from "@/lib/utils";

import { Markdown } from "../Markdown";
import { LearningMemoryModal } from "./LearningMemoryModal";

interface OverviewPanelProps {
  notebookId: string;
  readySourcesCount: number;
  sources?: Source[];
  selectedSourceIds?: string[];
  onReviewWithTutor?: (concepts: string[]) => void;
  onOpenToolJob?: (job: GenerationJob) => void;
  onGeneratingChange?: (isGenerating: boolean) => void;
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 text-xs font-bold tracking-widest text-gray-500 uppercase select-none dark:text-gray-400">
      {children}
    </div>
  );
}

export function OverviewPanel({
  notebookId,
  readySourcesCount,
  sources = [],
  selectedSourceIds = [],
  onReviewWithTutor,
  onOpenToolJob,
  onGeneratingChange,
}: OverviewPanelProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const { value: autoGenerateOverview } = useCookie<boolean>(
    AI_AUTO_OVERVIEW_COOKIE_KEY,
    DEFAULT_AI_SETTINGS.autoGenerateOverview,
  );
  const [summaryGenerateError, setSummaryGenerateError] = useState<FetchError | null>(null);
  const [isSummaryGenerating, setIsSummaryGenerating] = useState(false);
  const [isAutoRegenerating, setIsAutoRegenerating] = useState(false);
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const isSummaryGeneratingRef = useRef(false);
  isSummaryGeneratingRef.current = isSummaryGenerating;

  const summaryOptions = useMemo(
    () => ({
      method: "GET" as const,
      onError: (error: FetchError) => {
        console.error("Error fetching summary:", error.message);
      },
    }),
    [],
  );

  const {
    data: notebookSummaryData,
    loading: isSummaryLoading,
    error: summaryFetchError,
    refetch: refetchSummary,
  } = useFetch<{ summary: string; topics: string[] }>(
    `notebooks/${notebookId}/summary`,
    summaryOptions,
  );

  const handleSummaryUpdated = useCallback(
    async (event: { notebookId?: string; summary?: string; error?: string }) => {
      if (event?.notebookId !== notebookId) return;

      const failed = Boolean(event.error?.trim()) || !event.summary?.trim();
      if (failed) {
        setIsSummaryGenerating(false);
        setIsAutoRegenerating(false);
        const message =
          event.error?.trim() || "We couldn't generate the overview. Please try again.";
        setSummaryGenerateError(
          Object.assign(new Error(message), { status: 500, message }) as FetchError,
        );
        return;
      }

      setSummaryGenerateError(null);
      useFetch.clearCache(`notebooks/${notebookId}/summary`);
      const result = await refetchSummary(true);
      setIsSummaryGenerating(false);
      setIsAutoRegenerating(false);
      if (!result.ok && result.error) {
        setSummaryGenerateError(result.error);
      }
    },
    [notebookId, refetchSummary],
  );

  useRealtimeEvent("summary.updated", handleSummaryUpdated);

  useRealtimeReconnect(() => {
    if (!isSummaryGeneratingRef.current) return;
    useFetch.clearCache(`notebooks/${notebookId}/summary`);
    void refetchSummary(true, false).then((result) => {
      if (result.ok && result.data?.summary?.trim()) {
        setIsSummaryGenerating(false);
        setIsAutoRegenerating(false);
        setSummaryGenerateError(null);
      }
    });
  });

  const regenerateSummaryOptions = useMemo(
    () => ({
      method: "POST" as const,
      onSuccess: () => {
        setSummaryGenerateError(null);
        setIsSummaryGenerating(true);
        useFetch.clearCache(`notebooks/${notebookId}/summary`);
      },
      onError: (error: FetchError) => {
        console.error("Error generating summary:", error.message);
        setIsSummaryGenerating(false);
        setIsAutoRegenerating(false);
        setSummaryGenerateError(error);
      },
    }),
    [notebookId],
  );

  const { loading: isSummaryRegenerating, refetch: regenerateSummary } = useFetch<{
    summary: string;
  }>(`notebooks/${notebookId}/summary`, regenerateSummaryOptions, false);

  const handleRegenerateSummary = useCallback(() => {
    setSummaryGenerateError(null);
    void regenerateSummary(true);
  }, [regenerateSummary]);

  const isGeneratingOverview = isSummaryRegenerating || isSummaryGenerating || isAutoRegenerating;

  useEffect(() => {
    onGeneratingChange?.(isGeneratingOverview);
  }, [isGeneratingOverview, onGeneratingChange]);

  useEffect(() => {
    return () => {
      onGeneratingChange?.(false);
    };
  }, [onGeneratingChange]);

  const prevReadySourcesCountRef = useRef<number>(readySourcesCount);

  useEffect(() => {
    const prevCount = prevReadySourcesCountRef.current;
    const currentCount = readySourcesCount;
    prevReadySourcesCountRef.current = currentCount;

    if (currentCount === 0) {
      setIsAutoRegenerating(false);
      setIsSummaryGenerating(false);
      setSummaryGenerateError(null);
      return;
    }

    if (!autoGenerateOverview) {
      return;
    }

    if (prevCount !== currentCount) {
      setIsAutoRegenerating(true);
      setSummaryGenerateError(null);

      const timer = setTimeout(async () => {
        try {
          await regenerateSummary(true);
        } finally {
          setIsAutoRegenerating(false);
        }
      }, 1000);

      return () => {
        clearTimeout(timer);
        setIsAutoRegenerating(false);
      };
    }
  }, [readySourcesCount, notebookId, regenerateSummary, autoGenerateOverview]);

  const notebookSummary = notebookSummaryData?.summary;
  const activeError = summaryGenerateError ?? summaryFetchError;
  const isLoading = isSummaryLoading || isGeneratingOverview;

  const keyTopics = notebookSummaryData?.topics ?? [];

  return (
    <>
      <SidePanel
        title="Overview"
        actions={
          <>
            {notebookSummary && !isLoading && !activeError && (
              <>
                <Tooltip text="Copy summary" position="bottom">
                  <CopyButton
                    textToCopy={notebookSummary}
                    tooltipText="Copy summary"
                    variant="secondary"
                    disabled={isLoading}
                  />
                </Tooltip>
                <Tooltip text="Regenerate summary" position="bottom">
                  <IconButton
                    icon={<RestartIcon />}
                    variant="secondary"
                    size="sm"
                    onClick={handleRegenerateSummary}
                    disabled={isLoading || readySourcesCount === 0}
                    ariaLabel="Regenerate summary"
                  />
                </Tooltip>
              </>
            )}
            {isGeneratingOverview && (
              <Tooltip
                text={isAutoRegenerating ? "Auto-regenerating..." : "Generating summary..."}
                position="bottom"
              >
                <div className="flex h-8 w-8 items-center justify-center">
                  <Spinner />
                </div>
              </Tooltip>
            )}
            <Tooltip text="Learning memory" position="bottom">
              <IconButton
                icon={<StudyIcon />}
                variant="secondary"
                size="sm"
                onClick={() => setIsMemoryModalOpen(true)}
                ariaLabel="Learning memory"
              />
            </Tooltip>
          </>
        }
        contentClassName="space-y-6 px-4 py-4"
      >
        <motion.div
          key={
            isLoading
              ? "loading"
              : activeError
                ? "error"
                : notebookSummary?.trim()
                  ? "summary"
                  : "empty"
          }
          initial={effectiveReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={effectiveReducedMotion ? { duration: 0 } : panelSwitchTransition}
          className="max-w-none"
        >
          {isLoading ? (
            <Skeleton lines={6} className="w-full" />
          ) : activeError ? (
            <div className="flex flex-col gap-3">
              <Alert variant="danger" message={getHttpErrorMessage(activeError.status)} />
              <Button
                onClick={
                  summaryGenerateError ? handleRegenerateSummary : () => void refetchSummary(true)
                }
                disabled={isLoading || (Boolean(summaryGenerateError) && readySourcesCount === 0)}
                variant="ghost"
                size="sm"
                icon={<RestartIcon className="h-4 w-4" />}
              >
                {summaryGenerateError ? "Regenerate summary" : "Try again"}
              </Button>
            </div>
          ) : notebookSummary?.trim() ? (
            <div className="flex flex-col gap-1.5">
              <SectionLabel>Summary</SectionLabel>
              <div className="text-sm leading-relaxed select-text">
                <Markdown text={notebookSummary} />
              </div>
            </div>
          ) : (
            <div className="flex size-full flex-col items-center justify-start pt-24 text-center">
              <div className="mb-5 flex size-20 items-center justify-center rounded-xs border border-blue-300 bg-blue-50 shadow-sm dark:border-blue-700 dark:bg-blue-950/30">
                <div className="size-10 text-blue-500 dark:text-blue-400">
                  <StarsIcon />
                </div>
              </div>
              <h3 className="mb-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
                No overview yet
              </h3>
              <p className="max-w-xs text-sm leading-relaxed text-gray-500 dark:text-gray-400">
                Summarize all the information gathered from your sources into one clear overview.
              </p>
              {readySourcesCount > 0 && (
                <Button className="mt-5" onClick={handleRegenerateSummary} disabled={isLoading}>
                  Generate summary
                </Button>
              )}
            </div>
          )}
        </motion.div>

        {!isLoading && !activeError && keyTopics.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <SectionLabel>Key concepts</SectionLabel>
            <PanelList className="flex flex-wrap gap-1.5">
              {keyTopics.map((topic) => (
                <PanelListItem key={topic}>
                  <Chip size="sm" title={topic} className="select-text">
                    {topic}
                  </Chip>
                </PanelListItem>
              ))}
            </PanelList>
          </div>
        )}
      </SidePanel>

      <LearningMemoryModal
        isOpen={isMemoryModalOpen}
        onClose={() => setIsMemoryModalOpen(false)}
        notebookId={notebookId}
        sources={sources}
        selectedSourceIds={selectedSourceIds}
        onReviewWithTutor={onReviewWithTutor}
        onOpenToolJob={onOpenToolJob}
      />
    </>
  );
}
