import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiAssistPanel } from './components/AiAssistPanel';
import { BrandHeader } from './components/BrandHeader';
import { CompanyDetailsDialog } from './components/CompanyDetailsDialog';
import { FilterBar } from './components/FilterBar';
import { Footer } from './components/Footer';
import { Hero } from './components/Hero';
import { IdleContent } from './components/IdleContent';
import { NoResultsState } from './components/NoResultsState';
import { Pagination } from './components/Pagination';
import { QueryValidationPanel } from './components/QueryValidationPanel';
import { ResultCard } from './components/ResultCard';
import { ResultSkeletons } from './components/ResultSkeletons';
import { SearchErrorState } from './components/SearchErrorState';
import { SearchForm } from './components/SearchForm';
import { useAiAssist } from './hooks/useAiAssist';
import { useAiAvailability } from './hooks/useAiAvailability';
import { useCompanySearch } from './hooks/useCompanySearch';
import { useDebouncedValue } from './hooks/useDebouncedValue';
import { useFilterOptions } from './hooks/useFilterOptions';
import { PAGE_SIZE, WEB_CONFIG } from './lib/config';
import { formatResultRange } from './lib/format';
import { canAssistQuery, validateSearchQuery } from './lib/search-query';
import type { SearchResultItem } from './types/api';

export interface AppProps {
  /** Overrides the debounce delay (used by tests). */
  debounceMs?: number;
}

interface InitialUrlState {
  q: string;
  state: string;
  status: string;
  page: number;
}

