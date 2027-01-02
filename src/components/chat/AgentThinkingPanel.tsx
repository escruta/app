import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import {
  BookOpenIcon,
  ChevronIcon,
  CloseIcon,
  FileTextIcon,
  MathIcon,
  SearchIcon,
  StarsIcon,
  StudyIcon,
} from "@/components/icons";
import { Spinner } from "@/components/ui";
import { useAccessibility } from "@/hooks";
import type { AgentStep } from "@/interfaces";
import { cn } from "@/lib/utils";

import { Markdown } from "../Markdown";

interface AgentThinkingPanelProps {
  steps: AgentStep[];
  isMessageStreaming?: boolean;
  autoExpand?: boolean;
}

const MIN_TOOL_STAGE_MS = 650;

interface QueuedStage {
  id: string;
  fallbackStep: AgentStep;
}

interface ActiveStage extends QueuedStage {
  startedAt: number;
}

function getToolStageLabel(step: AgentStep): string {
  const detail = cleanStepDetail(step.detail);
  if (step.type === "search" && detail) {
    return `Searching "${detail}"`;
  }
  if (step.type === "read" && detail) {
    return `Reading ${detail}`;
  }
  if (step.type === "calculate" && detail) {
    return `Calculating ${detail}`;
  }
  return step.title;
}

const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const TECHNICAL_ID_PATTERN = /\b(?:document|source|group|entity|passage)\s+id\s*:?\s*[^\s|,;)]*/gi;
const CHUNK_RANGE_PATTERN = /\s*\((?:around\s+)?chunks?[^)]*\)/gi;
const CHUNK_SUFFIX_PATTERN = /\s*\[\d+-\d+\]/g;

