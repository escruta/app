import { useState, useEffect, useCallback, useRef } from "react";

import { AUTH_TOKEN_KEY, BACKEND_BASE_URL } from "@/config";
import type { Token } from "@/interfaces";
import { appFetch } from "@/lib/http";
import { cacheInstance, generateCacheKey } from "@/lib/lruCache";

import { useStoredValue } from "./useStoredValue";

interface UseFetchState<T> {
  data: T | null;
  loading: boolean;
  error: FetchError | null;
}

export interface UseFetchResult<T> {
  data: T | null;
  error: FetchError | null;
  ok: boolean;
}

export interface UseFetchOptions<T> extends RequestConfig {
  onSuccess?: (data: T) => void;
  onError?: (error: FetchError) => void;
  cacheTime?: number;
  skipCache?: boolean;
  retry?: number;
  retryDelay?: number;
}

function getFreshCachedData<T>(endpoint: string, options?: UseFetchOptions<T>): T | undefined {
  if (!endpoint) return undefined;
  const cacheTime = options?.cacheTime ?? 5 * 60 * 1000;
  const method = options?.method ?? "GET";
  const skipCache = options?.skipCache || cacheTime <= 0 || method !== "GET";
  if (skipCache) return undefined;

  const cacheKey = generateCacheKey(endpoint, options);
  const cached = cacheInstance.get<T>(cacheKey);
  if (cached && Date.now() - cached.timestamp < cacheTime) {
    return cached.data;
  }
  return undefined;
}

