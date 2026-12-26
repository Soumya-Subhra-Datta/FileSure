import { Check, Pencil, SearchX, X } from 'lucide-react';
import type { RefObject } from 'react';
import type { SearchHint } from '../types/api';
import { AiAssistButton } from './AiAssistButton';

interface NoResultsStateProps {
  query: string;
  hint: SearchHint | null;
  hasActiveFilters: boolean;
  aiEnabled: boolean;
  aiLoading: boolean;
  aiTriggerRef?: RefObject<HTMLButtonElement | null>;
  onAiAssist: () => void;
  onClearFilters: () => void;
  onEditSearch: () => void;
}

const STANDARD_TIPS = [
  'Check the spelling — or try just the distinctive part of the name.',
  'Search a previous name if the company changed its name.',
  'Use a full or partial company number, such as the last six digits.',
  'Remove the state or status filter to widen the search.',
];

const SUFFIX_TIPS = [
  'Add the distinctive part of the name, not just the legal suffix.',
  'Words like “Private Limited” and “Limited” appear in many company names.',
  'Search by company number if you already have it.',
  'Remove the state or status filter to widen the search.',
];

export function NoResultsState({
  query,
  hint,
  hasActiveFilters,
  aiEnabled,
  aiLoading,
  aiTriggerRef,
  onAiAssist,
  onClearFilters,
  onEditSearch,
}: NoResultsStateProps) {
  const suffixOnly = hint === 'LEGAL_SUFFIX_ONLY';
  const tips = suffixOnly ? SUFFIX_TIPS : STANDARD_TIPS;

  return (
    <div className="rounded-3xl border border-line bg-white p-7 text-center shadow-card sm:p-10">
      <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
        <SearchX aria-hidden="true" className="h-6 w-6" />
      </div>

      {suffixOnly ? (
        <>
          <h3 className="mt-5 text-pretty text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
            Add a distinctive word from the company name
          </h3>
          <p className="mx-auto mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-ink-muted sm:text-base">
            “Private Limited” and “Limited” are shared legal endings, so on their own they don’t
            single out a company. Include the distinctive part of the name, or search by company
            number instead.
          </p>
        </>
      ) : (
        <>
          <h3
            title={query}
            className="mx-auto mt-5 line-clamp-2 max-w-xl break-words text-pretty text-xl font-extrabold tracking-tight text-ink sm:text-2xl"
          >
            No companies matched “{query}”
          </h3>
          <p className="mx-auto mt-2.5 max-w-xl text-pretty text-sm leading-relaxed text-ink-muted sm:text-base">
            We couldn’t find a company in the database for that search
            {hasActiveFilters ? ' with the selected filters' : ''}. A few things you could try:
          </p>
        </>
      )}

      <ul className="mx-auto mt-6 grid max-w-2xl gap-2.5 text-left text-sm text-ink-soft sm:grid-cols-2">
        {tips.map((tip) => (
          <li key={tip} className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-800">
              <Check aria-hidden="true" className="h-2.5 w-2.5" />
            </span>
            <span className="leading-relaxed">{tip}</span>
          </li>
        ))}
      </ul>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        {aiEnabled && (
          <AiAssistButton
            onClick={onAiAssist}
            loading={aiLoading}
            buttonRef={aiTriggerRef}
            className="h-11 px-5 text-sm"
          />
        )}
        {hasActiveFilters && (
          <button type="button" onClick={onClearFilters} className="btn-primary h-11 px-5 text-sm">
            <X aria-hidden="true" className="h-4 w-4" />
            Clear filters
          </button>
        )}
        <button type="button" onClick={onEditSearch} className="btn-secondary h-11 px-5 text-sm">
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit search
        </button>
      </div>
    </div>
  );
}
