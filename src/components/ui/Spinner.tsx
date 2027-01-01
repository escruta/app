import { LoadingIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

type SpinnerProps = {
  size?: number;
  className?: string;
  "aria-label"?: string;
};

export function Spinner({
  size,
  className = "",
  "aria-label": ariaLabel = "Loading",
}: SpinnerProps) {
  const hasCustomSize = size !== undefined;

  return (
    <div
      className={cn(
        "spinner-rotate inline-flex max-h-full max-w-full shrink-0 items-center justify-center",
        { "size-6": !hasCustomSize },
        className,
      )}
      aria-label={ariaLabel}
      role="status"
      style={hasCustomSize ? { width: size, height: size } : undefined}
    >
      <LoadingIcon aria-hidden="true" className="size-full" />
    </div>
  );
}