export function useFetch<T = unknown>(
  endpoint: string,
  options?: UseFetchOptions<T>,
  immediate = true,
) {
  const { value: token } = useStoredValue<Token>(AUTH_TOKEN_KEY);
  const [state, setState] = useState<UseFetchState<T>>(() => {
    if (immediate && endpoint) {
      const cached = getFreshCachedData(endpoint, options);
      if (cached !== undefined) {
        return { data: cached, loading: false, error: null };
      }
    }
    return {
      data: null,
      loading: Boolean(immediate && endpoint),
      error: null,
    };
  });

  const abortControllerRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  const mountedRef = useRef(true);
  const prevEndpointRef = useRef(endpoint);

  useEffect(() => {
    optionsRef.current = options;
  });

  const dependencyKey = JSON.stringify({
    endpoint,
    method: options?.method,
    params: options?.params,
  });

  useEffect(() => {
    if (prevEndpointRef.current === endpoint) return;
    prevEndpointRef.current = endpoint;

    const cached =
      immediate && endpoint ? getFreshCachedData(endpoint, optionsRef.current) : undefined;
    if (cached !== undefined) {
      setState({ data: cached, loading: false, error: null });
    } else {
      setState({
        data: null,
        loading: Boolean(immediate && endpoint),
        error: null,
      });
    }
  }, [endpoint, immediate]);

  const clearError = useCallback(() => {
    setState((prev) => (prev.error === null ? prev : { ...prev, error: null }));
  }, []);

  const fetchData = useCallback(
    async (forcedUpdate = false, showLoading = true): Promise<UseFetchResult<T>> => {
      if (!endpoint) {
        if (mountedRef.current) {
          setState((prev) => (prev.loading ? { ...prev, loading: false } : prev));
        }
        return { data: null, error: null, ok: false };
      }

      const currentOptions = optionsRef.current;
      const cacheTime = currentOptions?.cacheTime ?? 5 * 60 * 1000;
      const retryCount = currentOptions?.retry ?? 0;
      const retryDelay = currentOptions?.retryDelay ?? 1000;
      const baseURL = currentOptions?.baseURL ?? BACKEND_BASE_URL;
      const method = currentOptions?.method ?? "GET";
      const isGet = method === "GET";
      const skipCache = forcedUpdate || currentOptions?.skipCache || cacheTime <= 0 || !isGet;

      const cacheKey = generateCacheKey(endpoint, currentOptions);
      const cached = cacheInstance.get<T>(cacheKey);
      const now = Date.now();

      if (!skipCache && cached && now - cached.timestamp < cacheTime) {
        if (mountedRef.current) {
          setState((prev) =>
            prev.data === cached.data && !prev.loading && prev.error === null
              ? prev
              : { data: cached.data, loading: false, error: null },
          );
          currentOptions?.onSuccess?.(cached.data);
        }
        return { data: cached.data, error: null, ok: true };
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (mountedRef.current && showLoading) {
        setState((prev) => ({ ...prev, loading: true, error: null }));
      }

      let lastError: FetchError | null = null;

      for (let attempt = 0; attempt <= retryCount; attempt++) {
        if (controller.signal.aborted) {
          return { data: null, error: null, ok: false };
        }

        try {
          const url = new URL(endpoint, baseURL);
          if (currentOptions?.params) {
            Object.entries(currentOptions.params).forEach(([key, val]) =>
              url.searchParams.append(key, String(val)),
            );
          }

          const isFormData = currentOptions?.data instanceof FormData;
          const body = isFormData
            ? (currentOptions.data as FormData)
            : currentOptions?.data !== undefined
              ? JSON.stringify(currentOptions.data)
              : currentOptions?.body;

          const response = await appFetch(url.toString(), {
            ...currentOptions,
            body,
            signal: controller.signal,
            headers: {
              Authorization: token?.token ? `Bearer ${token.token}` : "",
              ...(isFormData ? {} : { "Content-Type": "application/json" }),
              ...currentOptions?.headers,
            },
          });

          if (!response.ok) {
            const responseText = await response.text();
            let errorMessage = responseText;

            try {
              const errorJson = JSON.parse(responseText);
              if (errorJson.message) {
                errorMessage = errorJson.message;
              } else if (errorJson.detail) {
                errorMessage = errorJson.detail;
              }
            } catch {}

            const fetchError = Object.assign(new Error(errorMessage), {
              status: response.status,
              message: errorMessage,
            }) as FetchError;
            throw fetchError;
          }

          let result: T;
          if (response.status === 204) {
            result = undefined as T;
          } else {
            const contentType = response.headers.get("Content-Type");
            if (contentType?.includes("application/json")) {
              const text = await response.text();
              result = (text ? JSON.parse(text) : undefined) as T;
            } else {
              result = (await response.text()) as T;
            }
          }

          if (controller.signal.aborted) {
            return { data: null, error: null, ok: false };
          }

          if (isGet && cacheTime > 0 && !currentOptions?.skipCache) {
            cacheInstance.set(cacheKey, {
              data: result,
              timestamp: Date.now(),
            });
          }

          if (mountedRef.current && abortControllerRef.current === controller) {
            abortControllerRef.current = null;
            setState({ data: result, loading: false, error: null });
            currentOptions?.onSuccess?.(result);
          }
          return { data: result, error: null, ok: true };
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            if (mountedRef.current && abortControllerRef.current === controller) {
              abortControllerRef.current = null;
              setState((prev) => (prev.loading ? { ...prev, loading: false } : prev));
            }
            return { data: null, error: null, ok: false };
          }

          if ((err as FetchError).status !== undefined) {
            lastError = err as FetchError;
          } else {
            const message = err instanceof Error ? err.message : "An unknown error occurred";
            lastError = Object.assign(new Error(message), {
              status: 0,
              message,
            }) as FetchError;
          }

          if (attempt < retryCount) {
            await new Promise((resolve) => setTimeout(resolve, retryDelay * (attempt + 1)));
          }
        }
      }

      if (mountedRef.current && lastError && abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setState((prev) => ({
          data: showLoading ? null : prev.data,
          loading: false,
          error: showLoading || prev.data === null || !isGet ? lastError : prev.error,
        }));
        currentOptions?.onError?.(lastError);
      }
      return { data: null, error: lastError, ok: false };
    },
    [dependencyKey, endpoint, token?.token],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (immediate && endpoint) {
      void fetchData();
      return () => {
        abortControllerRef.current?.abort();
      };
    }
    setState((prev) => (prev.loading ? { ...prev, loading: false } : prev));
  }, [fetchData, immediate, endpoint]);

  return { ...state, refetch: fetchData, clearError };
}

useFetch.clearCache = (key?: string) => {
  if (key) cacheInstance.deleteByEndpoint(key);
  else cacheInstance.clear();
};
