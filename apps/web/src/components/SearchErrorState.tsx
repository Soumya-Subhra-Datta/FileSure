import { AlertTriangle, Pencil, RefreshCw, X } from 'lucide-react';
import type { ApiError } from '../lib/api';

interface SearchErrorStateProps {
  error: ApiError;
  hasActiveFilters: boolean;
  onRetry: () => void;
  onEditSearch: () => void;
  onClearFilters: () => void;
}

function describeSearchError(error: ApiError): { title: string; message: string } {
  const fallbackMessage = 'Something went wrong while searching. Please try again.';

  switch (error.code) {
    case 'TIMEOUT':
      return {
        title: 'That search took too long',
        message:
          'The company database didn’t respond in time. Check your connection and try again, or use a shorter search term.',
      };
    case 'NETWORK_ERROR':
      return {
        title: 'We couldn’t reach the company search',
        message: error.message || fallbackMessage,
      };
    case 'DATABASE_UNAVAILABLE':
      return {
        title: 'The company database is temporarily unavailable',
        message: 'Your search wasn’t lost — please try again in a moment.',
      };
    case 'RATE_LIMITED':
      return {
        title: 'Too many searches in a row',
        message: 'Please wait a moment before searching again.',
      };
    case 'INVALID_FILTER':
      return {
        title: 'That filter isn’t available',
        message: 'The selected state or status filter was not recognised. Clear the filters and try again.',
      };
    default:
      return {
        title: 'We couldn’t complete that search',
        message: error.message || fallbackMessage,
      };
  }
}

export function SearchErrorState({
  error,
  hasActiveFilters,
  onRetry,
  onEditSearch,
  onClearFilters,
}: SearchErrorStateProps) {
  const { title, message } = describeSearchError(error);

  return (
    <div
      role="alert"
      className="rounded-3xl border border-rose-200 bg-white p-7 text-center shadow-card sm:p-10"
    >
      <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-700">
        <AlertTriangle aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="mt-5 text-pretty text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
        {title}
      </h3>
      <p className="mx-auto mt-2.5 max-w-lg text-pretty text-sm leading-relaxed text-ink-muted sm:text-base">
        {message}
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onRetry} className="btn-primary h-11 px-5 text-sm">
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          Try again
        </button>
        {hasActiveFilters && (
          <button type="button" onClick={onClearFilters} className="btn-secondary h-11 px-5 text-sm">
            <X aria-hidden="true" className="h-4 w-4" />
            Clear filters
          </button>
        )}
        <button type="button" onClick={onEditSearch} className="btn-ghost h-11 px-4 text-sm">
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit search
        </button>
      </div>
    </div>
  );
}
