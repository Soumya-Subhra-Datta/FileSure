import { ArrowUpRight, Database } from 'lucide-react';
import { formatCount } from '../lib/format';

interface BrandHeaderProps {
  totalCompanies: number | null;
  onHome: () => void;
}

export function BrandHeader({ totalCompanies, onHome }: BrandHeaderProps) {
  return (
    <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-6 lg:py-7">
      <a
        href="/"
        onClick={(event) => {
          event.preventDefault();
          onHome();
        }}
        aria-label="Filesure company search — start over"
        className="rounded-xl"
      >
        <img
          src="/brand/filesure-logo.png"
          alt="Filesure"
          width={1985}
          height={293}
          draggable={false}
          className="h-6 w-auto sm:h-7"
        />
      </a>

      <div className="flex items-center gap-2.5 sm:gap-3">
        {totalCompanies !== null && (
          <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white/65 px-3 py-1.5 text-xs font-semibold text-ink-soft sm:inline-flex">
            <Database aria-hidden="true" className="h-3.5 w-3.5 text-brand-600" />
            {formatCount(totalCompanies)} companies
          </span>
        )}
        <a
          href="https://filesure.in"
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-semibold text-ink-soft transition-colors hover:text-brand-700"
        >
          filesure.in
          <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
        </a>
      </div>
    </header>
  );
}
