import { useId, type RefObject } from "react";

import { ChevronIcon, CloseIcon, SearchIcon } from "@/components/icons";
import { IconButton, Tooltip } from "@/components/ui";
import { cn } from "@/lib/utils";

interface SourceSearchBarProps {
  query: string;
  onQueryChange: (value: string) => void;
  activeMatchNumber: number;
  totalMatches: number;
  inputRef: RefObject<HTMLInputElement | null>;
  onPrevious: () => void;
  onNext: () => void;
  onClose?: () => void;
  disabled?: boolean;
}

export function SourceSearchBar({
  query,
  onQueryChange,
  activeMatchNumber,
  totalMatches,
  inputRef,
  onPrevious,
  onNext,
  onClose,
  disabled = false,
}: SourceSearchBarProps) {
  const inputId = useId();
  const hasQuery = query.trim().length > 0;
  const hasMatches = totalMatches > 0;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (onClose) {
        onClose();
      } else if (query) {
        onQueryChange("");
      } else {
        inputRef.current?.blur();
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      if (event.shiftKey) {
        onPrevious();
      } else {
        onNext();
      }
    }
  };

  return (
    <div
      role="search"
      aria-label="Search in source"
      className={cn(
        "flex h-9 w-full items-stretch overflow-hidden rounded-xs border border-gray-300 bg-white shadow-xs transition-[border-color,box-shadow,background-color] duration-150 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-gray-700 dark:bg-gray-900 dark:focus-within:border-blue-400 dark:focus-within:ring-blue-400/20",
        disabled
          ? "cursor-not-allowed bg-gray-50 opacity-50 dark:bg-gray-950"
          : "[&:hover:not(:focus-within)]:border-gray-400 dark:[&:hover:not(:focus-within)]:border-gray-600",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 pr-1.5 pl-3">
        <SearchIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-gray-400 dark:text-gray-500"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search in source..."
          aria-label="Search in source"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-sm font-medium text-gray-900 placeholder:font-normal placeholder:text-gray-400 focus:outline-none disabled:cursor-not-allowed dark:text-white dark:placeholder:text-gray-500"
        />
        {hasQuery && (
          <span
            role="status"
            aria-live="polite"
            className={cn(
              "shrink-0 px-1 text-xs font-medium whitespace-nowrap tabular-nums select-none",
              hasMatches ? "text-gray-500 dark:text-gray-400" : "text-red-600 dark:text-red-400",
            )}
          >
            {hasMatches ? `${activeMatchNumber} / ${totalMatches}` : "No results"}
          </span>
        )}
        {query && !disabled && (
          <Tooltip text="Clear search" position="top">
            <IconButton
              icon={<CloseIcon className="size-3.5" />}
              onClick={() => onQueryChange("")}
              onMouseDown={(event) => event.preventDefault()}
              size="xs"
              variant="ghost"
              className="size-7"
              ariaLabel="Clear search"
            />
          </Tooltip>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-0.5 pr-1">
        <Tooltip text="Previous match" position="top">
          <IconButton
            icon={<ChevronIcon direction="up" className="size-4" />}
            onClick={onPrevious}
            onMouseDown={(event) => event.preventDefault()}
            variant="ghost"
            size="xs"
            className="size-7"
            ariaLabel="Previous match"
            disabled={disabled || !hasMatches}
          />
        </Tooltip>
        <Tooltip text="Next match" position="top">
          <IconButton
            icon={<ChevronIcon direction="down" className="size-4" />}
            onClick={onNext}
            onMouseDown={(event) => event.preventDefault()}
            variant="ghost"
            size="xs"
            className="size-7"
            ariaLabel="Next match"
            disabled={disabled || !hasMatches}
          />
        </Tooltip>
      </div>
    </div>
  );
}
