import { invoke, type PluginListener } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { onAction, removeActive, type ActionPerformed } from "@tauri-apps/plugin-notification";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router";

import {
  DEFAULT_NOTIFICATION_SETTINGS,
  NOTIFICATION_SETTINGS_KEY,
  normalizeNotificationSettings,
} from "@/components/settings/lib/notifications";
import { BACKEND_BASE_URL } from "@/config";
import { NotificationContext } from "@/contexts";
import { useAuth } from "@/hooks/useAuth";
import { useRealtimeEvent, useRealtimeReconnect } from "@/hooks/useRealtimeEvent";
import { useStoredValue } from "@/hooks/useStoredValue";
import type {
  Conversation,
  ConversationStatus,
  GenerationJob,
  JobStatus,
  Notebook,
  NotificationCategory,
  NotificationSettings,
  NotificationTarget,
  Source,
} from "@/interfaces";
import { focusMainWindow } from "@/lib/desktop";
import { appFetch } from "@/lib/http";
import {
  buildNotificationRoute,
  createNativeNotificationId,
  getToolNotificationLabel,
  isJobType,
  isNotificationTarget,
  isRecentSourceCreatedAt,
  shouldNotifyConversationStatus,
  shouldNotifySourceStatus,
  shouldNotifyToolStatus,
} from "@/lib/notifications";

const SOURCE_READY_COOLDOWN_MS = 30 * 60_000;
const SOURCE_FAILURE_COOLDOWN_MS = 45_000;
const TERMINAL_COOLDOWN_MS = 2 * 60_000;

interface NativeDeliveryContent {
  title: string;
  body: string;
  context?: string;
  target?: NotificationTarget;
}

interface NativeNotificationOptions {
  id: number;
  title: string;
  body?: string;
  autoCancel?: boolean;
  extra?: Record<string, unknown>;
}

interface ToolUpdatedPayload {
  notebookId?: string;
  jobId?: string;
  type?: unknown;
  title?: string;
  status?: string;
  updatedAt?: string | null;
  completedAt?: string | null;
}

interface SourceUpdatedPayload {
  notebookId?: string;
  sourceId?: string;
  status?: string;
  error?: string;
}

interface ConversationUpdatedPayload {
  notebookId?: string;
  conversationId?: string;
  title?: string;
  status?: string;
  hasUnseenReply?: boolean;
  updatedAt?: string | null;
}

async function sendNativeNotification(content: NativeDeliveryContent): Promise<boolean> {
  try {
    const options: NativeNotificationOptions = {
      id: createNativeNotificationId(),
      title: content.title,
      body: content.context ? `${content.body}\n${content.context}` : content.body,
      autoCancel: true,
      ...(content.target ? { extra: { target: content.target } } : {}),
    };

    await invoke<void>("plugin:notification|notify", { options });
    return true;
  } catch {
    return false;
  }
}

