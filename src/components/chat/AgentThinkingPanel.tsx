import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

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

function StepBadgeIcon({ step }: { step: AgentStep }) {
  if (step.status === "running") {
    return <Spinner size={12} className="text-blue-600 dark:text-blue-400" />;
  }
  if (step.status === "error") {
    return <CloseIcon className="size-3 text-red-600 dark:text-red-400" />;
  }
  switch (step.type) {
    case "search":
      return <SearchIcon className="size-3 text-blue-600 dark:text-blue-400" />;
    case "read":
      return <FileTextIcon className="size-3 text-blue-600 dark:text-blue-400" />;
    case "context":
      return <BookOpenIcon className="size-3 text-blue-600 dark:text-blue-400" />;
    case "calculate":
      return <MathIcon className="size-3 text-blue-600 dark:text-blue-400" />;
    case "memory":
      return <StudyIcon className="size-3 text-blue-600 dark:text-blue-400" />;
    default:
      return <StarsIcon className="size-3 text-blue-600 dark:text-blue-400" />;
  }
}

function ThoughtItem({ step }: { step: AgentStep }) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isRunning = step.status === "running";
  const cleanedText = useMemo(() => cleanThoughtMarkdown(step.detail ?? ""), [step.detail]);

  useEffect(() => {
    if (!isRunning || !scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [cleanedText, isRunning]);

  if (!cleanedText) return null;

  return (
    <div
      ref={scrollRef}
      className={cn(
        "text-[13px] leading-relaxed text-gray-700 select-none dark:text-gray-300",
        "[&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
        "[&_li]:mb-1 [&_ol]:my-1.5 [&_ul]:my-1.5",
        "[&_h1]:my-2 [&_h1]:text-sm [&_h2]:my-2 [&_h2]:text-sm [&_h3]:my-1.5 [&_h3]:text-[13px]",
        "[&_strong]:font-semibold [&_strong]:text-gray-900 dark:[&_strong]:text-gray-100",
        isRunning && "max-h-56 overflow-y-auto pr-1",
      )}
    >
      <Markdown text={cleanedText} showLinks={false} />
    </div>
  );
}

function ToolItem({ step }: { step: AgentStep }) {
  const isRunning = step.status === "running";
  const isError = step.status === "error";
  const detail = cleanStepDetail(step.detail);
  const rationale = cleanThoughtMarkdown(step.rationale ?? "");
  const actionLabel = isRunning
    ? step.title
    : step.type === "search"
      ? "Searched"
      : step.type === "read"
        ? "Read"
        : step.type === "context"
          ? "Checked overview"
          : step.type === "calculate"
            ? "Calculated"
            : step.type === "memory"
              ? step.title.toLowerCase().startsWith("checking")
                ? "Checked learning memory"
                : "Updated learning memory"
              : step.title;

  const formattedResult = step.result
    ? cleanStepDetail(step.result.replace(/^Found\s+/, ""))
    : null;

  return (
    <div
      className={cn(
        "flex items-start gap-2.5 rounded-xs border px-3 py-2 wrap-break-word transition-colors select-none",
        isError
          ? "border-red-200 bg-red-50/60 dark:border-red-900/50 dark:bg-red-950/25"
          : "border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950/70",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-xs",
          isError ? "bg-red-100 dark:bg-red-950/60" : "bg-blue-50 dark:bg-blue-950/60",
        )}
      >
        <StepBadgeIcon step={step} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 text-xs leading-snug">
            <span className="font-semibold text-gray-900 dark:text-gray-100">{actionLabel}</span>
            {detail && (
              <span className="ml-1.5 font-medium text-gray-700 dark:text-gray-300">
                {step.type === "search" ? `"${detail}"` : detail}
              </span>
            )}
          </div>
          {formattedResult && !isRunning && (
            <span
              className={cn(
                "shrink-0 text-[11px] font-medium tabular-nums",
                isError ? "text-red-700 dark:text-red-300" : "text-gray-600 dark:text-gray-400",
              )}
            >
              {formattedResult}
            </span>
          )}
        </div>

        {rationale && (
          <p className="mt-0.5 text-xs leading-snug text-gray-600 dark:text-gray-400">
            {rationale}
          </p>
        )}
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

  if (visibleSteps.length === 0) {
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
            ? "border-blue-200 bg-blue-50/70 text-gray-900 hover:border-blue-300 hover:bg-blue-100/70 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-gray-100 dark:hover:border-blue-800/70 dark:hover:bg-blue-950/50"
            : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300 hover:bg-gray-100 hover:text-gray-900 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-300 dark:hover:border-gray-700 dark:hover:bg-gray-800/80 dark:hover:text-gray-100",
        )}
      >
        {isGroupRunning ? (
          <Spinner size={12} className="shrink-0 text-blue-600 dark:text-blue-400" />
        ) : (
          <StarsIcon className="size-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
        )}
        <span className="min-w-0 truncate font-semibold">{headerLabel}</span>
        <ChevronIcon
          direction={isExpanded ? "up" : "down"}
          className="size-3.5 shrink-0 text-gray-500 transition-transform duration-150 group-hover:text-gray-700 dark:text-gray-400 dark:group-hover:text-gray-200"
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
            <div className="mt-2 space-y-2.5 rounded-xs border border-gray-200 bg-gray-50/75 p-3.5 dark:border-gray-800 dark:bg-gray-900/45">
              {visibleSteps.map((step) =>
                step.type === "thought" ? (
                  <ThoughtItem key={step.id} step={step} />
                ) : (
                  <ToolItem key={step.id} step={step} />
                ),
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
