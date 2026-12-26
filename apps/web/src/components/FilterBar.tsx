import { Activity, ChevronDown, MapPin, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { formatCount } from '../lib/format';
import type { FilterOption } from '../types/api';

interface FilterBarProps {
  stateValue: string;
  statusValue: string;
  states: FilterOption[];
  statuses: FilterOption[];
  optionsPhase: 'loading' | 'success' | 'error';
  onFilterChange: (key: 'state' | 'status', value: string) => void;
  onClearFilters: () => void;
  onRetryOptions: () => void;
}

interface FilterSelectProps {
  id: string;
  label: string;
  icon: ReactNode;
  value: string;
  allLabel: string;
  options: FilterOption[];
  disabled: boolean;
  onChange: (value: string) => void;
}

function FilterSelect({
  id,
  label,
  icon,
  value,
  allLabel,
  options,
  disabled,
  onChange,
}: FilterSelectProps) {
  const hasValueInOptions = value !== '' && options.some((option) => option.value === value);

  return (
    <div className="relative">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-brand-600"
      >
        {icon}
      </span>
      <select
        id={id}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full appearance-none rounded-full border border-line bg-white pl-9 pr-9 text-sm font-semibold text-ink-soft shadow-sm transition-colors hover:border-brand-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-wait disabled:bg-paper-soft disabled:text-ink-faint sm:w-auto sm:min-w-[10.5rem]"
      >
        <option value="">{allLabel}</option>
        {value !== '' && !hasValueInOptions && <option value={value}>{value}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.value} ({formatCount(option.count)})
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
      />
    </div>
  );
}

function ActiveFilterChip({
  label,
  value,
  onRemove,
}: {
  label: string;
  value: string;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand-200 bg-brand-50 py-1 pl-3 pr-1 text-xs font-semibold text-brand-800">
      <span>
        {label}: {value}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label.toLowerCase()} filter ${value}`}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-brand-700 transition-colors hover:bg-brand-200/70 hover:text-brand-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <X aria-hidden="true" className="h-3 w-3" />
      </button>
    </span>
  );
}

export function FilterBar({
  stateValue,
  statusValue,
  states,
  statuses,
  optionsPhase,
  onFilterChange,
  onClearFilters,
  onRetryOptions,
}: FilterBarProps) {
  const hasActiveFilters = stateValue !== '' || statusValue !== '';
  const optionsReady = optionsPhase === 'success';

  return (
    <section
      aria-label="Filter results"
      className="rounded-2xl border border-line/80 bg-white/75 px-4 py-3 shadow-sm backdrop-blur"
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-bold uppercase tracking-[0.14em] text-ink-faint">
            <SlidersHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
            Filters
          </span>

          {optionsPhase === 'error' ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <span>Filter options are unavailable right now.</span>
              <button type="button" onClick={onRetryOptions} className="btn-ghost h-8 px-3 text-xs">
                <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                Retry
              </button>
            </div>
          ) : (
            <>
              <FilterSelect
                id="filter-state"
                label="Filter by state"
                icon={<MapPin className="h-4 w-4" />}
                value={stateValue}
                allLabel="All states"
                options={states}
                disabled={!optionsReady}
                onChange={(value) => onFilterChange('state', value)}
              />
              <FilterSelect
                id="filter-status"
                label="Filter by status"
                icon={<Activity className="h-4 w-4" />}
                value={statusValue}
                allLabel="All statuses"
                options={statuses}
                disabled={!optionsReady}
                onChange={(value) => onFilterChange('status', value)}
              />
            </>
          )}

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="btn-ghost h-9 px-3 text-xs"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              Clear filters
            </button>
          )}
        </div>

        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="font-semibold text-ink-faint">Active</span>
            {stateValue !== '' && (
              <ActiveFilterChip
                label="State"
                value={stateValue}
                onRemove={() => onFilterChange('state', '')}
              />
            )}
            {statusValue !== '' && (
              <ActiveFilterChip
                label="Status"
                value={statusValue}
                onRemove={() => onFilterChange('status', '')}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
