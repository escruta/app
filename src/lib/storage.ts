// Persisted values are kept in the webview's localStorage.
const STORAGE_LISTENERS = new Map<string, Set<() => void>>();

function notifyStorageListeners(key: string): void {
  const listeners = STORAGE_LISTENERS.get(key);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((listener) => listener());
}

export function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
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

export function writeStoredValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
  notifyStorageListeners(key);
}

export function clearStoredValue(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {}
  notifyStorageListeners(key);
}
