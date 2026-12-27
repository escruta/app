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
import { IconButton, Switch, Tooltip } from "@/components/ui";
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
  disabled = false,
  onCloseFocus,
}: ChatOptionsButtonProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [position, setPosition] = useState<{ bottom: number; left: number }>({
    bottom: 0,
    left: 0,
  });

  const hasCustomOptions =
    reasoningEffort !== "low" || responseDetail !== "balanced" || !webSearchEnabled;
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
        text={
          isOpen
            ? ""
            : hasCustomOptions
              ? webSearchEnabled
                ? `AI options (Effort: ${activeEffort?.label ?? reasoningEffort})`
                : "AI options (Web search off)"
              : "AI options"
        }
        position="top"
        hideOnClick
        className="flex shrink-0"
      >
        <div className="relative">
          <IconButton
            ref={triggerRef}
            icon={<SlidersIcon className="size-4.5" />}
            onClick={toggle}
            disabled={disabled}
            ariaLabel="AI options"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            aria-controls={isOpen ? panelId : undefined}
            size="md"
            variant="secondary"
            className={cn(
              "size-11",
              isOpen &&
                "border-blue-500 ring-2 ring-blue-500/20 dark:border-blue-400 dark:ring-blue-400/20",
              hasCustomOptions &&
                !isOpen &&
                "border-blue-200 bg-blue-50 text-blue-600 hover:border-blue-300 hover:bg-blue-100/70 dark:border-blue-500/35 dark:bg-blue-950/50 dark:text-blue-400 dark:hover:border-blue-500/50 dark:hover:bg-blue-950/80",
            )}
          />
          {hasCustomOptions && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 right-1.5 size-1.5 rounded-full bg-blue-500 dark:bg-blue-400"
            />
          )}
        </div>
      </Tooltip>

      {createPortal(
        <AnimatePresence>
          {isOpen && !disabled && (
            <motion.div
              ref={panelRef}
              id={panelId}
              role="dialog"
              aria-label="AI options"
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
                  <div className="mb-1.5 flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                      Reasoning effort
                    </p>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400">
                      {activeEffort?.label}
                    </span>
                  </div>
                  <div
                    role="radiogroup"
                    aria-label="Reasoning effort"
                    className="grid grid-cols-3 gap-1 rounded-xs bg-gray-100 p-0.5 dark:bg-gray-800/80"
                  >
                    {REASONING_EFFORT_OPTIONS.map((option) => {
                      const isSelected = reasoningEffort === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => onReasoningEffortChange(option.value)}
                          className={cn(
                            "cursor-pointer rounded-xs px-2 py-1.5 text-xs font-medium transition-colors duration-150 select-none",
                            "focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:ring-blue-400/25",
                            isSelected
                              ? "bg-white text-blue-600 shadow-xs dark:bg-gray-900 dark:text-blue-400"
                              : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100",
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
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
                  <div
                    role="radiogroup"
                    aria-label="Response detail"
                    className="grid grid-cols-3 gap-1 rounded-xs bg-gray-100 p-0.5 dark:bg-gray-800/80"
                  >
                    {RESPONSE_DETAIL_OPTIONS.map((option) => {
                      const isSelected = responseDetail === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => onResponseDetailChange(option.value)}
                          className={cn(
                            "cursor-pointer rounded-xs px-2 py-1.5 text-xs font-medium transition-colors duration-150 select-none",
                            "focus-visible:ring-2 focus-visible:ring-blue-500/25 focus-visible:outline-none dark:focus-visible:ring-blue-400/25",
                            isSelected
                              ? "bg-white text-blue-600 shadow-xs dark:bg-gray-900 dark:text-blue-400"
                              : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100",
                          )}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="-mx-3 h-px bg-gray-200 dark:bg-gray-800" />

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-gray-900 dark:text-gray-100">
                      Web search
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
                      Let the assistant search the public web when your sources aren&apos;t enough.
                    </p>
                  </div>
                  <Switch
                    checked={webSearchEnabled}
                    onChange={onWebSearchEnabledChange}
                    ariaLabel="Enable web search"
                    className="mt-0.5"
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}
