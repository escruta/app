import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider } from "react-router";

import { AppRoutes } from "./app/AppRoutes";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { WelcomePage } from "./auth/WelcomePage";
import { WindowChrome } from "./components/ui";
import { initStorage } from "./lib/storage";
import { NotFound } from "./NotFound";
import {
  AccessibilityProvider,
  AuthProvider,
  ThemeProvider,
  DensityProvider,
  RealtimeProvider,
} from "./providers";

import "./index.css";

const router = createHashRouter([
  {
    path: "welcome",
    Component: WelcomePage,
  },
  {
    Component: ProtectedRoute,
    children: AppRoutes,
  },
  {
    path: "*",
    Component: NotFound,
  },
]);

function WindowRevealer() {
  useEffect(() => {
    void getCurrentWindow()
      .show()
      .catch(() => {});
  }, []);

  return null;
}

function PreventExternalFileDrop() {
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "none";
    };

    const handleDrop = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
    };

    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("drop", handleDrop);

    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  return null;
}

function PreventNativeContextMenu() {
  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    document.addEventListener("contextmenu", handleContextMenu, { capture: true });

    return () => {
      document.removeEventListener("contextmenu", handleContextMenu, { capture: true });
    };
  }, []);

  return null;
}

const root = document.getElementById("root");

if (!root) {
  throw new Error("Root element not found");
}

// The stored files are loaded before the first render so every screen starts with its persisted
// state instead of the defaults.
initStorage()
  .catch((error: unknown) => {
    console.error("Could not initialize the storage", error);
  })
  .finally(() => {
    createRoot(root).render(
      <AuthProvider>
        <RealtimeProvider>
          <ThemeProvider>
            <DensityProvider>
              <AccessibilityProvider>
                <RouterProvider router={router} />
                <WindowChrome />
                <WindowRevealer />
                <PreventExternalFileDrop />
                <PreventNativeContextMenu />
              </AccessibilityProvider>
            </DensityProvider>
          </ThemeProvider>
        </RealtimeProvider>
      </AuthProvider>,
    );
  });
