import { BadgeCheck, Hash, History, SpellCheck2 } from 'lucide-react';
import type { ComponentType } from 'react';
import { getMatchKind, type MatchKind } from '../lib/match';
import type { MatchInfo } from '../types/api';

const KIND_STYLES: Record<MatchKind, string> = {
  company_number: 'border-brand-200 bg-brand-50 text-brand-800',
  current_name: 'border-brand-200 bg-brand-50 text-brand-800',
  previous_name: 'border-brand-200 bg-white text-brand-800',
  fuzzy: 'border-ai-border bg-ai-surface text-ai-ink',
};

const KIND_ICONS: Record<MatchKind, ComponentType<{ className?: string }>> = {
  company_number: Hash,
  current_name: BadgeCheck,
  previous_name: History,
  fuzzy: SpellCheck2,
};

/** Displays the server-provided match reason for a result. */
export function MatchBadge({ match }: { match: MatchInfo }) {
  const kind = getMatchKind(match.type);
  const Icon = KIND_ICONS[kind];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold leading-none ${KIND_STYLES[kind]}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {match.label}
    </span>
  );
}
