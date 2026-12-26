import { Info } from 'lucide-react';
import { MAX_QUERY_LENGTH } from '../lib/config';

interface QueryValidationPanelProps {
  code: 'INVALID_QUERY' | 'QUERY_TOO_SHORT' | 'QUERY_TOO_LONG';
  title: string;
  message: string;
  inputLength: number;
}

/** Shown when the current query cannot be sent to the search API yet. */
export function QueryValidationPanel({ code, title, message, inputLength }: QueryValidationPanelProps) {
  const overLimit = code === 'QUERY_TOO_LONG';

  return (
    <div
      role={overLimit ? 'alert' : 'status'}
      className={`rounded-3xl border bg-white p-7 text-center shadow-card sm:p-10 ${
        overLimit ? 'border-rose-200' : 'border-line'
      }`}
    >
      <div
        className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl ${
          overLimit ? 'bg-rose-50 text-rose-700' : 'bg-brand-50 text-brand-700'
        }`}
      >
        <Info aria-hidden="true" className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-lg font-bold tracking-tight text-ink sm:text-xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-pretty text-sm leading-relaxed text-ink-muted sm:text-base">
        {message}
      </p>
      {overLimit && (
        <p className="mt-4 inline-flex items-center rounded-full bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-800">
          {inputLength} characters entered · {MAX_QUERY_LENGTH} character limit
        </p>
      )}
    </div>
  );
}
