import { listen } from "@tauri-apps/api/event";

import { isMacPlatform } from "@/lib/shortcuts";

export const isMacDesktop = isMacPlatform();
export const isLinuxDesktop =
  /Linux/i.test(navigator.platform) || /Linux/i.test(navigator.userAgent);

function onDesktopEvent(event: string, callback: () => void): () => void {
  let unlisten: (() => void) | undefined;
  let disposed = false;

  void listen(event, () => callback())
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
