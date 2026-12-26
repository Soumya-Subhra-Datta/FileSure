import { useCallback, useEffect, useState } from 'react';
import { api, isAbortError, toApiError, type ApiError } from '../lib/api';
import type { SearchResponse } from '../types/api';

export type SearchPhase = 'idle' | 'loading' | 'success' | 'error';

export interface SearchState {
  phase: SearchPhase;
  response: SearchResponse | null;
  error: ApiError | null;
  /** Internal key identifying the query/filters/page this state belongs to. */
  requestKey: string | null;
}

export interface CompanySearchParams {
  query: string;
  state: string;
  status: string;
  page: number;
  limit: number;
  enabled: boolean;
}

const IDLE_STATE: SearchState = { phase: 'idle', response: null, error: null, requestKey: null };

function makeRequestKey(params: Omit<CompanySearchParams, 'enabled'>): string {
  return JSON.stringify([params.query, params.state, params.status, params.page, params.limit]);
}

/**
 * Runs the company search against `/api/companies/search`. Every new query,
 * filter or page aborts the previous request, and state from an earlier
 * request key is never exposed alongside newer parameters — so stale results
 * can never appear under a new query (including AI-applied suggestions).
 */
export function useCompanySearch(params: CompanySearchParams): {
  state: SearchState;
  retry: () => void;
} {
  const { query, state: stateFilter, status, page, limit, enabled } = params;
  const [attempt, setAttempt] = useState(0);
  const [rawState, setRawState] = useState<SearchState>(IDLE_STATE);

  const currentKey = enabled
    ? makeRequestKey({ query, state: stateFilter, status, page, limit })
    : null;

  useEffect(() => {
    if (!enabled) {
      setRawState(IDLE_STATE);
      return;
    }

    const controller = new AbortController();
    const requestKey = makeRequestKey({ query, state: stateFilter, status, page, limit });
    setRawState({ phase: 'loading', response: null, error: null, requestKey });

    api
      .searchCompanies(
        {
          q: query,
          state: stateFilter || undefined,
          status: status || undefined,
          page,
          limit,
        },
        { signal: controller.signal },
      )
      .then((response) => {
        if (controller.signal.aborted) return;
        setRawState({ phase: 'success', response, error: null, requestKey });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setRawState({
          phase: 'error',
          response: null,
          error: toApiError(error, 'We couldn’t complete that search. Please try again.'),
          requestKey,
        });
      });

    return () => controller.abort();
  }, [query, stateFilter, status, page, limit, enabled, attempt]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);

  // Until the effect has run for the current parameters, report loading rather
  // than exposing a stale success/error from the previous request.
  const state: SearchState = !enabled
    ? IDLE_STATE
    : rawState.requestKey === currentKey
      ? rawState
      : { phase: 'loading', response: null, error: null, requestKey: currentKey };

  return { state, retry };
}
