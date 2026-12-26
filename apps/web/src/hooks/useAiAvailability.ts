import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';

export interface AiAvailability {
  enabled: boolean;
  refresh: () => void;
  disable: () => void;
}

/**
 * Asks `/api/ai/status` whether the optional assistant is configured. Any
 * failure simply keeps the assistant hidden; core search is unaffected.
 */
export function useAiAvailability(): AiAvailability {
  const [enabled, setEnabled] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getAiStatus({ signal: controller.signal })
      .then((status) => {
        if (controller.signal.aborted) return;
        setEnabled(Boolean(status.enabled));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEnabled(false);
      });
    return () => controller.abort();
  }, [attempt]);

  const refresh = useCallback(() => setAttempt((current) => current + 1), []);
  const disable = useCallback(() => setEnabled(false), []);

  return { enabled, refresh, disable };
}
