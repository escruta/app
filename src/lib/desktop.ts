import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { isMacPlatform } from "@/lib/shortcuts";

export const isMacDesktop = isMacPlatform();
export const isLinuxDesktop =
  /Linux/i.test(navigator.platform) || /Linux/i.test(navigator.userAgent);

function onDesktopEvent<T = void>(event: string, callback: (payload: T) => void): () => void {
  let unlisten: (() => void) | undefined;
  let disposed = false;

  void listen<T>(event, (event) => callback(event.payload))
    .then((removeListener) => {
      if (disposed) {
        removeListener();
      } else {
        unlisten = removeListener;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    unlisten?.();
  };
}

export function onCloseTabRequest(callback: () => void): () => void {
  return onDesktopEvent("close-tab", callback);
}

export function onPreviousTabRequest(callback: () => void): () => void {
  return onDesktopEvent("previous-tab", callback);
}

export function onReopenClosedTabRequest(callback: () => void): () => void {
  return onDesktopEvent("reopen-closed-tab", callback);
}

export function onWindowTiledChange(callback: (tiled: boolean) => void): () => void {
  return onDesktopEvent<boolean>("window-tiled", callback);
}

export async function focusMainWindow(): Promise<void> {
  const appWindow = getCurrentWindow();
  await appWindow.show().catch(() => {});
  await appWindow.unminimize().catch(() => {});
  await appWindow.setFocus().catch(() => {});
}