function cleanThoughtMarkdown(raw: string): string {
  return raw
    .replace(/\s*\[source_[a-fA-F0-9-]+\]/g, "")
    .replace(UUID_PATTERN, "")
    .replace(TECHNICAL_ID_PATTERN, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function cleanStepDetail(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const cleaned = raw
    .replace(TECHNICAL_ID_PATTERN, "")
    .replace(UUID_PATTERN, "")
    .replace(CHUNK_RANGE_PATTERN, "")
    .replace(CHUNK_SUFFIX_PATTERN, "")
    .replace(/^[\s|·:;,\-–—()]+|[\s|·:;,\-–—()]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!cleaned) return null;
  if (/^(?:document|source|group|entity|passage)(?:\s+id)?$/i.test(cleaned)) return null;
  if (/^[0-9a-f]{8,}$/i.test(cleaned)) return null;
  if (/^https?:\/\//i.test(cleaned)) return null;

  return cleaned;
}

function formatStepResult(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = cleanStepDetail(raw.replace(/^Found\s+/i, ""));
  if (!cleaned) return null;
  return cleaned.replace(/^Loaded\s+(\d+)\s+of\s+(\d+)\s+passages$/i, "$1 / $2 passages");
}

function getStepActionLabel(step: AgentStep): string {
  if (step.status === "running") {
    return step.title;
  }
  switch (step.type) {
    case "search":
      return "Searched";
    case "read":
      return "Read";
    case "context":
      return "Checked overview";
    case "calculate":
      return "Calculated";
    case "memory":
      return step.title.toLowerCase().startsWith("checking")
        ? "Checked learning memory"
        : "Updated learning memory";
    default:
      return step.title;
  }
}

interface DisplayStep {
  key: string;
  step: AgentStep;
  count: number;
}

function groupConsecutiveSteps(steps: AgentStep[]): DisplayStep[] {
  const result: DisplayStep[] = [];

  for (const step of steps) {
    const prev = result[result.length - 1];
    const canMerge =
      prev &&
      step.type === "read" &&
      prev.step.type === "read" &&
      step.status === "done" &&
      prev.step.status === "done" &&
      cleanStepDetail(step.detail) === cleanStepDetail(prev.step.detail) &&
      cleanThoughtMarkdown(step.rationale ?? "") ===
        cleanThoughtMarkdown(prev.step.rationale ?? "") &&
      formatStepResult(step.result) === formatStepResult(prev.step.result);

    if (canMerge) {
      prev.count += 1;
      continue;
    }

    result.push({
      key: step.id,
      step,
      count: 1,
    });
  }

  return result;
}

const LONG_QUERY_THRESHOLD = 48;

function StepBadgeIcon({ step }: { step: AgentStep }) {
  if (step.status === "running") {
    return <Spinner size={11} className="text-blue-600/90 dark:text-blue-400/90" />;
  }
  if (step.status === "error") {
    return <CloseIcon className="size-3 text-red-500 dark:text-red-400" />;
  }
  const iconClass = "size-3 text-gray-500/90 dark:text-gray-400";
  switch (step.type) {
    case "search":
      return <SearchIcon className={iconClass} />;
    case "read":
      return <FileTextIcon className={iconClass} />;
    case "context":
      return <BookOpenIcon className={iconClass} />;
    case "calculate":
      return <MathIcon className={iconClass} />;
    case "memory":
      return <StudyIcon className={iconClass} />;
    default:
      return <StarsIcon className={iconClass} />;
  }
}

function TimelineRail({ isLast, children }: { isLast: boolean; children: ReactNode }) {
  return (
    <div className="relative flex w-5 shrink-0 flex-col items-center">
      {children}
      {!isLast && (
        <span aria-hidden="true" className="w-px flex-1 bg-gray-200/80 dark:bg-gray-800/80" />
      )}
    </div>
  );
}

function ThoughtItem({
  step,
  isFirst,
  isLast,
}: {
  step: AgentStep;
  isFirst: boolean;
  isLast: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isRunning = step.status === "running";
  const cleanedText = useMemo(() => cleanThoughtMarkdown(step.detail ?? ""), [step.detail]);

  useEffect(() => {
    if (!isRunning || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [cleanedText, isRunning]);

  if (!cleanedText) return null;

  return (
    <div className="flex gap-3">
      <TimelineRail isLast={isLast}>
        {!isFirst && (
          <span aria-hidden="true" className="h-2 w-px bg-gray-200/80 dark:bg-gray-800/80" />
        )}
        <span
          aria-hidden="true"
          className={cn(
            "size-1.5 shrink-0 rounded-xs",
            isFirst && "mt-2",
            isRunning
              ? "bg-blue-500/85 ring-2 ring-blue-500/20 dark:bg-blue-400/85 dark:ring-blue-400/20"
              : "bg-gray-300 dark:bg-gray-600",
          )}
        />
      </TimelineRail>

      <div
        ref={scrollRef}
        className={cn(
          "min-w-0 flex-1 text-[13px] leading-relaxed text-gray-600 select-none dark:text-gray-300/90",
          !isLast && "pb-3.5",
          "[&_p]:my-1 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
          "[&_li]:mb-0.5 [&_ol]:my-1 [&_ul]:my-1",
          "[&_h1]:my-1.5 [&_h1]:text-xs [&_h1]:font-semibold [&_h2]:my-1.5 [&_h2]:text-xs [&_h2]:font-semibold [&_h3]:my-1 [&_h3]:text-xs [&_h3]:font-semibold",
          "[&_strong]:font-semibold [&_strong]:text-gray-800 dark:[&_strong]:text-gray-200",
          isRunning && "max-h-56 overflow-y-auto pr-1",
        )}
      >
        <Markdown text={cleanedText} showLinks={false} />
      </div>
    </div>
  );
}

function ToolItem({ step, count, isLast }: { step: AgentStep; count: number; isLast: boolean }) {
  const isRunning = step.status === "running";
  const isError = step.status === "error";
  const detail = cleanStepDetail(step.detail);
  const rationale = cleanThoughtMarkdown(step.rationale ?? "");
  const actionLabel = getStepActionLabel(step);
  const formattedResult = formatStepResult(step.result);
  const isLongSearchQuery =
    step.type === "search" && Boolean(detail && detail.length > LONG_QUERY_THRESHOLD);

  return (
    <div className="flex gap-3">
      <TimelineRail isLast={isLast}>
        <span
          className={cn(
            "flex size-5 shrink-0 items-center justify-center rounded-xs border",
            isError
              ? "border-red-200/70 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/50"
              : isRunning
                ? "border-blue-200/70 bg-blue-50/70 dark:border-blue-800/60 dark:bg-blue-950/40"
                : "border-gray-200/80 bg-white/75 dark:border-gray-700/75 dark:bg-gray-900/80",
          )}
        >
          <StepBadgeIcon step={step} />
        </span>
      </TimelineRail>

      <div className={cn("min-w-0 flex-1 select-none", !isLast && "pb-3.5")}>
        <div
          className={cn(
            "min-w-0 wrap-break-word",
            isError &&
              "rounded-xs bg-red-50/45 px-2.5 py-1.5 ring-1 ring-red-200/60 dark:bg-red-950/20 dark:ring-red-900/45",
          )}
        >
          <div className="flex min-h-5 flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <div className="flex min-w-0 items-center gap-1.5 text-xs leading-snug">
              <span
                className={cn(
                  "shrink-0 font-semibold",
                  isError ? "text-red-800 dark:text-red-200" : "text-gray-800 dark:text-gray-200",
                )}
              >
                {actionLabel}
              </span>

              {detail && !isLongSearchQuery && (
                <span className="truncate font-medium text-gray-600/90 dark:text-gray-300">
                  {step.type === "search" ? `"${detail}"` : detail}
                </span>
              )}

              {count > 1 && (
                <span className="shrink-0 rounded-xs bg-gray-200/60 px-1.5 py-0.5 text-[10px] leading-none font-medium text-gray-600/90 tabular-nums dark:bg-gray-800/80 dark:text-gray-300">
                  ×{count}
                </span>
              )}
            </div>

            {formattedResult && !isRunning && (
              <span
                className={cn(
                  "shrink-0 rounded-xs px-1.5 py-0.5 text-[11px] leading-none font-medium tabular-nums",
                  isError
                    ? "bg-red-100/70 text-red-700 dark:bg-red-950/65 dark:text-red-300"
                    : "bg-gray-100/90 text-gray-600/90 dark:bg-gray-800/70 dark:text-gray-400",
                )}
              >
                {formattedResult}
              </span>
            )}
          </div>

          {detail && isLongSearchQuery && (
            <p className="mt-1.5 rounded-xs bg-white/60 px-2.5 py-1.5 text-xs leading-relaxed text-gray-600 ring-1 ring-gray-200/55 dark:bg-gray-950/35 dark:text-gray-300 dark:ring-gray-800/65">
              “{detail}”
            </p>
          )}

          {rationale && (
            <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              {rationale}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export function AgentThinkingPanel({
  steps,
  isMessageStreaming = false,
  autoExpand = true,
}: AgentThinkingPanelProps) {
  const { effectiveReducedMotion } = useAccessibility();

  const visibleSteps = useMemo(
    () =>
      steps.filter(
        (s) =>
          s.type !== "text" &&
          s.type !== "synthesize" &&
          s.type !== "analyze" &&
          (s.type !== "thought" || Boolean(cleanThoughtMarkdown(s.detail ?? ""))),
      ),
    [steps],
  );

  const isGroupRunning = Boolean(isMessageStreaming);

  const [isExpanded, setIsExpanded] = useState<boolean>(Boolean(isMessageStreaming && autoExpand));
  const [activeStage, setActiveStage] = useState<ActiveStage | null>(null);
  const userToggledRef = useRef(false);
  const stageQueueRef = useRef<QueuedStage[]>([]);
  const seenToolStepsRef = useRef<Set<string>>(new Set());
  const stageTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!userToggledRef.current) {
      setIsExpanded(Boolean(isMessageStreaming && autoExpand));
    }
  }, [isMessageStreaming, autoExpand]);

  useEffect(
    () => () => {
      if (stageTimerRef.current !== null) {
        window.clearTimeout(stageTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    const clearStageTimer = () => {
      if (stageTimerRef.current !== null) {
        window.clearTimeout(stageTimerRef.current);
        stageTimerRef.current = null;
      }
    };

    const advanceStage = () => {
      const nextStage = stageQueueRef.current.shift();
      setActiveStage(nextStage ? { ...nextStage, startedAt: Date.now() } : null);
    };

    if (!isGroupRunning) {
      clearStageTimer();
      stageQueueRef.current = [];
      if (activeStage) {
        setActiveStage(null);
      }
      return;
    }

    for (const step of visibleSteps) {
      if (step.type === "thought" || seenToolStepsRef.current.has(step.id)) {
        continue;
      }
      seenToolStepsRef.current.add(step.id);
      stageQueueRef.current.push({ id: step.id, fallbackStep: step });
    }

    if (activeStage) {
      const currentStep =
        visibleSteps.find((step) => step.id === activeStage.id) ?? activeStage.fallbackStep;

      if (currentStep.status === "running") {
        clearStageTimer();
        return;
      }

      const elapsed = Date.now() - activeStage.startedAt;
      if (elapsed >= MIN_TOOL_STAGE_MS) {
        clearStageTimer();
        advanceStage();
        return;
      }

      if (stageTimerRef.current === null) {
        stageTimerRef.current = window.setTimeout(() => {
          stageTimerRef.current = null;
          const nextStage = stageQueueRef.current.shift();
          setActiveStage(nextStage ? { ...nextStage, startedAt: Date.now() } : null);
        }, MIN_TOOL_STAGE_MS - elapsed);
      }
      return;
    }

    advanceStage();
  }, [isGroupRunning, visibleSteps, activeStage]);

  const runningStep = useMemo(() => {
    for (let i = visibleSteps.length - 1; i >= 0; i--) {
      if (visibleSteps[i].status === "running") {
        return visibleSteps[i];
      }
    }
    return null;
  }, [visibleSteps]);

  const toolStepsCount = useMemo(
    () => visibleSteps.filter((s) => s.type !== "thought").length,
    [visibleSteps],
  );
  const hasThought = useMemo(
    () =>
      visibleSteps.some(
        (s) => s.type === "thought" && Boolean(cleanThoughtMarkdown(s.detail ?? "")),
      ),
    [visibleSteps],
  );

  const activeStageStep = useMemo(
    () =>
      activeStage
        ? (visibleSteps.find((step) => step.id === activeStage.id) ?? activeStage.fallbackStep)
        : null,
    [activeStage, visibleSteps],
  );

  const headerLabel = useMemo(() => {
    if (isGroupRunning) {
      if (activeStage && activeStageStep) {
        return getToolStageLabel(activeStageStep);
      }
      if (runningStep) {
        if (runningStep.type === "thought") {
          return "Thinking...";
        }
        return getToolStageLabel(runningStep);
      }
      return "Thinking...";
    }

    if (hasThought && toolStepsCount > 0) {
      const actionText = `${toolStepsCount} step${toolStepsCount === 1 ? "" : "s"}`;
      return `Thought · ${actionText}`;
    }
    if (hasThought) {
      return "Thought";
    }
    const actionText = `${toolStepsCount} step${toolStepsCount === 1 ? "" : "s"}`;
    return actionText;
  }, [isGroupRunning, activeStage, activeStageStep, runningStep, hasThought, toolStepsCount]);

  const displaySteps = useMemo(() => groupConsecutiveSteps(visibleSteps), [visibleSteps]);

  if (displaySteps.length === 0) {
    return null;
  }

  return (
    <div className="my-0.5 w-full select-none">
      <button
        type="button"
        onClick={() => {
          userToggledRef.current = true;
          setIsExpanded((prev) => !prev);
        }}
        aria-expanded={isExpanded}
        title={headerLabel}
        className={cn(
          "group inline-flex max-w-[min(100%,24rem)] cursor-pointer items-center gap-2 rounded-xs border px-2.5 py-1 text-left text-xs transition-colors duration-150 select-none focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:border-blue-400 dark:focus-visible:ring-blue-400/25",
          isGroupRunning
            ? "border-blue-200/90 bg-blue-50/60 text-blue-950 hover:border-blue-300 hover:bg-blue-50 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100 dark:hover:border-blue-800/70 dark:hover:bg-blue-950/45"
            : "border-gray-200/90 bg-gray-50/80 text-gray-700 hover:border-gray-300 hover:bg-gray-100/80 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900/50 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-gray-800/70 dark:hover:text-gray-100",
        )}
      >
        {isGroupRunning ? (
          <Spinner size={12} className="shrink-0 text-blue-600 dark:text-blue-400" />
        ) : (
          <StarsIcon className="size-3.5 shrink-0 text-blue-600/85 dark:text-blue-400/85" />
        )}
        <span className="min-w-0 truncate font-semibold">{headerLabel}</span>
        <ChevronIcon
          direction={isExpanded ? "up" : "down"}
          className="size-3.5 shrink-0 text-gray-400 transition-colors duration-150 group-hover:text-gray-600 dark:text-gray-500 dark:group-hover:text-gray-300"
        />
      </button>

      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={effectiveReducedMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={effectiveReducedMotion ? undefined : { opacity: 0, height: 0 }}
            transition={
              effectiveReducedMotion ? { duration: 0 } : { duration: 0.16, ease: "easeOut" }
            }
            className="overflow-hidden select-none"
          >
            <div className="mt-2 rounded-xs border border-gray-200/75 bg-gray-50/45 px-3.5 py-3 dark:border-gray-800/75 dark:bg-gray-900/30">
              {displaySteps.map((item, index) => {
                const isFirst = index === 0;
                const isLast = index === displaySteps.length - 1;
                return item.step.type === "thought" ? (
                  <ThoughtItem key={item.key} step={item.step} isFirst={isFirst} isLast={isLast} />
                ) : (
                  <ToolItem key={item.key} step={item.step} count={item.count} isLast={isLast} />
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
