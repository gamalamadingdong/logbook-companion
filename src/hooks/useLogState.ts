import { createContext, useContext, useLayoutEffect, useState } from 'react';

// Owned by the current in-memory router entry. Never write search terms to storage or the URL.
export interface LogState {
  page: number;
  query: string;
  category: string;
}

export function createLogEntry() {
  const values: Partial<LogState> = {};
  return {
    read: <K extends keyof LogState>(key: K) => values[key],
    write: <K extends keyof LogState>(key: K, value: LogState[K]) => { values[key] = value; },
  };
}

export const LogEntryContext = createContext<ReturnType<typeof createLogEntry> | null>(null);

export function useLogState<K extends keyof LogState>(field: K, initial: LogState[K]) {
  const entry = useContext(LogEntryContext);
  const [value, setValue] = useState<LogState[K]>(() => entry?.read(field) ?? initial);
  const [previous, setPrevious] = useState(entry);
  if (previous !== entry) {
    setPrevious(entry);
    setValue(entry?.read(field) ?? initial);
  }
  useLayoutEffect(() => {
    entry?.write(field, value);
  }, [entry, field, value]);
  return [value, setValue] as const;
}
