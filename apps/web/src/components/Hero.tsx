import { History } from 'lucide-react';

interface HeroProps {
  compact: boolean;
}

const SEARCHABLE_FIELDS = ['Current name', 'Previous name', 'Company number'];

/**
 * Decorative editorial card shown beside the headline on large screens. It
 * intentionally contains no company-like records so nothing resembles real data.
 */
function HeroAside() {
  return (
    <aside aria-hidden="true" className="relative hidden select-none lg:block">
      <div className="absolute inset-x-5 top-4 h-full rotate-[3.5deg] rounded-[2rem] border border-brand-100 bg-brand-100/50" />
      <div className="relative rounded-[2rem] border border-brand-100/90 bg-white/80 p-7 shadow-card backdrop-blur-sm">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <History className="h-[1.125rem] w-[1.125rem]" />
        </span>
        <p className="mt-5 font-display text-[1.7rem] font-medium italic leading-[1.2] text-ink">
          A company can change its name. Its <span className="text-brand-700">history</span> doesn’t
          disappear.
        </p>
        <div className="mt-6 space-y-2">
          {SEARCHABLE_FIELDS.map((label) => (
            <div
              key={label}
              className="flex items-center justify-between rounded-xl border border-line/80 bg-paper/70 px-3.5 py-2.5 text-sm font-semibold text-ink-soft"
            >
              <span>{label}</span>
              <span className="h-1.5 w-1.5 rounded-full bg-brand-300" />
            </div>
          ))}
        </div>
        <p className="mt-5 text-xs leading-relaxed text-ink-muted">One search covers all three.</p>
      </div>
    </aside>
  );
}

export function Hero({ compact }: HeroProps) {
  return (
    <section
      aria-labelledby="page-title"
      className={
        compact ? '' : 'grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_19.5rem] lg:gap-12'
      }
    >
      <div>
        <p className="eyebrow inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand-500" />
          Company search workspace
        </p>

        {compact ? (
          <h1
            id="page-title"
            className="mt-3 text-2xl font-extrabold leading-tight tracking-[-0.025em] text-ink sm:text-3xl"
          >
            Search companies{' '}
            <span className="font-display text-[1.08em] font-medium italic tracking-[-0.01em] text-brand-700">
              by any name.
            </span>
          </h1>
        ) : (
          <>
            <h1
              id="page-title"
              className="mt-5 text-balance text-4xl font-extrabold leading-[1.06] tracking-[-0.035em] text-ink sm:text-5xl lg:text-[3.6rem]"
            >
              Search companies{' '}
              <span className="font-display text-[1.08em] font-medium italic tracking-[-0.015em] text-brand-700">
                by every name they’ve carried.
              </span>
            </h1>
            <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-ink-muted sm:text-lg">
              Find a company by its current name, previous name or company number. Spelling doesn’t
              have to be perfect — start typing and we’ll take it from there.
            </p>
          </>
        )}
      </div>

      {!compact && <HeroAside />}
    </section>
  );
}