/** Reads a shareable search state from the URL so refreshes and links work. */
function readInitialUrlState(): InitialUrlState {
  if (typeof window === 'undefined') return { q: '', state: '', status: '', page: 1 };
  const params = new URLSearchParams(window.location.search);
  const rawPage = Number(params.get('page') ?? '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 100_000 ? rawPage : 1;
  return {
    q: (params.get('q') ?? '').slice(0, 2000),
    state: (params.get('state') ?? '').slice(0, 100),
    status: (params.get('status') ?? '').slice(0, 100),
    page,
  };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function App({ debounceMs }: AppProps) {
  const [initial] = useState(readInitialUrlState);
  const resolvedDebounceMs = debounceMs ?? WEB_CONFIG.debounceMs;

  const [queryInput, setQueryInput] = useState(initial.q);
  const [debouncedQuery, flushDebounce] = useDebouncedValue(queryInput, resolvedDebounceMs);
  const [filters, setFilters] = useState({ state: initial.state, status: initial.status });
  const [page, setPage] = useState(initial.page);
  const [selectedCompany, setSelectedCompany] = useState<SearchResultItem | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsAnchorRef = useRef<HTMLDivElement | null>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const aiTriggerRef = useRef<HTMLButtonElement | null>(null);
  const focusResultsAfterSearchRef = useRef(false);

  const filterOptions = useFilterOptions();
  const options = filterOptions.state.phase === 'success' ? filterOptions.state.options : null;

  const aiAvailability = useAiAvailability();
  const {
    state: aiState,
    request: requestAi,
    reset: resetAi,
  } = useAiAssist({ onDisabled: aiAvailability.disable });

  // Client-side query validation (mirrors the API rules) decides whether a
  // search request is sent at all. Valid queries always go to the search API.
  const trimmedDebounced = debouncedQuery.trim();
  const validation = useMemo(() => validateSearchQuery(trimmedDebounced), [trimmedDebounced]);
  const searchEnabled = validation.status === 'valid';
  const activeQuery = validation.status === 'valid' ? validation.query : '';

  const { state: searchState, retry: retrySearch } = useCompanySearch({
    query: activeQuery,
    state: filters.state,
    status: filters.status,
    page,
    limit: PAGE_SIZE,
    enabled: searchEnabled,
  });

  // If the URL contained a state/status value that is not in the database,
  // clear it once the real filter values are known.
  useEffect(() => {
    if (!options) return;
    setFilters((previous) => {
      const stateValid =
        previous.state === '' || options.states.some((option) => option.value === previous.state);
      const statusValid =
        previous.status === '' ||
        options.statuses.some((option) => option.value === previous.status);
      if (stateValid && statusValid) return previous;
      return {
        state: stateValid ? previous.state : '',
        status: statusValid ? previous.status : '',
      };
    });
  }, [options]);

  // Recover gracefully if a deep-linked page is beyond the last page.
  useEffect(() => {
    if (searchState.phase !== 'success' || !searchState.response) return;
    const { totalPages } = searchState.response.meta.pagination;
    if (page > 1 && page > totalPages) {
      setPage(Math.max(1, totalPages));
    }
  }, [searchState, page]);

  // Keep the URL in sync with the committed search state.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams();
    if (trimmedDebounced !== '') params.set('q', trimmedDebounced);
    if (filters.state !== '') params.set('state', filters.state);
    if (filters.status !== '') params.set('status', filters.status);
    if (page > 1) params.set('page', String(page));
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ''}`;
    const current = `${window.location.pathname}${window.location.search}`;
    if (next !== current) {
      window.history.replaceState(window.history.state, '', next);
    }
  }, [trimmedDebounced, filters.state, filters.status, page]);

  // After an AI suggestion or example is submitted, move focus to the results
  // heading once the search resolves so keyboard and screen-reader users land there.
  useEffect(() => {
    if (!focusResultsAfterSearchRef.current) return;
    if (searchState.phase === 'success' || searchState.phase === 'error') {
      focusResultsAfterSearchRef.current = false;
      resultsHeadingRef.current?.focus();
    }
  }, [searchState.phase]);

  const scrollToResults = useCallback(() => {
    const node = resultsAnchorRef.current;
    if (!node || typeof node.scrollIntoView !== 'function') return;
    node.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const focusSearchInput = () => {
    const input = inputRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    if (typeof input.scrollIntoView === 'function') {
      input.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  const handleQueryChange = (value: string) => {
    setQueryInput(value);
    if (page !== 1) setPage(1);
    resetAi();
  };

  const handleSubmit = () => {
    flushDebounce(queryInput);
  };

  const handleClear = () => {
    setQueryInput('');
    if (page !== 1) setPage(1);
    if (filters.state !== '' || filters.status !== '') setFilters({ state: '', status: '' });
    flushDebounce('');
    resetAi();
    inputRef.current?.focus();
  };

  const handleSelectExample = (query: string) => {
    focusResultsAfterSearchRef.current = true;
    setQueryInput(query);
    if (page !== 1) setPage(1);
    resetAi();
    flushDebounce(query);
  };

  const handleHome = () => {
    setQueryInput('');
    if (page !== 1) setPage(1);
    if (filters.state !== '' || filters.status !== '') setFilters({ state: '', status: '' });
    resetAi();
    setSelectedCompany(null);
    flushDebounce('');
    inputRef.current?.focus();
  };

  const handleFilterChange = (key: 'state' | 'status', value: string) => {
    setFilters((previous) => ({ ...previous, [key]: value }));
    if (page !== 1) setPage(1);
  };

  const handleClearFilters = () => {
    setFilters({ state: '', status: '' });
    if (page !== 1) setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage === page) return;
    setPage(nextPage);
    scrollToResults();
  };

  const handleAiAssist = () => {
    if (!aiAvailability.enabled || aiState.status === 'loading') return;
    if (!canAssistQuery(queryInput)) return;
    void requestAi(queryInput.trim());
  };

  const handleApplySuggestion = (suggestion: string) => {
    focusResultsAfterSearchRef.current = true;
    const rerunSameQuery = suggestion.trim() === trimmedDebounced && searchEnabled;
    setQueryInput(suggestion);
    if (page !== 1) setPage(1);
    resetAi();
    flushDebounce(suggestion);
    // A suggestion identical to the committed query still runs through the
    // search API so the applied suggestion is always verified by the database.
    if (rerunSameQuery) retrySearch();
  };

  const handleDismissAi = () => {
    resetAi();
    const trigger = aiTriggerRef.current;
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
    } else {
      inputRef.current?.focus({ preventScroll: true });
    }
  };

  const handleCloseDialog = useCallback(() => setSelectedCompany(null), []);

  // Derived display state.
  const showWorkspace = validation.status !== 'empty';
  const totalCompanies = options?.totalCompanies ?? null;
  const hasActiveFilters = filters.state !== '' || filters.status !== '';
  const aiLoading = aiState.status === 'loading';
  const aiEligible = aiAvailability.enabled && canAssistQuery(queryInput);

  const phase = searchEnabled ? searchState.phase : 'idle';
  const pagination =
    phase === 'success' && searchState.response ? searchState.response.meta.pagination : null;
  const hint = phase === 'success' && searchState.response ? searchState.response.meta.hint : null;
  const outOfRange =
    pagination !== null && pagination.total > 0 && pagination.page > pagination.totalPages;
  // The no-results card carries its own AI action; avoid showing two identical
  // buttons at once by hiding the search-form copy while that card is visible.
  const noResultsVisible =
    validation.status === 'valid' &&
    phase === 'success' &&
    pagination !== null &&
    !outOfRange &&
    (pagination.total === 0 || (searchState.response?.data.length ?? 0) === 0);

  let summaryText = '';
  if (phase === 'loading') {
    summaryText = 'Searching companies…';
  } else if (phase === 'error') {
    summaryText = 'Search unavailable right now';
  } else if (pagination) {
    if (pagination.total === 0) {
      summaryText = 'No companies found';
    } else if (outOfRange) {
      summaryText = 'Loading results…';
    } else {
      const start = (pagination.page - 1) * pagination.limit + 1;
      const end = Math.min(pagination.total, pagination.page * pagination.limit);
      summaryText = formatResultRange(start, end, pagination.total);
    }
  }

  return (
    <div className="page-glow flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to search
      </a>

      <BrandHeader totalCompanies={totalCompanies} onHome={handleHome} />

      <main id="main-content" className="flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <Hero compact={showWorkspace} />

          <div className={showWorkspace ? 'mt-5' : 'mt-8'}>
            <SearchForm
              value={queryInput}
              onChange={handleQueryChange}
              onSubmit={handleSubmit}
              onClear={handleClear}
              inputRef={inputRef}
              loading={phase === 'loading'}
              aiEnabled={aiAvailability.enabled}
              aiEligible={aiEligible && !noResultsVisible}
              aiLoading={aiLoading}
              onAiAssist={handleAiAssist}
              aiTriggerRef={aiTriggerRef}
            />
          </div>

          {!showWorkspace && (
            <IdleContent
              examples={options?.examples ?? null}
              examplesPhase={filterOptions.state.phase}
              onSelectExample={handleSelectExample}
              onRetryExamples={filterOptions.retry}
            />
          )}
        </div>

        {showWorkspace && (
          <div ref={resultsAnchorRef} className="scroll-mt-6 pt-6 sm:pt-8">
            <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
              {validation.status === 'valid' ? (
                <div className="space-y-5">
                  <FilterBar
                    stateValue={filters.state}
                    statusValue={filters.status}
                    states={options?.states ?? []}
                    statuses={options?.statuses ?? []}
                    optionsPhase={filterOptions.state.phase}
                    onFilterChange={handleFilterChange}
                    onClearFilters={handleClearFilters}
                    onRetryOptions={filterOptions.retry}
                  />

                  <AiAssistPanel
                    state={aiState}
                    onApplySuggestion={handleApplySuggestion}
                    onDismiss={handleDismissAi}
                    onRetry={(query) => void requestAi(query)}
                  />

                  <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
                    <div className="min-w-0 flex-1">
                      <p className="eyebrow">Search results</p>
                      <h2
                        id="results-heading"
                        ref={resultsHeadingRef}
                        tabIndex={-1}
                        title={validation.query}
                        className="mt-1.5 line-clamp-2 break-words text-2xl font-extrabold leading-tight tracking-[-0.025em] text-ink focus:outline-none sm:text-3xl"
                      >
                        <span className="font-display text-[1.08em] font-medium italic tracking-[-0.01em] text-brand-700">
                          “{validation.query}”
                        </span>
                      </h2>
                      <p
                        role="status"
                        aria-live="polite"
                        className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-muted"
                      >
                        {phase === 'loading' && (
                          <Loader2
                            aria-hidden="true"
                            className="h-4 w-4 animate-spin text-brand-600 motion-reduce:animate-none"
                          />
                        )}
                        {summaryText}
                      </p>
                    </div>

                    {pagination && pagination.total > 0 && !outOfRange && (
                      <p className="inline-flex items-center rounded-full border border-line bg-white/70 px-3 py-1.5 text-xs font-semibold text-ink-muted">
                        Ranked by relevance
                      </p>
                    )}
                  </div>

                  <div aria-busy={phase === 'loading' || undefined} className="min-h-[16rem]">
                    {phase === 'loading' && <ResultSkeletons count={3} />}

                    {phase === 'error' && searchState.error && (
                      <SearchErrorState
                        error={searchState.error}
                        hasActiveFilters={hasActiveFilters}
                        onRetry={retrySearch}
                        onEditSearch={focusSearchInput}
                        onClearFilters={handleClearFilters}
                      />
                    )}

                    {phase === 'success' && searchState.response && pagination && (
                      <div className="space-y-5">
                        {outOfRange ? (
                          <ResultSkeletons count={2} />
                        ) : pagination.total === 0 || searchState.response.data.length === 0 ? (
                          <NoResultsState
                            query={validation.query}
                            hint={hint}
                            hasActiveFilters={hasActiveFilters}
                            aiEnabled={aiAvailability.enabled}
                            aiLoading={aiLoading}
                            aiTriggerRef={aiTriggerRef}
                            onAiAssist={handleAiAssist}
                            onClearFilters={handleClearFilters}
                            onEditSearch={focusSearchInput}
                          />
                        ) : (
                          <>
                            <div className="space-y-4">
                              {searchState.response.data.map((item) => (
                                <ResultCard
                                  key={item.id}
                                  item={item}
                                  onViewDetails={setSelectedCompany}
                                />
                              ))}
                            </div>
                            <Pagination
                              pagination={pagination}
                              onPageChange={handlePageChange}
                            />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : validation.status === 'invalid' ? (
                <QueryValidationPanel
                  code={validation.code}
                  title={validation.title}
                  message={validation.message}
                  inputLength={trimmedDebounced.length}
                />
              ) : null}
            </div>
          </div>
        )}
      </main>

      <Footer />

      {selectedCompany && (
        <CompanyDetailsDialog
          key={selectedCompany.id}
          company={selectedCompany}
          onClose={handleCloseDialog}
        />
      )}
    </div>
  );
}
