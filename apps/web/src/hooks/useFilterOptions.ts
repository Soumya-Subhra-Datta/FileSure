import { useCallback, useEffect, useState } from 'react';
import { api, isAbortError, toApiError, type ApiError } from '../lib/api';
import type { FilterOptions } from '../types/api';

export type FilterOptionsState =
  | { phase: 'loading'; options: null; error: null }
  | { phase: 'success'; options: FilterOptions; error: null }
  | { phase: 'error'; options: null; error: ApiError };

const INITIAL_STATE: FilterOptionsState = { phase: 'loading', options: null, error: null };

/** Loads filter values, counts and examples from `/api/companies/filters`. */
export function useFilterOptions(): { state: FilterOptionsState; retry: () => void } {
  const [state, setState] = useState<FilterOptionsState>(INITIAL_STATE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState(INITIAL_STATE);

    api
      .getFilterOptions({ signal: controller.signal })
      .then((options) => {
        if (controller.signal.aborted) return;
        setState({ phase: 'success', options, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({
          phase: 'error',
          options: null,
          error: toApiError(error, 'Filter options are unavailable right now.'),
        });
      });

    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  return { state, retry };
}
