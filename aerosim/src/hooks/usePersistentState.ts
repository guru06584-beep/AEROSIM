import { useEffect, useState } from 'react';

/** Small localStorage-backed state hook for user-authored scenarios and schedules. */
export function usePersistentState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable — state still works for this session */
    }
  }, [key, value]);

  return [value, setValue] as const;
}
