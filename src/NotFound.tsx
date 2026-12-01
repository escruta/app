import { motion } from "motion/react";
import { useNavigate } from "react-router";

import { Button } from "@/components/ui";
import { useAccessibility } from "@/hooks";
import { EASE_OUT } from "@/lib/motion";

export function NotFound() {
  const navigate = useNavigate();
  const { effectiveReducedMotion } = useAccessibility();
  const fadeInSlight = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.35, ease: EASE_OUT },
  } as const;

  return (
    <main
      data-tauri-drag-region
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-white px-6 text-center dark:bg-gray-950"
    >
      <title>404 - Page Not Found - Escruta</title>

      <div className="relative z-10 mx-auto flex max-w-2xl flex-col items-center space-y-6">
        <motion.div
          initial={effectiveReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={effectiveReducedMotion ? { duration: 0 } : { duration: 0.5 }}
          className="space-y-2"
        >
          <h1 className="text-6xl font-extrabold tracking-tight text-gray-900 md:text-7xl dark:text-white">
            404
          </h1>
        </motion.div>

        <motion.div
          initial={effectiveReducedMotion ? false : fadeInSlight.initial}
          animate={fadeInSlight.animate}
          transition={
            effectiveReducedMotion ? { duration: 0 } : { ...fadeInSlight.transition, delay: 0.1 }
          }
          className="space-y-4"
        >
          <h2 className="text-2xl font-semibold text-gray-800 md:text-3xl dark:text-gray-100">
            Lost in knowledge
          </h2>
          <p className="mx-auto max-w-md text-lg leading-relaxed text-gray-600 dark:text-gray-400">
            The information you are looking for is currently unavailable or has found a new home.
          </p>
        </motion.div>

        <motion.div
          initial={effectiveReducedMotion ? false : fadeInSlight.initial}
          animate={fadeInSlight.animate}
          transition={
            effectiveReducedMotion ? { duration: 0 } : { ...fadeInSlight.transition, delay: 0.2 }
          }
          className="pt-2"
        >
          <Button variant="secondary" onClick={() => navigate("/")}>
            Return to the application
          </Button>
        </motion.div>
      </div>
    </main>
  );
}
