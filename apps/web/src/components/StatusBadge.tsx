import { getStatusTone, type StatusTone } from '../lib/match';

const TONE_CLASSES: Record<StatusTone, string> = {
  active: 'border-status-active-border bg-status-active-bg text-status-active',
  amalgamated: 'border-status-amalgamated-border bg-status-amalgamated-bg text-status-amalgamated',
  strike: 'border-status-strike-border bg-status-strike-bg text-status-strike',
  liquidation: 'border-status-liquidation-border bg-status-liquidation-bg text-status-liquidation',
  neutral: 'border-line-strong bg-paper-soft text-ink-soft',
};

export function StatusBadge({ status }: { status: string }) {
  const tone = getStatusTone(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold leading-none ${TONE_CLASSES[tone]}`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {status}
    </span>
  );
}
