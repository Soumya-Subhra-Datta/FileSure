/**
 * Response types mirrored from the Filesure API (`apps/api`). The frontend only
 * ever renders company records returned by these endpoints.
 */

export interface FilterOption {
  value: string;
  count: number;
}

export interface SearchExample {
  label: string;
  query: string;
  kind: 'company_number' | 'current_name' | 'previous_name';
}

export interface FilterOptions {
  states: FilterOption[];
  statuses: FilterOption[];
  totalCompanies: number;
  examples: SearchExample[];
}

export type MatchType =
  | 'company_number_exact'
  | 'company_number_partial'
  | 'current_name_exact'
  | 'previous_name_exact'
  | 'current_name_normalized'
  | 'previous_name_normalized'
  | 'current_name_partial'
  | 'previous_name_partial'
  | 'current_name_fuzzy'
  | 'previous_name_fuzzy';

export type MatchField = 'company_number' | 'name' | 'previous_name';

export interface MatchInfo {
  type: MatchType;
  label: string;
  field: MatchField;
  score: number;
  matchedValue: string;
}

export interface SearchResultItem {
  id: number;
  companyNumber: string;
  name: string;
  previousNames: string[];
  state: string;
  status: string;
  incorporated: string;
  paidUpCapitalInr: number;
  match: MatchInfo;
}

export type SearchHint = 'LEGAL_SUFFIX_ONLY' | 'NO_MATCHES';

export interface SearchMeta {
  query: string;
  normalizedQuery: string;
  filters: { state: string | null; status: string | null };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
  hint: SearchHint | null;
  tookMs: number;
}

export interface SearchResponse {
  data: SearchResultItem[];
  meta: SearchMeta;
}

export interface CompanyDetail {
  id: number;
  companyNumber: string;
  name: string;
  nameNormalized: string;
  nameCanonical: string;
  state: string;
  status: string;
  incorporated: string;
  paidUpCapitalInr: number;
  sourceRowNumber: number;
  sourceRaw: Record<string, string>;
  aliases: Array<{ name: string; type: string }>;
}

export interface AiStatus {
  enabled: boolean;
  provider: string | null;
}

export interface AiAssistResponse {
  success: true;
  suggestions: string[];
  message: string;
}

export interface ApiErrorPayload {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
