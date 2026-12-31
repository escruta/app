import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { SlidersIcon } from "@/components/icons";
import {
  REASONING_EFFORT_OPTIONS,
  RESPONSE_DETAIL_OPTIONS,
  type ReasoningEffort,
  type ResponseDetail,
} from "@/components/settings/lib/ai";
import { IconButton, SegmentedControl, Switch, Tooltip } from "@/components/ui";
import { useAccessibility, useShortcut } from "@/hooks";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface ChatOptionsButtonProps {
  reasoningEffort: ReasoningEffort;
  onReasoningEffortChange: (effort: ReasoningEffort) => void;
  responseDetail: ResponseDetail;
  onResponseDetailChange: (detail: ResponseDetail) => void;
  webSearchEnabled: boolean;
  onWebSearchEnabledChange: (enabled: boolean) => void;
  learningModeEnabled: boolean;
  onLearningModeChange: (enabled: boolean) => void;
  disabled?: boolean;
  onCloseFocus?: () => void;
}

export function ChatOptionsButton({
  reasoningEffort,
  onReasoningEffortChange,
  responseDetail,
  onResponseDetailChange,
  webSearchEnabled,
  onWebSearchEnabledChange,
  learningModeEnabled,
  onLearningModeChange,
  disabled = false,
  onCloseFocus,
}: ChatOptionsButtonProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const webSearchSwitchId = useId();
  const webSearchLabelId = useId();
  const webSearchDescriptionId = useId();
  const learningModeSwitchId = useId();
  const learningModeLabelId = useId();
  const learningModeDescriptionId = useId();
  const [position, setPosition] = useState<{ bottom: number; left: number }>({
    bottom: 0,
    left: 0,
  });

  const activeEffort = REASONING_EFFORT_OPTIONS.find((o) => o.value === reasoningEffort);

  const close = useCallback(
    (restoreFocus = false) => {
      setIsOpen(false);
      if (restoreFocus) {
        if (onCloseFocus) onCloseFocus();
        else triggerRef.current?.focus();
      }
    },
    [onCloseFocus],
  );

  const calculatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const gap = 8;
    const viewportPadding = 8;
    const panelWidth = 280;
    const maxLeft = Math.max(viewportPadding, window.innerWidth - panelWidth - viewportPadding);
    setPosition({
      bottom: window.innerHeight - rect.top + gap,
      left: Math.min(Math.max(viewportPadding, rect.left), maxLeft),
    });
  }, []);

  useLayoutEffect(() => {
    if (isOpen && !disabled) {
      calculatePosition();
    }
  }, [isOpen, disabled, calculatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleScrollOrResize = () => calculatePosition();
    window.addEventListener("scroll", handleScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", handleScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScrollOrResize, { capture: true });
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [isOpen, calculatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      close(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen, close]);

  useShortcut("dialog-close", () => close(true), {
    global: true,
    enabled: isOpen,
    preventDefault: false,
  });

  const toggle = () => {
    if (disabled) return;
    setIsOpen((prev) => !prev);
  };

  return (
    <div className="relative flex shrink-0">
      <Tooltip
        text={isOpen ? "" : "Chat options"}
        position="top"
        hideOnClick
        className="flex shrink-0"
      >
        <IconButton
          ref={triggerRef}
          icon={<SlidersIcon className="size-4.5" />}
          onClick={toggle}
          disabled={disabled}
          ariaLabel="Chat options"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-controls={isOpen ? panelId : undefined}
          size="md"
          variant="secondary"
          className={cn(
            "size-11 disabled:border-gray-200 disabled:bg-white disabled:text-gray-400 disabled:opacity-100 dark:disabled:border-gray-800 dark:disabled:bg-gray-900 dark:disabled:text-gray-600",
            isOpen &&
              "border-blue-500 ring-2 ring-blue-500/20 hover:border-blue-500 hover:bg-white hover:text-gray-700 active:bg-white dark:border-blue-400 dark:ring-blue-400/20 dark:hover:border-blue-400 dark:hover:bg-gray-900 dark:hover:text-gray-200 dark:active:bg-gray-900",
          )}
        />
      </Tooltip>

      {createPortal(
        <AnimatePresence>
          {isOpen && !disabled && (
            <motion.div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-label="Chat options"
              initial={effectiveReducedMotion ? false : { opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={effectiveReducedMotion ? undefined : { opacity: 0, y: 6, scale: 0.98 }}
              transition={
                effectiveReducedMotion ? { duration: 0 } : { duration: 0.14, ease: EASE_OUT }
              }
              style={{
                position: "fixed",
                zIndex: 1000,
                bottom: position.bottom,
                left: position.left,
              }}
              className={cn(
                "w-70 rounded-xs border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900",
                "shadow-lg ring-1 shadow-gray-950/10 ring-black/5 dark:shadow-black/40 dark:ring-white/5",
              )}
            >
              <div className="flex flex-col gap-3">
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-gray-900 dark:text-gray-100">
                    Reasoning effort
                  </p>
                  <SegmentedControl
                    ariaLabel="Reasoning effort"
                    options={REASONING_EFFORT_OPTIONS}
                    value={reasoningEffort}
                    onChange={onReasoningEffortChange}
                  />
                  {activeEffort?.description && (
                    <p className="mt-1.5 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
                      {activeEffort.description}
                    </p>
                  )}
                </div>

                <div className="-mx-3 h-px bg-gray-200 dark:bg-gray-800" />

                <div>
                  <p className="mb-1.5 text-xs font-semibold text-gray-900 dark:text-gray-100">
                    Response detail
                  </p>
                  <SegmentedControl
                    ariaLabel="Response detail"
                    options={RESPONSE_DETAIL_OPTIONS}
                    value={responseDetail}
                    onChange={onResponseDetailChange}
                  />
                </div>

                <div className="-mx-3 h-px bg-gray-200 dark:bg-gray-800" />

                <label
                  htmlFor={webSearchSwitchId}
                  className="group flex cursor-pointer items-start justify-between gap-3 select-none"
                >
                  <span className="block min-w-0">
                    <span
                      id={webSearchLabelId}
                      className="block text-xs font-semibold text-gray-900 dark:text-gray-100"
                    >
                      Web search
                    </span>
                    <span
                      id={webSearchDescriptionId}
                      className="mt-0.5 block text-[11px] leading-relaxed text-gray-500 dark:text-gray-400"
                    >
                      Let the assistant search the public web when your sources aren&apos;t enough.
                    </span>
                  </span>
                  <Switch
                    id={webSearchSwitchId}
                    checked={webSearchEnabled}
                    onChange={onWebSearchEnabledChange}
                    ariaLabelledBy={webSearchLabelId}
                    ariaDescribedBy={webSearchDescriptionId}
                    className="mt-0.5"
                  />
                </label>

                <div className="-mx-3 h-px bg-gray-200 dark:bg-gray-800" />

                <label
                  htmlFor={learningModeSwitchId}
                  className="group flex cursor-pointer items-start justify-between gap-3 select-none"
                >
                  <span className="block min-w-0">
                    <span
                      id={learningModeLabelId}
                      className="block text-xs font-semibold text-gray-900 dark:text-gray-100"
                    >
                      Learning mode
                    </span>
                    <span
                      id={learningModeDescriptionId}
                      className="mt-0.5 block text-[11px] leading-relaxed text-gray-500 dark:text-gray-400"
                    >
                      Guides you step by step with Socratic questions.
                    </span>
                  </span>
                  <Switch
                    id={learningModeSwitchId}
                    checked={learningModeEnabled}
                    onChange={onLearningModeChange}
                    ariaLabelledBy={learningModeLabelId}
                    ariaDescribedBy={learningModeDescriptionId}
                    className="mt-0.5"
                  />
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
