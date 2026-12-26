import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { api, isAbortError, toApiError, type ApiError } from '../lib/api';
import { formatIncorporatedDate, formatPaidUpCapital } from '../lib/format';
import type { CompanyDetail, SearchResultItem } from '../types/api';
import { StatusBadge } from './StatusBadge';

interface CompanyDetailsDialogProps {
  company: SearchResultItem;
  onClose: () => void;
}

type DetailState =
  | { phase: 'loading'; detail: null; error: null }
  | { phase: 'success'; detail: CompanyDetail; error: null }
  | { phase: 'error'; detail: null; error: ApiError };

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function DetailField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-faint">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-ink-soft sm:text-base">{children}</dd>
    </div>
  );
}

/**
 * Accessible modal that loads full company details from `/api/companies/:id`.
 * Handles Escape, overlay click, a focus trap and focus restoration.
 */
export function CompanyDetailsDialog({ company, onClose }: CompanyDetailsDialogProps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<DetailState>({ phase: 'loading', detail: null, error: null });
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  const { copiedKey, failedKey, copy } = useCopyToClipboard();
  const copied = copiedKey === 'dialog-number';
  const failed = failedKey === 'dialog-number';

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Load details for the selected company, aborting if the dialog closes.
  useEffect(() => {
    const controller = new AbortController();
    setState({ phase: 'loading', detail: null, error: null });

    api
      .getCompany(company.id, { signal: controller.signal })
      .then((detail) => {
        if (controller.signal.aborted) return;
        setState({ phase: 'success', detail, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({
          phase: 'error',
          detail: null,
          error: toApiError(error, 'We couldn’t load these company details. Please try again.'),
        });
      });

    return () => controller.abort();
  }, [company.id, attempt]);

  // Lock background scrolling while the modal is open.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Move focus into the dialog on open and restore it on close.
  useEffect(() => {
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();
    return () => {
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  // Close on Escape and keep Tab focus inside the dialog.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.getAttribute('aria-hidden') !== 'true',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof Node && panel.contains(active);

      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const close = useCallback(() => onCloseRef.current(), []);

  const detail = state.phase === 'success' ? state.detail : null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="company-dialog-title"
        aria-describedby="company-dialog-description"
        tabIndex={-1}
        className="relative flex max-h-[92dvh] w-full max-w-2xl animate-scale-in flex-col overflow-hidden rounded-t-[1.75rem] border border-white/60 bg-white shadow-panel focus:outline-none sm:rounded-[1.75rem]"
      >
        <p id="company-dialog-description" className="sr-only">
          Company details retrieved from the company database.
        </p>

        <div className="flex items-start justify-between gap-4 border-b border-line px-5 pb-4 pt-5 sm:px-8 sm:pt-7">
          <div className="min-w-0">
            <p className="eyebrow">Company record</p>
            <h2
              id="company-dialog-title"
              className="mt-1.5 break-words text-xl font-extrabold leading-snug tracking-[-0.02em] text-ink sm:text-2xl"
            >
              {company.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusBadge status={detail?.status ?? company.status} />
            </div>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={close}
            aria-label="Close company details"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-paper-deep hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-5 sm:px-8 sm:py-7">
          {state.phase === 'loading' && (
            <div role="status" aria-live="polite" className="space-y-4">
              <span className="sr-only">Loading company details…</span>
              <div aria-hidden="true" className="skeleton h-[4.5rem] w-full rounded-2xl" />
              <div aria-hidden="true" className="grid gap-4 sm:grid-cols-2">
                <div className="skeleton h-12 w-full" />
                <div className="skeleton h-12 w-full" />
                <div className="skeleton h-12 w-full" />
                <div className="skeleton h-12 w-full" />
              </div>
              <div aria-hidden="true" className="skeleton h-16 w-full rounded-2xl" />
            </div>
          )}

          {state.phase === 'error' && (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50/60 p-6 text-center">
              <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-rose-700">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-bold text-ink">We couldn’t load these details</h3>
              <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-ink-muted">
                {state.error.message}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((current) => current + 1)}
                className="btn-primary mt-4 h-10 px-5 text-sm"
              >
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
                Try again
              </button>
            </div>
          )}

          {state.phase === 'success' && detail && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-line bg-paper/60 p-4">
                <p className="text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-ink-faint">
                  Company number
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-base font-semibold tracking-[0.05em] text-ink">
                    {detail.companyNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copy(detail.companyNumber, 'dialog-number')}
                    aria-label={`Copy company number ${detail.companyNumber}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-ink-muted transition-colors hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    {copied ? (
                      <Check aria-hidden="true" className="h-3.5 w-3.5 text-status-active" />
                    ) : (
                      <Copy aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    <span aria-live="polite">
                      {copied ? 'Copied' : failed ? 'Copy failed' : 'Copy'}
                    </span>
                  </button>
                </div>
              </div>

              <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                <DetailField label="State">{detail.state}</DetailField>
                <DetailField label="Status">{detail.status}</DetailField>
                <DetailField label="Incorporated">
                  {formatIncorporatedDate(detail.incorporated)}
                </DetailField>
                <DetailField label="Paid-up capital">
                  {formatPaidUpCapital(detail.paidUpCapitalInr)}
                </DetailField>
              </dl>

              <div>
                <h3 className="text-sm font-bold text-ink">Previous names</h3>
                {detail.aliases.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {detail.aliases.map((alias) => (
                      <li
                        key={`${alias.type}-${alias.name}`}
                        className="rounded-full border border-line bg-paper/70 px-3 py-1 text-xs font-semibold text-ink-soft"
                      >
                        {alias.name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1.5 text-sm text-ink-muted">
                    No previous names are recorded for this company.
                  </p>
                )}
              </div>

              <div className="rounded-2xl bg-paper/70 px-4 py-3 text-xs leading-relaxed text-ink-muted">
                <p className="flex items-start gap-2">
                  <Database
                    aria-hidden="true"
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600"
                  />
                  <span>
                    Retrieved from the company database · Source row {detail.sourceRowNumber}. Details
                    are shown as recorded in the supplied dataset; verify with official records before
                    making decisions.
                  </span>
                </p>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={close} className="btn-secondary h-10 px-5 text-sm">
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
