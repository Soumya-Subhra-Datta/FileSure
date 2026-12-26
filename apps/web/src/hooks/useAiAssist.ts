import { useCallback, useEffect, useRef, useState } from 'react';
import { api, isAbortError, toApiError, type ApiError } from '../lib/api';

export type AiAssistState =
  | { status: 'idle' }
  | { status: 'loading'; query: string }
  | { status: 'success'; query: string; suggestions: string[]; message: string }
  | { status: 'error'; query: string; error: ApiError };

export interface AiAssistController {
  state: AiAssistState;
  request: (query: string) => Promise<void>;
  reset: () => void;
}

/**
 * User-triggered AI search refinement. It only ever calls
 * `/api/ai/search-assist`, which returns suggested search phrases. No company
 * records are read from or written to this state.
 */
export function useAiAssist(options: { onDisabled?: () => void } = {}): AiAssistController {
  const { onDisabled } = options;
  const [state, setState] = useState<AiAssistState>({ status: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controllerRef.current?.abort();
      controllerRef.current = null;
    },
    [],
  );

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState({ status: 'idle' });
  }, []);

  const request = useCallback(
    async (rawQuery: string) => {
      const query = rawQuery.trim();
      if (query === '') return;

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setState({ status: 'loading', query });

      try {
        const result = await api.assistSearch(query, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setState({
          status: 'success',
          query,
          suggestions: Array.isArray(result.suggestions) ? result.suggestions : [],
          message: result.message,
        });
      } catch (error) {
        if (controller.signal.aborted || isAbortError(error)) return;
        const apiError = toApiError(
          error,
          'AI suggestions are temporarily unavailable. You can still search normally.',
        );
        if (apiError.code === 'AI_DISABLED') onDisabled?.();
        setState({ status: 'error', query, error: apiError });
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [onDisabled],
  );

  return { state, request, reset };
}

/** User-facing message for an AI assist failure, always keeping search usable. */
export function getAiErrorMessage(error: ApiError): string {
  if (error.code === 'TIMEOUT' && error.status === null) {
    return 'The AI assistant took too long to respond. You can still search normally.';
  }
  if (error.code === 'NETWORK_ERROR') {
    return 'We couldn’t reach the AI search assistant. Check your connection, or keep refining your search manually.';
  }
  if (error.code === 'AI_DISABLED') {
    return 'AI search assistance isn’t available right now. You can still search normally.';
  }
  if (error.code === 'UNEXPECTED_ERROR' || error.message.trim() === '') {
    return 'AI suggestions are temporarily unavailable. You can still search normally.';
  }
  return error.message;
}
