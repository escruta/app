import { useState, useCallback, useEffect, useRef } from "react";

import {
  readStoredValue,
  writeStoredValue,
  clearStoredValue,
  subscribeStoredValue,
} from "@/lib/storage";

interface UseStoredValueResult<T> {
  value: T;
  setValue: (newValue: T | undefined) => void;
}

function readParsedValue<T>(
  keyName: string,
  defaultValue: T | undefined,
  persistDefault = false,
): T | undefined {
  try {
    const item = readStoredValue(keyName);
    if (item) {
      return JSON.parse(item) as T;
    }
    if (defaultValue !== undefined) {
      if (persistDefault) {
        writeStoredValue(keyName, JSON.stringify(defaultValue));
      }
      return defaultValue;
    }
    return undefined;
  } catch (error) {
    console.error(error);
    return defaultValue;
  }
}

export function useStoredValue<T>(keyName: string, defaultValue: T): UseStoredValueResult<T>;
export function useStoredValue<T>(
  keyName: string,
  defaultValue?: T,
): UseStoredValueResult<T | undefined>;
export function useStoredValue<T>(
  keyName: string,
  defaultValue?: T,
): UseStoredValueResult<T | undefined> {
  const defaultValueRef = useRef(defaultValue);
  defaultValueRef.current = defaultValue;

  const [storedValue, setStoredValue] = useState<T | undefined>(() =>
    readParsedValue(keyName, defaultValue, true),
  );
  const lastRawRef = useRef<string | null>(readStoredValue(keyName));

  useEffect(() => {
    const raw = readStoredValue(keyName);
    if (raw !== lastRawRef.current) {
      lastRawRef.current = raw;
      setStoredValue(readParsedValue(keyName, defaultValueRef.current, false));
    }

    return subscribeStoredValue(keyName, () => {
      const nextRaw = readStoredValue(keyName);
      if (nextRaw === lastRawRef.current) return;
      lastRawRef.current = nextRaw;
      setStoredValue(readParsedValue(keyName, defaultValueRef.current, false));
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
          writeStoredValue(keyName, serialized);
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
