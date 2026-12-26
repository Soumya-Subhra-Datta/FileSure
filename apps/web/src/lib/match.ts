import type { MatchInfo, MatchType } from '../types/api';

export type MatchKind = 'company_number' | 'current_name' | 'previous_name' | 'fuzzy';

export function getMatchKind(type: MatchType): MatchKind {
  if (type === 'company_number_exact' || type === 'company_number_partial') return 'company_number';
  if (type === 'current_name_fuzzy' || type === 'previous_name_fuzzy') return 'fuzzy';
  if (type === 'previous_name_exact' || type === 'previous_name_normalized' || type === 'previous_name_partial') {
    return 'previous_name';
  }
  return 'current_name';
}

/** Whether the result matched through a previous name rather than its current name. */
export function matchedThroughPreviousName(match: MatchInfo): boolean {
  return getMatchKind(match.type) === 'previous_name';
}

export type StatusTone = 'active' | 'amalgamated' | 'strike' | 'liquidation' | 'neutral';

export function getStatusTone(status: string): StatusTone {
  switch (status.trim().toLowerCase()) {
    case 'active':
      return 'active';
    case 'amalgamated':
      return 'amalgamated';
    case 'strike off':
      return 'strike';
    case 'under liquidation':
      return 'liquidation';
    default:
      return 'neutral';
  }
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural;
}
