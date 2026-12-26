import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Debounces a string value. `flush(immediate?)` commits the current (or a
 * supplied) value right away, which is used for explicit submits, example
 * clicks, Clearing the search and applying an AI suggestion.
 */
export function useDebouncedValue(value: string, delayMs: number): [string, (immediate?: string) => void] {
  const [debounced, setDebounced] = useState(value);
  const latestRef = useRef(value);

  useEffect(() => {
    latestRef.current = value;
  }, [value]);

  useEffect(() => {
    if (delayMs <= 0) {
      if (debounced !== value) setDebounced(value);
      return;
    }
    if (value === debounced) return;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, debounced]);

  const flush = useCallback((immediate?: string) => {
    if (immediate !== undefined) latestRef.current = immediate;
    setDebounced(latestRef.current);
  }, []);

  return [debounced, flush];
}
