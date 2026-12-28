import { motion, AnimatePresence } from "motion/react";
import { useId } from "react";
import { createPortal } from "react-dom";

import { useAccessibility, useShortcut } from "@/hooks";
import { EASE_OUT } from "@/lib/motion";

import { Button } from "./Button";
import { useModalStack } from "./modalStack";
import { Spinner } from "./Spinner";

interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  confirmLabel?: string;
  pendingLabel?: string;
  cancelLabel?: string;
  confirmVariant?: "primary" | "danger";
  isPending?: boolean;
  confirmDisabled?: boolean;
  hideCancel?: boolean;
  closeOnOutsideClick?: boolean;
  closeOnEscape?: boolean;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  children,
  confirmLabel = "Confirm",
  pendingLabel,
  cancelLabel = "Cancel",
  confirmVariant = "primary",
  isPending = false,
  confirmDisabled = false,
  hideCancel = false,
  closeOnOutsideClick = true,
  closeOnEscape = true,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const { effectiveReducedMotion } = useAccessibility();
  const { index } = useModalStack(isOpen);

  const zIndexBackdrop = 60 + index * 10;
  const zIndexContent = 70 + index * 10;

  useShortcut("dialog-close", onClose, {
    global: true,
    enabled: isOpen && closeOnEscape,
    preventDefault: false,
  });

  const handleSubmit: React.FormEventHandler<HTMLFormElement> = (e) => {
    e.preventDefault();
    if (isPending || confirmDisabled) return;
    onConfirm();
  };

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="confirm-dialog-backdrop"
          className="fixed inset-0 bg-gray-950/30 backdrop-blur-[1px] dark:bg-gray-950/60"
          style={{ zIndex: zIndexBackdrop }}
          initial={effectiveReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={effectiveReducedMotion ? undefined : { opacity: 0 }}
          transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.15, ease: EASE_OUT }}
          onClick={closeOnOutsideClick ? onClose : undefined}
        />
      )}

      {isOpen && (
        <motion.div
          key="confirm-dialog-wrapper"
          className="pointer-events-none fixed inset-0 flex items-center justify-center p-8"
          style={{ zIndex: zIndexContent }}
          initial={effectiveReducedMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={effectiveReducedMotion ? undefined : { opacity: 0, y: -8 }}
          transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.15, ease: EASE_OUT }}
        >
          <div
            className="pointer-events-auto w-full max-w-sm rounded-xs border border-gray-200 bg-white p-5 shadow-xl ring-1 shadow-gray-950/15 ring-black/5 dark:border-gray-800 dark:bg-gray-900 dark:shadow-black/50 dark:ring-white/5"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
          >
            <form onSubmit={handleSubmit}>
              <h2 id={titleId} className="text-base font-semibold text-gray-900 dark:text-gray-100">
                {title}
              </h2>
              {description && (
                <div
                  id={descriptionId}
                  className="mt-1.5 text-sm leading-relaxed text-gray-600 dark:text-gray-400"
                >
                  {description}
                </div>
              )}
              {children && <div className="mt-4 space-y-3">{children}</div>}
              <div className="mt-5 flex justify-end gap-2">
                {!hideCancel && (
                  <Button variant="secondary" size="md" onClick={onClose} disabled={isPending}>
                    {cancelLabel}
                  </Button>
                )}
                <Button
                  variant={confirmVariant}
                  size="md"
                  type="submit"
                  disabled={isPending || confirmDisabled}
                  icon={isPending ? <Spinner className="size-full" /> : undefined}
                >
                  {isPending ? (pendingLabel ?? confirmLabel) : confirmLabel}
                </Button>
              </div>
            </form>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
