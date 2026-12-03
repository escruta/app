import Cookies from "js-cookie";

import { isDesktop } from "@/lib/desktop";

// WebKit (Linux/macOS) rejects Secure cookies on localhost and custom protocols,
// so the desktop app persists values in localStorage instead.
export type PersistedOptions = Cookies.CookieAttributes;

const DEFAULT_COOKIE_OPTIONS: PersistedOptions = {
  expires: 30,
  secure: typeof window !== "undefined" && window.location.protocol === "https:",
};

export function readStoredValue(key: string): string | null {
  if (isDesktop) {
    try {
      const stored = window.localStorage.getItem(key);
      if (stored !== null) return stored;

      const legacy = Cookies.get(key);
      if (legacy !== undefined) {
        window.localStorage.setItem(key, legacy);
        try {
          Cookies.remove(key);
        } catch {}
        return legacy;
      }
    } catch {
      return null;
    }

    return null;
  }

  return Cookies.get(key) ?? null;
}

const STORAGE_LISTENERS = new Map<string, Set<() => void>>();

function notifyStorageListeners(key: string): void {
  const listeners = STORAGE_LISTENERS.get(key);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((listener) => listener());
}

export function subscribeStoredValue(key: string, listener: () => void): () => void {
  let set = STORAGE_LISTENERS.get(key);
  if (!set) {
    set = new Set();
    STORAGE_LISTENERS.set(key, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) {
      STORAGE_LISTENERS.delete(key);
    }
  };
}

export function writeStoredValue(
  key: string,
  value: string,
  options: PersistedOptions = DEFAULT_COOKIE_OPTIONS,
): void {
  if (isDesktop) {
    try {
      window.localStorage.setItem(key, value);
    } catch {}
    notifyStorageListeners(key);
    return;
  }

  Cookies.set(key, value, options);
  notifyStorageListeners(key);
}

export function clearStoredValue(key: string): void {
  if (isDesktop) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
    notifyStorageListeners(key);
    return;
  }

  Cookies.remove(key);
  notifyStorageListeners(key);
}
