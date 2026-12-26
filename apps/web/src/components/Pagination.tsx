import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getPageItems } from '../lib/pagination';
import type { SearchMeta } from '../types/api';

interface PaginationProps {
  pagination: SearchMeta['pagination'];
  onPageChange: (page: number) => void;
}

export function Pagination({ pagination, onPageChange }: PaginationProps) {
  const { page, totalPages, hasNextPage, hasPreviousPage } = pagination;
  if (totalPages <= 1) return null;

  const items = getPageItems(page, totalPages);

  return (
    <nav aria-label="Search results pages" className="flex justify-center pt-2">
      <ul className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-line bg-white/85 p-1.5 shadow-sm">
        <li>
          <button
            type="button"
            onClick={() => onPageChange(page - 1)}
            disabled={!hasPreviousPage}
            aria-label="Previous page"
            className="inline-flex h-10 items-center gap-1 rounded-full px-3.5 text-sm font-semibold text-ink-soft transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-soft"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            <span className="hidden sm:inline">Previous</span>
          </button>
        </li>

        {items.map((item) => {
          if (item === 'start-ellipsis' || item === 'end-ellipsis') {
            return (
              <li key={item} aria-hidden="true" className="px-1 text-sm text-ink-faint">
                …
              </li>
            );
          }
          const isCurrent = item === page;
          return (
            <li key={item}>
              <button
                type="button"
                onClick={() => {
                  if (!isCurrent) onPageChange(item);
                }}
                aria-label={`Page ${item}`}
                aria-current={isCurrent ? 'page' : undefined}
                className={`inline-flex h-10 min-w-[2.5rem] items-center justify-center rounded-full px-3 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  isCurrent
                    ? 'cursor-default bg-brand-700 text-white shadow-sm'
                    : 'text-ink-soft hover:bg-brand-50 hover:text-brand-800'
                }`}
              >
                {item}
              </button>
            </li>
          );
        })}

        <li>
          <button
            type="button"
            onClick={() => onPageChange(page + 1)}
            disabled={!hasNextPage}
            aria-label="Next page"
            className="inline-flex h-10 items-center gap-1 rounded-full px-3.5 text-sm font-semibold text-ink-soft transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-soft"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
