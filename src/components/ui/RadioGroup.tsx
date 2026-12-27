import { createContext, useContext, type KeyboardEvent, type ReactNode } from "react";

interface RadioGroupContextValue {
  value: string;
  select: (value: string) => void;
  disabled: boolean;
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

export function useRadioGroup(): RadioGroupContextValue {
  const context = useContext(RadioGroupContext);
  if (!context) {
    throw new Error("useRadioGroup must be used within a RadioGroup");
  }
  return context;
}

export interface RadioGroupProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function RadioGroup<T extends string>({
  value,
  onChange,
  ariaLabel,
  ariaLabelledBy,
  disabled = false,
  className,
  children,
}: RadioGroupProps<T>) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;

    const target = event.target as HTMLElement;
    const current = target.closest<HTMLElement>('[role="radio"]');
    if (!current || !event.currentTarget.contains(current)) return;

    const options = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        '[role="radio"]:not([disabled]):not([aria-disabled="true"])',
      ),
    );
    if (options.length === 0) return;

    const currentIndex = options.indexOf(current);
    if (currentIndex === -1) return;

    let nextIndex: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        nextIndex = (currentIndex + 1) % options.length;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        nextIndex = (currentIndex - 1 + options.length) % options.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = options.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const next = options[nextIndex];
    next.focus();
    const nextValue = next.dataset.radioValue;
    if (next !== current && nextValue !== undefined) {
      onChange(nextValue as T);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-disabled={disabled || undefined}
      className={className}
      onKeyDown={handleKeyDown}
    >
      <RadioGroupContext.Provider
        value={{ value, select: (next) => onChange(next as T), disabled }}
      >
        {children}
      </RadioGroupContext.Provider>
    </div>
  );
}

export interface RadioOptionProps<T extends string> {
  value: T;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

export function RadioOption<T extends string>({
  value,
  disabled = false,
  className,
  children,
}: RadioOptionProps<T>) {
  const { value: selectedValue, select, disabled: groupDisabled } = useRadioGroup();
  const selected = selectedValue === value;
  const isDisabled = disabled || groupDisabled;

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      data-radio-value={value}
      tabIndex={isDisabled ? -1 : selected ? 0 : -1}
      disabled={isDisabled}
      onClick={() => {
        if (!isDisabled) select(value);
      }}
      className={className}
    >
      {children}
    </button>
  );
}
