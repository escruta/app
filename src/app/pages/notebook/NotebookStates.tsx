import { motion } from "motion/react";

import { NotebookIcon, FireIcon, RestartIcon } from "@/components/icons";
import { Button } from "@/components/ui";
import { useAccessibility } from "@/hooks";

interface ErrorProps {
  error: any;
  onRetry?: () => void;
}

export function NotebookErrorState({ error, onRetry }: ErrorProps) {
  const { effectiveReducedMotion } = useAccessibility();

  if (error.status === 404) {
    return (
      <div className="flex h-screen w-full flex-col justify-center">
        <div className="border-y border-gray-200 bg-gray-50 px-6 py-5 dark:border-gray-700 dark:bg-gray-950">
          <motion.div
            className="flex items-center justify-center py-12"
            initial={effectiveReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.3 }}
          >
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xs bg-gray-100 dark:bg-gray-800">
                <div className="h-8 w-8 text-gray-400 dark:text-gray-600">
                  <NotebookIcon />
                </div>
              </div>
              <h1 className="mb-2 text-xl font-medium text-gray-700 dark:text-gray-300">
                Notebook not found
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                We couldn't find this notebook, it may have been deleted.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  if (error.status === 401) {
    return (
      <div className="flex h-screen w-full flex-col justify-center">
        <div className="border-y border-gray-200 bg-gray-50 px-6 py-5 dark:border-gray-700 dark:bg-gray-950">
          <motion.div
            className="flex items-center justify-center py-12"
            initial={effectiveReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.3 }}
          >
            <div className="text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xs bg-yellow-50 dark:bg-yellow-950">
                <div className="h-8 w-8 text-yellow-500">
                  <NotebookIcon />
                </div>
              </div>
              <h1 className="mb-2 text-xl font-medium text-yellow-600 dark:text-yellow-400">
                Access denied
              </h1>
              <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                You don't have permission to access this notebook.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col justify-center">
      <div className="border-y border-gray-200 bg-gray-50 px-6 py-5 dark:border-gray-700 dark:bg-gray-950">
        <motion.div
          className="flex items-center justify-center py-12"
          initial={effectiveReducedMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.3 }}
        >
          <div className="max-w-md text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-xs bg-red-50 dark:bg-red-950">
              <div className="h-8 w-8 text-red-500">
                <FireIcon />
              </div>
            </div>
            <h1 className="mb-2 text-lg font-medium text-red-600 dark:text-red-400">
              We couldn't load your notebook
            </h1>
            <p className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              {error.message}
            </p>
            {onRetry && (
              <Button
                variant="secondary"
                size="sm"
                className="mt-4"
                icon={<RestartIcon className="size-4" />}
                onClick={onRetry}
              >
                Try again
              </Button>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}
