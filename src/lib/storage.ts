import { invoke } from "@tauri-apps/api/core";

// Persisted values live in JSON files that the Rust side keeps in the directory each platform
// reserves for them: preferences in the config directory, the session in the data directory and
// the interface state in the state directory. The files are read once at startup and mirrored in
// memory, so reads stay synchronous and writes are flushed in the background.
type StorageScope = "config" | "data" | "state";
type StorageEntries = Record<string, unknown>;

interface StorageSnapshot {
  config: StorageEntries;
  data: StorageEntries;
  state: StorageEntries;
}

const SCOPES: StorageScope[] = ["config", "data", "state"];
const FLUSH_DELAY_MS = 200;

const SESSION_KEYS = new Set(["authToken", "user"]);

const STATE_KEYS = new Set([
  "notebookLeftCollapsed",
  "notebookLeftPanelWidth",
  "notebookSplitRatio",
]);

const STATE_KEY_PREFIXES = [
  "notebookActiveTab-",
  "notebookClosedTabs-",
  "notebookExampleQuestions-",
  "notebookSplit-",
  "notebookTabs-",
  "noteGroupCollapsed-",
  "sourceGroupCollapsed-",
];

function scopeForKey(key: string): StorageScope {
  if (SESSION_KEYS.has(key)) return "data";
  if (STATE_KEYS.has(key) || STATE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) {
    return "state";
  }
  return "config";
}

const values: Record<StorageScope, Map<string, unknown>> = {
  config: new Map(),
  data: new Map(),
  state: new Map(),
};

const STORAGE_LISTENERS = new Map<string, Set<() => void>>();
const pendingScopes = new Set<StorageScope>();
const flushTimers = new Map<StorageScope, ReturnType<typeof setTimeout>>();
const writes: Record<StorageScope, Promise<void> | undefined> = {
  config: undefined,
  data: undefined,
  state: undefined,
};

function notifyStorageListeners(key: string): void {
  const listeners = STORAGE_LISTENERS.get(key);
  if (!listeners || listeners.size === 0) return;
  listeners.forEach((listener) => listener());
}

function parseStoredValue(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function scheduleFlush(scope: StorageScope): void {
  pendingScopes.add(scope);
  if (flushTimers.has(scope)) return;
  flushTimers.set(
    scope,
    setTimeout(() => {
      flushTimers.delete(scope);
      void flushScope(scope);
    }, FLUSH_DELAY_MS),
  );
}

// Writes the whole file of a scope, one at a time and in order, so the last snapshot written is
// always the most recent one.
async function persistScope(scope: StorageScope): Promise<void> {
  const entries = Object.fromEntries(values[scope]);
  const start = () => invoke<void>("write_storage", { scope, entries });
  const previous = writes[scope];
  const write = (previous ? previous.then(start) : start()).catch((error: unknown) => {
    console.error(`Could not persist the ${scope} storage`, error);
  });
  writes[scope] = write;
  await write;
}

async function flushScope(scope: StorageScope): Promise<void> {
  if (!pendingScopes.delete(scope)) return;
  await persistScope(scope);
}

function flushAll(): void {
  for (const scope of SCOPES) {
    const timer = flushTimers.get(scope);
    if (timer !== undefined) {
      clearTimeout(timer);
      flushTimers.delete(scope);
    }
    void flushScope(scope);
  }
}

// Loads the stored files into memory. It must resolve before the app renders, because the
// initial state of the screens reads from the mirror.
export async function initStorage(): Promise<void> {
  window.addEventListener("pagehide", flushAll);

  let snapshot: StorageSnapshot;
  try {
    snapshot = await invoke<StorageSnapshot>("read_storage");
  } catch (error) {
    console.error("Could not read the stored data", error);
    return;
  }

  for (const scope of SCOPES) {
    values[scope] = new Map(Object.entries(snapshot[scope]));
  }
}

export function readStoredValue(key: string): string | null {
  const value = values[scopeForKey(key)].get(key);
  return value === undefined ? null : JSON.stringify(value);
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
  const scope = scopeForKey(key);
  values[scope].set(key, parseStoredValue(value));
  scheduleFlush(scope);
  notifyStorageListeners(key);
}

export function clearStoredValue(key: string): void {
  const scope = scopeForKey(key);
  values[scope].delete(key);
  scheduleFlush(scope);
  notifyStorageListeners(key);
}
