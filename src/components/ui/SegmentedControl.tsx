import type { ReactNode } from "react";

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
  "cursor-pointer rounded-xs px-2 py-1.5 text-xs font-medium transition-[background-color,color,box-shadow] duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/25 disabled:cursor-not-allowed disabled:opacity-50 disabled:pointer-events-none dark:focus-visible:ring-blue-400/25";

const SELECTED_OPTION_STYLES =
  "bg-white text-blue-600 shadow-xs dark:bg-gray-800 dark:text-blue-400";

const UNSELECTED_OPTION_STYLES =
  "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-100";

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <RadioGroup
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      disabled={disabled}
      className={cn(
        "grid auto-cols-fr grid-flow-col gap-1 rounded-xs bg-gray-100 p-0.5 dark:bg-gray-950/60",
        className,
      )}
    >
      {options.map((option) => (
        <RadioOption
          key={option.value}
          value={option.value}
          disabled={option.disabled}
          className={cn(
            BASE_OPTION_STYLES,
            value === option.value ? SELECTED_OPTION_STYLES : UNSELECTED_OPTION_STYLES,
          )}
        >
          {option.label}
        </RadioOption>
      ))}
    </RadioGroup>
  );
}
