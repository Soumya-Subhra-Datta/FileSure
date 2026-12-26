import type {
  CompanyDetail,
  FilterOptions,
  MatchInfo,
  SearchHint,
  SearchResponse,
  SearchResultItem,
} from '../types/api';

/**
 * Hand-written synthetic fixtures for UI tests. Company names, numbers, dates
 * and capital amounts here are invented for the test suite and are not drawn
 * from the supplied dataset.
 */

export const SYNTHETIC_FILTERS: FilterOptions = {
  states: [
    { value: 'Delhi', count: 2 },
    { value: 'Karnataka', count: 1 },
    { value: 'Maharashtra', count: 1 },
  ],
  statuses: [
    { value: 'Active', count: 2 },
    { value: 'Amalgamated', count: 1 },
    { value: 'Strike Off', count: 1 },
  ],
  totalCompanies: 4,
  examples: [
    { label: 'Company number', query: 'U00000DL2001PTC000001', kind: 'company_number' },
    { label: 'Current name', query: 'Aster & Birch', kind: 'current_name' },
    { label: 'Previous name', query: 'Banyan Leaf Foods Pvt Ltd', kind: 'previous_name' },
  ],
};

export function makeMatch(overrides: Partial<MatchInfo> = {}): MatchInfo {
  return {
    type: 'current_name_exact',
    label: 'Exact current name',
    field: 'name',
    score: 100,
    matchedValue: 'Aster & Birch Advisory Private Limited',
    ...overrides,
  };
}

export function makeResult(overrides: Partial<SearchResultItem> = {}): SearchResultItem {
  const name = overrides.name ?? 'Aster & Birch Advisory Private Limited';
  return {
    id: 1,
    companyNumber: 'U00000DL2001PTC000001',
    name,
    previousNames: [],
    state: 'Delhi',
    status: 'Active',
    incorporated: '2001-04-12',
    paidUpCapitalInr: 1_500_000,
    match: makeMatch({ matchedValue: name }),
    ...overrides,
  };
}

export const ASTER_RESULT = makeResult();

export const BANYAN_RESULT = makeResult({
  id: 2,
  companyNumber: 'U00000MH2005PLC000002',
  name: 'Banyan Leaf Foods Limited',
  previousNames: ['Banyan Leaf Foods Pvt Ltd'],
  state: 'Maharashtra',
  status: 'Amalgamated',
  incorporated: '2005-09-30',
  paidUpCapitalInr: 25_000_000,
  match: makeMatch({
    type: 'previous_name_exact',
    label: 'Previous name',
    field: 'previous_name',
    score: 82,
    matchedValue: 'Banyan Leaf Foods Pvt Ltd',
  }),
});

export const COBALT_RESULT = makeResult({
  id: 3,
  companyNumber: 'U00000KA2012PTC000003',
  name: 'Cobalt Kite Labs Private Limited',
  state: 'Karnataka',
  status: 'Strike Off',
  incorporated: '2012-01-19',
  paidUpCapitalInr: 800_000,
  match: makeMatch({
    type: 'company_number_partial',
    label: 'Partial company number',
    field: 'company_number',
    score: 78,
    matchedValue: 'U00000KA2012PTC000003',
  }),
});

export const DRIFTWOOD_RESULT = makeResult({
  id: 4,
  companyNumber: 'U00000DL2019PLC000004',
  name: 'Driftwood Tools Limited',
  state: 'Delhi',
  status: 'Active',
  incorporated: '2019-11-05',
  paidUpCapitalInr: 4_250_000,
  match: makeMatch({
    type: 'current_name_fuzzy',
    label: 'Close spelling match',
    field: 'name',
    score: 62,
    matchedValue: 'Driftwood Tools Limited',
  }),
});

export interface SearchResponseOptions {
  query?: string;
  page?: number;
  limit?: number;
  total?: number;
  hint?: SearchHint | null;
  state?: string | null;
  status?: string | null;
  normalizedQuery?: string;
}

export function makeSearchResponse(
  items: SearchResultItem[],
  options: SearchResponseOptions = {},
): SearchResponse {
  const page = options.page ?? 1;
  const limit = options.limit ?? 10;
  const total = options.total ?? items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  const query = options.query ?? 'aster';

  return {
    data: items,
    meta: {
      query,
      normalizedQuery: options.normalizedQuery ?? query.toLowerCase(),
      filters: { state: options.state ?? null, status: options.status ?? null },
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
      hint: options.hint ?? (total === 0 ? 'NO_MATCHES' : null),
      tookMs: 8,
    },
  };
}

export function makeEmptySearchResponse(
  query: string,
  overrides: Partial<SearchResponseOptions> = {},
): SearchResponse {
  return makeSearchResponse([], { query, total: 0, ...overrides });
}

export function makeCompanyDetail(overrides: Partial<CompanyDetail> = {}): CompanyDetail {
  return {
    id: 1,
    companyNumber: 'U00000DL2001PTC000001',
    name: 'Aster & Birch Advisory Private Limited',
    nameNormalized: 'aster and birch advisory private limited',
    nameCanonical: 'aster and birch advisory limited',
    state: 'Delhi',
    status: 'Active',
    incorporated: '2001-04-12',
    paidUpCapitalInr: 1_500_000,
    sourceRowNumber: 7,
    sourceRaw: {
      company_number: 'U00000DL2001PTC000001',
      name: 'Aster & Birch Advisory Private Limited',
      old_name: '',
      state: 'Delhi',
      incorporated: '2001-04-12',
      status: 'Active',
      paid_up_capital_inr: '1500000',
    },
    aliases: [],
    ...overrides,
  };
}

export function createDeferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}
