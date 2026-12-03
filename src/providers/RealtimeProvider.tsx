import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

import { BACKEND_BASE_URL } from "@/config";
import { useAuth } from "@/hooks/useAuth";
import { appFetch } from "@/lib/http";

export type RealtimeEventHandler = (data: any) => void;

interface WsTicketResponse {
  ticket: string;
  expiresInSeconds: number;
  wsPath?: string;
}

interface RealtimeEnvelope {
  event?: string;
  data?: unknown;
}

interface RealtimeContextValue {
  subscribe: (eventName: string, handler: RealtimeEventHandler) => () => void;
  connected: boolean;
}

const RealtimeContext = createContext<RealtimeContextValue>({
  subscribe: () => () => {},
  connected: false,
});

function buildWebSocketUrl(baseUrl: string, wsPath: string, ticket: string): string {
  const url = new URL(wsPath, baseUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("ticket", ticket);
  return url.toString();
}

export function RealtimeProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAuth();
  const [connected, setConnected] = useState(false);
  const listenersRef = useRef<Map<string, Set<RealtimeEventHandler>>>(new Map());
  const reconnectTimerRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);

  const subscribe = useCallback((eventName: string, handler: RealtimeEventHandler) => {
    const set = listenersRef.current.get(eventName) ?? new Set<RealtimeEventHandler>();
    set.add(handler);
    listenersRef.current.set(eventName, set);
    return () => {
      set.delete(handler);
      if (set.size === 0) {
        listenersRef.current.delete(eventName);
      }
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setConnected(false);
      return;
    }

    let active = true;

    const scheduleReconnect = () => {
      if (!active) return;
      const delay = Math.min(1000 * 2 ** retryRef.current, 15000);
      retryRef.current += 1;
      reconnectTimerRef.current = window.setTimeout(() => {
        void connect();
      }, delay);
    };

    const connect = async () => {
      if (!active) return;

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const ticketRes = await appFetch(new URL("/api/notifications/ticket", BACKEND_BASE_URL), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        });

        if (!ticketRes.ok) {
          throw new Error(`Realtime ticket request failed with status ${ticketRes.status}`);
        }

        const ticketPayload = (await ticketRes.json()) as WsTicketResponse;
        if (!active || !ticketPayload.ticket) return;

        const wsUrl = buildWebSocketUrl(
          BACKEND_BASE_URL,
          ticketPayload.wsPath ?? "/api/notifications/ws",
          ticketPayload.ticket,
        );

        const ws = new WebSocket(wsUrl);
        socketRef.current = ws;

        ws.addEventListener("open", () => {
          if (!active) {
            ws.close(1000, "Client unmounted");
            return;
          }
          setConnected(true);
          retryRef.current = 0;
        });

        ws.addEventListener("message", (event) => {
          if (typeof event.data !== "string" || event.data === "pong") {
            return;
          }
          try {
            const parsed = JSON.parse(event.data) as RealtimeEnvelope;
            if (!parsed.event) return;
            const handlers = listenersRef.current.get(parsed.event);
            if (!handlers || handlers.size === 0) return;
            handlers.forEach((handler) => handler(parsed.data));
          } catch {
            // Ignore malformed non-JSON frames.
          }
        });

        ws.addEventListener("close", () => {
          if (socketRef.current === ws) {
            socketRef.current = null;
          }
          setConnected(false);
          scheduleReconnect();
        });

        ws.addEventListener("error", () => {
          ws.close();
        });
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") return;
        setConnected(false);
        scheduleReconnect();
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    };

    void connect();

    return () => {
      active = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      abortRef.current?.abort();
      abortRef.current = null;
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close(1000, "Client disconnected");
      }
    };
  }, [token]);

  return (
    <RealtimeContext.Provider value={{ subscribe, connected }}>{children}</RealtimeContext.Provider>
  );
}

function useRealtime() {
  return useContext(RealtimeContext);
}

export function useRealtimeEvent(eventName: string, handler: RealtimeEventHandler) {
  const { subscribe } = useRealtime();
  useEffect(() => {
    return subscribe(eventName, handler);
  }, [eventName, handler, subscribe]);
}
