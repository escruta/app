import { useState, useCallback, useEffect, useRef } from "react";

import {
  readStoredValue,
  writeStoredValue,
  clearStoredValue,
  subscribeStoredValue,
  type PersistedOptions,
} from "@/lib/storage";

interface UseCookieResult<T> {
  value: T;
  setValue: (newValue: T | undefined) => void;
}

function readParsedValue<T>(
  keyName: string,
  defaultValue: T | undefined,
  options?: PersistedOptions,
  persistDefault = false,
): T | undefined {
  try {
    const item = readStoredValue(keyName);
    if (item) {
      return JSON.parse(item) as T;
    }
    if (defaultValue !== undefined) {
      if (persistDefault) {
        writeStoredValue(keyName, JSON.stringify(defaultValue), options);
      }
      return defaultValue;
    }
    return undefined;
  } catch (error) {
    console.error(error);
    return defaultValue;
  }
}

export function useCookie<T>(
  keyName: string,
  defaultValue: T,
  options?: PersistedOptions,
): UseCookieResult<T>;
export function useCookie<T>(
  keyName: string,
  defaultValue?: T,
  options?: PersistedOptions,
): UseCookieResult<T | undefined>;
export function useCookie<T>(
  keyName: string,
  defaultValue?: T,
  options?: PersistedOptions,
): UseCookieResult<T | undefined> {
  const defaultValueRef = useRef(defaultValue);
  defaultValueRef.current = defaultValue;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [storedValue, setStoredValue] = useState<T | undefined>(() =>
    readParsedValue(keyName, defaultValue, options, true),
  );
  const lastRawRef = useRef<string | null>(readStoredValue(keyName));

  useEffect(() => {
    const raw = readStoredValue(keyName);
    if (raw !== lastRawRef.current) {
      lastRawRef.current = raw;
      setStoredValue(readParsedValue(keyName, defaultValueRef.current, optionsRef.current, false));
    }

    return subscribeStoredValue(keyName, () => {
      const nextRaw = readStoredValue(keyName);
      if (nextRaw === lastRawRef.current) return;
      lastRawRef.current = nextRaw;
      setStoredValue(readParsedValue(keyName, defaultValueRef.current, optionsRef.current, false));
    });
  }, [keyName]);

  const setValue = useCallback(
    (newValue: T | undefined) => {
      try {
        if (newValue === undefined) {
          lastRawRef.current = null;
          clearStoredValue(keyName);
        } else {
          const serialized = JSON.stringify(newValue);
          lastRawRef.current = serialized;
          writeStoredValue(keyName, serialized, optionsRef.current);
        }
        setStoredValue(newValue);
      } catch (error) {
        console.error(error);
      }
    },
    [keyName],
  );

  return { value: storedValue, setValue };
}
