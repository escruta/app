import { motion, AnimatePresence } from "motion/react";
import {
  useState,
  useRef,
  useLayoutEffect,
  useEffect,
  useCallback,
  useId,
  isValidElement,
} from "react";
import { createPortal } from "react-dom";

import { useAccessibility } from "@/hooks";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";

const HIDE_DELAY = 150;
const SKIP_DELAY_WINDOW = 300;

interface ActiveTooltip {
  id: string;
  hideImmediately: () => void;
}

let activeTooltip: ActiveTooltip | null = null;
let lastTooltipHideTime = 0;

function canSkipDelay(id: string) {
  if (activeTooltip && activeTooltip.id !== id) return true;
  return Date.now() - lastTooltipHideTime < SKIP_DELAY_WINDOW;
}

interface TooltipProps {
  children: React.ReactNode;
  text: React.ReactNode;
  position?: "top" | "bottom" | "left" | "right";
  disabled?: boolean;
  className?: string;
  showArrow?: boolean;
  delay?: number;
  as?: "div" | "span";
  hideOnClick?: boolean;
}

export function Tooltip({
  children,
  text,
  position = "top",
  disabled = false,
  className = "",
  showArrow = true,
  delay = 300,
  as = "div",
  hideOnClick = true,
}: TooltipProps) {
  const { effectiveReducedMotion } = useAccessibility();
  const tooltipId = useId();
  const [isVisible, setIsVisible] = useState(false);
  const [isPresent, setIsPresent] = useState(false);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [arrowOffset, setArrowOffset] = useState({ x: 0, y: 0 });
  const triggerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hideImmediately = useCallback(() => {
    if (showTimeoutRef.current) {
      clearTimeout(showTimeoutRef.current);
      showTimeoutRef.current = null;
    }
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
    if (activeTooltip?.id === tooltipId) {
      activeTooltip = null;
      lastTooltipHideTime = Date.now();
    }
    setIsVisible(false);
  }, [tooltipId]);

  const showTooltip = () => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }

    if (showTimeoutRef.current) {
      clearTimeout(showTimeoutRef.current);
      showTimeoutRef.current = null;
    }

    if (activeTooltip?.id === tooltipId) return;

    const isChildDisabled =
      isValidElement<{ disabled?: boolean }>(children) && children.props.disabled;
    if (isChildDisabled || disabled) return;

    const reveal = () => {
      if (activeTooltip && activeTooltip.id !== tooltipId) {
        activeTooltip.hideImmediately();
      }
      activeTooltip = { id: tooltipId, hideImmediately };
      setIsPresent(true);
      setIsVisible(true);
    };

    if (canSkipDelay(tooltipId)) {
      reveal();
    } else {
      showTimeoutRef.current = setTimeout(() => {
        reveal();
        showTimeoutRef.current = null;
      }, delay);
    }
  };

  const hideTooltip = () => {
    if (showTimeoutRef.current) {
      clearTimeout(showTimeoutRef.current);
      showTimeoutRef.current = null;
    }

    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
    }

    hideTimeoutRef.current = setTimeout(() => {
      hideTimeoutRef.current = null;
      if (activeTooltip?.id === tooltipId) {
        activeTooltip = null;
        lastTooltipHideTime = Date.now();
      }
      setIsVisible(false);
    }, HIDE_DELAY);
  };

  useEffect(() => {
    if (!isVisible && effectiveReducedMotion) {
      setIsPresent(false);
    }
  }, [isVisible, effectiveReducedMotion]);

  useEffect(() => {
    if (disabled) {
      hideImmediately();
    }
  }, [disabled, hideImmediately]);

  useEffect(() => {
    return () => {
      if (showTimeoutRef.current) clearTimeout(showTimeoutRef.current);
      if (hideTimeoutRef.current) clearTimeout(hideTimeoutRef.current);
      if (activeTooltip?.id === tooltipId) {
        activeTooltip = null;
        lastTooltipHideTime = Date.now();
      }
    };
  }, [tooltipId]);

  useLayoutEffect(() => {
    if (isVisible && triggerRef.current) {
      const updatePosition = () => {
        if (!triggerRef.current) return;

        const rect = triggerRef.current.getBoundingClientRect();
        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        const textLength = typeof text === "string" ? text.length : 20;
        const tooltipWidth = tooltipRef.current?.offsetWidth || Math.min(textLength * 8 + 24, 250);
        const tooltipHeight = tooltipRef.current?.offsetHeight || 40;

        const triggerCenter = {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };

        const offsetValue = showArrow ? 12 : 8;
        let x = triggerCenter.x;
        let y = triggerCenter.y;

        switch (position) {
          case "top":
            y = rect.top - offsetValue;
            break;
          case "bottom":
            y = rect.bottom + offsetValue;
            break;
          case "left":
            x = rect.left - offsetValue;
            break;
          case "right":
            x = rect.right + offsetValue;
            break;
        }

        let finalX = x;
        let finalY = y;

        if (position === "top" || position === "bottom") {
          const halfWidth = tooltipWidth / 2;
          if (x - halfWidth < 8) {
            finalX = halfWidth + 8;
          } else if (x + halfWidth > viewportWidth - 8) {
            finalX = viewportWidth - halfWidth - 8;
          }

          const maxOffset = halfWidth - 12;
          const rawOffset = triggerCenter.x - finalX;
          const clampedOffset = Math.max(-maxOffset, Math.min(maxOffset, rawOffset));
          setArrowOffset({ x: clampedOffset, y: 0 });
        } else {
          const halfHeight = tooltipHeight / 2;
          if (y - halfHeight < 8) {
            finalY = halfHeight + 8;
          } else if (y + halfHeight > viewportHeight - 8) {
            finalY = viewportHeight - halfHeight - 8;
          }

          const maxOffset = halfHeight - 12;
          const rawOffset = triggerCenter.y - finalY;
          const clampedOffset = Math.max(-maxOffset, Math.min(maxOffset, rawOffset));
          setArrowOffset({ x: 0, y: clampedOffset });
        }

        setCoords({ x: finalX, y: finalY });
      };

      updatePosition();
      const rafId = requestAnimationFrame(updatePosition);

      window.addEventListener("scroll", updatePosition, true);
      window.addEventListener("resize", updatePosition);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener("scroll", updatePosition, true);
        window.removeEventListener("resize", updatePosition);
      };
    }
  }, [isVisible, position, text, showArrow]);

  if (disabled) {
    return <>{children}</>;
  }

  const getAnimationProps = () => {
    const distance = 4;
    switch (position) {
      case "top":
        return {
          initial: { opacity: 0, x: "-50%", y: `calc(-100% + ${distance}px)`, scale: 0.95 },
          animate: { opacity: 1, x: "-50%", y: "-100%", scale: 1 },
          exit: { opacity: 0, x: "-50%", y: `calc(-100% + ${distance}px)`, scale: 0.95 },
        };
      case "bottom":
        return {
          initial: { opacity: 0, x: "-50%", y: `calc(0% - ${distance}px)`, scale: 0.95 },
          animate: { opacity: 1, x: "-50%", y: "0%", scale: 1 },
          exit: { opacity: 0, x: "-50%", y: `calc(0% - ${distance}px)`, scale: 0.95 },
        };
      case "left":
        return {
          initial: { opacity: 0, x: `calc(-100% + ${distance}px)`, y: "-50%", scale: 0.95 },
          animate: { opacity: 1, x: "-100%", y: "-50%", scale: 1 },
          exit: { opacity: 0, x: `calc(-100% + ${distance}px)`, y: "-50%", scale: 0.95 },
        };
      case "right":
        return {
          initial: { opacity: 0, x: `calc(0% - ${distance}px)`, y: "-50%", scale: 0.95 },
          animate: { opacity: 1, x: "0%", y: "-50%", scale: 1 },
          exit: { opacity: 0, x: `calc(0% - ${distance}px)`, y: "-50%", scale: 0.95 },
        };
    }
  };

  const animationProps = getAnimationProps();

  const Tag = as as "div";

  const shouldRenderPortal = isVisible || (isPresent && !effectiveReducedMotion);

  return (
    <>
      <Tag
        ref={triggerRef}
        className={cn("relative inline-block", className)}
        onMouseEnter={showTooltip}
        onMouseLeave={hideTooltip}
        onClick={hideOnClick ? hideTooltip : undefined}
      >
        {children}
      </Tag>

      {shouldRenderPortal &&
        createPortal(
          <AnimatePresence onExitComplete={() => setIsPresent(false)}>
            {isVisible && (
              <motion.div
                ref={tooltipRef}
                key="tooltip"
                role="tooltip"
                initial={effectiveReducedMotion ? false : animationProps.initial}
                animate={animationProps.animate}
                exit={effectiveReducedMotion ? undefined : animationProps.exit}
                transition={
                  effectiveReducedMotion ? { duration: 0 } : { duration: 0.12, ease: EASE_OUT }
                }
                onMouseEnter={showTooltip}
                onMouseLeave={hideTooltip}
                style={{
                  position: "fixed",
                  left: coords.x,
                  top: coords.y,
                  zIndex: 99999,
                  filter: "drop-shadow(0 4px 10px rgba(0, 0, 0, 0.12))",
                }}
                className={cn(
                  "pointer-events-auto w-max max-w-xs rounded-xs select-text md:max-w-sm",
                  "border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100",
                  "ring-1 ring-black/5 dark:ring-white/5",
                  typeof text === "string"
                    ? "px-2.5 py-1 text-center text-xs font-medium wrap-break-word whitespace-normal"
                    : "flex flex-col overflow-hidden p-0 text-left",
                )}
              >
                {text}
                {showArrow && (
                  <div
                    style={{
                      left:
                        position === "top" || position === "bottom"
                          ? `calc(50% + ${arrowOffset.x}px)`
                          : undefined,
                      top:
                        position === "left" || position === "right"
                          ? `calc(50% + ${arrowOffset.y}px)`
                          : undefined,
                    }}
                    className={cn(
                      "absolute size-2.5 border-inherit bg-inherit",
                      "-mb-px border-r border-b",
                      {
                        "bottom-[-5.5px] -translate-x-1/2 rotate-45 border-t-0 border-l-0":
                          position === "top",
                        "top-[-5.5px] -translate-x-1/2 rotate-225 border-t-0 border-l-0":
                          position === "bottom",
                        "right-[-5.5px] -translate-y-1/2 -rotate-45 border-t-0 border-l-0":
                          position === "left",
                        "left-[-5.5px] -translate-y-1/2 rotate-135 border-t-0 border-l-0":
                          position === "right",
                        "left-1/2": (position === "top" || position === "bottom") && !arrowOffset.x,
                        "top-1/2": (position === "left" || position === "right") && !arrowOffset.y,
                      },
                    )}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
