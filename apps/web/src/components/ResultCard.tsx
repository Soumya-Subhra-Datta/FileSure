import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Copy,
  History,
  IndianRupee,
  MapPin,
} from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import {
  formatIncorporatedDate,
  formatPaidUpCapital,
} from '../lib/format';
import { matchedThroughPreviousName, pluralize } from '../lib/match';
import type { SearchResultItem } from '../types/api';
import { MatchBadge } from './MatchBadge';
import { StatusBadge } from './StatusBadge';

interface ResultCardProps {
  item: SearchResultItem;
  onViewDetails: (item: SearchResultItem) => void;
}

function MetaItem({
  icon: Icon,
  label,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-faint">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-ink-soft">{children}</dd>
    </div>
  );
}

export function ResultCard({ item, onViewDetails }: ResultCardProps) {
  const { copiedKey, failedKey, copy } = useCopyToClipboard();
  const copyKey = `card-${item.id}`;
  const copied = copiedKey === copyKey;
  const failed = failedKey === copyKey;
  const throughPrevious = matchedThroughPreviousName(item.match);
  const nameId = `company-${item.id}-name`;

  return (
    <article
      aria-labelledby={nameId}
      className="rounded-2xl border border-line bg-white p-5 shadow-card transition-shadow duration-200 hover:shadow-lift sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MatchBadge match={item.match} />
        <StatusBadge status={item.status} />
      </div>

      {throughPrevious && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-brand-50/80 px-3 py-2 text-sm leading-snug text-brand-900">
          <History aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <span>
            Matched previous name:{' '}
            <span className="font-semibold">{item.match.matchedValue}</span>
          </span>
        </p>
      )}

      <div className="mt-3.5">
        <h3
          id={nameId}
          className="text-pretty break-words text-lg font-bold leading-snug tracking-[-0.01em] text-ink sm:text-xl"
        >
          {item.name}
        </h3>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center rounded-lg bg-paper-soft px-2.5 py-1 font-mono text-[0.8125rem] font-medium tracking-[0.04em] text-ink-soft">
            {item.companyNumber}
          </span>
          <button
            type="button"
            onClick={() => void copy(item.companyNumber, copyKey)}
            aria-label={`Copy company number ${item.companyNumber}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            {copied ? (
              <Check aria-hidden="true" className="h-3.5 w-3.5 text-status-active" />
            ) : (
              <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            <span aria-live="polite">{copied ? 'Copied' : failed ? 'Copy failed' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <dl className="mt-5 grid gap-x-6 gap-y-3 border-t border-line/70 pt-4 sm:grid-cols-3">
        <MetaItem icon={MapPin} label="State">
          {item.state}
        </MetaItem>
        <MetaItem icon={CalendarDays} label="Incorporated">
          {formatIncorporatedDate(item.incorporated)}
        </MetaItem>
        <MetaItem icon={IndianRupee} label="Paid-up capital">
          {formatPaidUpCapital(item.paidUpCapitalInr)}
        </MetaItem>
      </dl>

      {item.previousNames.length > 0 && (
        <div className="mt-4 rounded-xl border border-line/80 bg-paper/60 px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-faint">
            <History aria-hidden="true" className="h-3.5 w-3.5" />
            Previous {pluralize(item.previousNames.length, 'name')}
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {item.previousNames.map((name) => {
              const isMatched = throughPrevious && name === item.match.matchedValue;
              return (
                <li
                  key={name}
                  className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                    isMatched
                      ? 'border-brand-300 bg-white text-brand-900 shadow-sm'
                      : 'border-line bg-white/70 text-ink-soft'
                  }`}
                >
                  {name}
                  {isMatched && <span className="sr-only"> (matched by your search)</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="mt-5 flex justify-end border-t border-line/70 pt-4">
        <button
          type="button"
          onClick={() => onViewDetails(item)}
          className="btn-secondary h-9 px-4 text-sm"
        >
          View details
          <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}
