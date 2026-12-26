import {
  AlertTriangle,
  ArrowUpRight,
  Info,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { getAiErrorMessage, type AiAssistState } from '../hooks/useAiAssist';
import type { ApiError } from '../lib/api';
import { AI_SUGGESTION_NOTICE } from '../lib/config';

interface AiAssistPanelProps {
  state: AiAssistState;
  onApplySuggestion: (suggestion: string) => void;
  onDismiss: () => void;
  onRetry: (query: string) => void;
}

function describeAiError(error: ApiError): { title: string; canRetry: boolean } {
  switch (error.code) {
    case 'AI_DISABLED':
      return { title: 'AI suggestions are switched off', canRetry: false };
    case 'AI_RATE_LIMITED':
    case 'RATE_LIMITED':
      return { title: 'Too many AI requests for now', canRetry: false };
    case 'AI_TIMEOUT':
    case 'TIMEOUT':
      return { title: 'The AI assistant took too long', canRetry: true };
    case 'NETWORK_ERROR':
      return { title: 'Couldn’t reach the AI assistant', canRetry: true };
    case 'AI_INVALID_RESPONSE':
      return { title: 'The AI assistant sent an unusable reply', canRetry: true };
    default:
      return { title: 'AI suggestions aren’t available right now', canRetry: true };
  }
}

/**
 * Distinct amber panel for unverified AI search ideas. It only ever renders
 * suggestion strings returned by `/api/ai/search-assist`; selecting one runs a
 * normal company search, and records are shown only from that search API.
 */
export function AiAssistPanel({ state, onApplySuggestion, onDismiss, onRetry }: AiAssistPanelProps) {
  if (state.status === 'idle') return null;

  return (
    <section
      role="region"
      aria-label="AI search suggestions"
      className="animate-fade-up overflow-hidden rounded-3xl border border-ai-border bg-ai-surface shadow-card"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-ai-surface-strong text-ai-accent">
              <Sparkles aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[0.6875rem] font-bold uppercase tracking-[0.16em] text-ai-accent">
                Optional · AI assistant
              </p>
              <h3 className="mt-0.5 text-base font-bold tracking-tight text-ai-ink sm:text-lg">
                AI search suggestions
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss AI suggestions"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ai-muted transition-colors hover:bg-ai-surface-strong hover:text-ai-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ai-surface"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>

        <div aria-live="polite" className="mt-4">
          {state.status === 'loading' && (
            <div role="status">
              <p className="flex items-center gap-2 text-sm font-medium text-ai-ink">
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                />
                Thinking of better ways to search…
              </p>
              <div aria-hidden="true" className="mt-3 flex flex-wrap gap-2">
                <div className="h-9 w-44 animate-pulse rounded-full bg-ai-surface-strong motion-reduce:animate-none" />
                <div className="h-9 w-32 animate-pulse rounded-full bg-ai-surface-strong motion-reduce:animate-none" />
                <div className="h-9 w-48 animate-pulse rounded-full bg-ai-surface-strong motion-reduce:animate-none" />
              </div>
            </div>
          )}

          {state.status === 'success' && state.suggestions.length > 0 && (
            <div>
              <p className="text-sm leading-relaxed text-ai-muted">
                Unverified search ideas based on{' '}
                <span className="font-semibold text-ai-ink">“{state.query}”</span>. Choose one to run
                it through the company database search.
              </p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {state.suggestions.map((suggestion) => (
                  <li key={suggestion}>
                    <button
                      type="button"
                      onClick={() => onApplySuggestion(suggestion)}
                      className="group inline-flex items-center gap-2 rounded-full border border-ai-border bg-ai-surface-soft px-4 py-2 text-left text-sm font-semibold text-ai-ink shadow-sm transition-colors hover:border-ai-accent hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ai-surface"
                    >
                      <Search aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ai-accent" />
                      <span>
                        <span className="sr-only">Run search for </span>
                        {suggestion}
                      </span>
                      <ArrowUpRight
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 text-ai-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none"
                      />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-ai-muted">
                Selecting a suggestion runs a normal search. Company records appear only if they
                exist in the company database.
              </p>
            </div>
          )}

          {state.status === 'success' && state.suggestions.length === 0 && (
            <div className="flex items-start gap-2.5 rounded-2xl bg-ai-surface-soft p-4 text-sm leading-relaxed text-ai-ink">
              <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ai-accent" />
              <p>{state.message}</p>
            </div>
          )}

          {state.status === 'error' && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-2xl border border-ai-border bg-ai-surface-soft p-4"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-ai-accent"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-ai-ink">{describeAiError(state.error).title}</p>
                <p className="mt-1 text-sm leading-relaxed text-ai-muted">
                  {getAiErrorMessage(state.error)}
                </p>
                {describeAiError(state.error).canRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(state.query)}
                    className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border border-ai-border bg-ai-surface-soft px-4 text-xs font-semibold text-ai-ink transition-colors hover:bg-ai-surface-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ai-accent focus-visible:ring-offset-2 focus-visible:ring-offset-ai-surface"
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    Try again
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <p className="mt-5 border-t border-ai-border/70 pt-4 text-xs leading-relaxed text-ai-muted">
          {AI_SUGGESTION_NOTICE}
        </p>
      </div>
    </section>
  );
}
