import {
  ArrowUpRight,
  Building2,
  Hash,
  History,
  RefreshCw,
  SpellCheck2,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { SearchExample } from '../types/api';

interface IdleContentProps {
  examples: SearchExample[] | null;
  examplesPhase: 'loading' | 'success' | 'error';
  onSelectExample: (query: string) => void;
  onRetryExamples: () => void;
}

const EXAMPLE_ICONS: Record<SearchExample['kind'], ComponentType<{ className?: string }>> = {
  company_number: Hash,
  current_name: Building2,
  previous_name: History,
};

const FEATURES: Array<{
  title: string;
  body: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  {
    title: 'Every name it has used',
    body: 'Search current names and previous names together. When a company has changed its name, the older name still finds it.',
    icon: History,
  },
  {
    title: 'Spelling doesn’t have to be perfect',
    body: 'Small typos, missing legal suffixes and “Pvt Ltd” versus “Private Limited” are all understood.',
    icon: SpellCheck2,
  },
  {
    title: 'Numbers settle duplicates',
    body: 'Several companies can share a name. Use the company number, state and incorporation details to tell them apart.',
    icon: Hash,
  },
];

export function IdleContent({
  examples,
  examplesPhase,
  onSelectExample,
  onRetryExamples,
}: IdleContentProps) {
  return (
    <div className="mt-9 animate-fade-up space-y-8">
      <section aria-labelledby="examples-heading">
        <div className="flex items-center gap-3">
          <h2 id="examples-heading" className="text-sm font-bold tracking-tight text-ink">
            Try an example
          </h2>
          <span aria-hidden="true" className="h-px flex-1 bg-line" />
          <span className="hidden text-xs text-ink-faint sm:inline">
            Searches the company database live
          </span>
        </div>

        {examplesPhase === 'loading' && (
          <div
            className="mt-4 grid gap-3 sm:grid-cols-3"
            aria-hidden="true"
            data-testid="example-skeletons"
          >
            {[0, 1, 2].map((item) => (
              <div key={item} className="rounded-2xl border border-line bg-white/70 p-4">
                <div className="skeleton h-3 w-16" />
                <div className="skeleton mt-3 h-4 w-4/5" />
              </div>
            ))}
          </div>
        )}

        {examplesPhase === 'error' && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            Search examples are unavailable right now, but you can still search by name or company
            number.
            <button
              type="button"
              onClick={onRetryExamples}
              className="btn-ghost h-8 px-3 text-xs"
            >
              <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
              Retry
            </button>
          </p>
        )}

        {examplesPhase === 'success' && examples && examples.length > 0 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {examples.map((example) => {
              const Icon = EXAMPLE_ICONS[example.kind] ?? Hash;
              return (
                <button
                  key={`${example.kind}-${example.query}`}
                  type="button"
                  onClick={() => onSelectExample(example.query)}
                  className="group flex h-full items-start gap-3 rounded-2xl border border-line bg-white/85 p-4 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 focus-visible:ring-offset-paper motion-reduce:hover:translate-y-0"
                >
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-faint">
                      {example.label}
                    </span>
                    <span className="mt-1 block break-words text-sm font-semibold leading-snug text-ink group-hover:text-brand-800">
                      {example.query}
                    </span>
                  </span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="mt-1 h-4 w-4 shrink-0 text-ink-faint transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-700 motion-reduce:transform-none"
                  />
                </button>
              );
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="features-heading">
        <h2 id="features-heading" className="sr-only">
          What you can search
        </h2>
        <div className="overflow-hidden rounded-3xl border border-line bg-white/70 shadow-card backdrop-blur">
          <div className="grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
            {FEATURES.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <article key={feature.title} className="p-6 sm:p-7">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-2xl font-medium italic text-brand-500">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold tracking-tight text-ink">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-muted">{feature.body}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