async function fetchBackendJson<T>(endpoint: string, token: string | null): Promise<T | null> {
  if (!token) return null;
  try {
    const response = await appFetch(new URL(endpoint, BACKEND_BASE_URL), {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function isConversationStatus(value: unknown): value is ConversationStatus {
  return value === "IDLE" || value === "GENERATING" || value === "FAILED";
}

function isJobStatus(value: unknown): value is JobStatus {
  return (
    value === "PENDING" || value === "PROCESSING" || value === "COMPLETED" || value === "FAILED"
  );
}

function isGenericToolTitle(customTitle: string | undefined, toolLabel: string): boolean {
  return !customTitle || customTitle.toLowerCase() === toolLabel.toLowerCase();
}

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const { value: storedSettings, setValue: setStoredSettings } = useStoredValue<
    Partial<NotificationSettings>
  >(NOTIFICATION_SETTINGS_KEY, DEFAULT_NOTIFICATION_SETTINGS);
  const settings = useMemo(() => normalizeNotificationSettings(storedSettings), [storedSettings]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const windowFocusedRef = useRef(true);
  const cooldownsRef = useRef(new Map<string, number>());
  const toolStatusesRef = useRef(new Map<string, JobStatus>());
  const toolNotebookIdsRef = useRef(new Map<string, string>());
  const deletedToolIdsRef = useRef(new Set<string>());
  const sourceStatusesRef = useRef(new Map<string, string>());
  const sourceRevisionsRef = useRef(new Map<string, number>());
  const conversationStatusesRef = useRef(new Map<string, ConversationStatus>());
  const conversationNotebookIdsRef = useRef(new Map<string, string>());
  const conversationUnseenRef = useRef(new Map<string, boolean>());
  const notebookTitlesRef = useRef(new Map<string, string>());
  const notebookListCacheRef = useRef<{ at: number; notebooks: Notebook[] } | null>(null);
  const notebookListPromiseRef = useRef<Promise<Notebook[]> | null>(null);
  const sourceCacheRef = useRef(new Map<string, { at: number; sources: Source[] }>());
  const sourcePromisesRef = useRef(new Map<string, Promise<Source[] | null>>());

  const updateSettings = useCallback(
    (patch: Partial<NotificationSettings>) => {
      const next = normalizeNotificationSettings({ ...settingsRef.current, ...patch });
      settingsRef.current = next;
      setStoredSettings(next);
    },
    [setStoredSettings],
  );

  const isCategoryEnabled = useCallback((category: NotificationCategory): boolean => {
    const current = settingsRef.current;
    if (category === "tool") return current.toolsEnabled;
    if (category === "source") return current.sourcesEnabled;
    return current.chatEnabled;
  }, []);

  const claimCooldown = useCallback((key: string, cooldownMs: number): boolean => {
    const now = Date.now();
    const last = cooldownsRef.current.get(key);
    if (last !== undefined && now - last < cooldownMs) return false;
    cooldownsRef.current.set(key, now);

    if (cooldownsRef.current.size > 500) {
      for (const [entryKey, timestamp] of cooldownsRef.current) {
        if (now - timestamp > Math.max(cooldownMs, 60 * 60_000)) {
          cooldownsRef.current.delete(entryKey);
        }
      }
    }
    return true;
  }, []);

  const deliverNative = useCallback(
    async (
      content: NativeDeliveryContent,
      category?: NotificationCategory,
      force = false,
    ): Promise<boolean> => {
      if (category && !isCategoryEnabled(category)) return false;
      if (!force && settingsRef.current.onlyWhenUnfocused && windowFocusedRef.current) {
        return false;
      }
      return sendNativeNotification(content);
    },
    [isCategoryEnabled],
  );

  const getNotebookTitle = useCallback(async (notebookId: string): Promise<string> => {
    const cached = notebookTitlesRef.current.get(notebookId);
    if (cached) return cached;

    const now = Date.now();
    if (!notebookListCacheRef.current || now - notebookListCacheRef.current.at > 60_000) {
      if (!notebookListPromiseRef.current) {
        const request = (async () => {
          const notebooks = await fetchBackendJson<Notebook[]>("/notebooks", tokenRef.current);
          if (Array.isArray(notebooks)) {
            for (const notebook of notebooks) {
              if (notebook?.id && typeof notebook.title === "string") {
                notebookTitlesRef.current.set(notebook.id, notebook.title);
              }
            }
            notebookListCacheRef.current = { at: Date.now(), notebooks };
            return notebooks;
          }
          return [];
        })().finally(() => {
          if (notebookListPromiseRef.current === request) {
            notebookListPromiseRef.current = null;
          }
        });
        notebookListPromiseRef.current = request;
      }
      await notebookListPromiseRef.current;
    }

    return notebookTitlesRef.current.get(notebookId) ?? "Notebook";
  }, []);

  const getNotebookSources = useCallback(
    async (notebookId: string, fresh = false): Promise<Source[] | null> => {
      if (fresh) sourceCacheRef.current.delete(notebookId);
      const inFlight = sourcePromisesRef.current.get(notebookId);
      if (inFlight) return inFlight;

      const cached = sourceCacheRef.current.get(notebookId);
      if (cached && Date.now() - cached.at < 3_000) return cached.sources;

      const request = fetchBackendJson<Source[]>(
        `/notebooks/${encodeURIComponent(notebookId)}/sources`,
        tokenRef.current,
      )
        .then((sources) => {
          if (Array.isArray(sources)) {
            sourceCacheRef.current.set(notebookId, { at: Date.now(), sources });
            return sources;
          }
          return null;
        })
        .finally(() => {
          if (sourcePromisesRef.current.get(notebookId) === request) {
            sourcePromisesRef.current.delete(notebookId);
          }
        });

      sourcePromisesRef.current.set(notebookId, request);
      return request;
    },
    [],
  );

  const handleToolUpdated = useCallback(
    (raw: unknown) => {
      const event = (raw ?? {}) as ToolUpdatedPayload;
      if (!event.notebookId || !event.jobId || !isJobStatus(event.status)) return;
      const notebookId = event.notebookId;
      const jobId = event.jobId;
      const status = event.status;
      toolNotebookIdsRef.current.set(jobId, notebookId);

      if (status === "PENDING" || status === "PROCESSING") {
        deletedToolIdsRef.current.delete(jobId);
        cooldownsRef.current.delete(`tool:${jobId}:COMPLETED`);
        cooldownsRef.current.delete(`tool:${jobId}:FAILED`);
      }

      const previousStatus = toolStatusesRef.current.get(jobId);
      toolStatusesRef.current.set(jobId, status);

      if (!shouldNotifyToolStatus(previousStatus, status, event.completedAt || event.updatedAt)) {
        return;
      }
      if (!isCategoryEnabled("tool")) return;
      if (!claimCooldown(`tool:${jobId}:${status}`, TERMINAL_COOLDOWN_MS)) return;

      const toolType = isJobType(event.type) ? event.type : undefined;
      const toolLabel = getToolNotificationLabel(toolType);
      const customTitle = event.title?.trim();
      const jobTitle = customTitle || toolLabel;
      const target: NotificationTarget = {
        kind: "tool",
        notebookId,
        id: jobId,
        label: jobTitle,
        ...(toolType ? { toolType } : {}),
      };
      const requestToken = tokenRef.current;

      void (async () => {
        const notebookTitle = await getNotebookTitle(notebookId);
        if (tokenRef.current !== requestToken) return;
        if (toolStatusesRef.current.get(jobId) !== status || deletedToolIdsRef.current.has(jobId)) {
          return;
        }

        if (status === "COMPLETED") {
          const generic = isGenericToolTitle(customTitle, toolLabel);
          await deliverNative(
            {
              title: generic ? `${toolLabel} ready` : `${jobTitle} is ready`,
              body: generic
                ? `Your ${toolLabel.toLowerCase()} is ready to open and review.`
                : `Your learning tool “${jobTitle}” is ready to review.`,
              context: notebookTitle,
              target,
            },
            "tool",
          );
          return;
        }

        await deliverNative(
          {
            title: `${toolLabel} failed`,
            body: `“${jobTitle}” couldn't be generated. Open Escruta to review the error and try again.`,
            context: notebookTitle,
            target,
          },
          "tool",
        );
      })();
    },
    [claimCooldown, deliverNative, getNotebookTitle, isCategoryEnabled],
  );

  const handleToolDeleted = useCallback((raw: unknown) => {
    const event = (raw ?? {}) as { jobId?: string };
    if (!event.jobId) return;
    deletedToolIdsRef.current.add(event.jobId);
    toolStatusesRef.current.delete(event.jobId);
    toolNotebookIdsRef.current.delete(event.jobId);
  }, []);

  const handleSourceUpdated = useCallback(
    (raw: unknown) => {
      const event = (raw ?? {}) as SourceUpdatedPayload;
      if (!event.notebookId || !event.sourceId || !event.status) return;
      const notebookId = event.notebookId;
      const sourceId = event.sourceId;
      const status = event.status;
      const failed = status === "FAILED" || Boolean(event.error?.trim());
      const previousStatus = sourceStatusesRef.current.get(sourceId);
      sourceStatusesRef.current.set(sourceId, status);

      if (!shouldNotifySourceStatus(previousStatus, status, event.error)) return;

      const revision = (sourceRevisionsRef.current.get(sourceId) ?? 0) + 1;
      sourceRevisionsRef.current.set(sourceId, revision);

      if (failed) {
        cooldownsRef.current.delete(`source-ready:${sourceId}`);
      }
      if (!isCategoryEnabled("source")) return;

      const requestToken = tokenRef.current;
      void (async () => {
        const [notebookTitle, sources] = await Promise.all([
          getNotebookTitle(notebookId),
          getNotebookSources(notebookId, true),
        ]);
        if (tokenRef.current !== requestToken) return;
        if (sourceRevisionsRef.current.get(sourceId) !== revision) return;

        const source = sources?.find((item) => item.id === sourceId);
        if (sources && !source) return;
        const sourceTitle = source?.title?.trim() || "Source";
        const target: NotificationTarget = {
          kind: "source",
          notebookId,
          id: sourceId,
          label: sourceTitle,
        };

        if (failed) {
          const isProcessingFailure = status === "FAILED";
          const cooldownKey = `source-failure:${sourceId}:${isProcessingFailure ? "extract" : "summary"}`;
          if (!claimCooldown(cooldownKey, SOURCE_FAILURE_COOLDOWN_MS)) return;

          await deliverNative(
            {
              title: isProcessingFailure ? "Source processing failed" : "Source summary failed",
              body: isProcessingFailure
                ? `We couldn't process “${sourceTitle}”. Open Escruta to review and try again.`
                : `We couldn't generate the summary for “${sourceTitle}”. Open Escruta to try again.`,
              context: notebookTitle,
              target,
            },
            "source",
          );
          return;
        }

        if (previousStatus === undefined && !isRecentSourceCreatedAt(source?.createdAt)) return;
        if (!claimCooldown(`source-ready:${sourceId}`, SOURCE_READY_COOLDOWN_MS)) return;

        await deliverNative(
          {
            title: "Source ready",
            body: `“${sourceTitle}” finished processing and is ready to use.`,
            context: notebookTitle,
            target,
          },
          "source",
        );
      })();
    },
    [claimCooldown, deliverNative, getNotebookSources, getNotebookTitle, isCategoryEnabled],
  );

  const handleConversationUpdated = useCallback(
    (raw: unknown) => {
      const event = (raw ?? {}) as ConversationUpdatedPayload;
      if (!event.notebookId || !event.conversationId || !isConversationStatus(event.status)) return;
      const notebookId = event.notebookId;
      const conversationId = event.conversationId;
      const key = `${notebookId}:${conversationId}`;
      const status = event.status;
      conversationNotebookIdsRef.current.set(conversationId, notebookId);

      const previousStatus = conversationStatusesRef.current.get(conversationId);
      const previousUnseen = conversationUnseenRef.current.get(key);
      conversationStatusesRef.current.set(conversationId, status);
      if (typeof event.hasUnseenReply === "boolean") {
        conversationUnseenRef.current.set(key, event.hasUnseenReply);
      }

      if (
        !shouldNotifyConversationStatus(
          previousStatus,
          previousUnseen,
          status,
          event.hasUnseenReply,
        ) ||
        !isCategoryEnabled("chat")
      ) {
        return;
      }
      if (!claimCooldown(`chat:${key}:${status}:${event.updatedAt ?? ""}`, 30 * 60_000)) {
        return;
      }

      const conversationTitle = event.title?.trim() || "Conversation";
      const requestToken = tokenRef.current;
      void (async () => {
        const notebookTitle = await getNotebookTitle(notebookId);
        if (tokenRef.current !== requestToken) return;
        if (conversationStatusesRef.current.get(conversationId) === "GENERATING") return;

        await deliverNative(
          {
            title: status === "FAILED" ? "Reply failed" : "Reply ready",
            body:
              status === "FAILED"
                ? `We couldn't finish the reply in “${conversationTitle}”.`
                : `Your reply in “${conversationTitle}” is ready to read.`,
            context: notebookTitle,
            target: {
              kind: "conversation",
              notebookId,
              id: conversationId,
              label: conversationTitle,
            },
          },
          "chat",
        );
      })();
    },
    [claimCooldown, deliverNative, getNotebookTitle, isCategoryEnabled],
  );

  useRealtimeEvent("tool.updated", handleToolUpdated);
  useRealtimeEvent("tool.deleted", handleToolDeleted);
  useRealtimeEvent("source.updated", handleSourceUpdated);
  useRealtimeEvent("conversation.updated", handleConversationUpdated);

  const reconcilingRef = useRef(false);
  useRealtimeReconnect(() => {
    if (reconcilingRef.current) return;

    const toolNotebookIds = new Set<string>();
    for (const [jobId, status] of toolStatusesRef.current) {
      if (status !== "PENDING" && status !== "PROCESSING") continue;
      const notebookId = toolNotebookIdsRef.current.get(jobId);
      if (notebookId) toolNotebookIds.add(notebookId);
    }

    const conversationNotebookIds = new Set<string>();
    for (const [conversationId, status] of conversationStatusesRef.current) {
      if (status !== "GENERATING") continue;
      const notebookId = conversationNotebookIdsRef.current.get(conversationId);
      if (notebookId) conversationNotebookIds.add(notebookId);
    }

    if (toolNotebookIds.size === 0 && conversationNotebookIds.size === 0) return;
    reconcilingRef.current = true;

    void (async () => {
      try {
        await Promise.all([
          ...Array.from(toolNotebookIds)
            .slice(0, 20)
            .map(async (notebookId) => {
              const jobs = await fetchBackendJson<GenerationJob[]>(
                `/notebooks/${encodeURIComponent(notebookId)}/tools/jobs?limit=100&offset=0`,
                tokenRef.current,
              );
              if (!Array.isArray(jobs)) return;
              for (const job of jobs) {
                if (!job?.id || !toolStatusesRef.current.has(job.id)) continue;
                handleToolUpdated(job);
              }
            }),
          ...Array.from(conversationNotebookIds)
            .slice(0, 20)
            .map(async (notebookId) => {
              const page = await fetchBackendJson<{ conversations?: Conversation[] }>(
                `/notebooks/${encodeURIComponent(notebookId)}/conversations?limit=100&offset=0`,
                tokenRef.current,
              );
              if (!Array.isArray(page?.conversations)) return;
              for (const conversation of page.conversations) {
                if (
                  !conversation?.id ||
                  conversationStatusesRef.current.get(conversation.id) !== "GENERATING"
                ) {
                  continue;
                }
                handleConversationUpdated({ ...conversation, notebookId });
              }
            }),
        ]);
      } finally {
        reconcilingRef.current = false;
      }
    })();
  });

  const sendTestNotification = useCallback(async (): Promise<boolean> => {
    return deliverNative(
      {
        title: "Notifications are working",
        body: "Escruta can now send you system notifications when background tasks finish.",
      },
      undefined,
      true,
    );
  }, [deliverNative]);

  useEffect(() => {
    let disposed = false;
    let unlistenFocus: (() => void) | undefined;
    const appWindow = getCurrentWindow();

    const updateFocused = (focused: boolean) => {
      windowFocusedRef.current = focused && document.visibilityState !== "hidden";
    };

    void appWindow
      .isFocused()
      .then((focused) => {
        if (!disposed) updateFocused(focused);
      })
      .catch(() => {});

    appWindow
      .onFocusChanged(({ payload }) => updateFocused(Boolean(payload)))
      .then((removeListener) => {
        if (disposed) {
          removeListener();
        } else {
          unlistenFocus = removeListener;
        }
      })
      .catch(() => {});

    const handleWindowFocus = () => updateFocused(true);
    const handleWindowBlur = () => updateFocused(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        updateFocused(false);
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;
      unlistenFocus?.();
      window.removeEventListener("focus", handleWindowFocus);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const nativeActionRef = useRef<(event: ActionPerformed) => void>(() => {});
  nativeActionRef.current = (event: ActionPerformed) => {
    if (event.actionId !== "tap") return;
    const extra = event.notification?.extra;
    const target = isNotificationTarget(extra?.target) ? extra.target : undefined;

    if (typeof event.notification?.id === "number") {
      void removeActive([{ id: event.notification.id }]).catch(() => {});
    }

    void (async () => {
      await focusMainWindow();
      if (target) navigateRef.current(buildNotificationRoute(target));
    })();
  };

  useEffect(() => {
    let disposed = false;
    let listener: PluginListener | undefined;

    onAction((event) => nativeActionRef.current(event))
      .then((registered) => {
        if (disposed) {
          void registered.unregister().catch(() => {});
        } else {
          listener = registered;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (listener) void listener.unregister().catch(() => {});
    };
  }, []);

  useEffect(() => {
    toolStatusesRef.current.clear();
    toolNotebookIdsRef.current.clear();
    deletedToolIdsRef.current.clear();
    sourceStatusesRef.current.clear();
    sourceRevisionsRef.current.clear();
    conversationStatusesRef.current.clear();
    conversationNotebookIdsRef.current.clear();
    conversationUnseenRef.current.clear();
    cooldownsRef.current.clear();
    notebookTitlesRef.current.clear();
    notebookListCacheRef.current = null;
    notebookListPromiseRef.current = null;
    sourceCacheRef.current.clear();
    sourcePromisesRef.current.clear();
  }, [token]);

  const contextValue = useMemo(
    () => ({
      settings,
      updateSettings,
      sendTestNotification,
    }),
    [settings, updateSettings, sendTestNotification],
  );

  return (
    <NotificationContext.Provider value={contextValue}>{children}</NotificationContext.Provider>
  );
}
