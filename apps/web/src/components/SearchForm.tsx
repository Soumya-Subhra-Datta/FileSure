import { Loader2, Search, X } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import { MAX_QUERY_LENGTH } from '../lib/config';
import { AiAssistButton } from './AiAssistButton';

interface SearchFormProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  inputRef: RefObject<HTMLInputElement | null>;
  loading: boolean;
  aiEnabled: boolean;
  aiEligible: boolean;
  aiLoading: boolean;
  onAiAssist: () => void;
  aiTriggerRef?: RefObject<HTMLButtonElement | null>;
}

export function SearchForm({
  value,
  onChange,
  onSubmit,
  onClear,
  inputRef,
  loading,
  aiEnabled,
  aiEligible,
  aiLoading,
  onAiAssist,
  aiTriggerRef,
}: SearchFormProps) {
  const trimmedLength = value.trim().length;
  const overLimit = trimmedLength > MAX_QUERY_LENGTH;
  const showCounter = trimmedLength >= 160;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form
      role="search"
      aria-label="Company search"
      noValidate
      onSubmit={handleSubmit}
      className="rounded-[1.75rem] border border-white/80 bg-white/95 p-3 shadow-search backdrop-blur sm:p-4"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="company-search" className="sr-only">
            Search companies by current name, previous name or company number
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-600 sm:left-5 sm:h-[1.35rem] sm:w-[1.35rem]"
          />
          <input
            ref={inputRef}
            id="company-search"
            name="q"
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Try a company name or company number"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="search"
            aria-describedby="search-help"
            aria-invalid={overLimit || undefined}
            className={`h-14 w-full rounded-2xl border bg-paper/60 pl-12 pr-12 text-base font-medium text-ink transition-colors placeholder:font-normal placeholder:text-ink-faint focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-0 sm:h-16 sm:pl-14 sm:pr-14 sm:text-lg ${
              overLimit
                ? 'border-rose-300 bg-rose-50/40'
                : 'border-line hover:border-line-strong'
            }`}
          />
          {value !== '' && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              title="Clear search"
              className="absolute right-3 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:right-4"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>

        <button type="submit" className="btn-primary h-14 shrink-0 px-7 text-base sm:h-16 sm:px-8">
          {loading ? (
            <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin motion-reduce:animate-none" />
          ) : (
            <Search aria-hidden="true" className="h-5 w-5" />
          )}
          {loading ? 'Searching…' : 'Search'}
        </button>
      </div>

      {showCounter && (
        <p
          aria-live="polite"
          className={`mt-2 px-2 text-right text-xs font-semibold ${
            overLimit ? 'text-rose-700' : 'text-ink-faint'
          }`}
        >
          {trimmedLength} / {MAX_QUERY_LENGTH} characters
          {overLimit ? ' — shorten the search to continue' : ''}
        </p>
      )}

      <div className="mt-3 flex flex-col gap-3 px-1 pb-0.5 sm:flex-row sm:items-center sm:justify-between">
        <p id="search-help" className="text-sm leading-relaxed text-ink-muted">
          Search current names, previous names and company numbers — typos are okay.
        </p>
        {aiEnabled && aiEligible && (
          <AiAssistButton
            onClick={onAiAssist}
            loading={aiLoading}
            buttonRef={aiTriggerRef}
            className="h-10 shrink-0 self-start px-4 text-sm sm:self-auto"
          />
        )}
      </div>
    </form>
  );
}
