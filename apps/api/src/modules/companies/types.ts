export interface CompanyRecord {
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
}

export interface CompanyAlias {
  id: number;
  companyId: number;
  aliasName: string;
  aliasNormalized: string;
  aliasCanonical: string;
  aliasType: string;
}

export interface SearchCandidate {
  company: CompanyRecord;
  aliases: CompanyAlias[];
}

export interface CompanyDetail extends CompanyRecord {
  sourceRaw: Record<string, string>;
  aliases: Array<{ name: string; type: string }>;
}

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

export interface SearchFilters {
  state?: string;
  status?: string;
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

export interface RankedCompany {
  company: CompanyRecord;
  previousNames: string[];
  match: MatchInfo;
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
