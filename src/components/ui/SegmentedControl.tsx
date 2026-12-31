import { motion } from "motion/react";
import { useId, type ReactNode } from "react";

import { useAccessibility } from "@/hooks";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";

import { RadioGroup, RadioOption } from "./RadioGroup";

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

const BASE_OPTION_STYLES =
  "group relative flex min-w-0 cursor-pointer items-center justify-center rounded-xs px-2 py-1.5 text-xs transition-colors duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/30 focus-visible:ring-inset disabled:cursor-not-allowed disabled:opacity-50 disabled:pointer-events-none dark:focus-visible:ring-blue-400/35";

const SELECTED_OPTION_STYLES = "font-semibold text-blue-700 dark:text-blue-300";

const UNSELECTED_OPTION_STYLES =
  "font-medium text-gray-600 hover:bg-white/55 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800/55 dark:hover:text-gray-100";

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  const { effectiveReducedMotion } = useAccessibility();
  const indicatorId = `segmented-control-indicator-${useId()}`;

  return (
    <RadioGroup
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      disabled={disabled}
      className={cn(
        "relative grid auto-cols-fr grid-flow-col gap-0.5 rounded-xs border border-gray-200 bg-gray-100/80 p-0.5 dark:border-gray-800 dark:bg-gray-950/70",
        className,
      )}
    >
      {options.map((option, index) => {
        const isSelected = value === option.value;
        const previous = options[index - 1];
        const showSeparator = Boolean(!isSelected && previous && previous.value !== value);

        return (
          <RadioOption
            key={option.value}
            value={option.value}
            disabled={option.disabled}
            className={cn(
              BASE_OPTION_STYLES,
              isSelected ? SELECTED_OPTION_STYLES : UNSELECTED_OPTION_STYLES,
            )}
          >
            {showSeparator && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 -left-[1.5px] h-3 w-px -translate-y-1/2 bg-gray-300/80 transition-opacity duration-150 group-hover:opacity-0 dark:bg-gray-700/80"
              />
            )}
            {isSelected && (
              <motion.span
                layoutId={indicatorId}
                aria-hidden="true"
                transition={
                  effectiveReducedMotion ? { duration: 0 } : { duration: 0.16, ease: EASE_OUT }
                }
                className="pointer-events-none absolute inset-0 rounded-xs border border-blue-200/80 bg-white shadow-xs dark:border-blue-800/70 dark:bg-gray-800"
              />
            )}
            <span className="relative z-10 truncate">{option.label}</span>
          </RadioOption>
        );
      })}
    </RadioGroup>
  );
}
