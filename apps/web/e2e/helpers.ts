import type { Page, Route } from '@playwright/test';

/**
 * Self-contained API mocks for browser tests. All companies, numbers, dates
 * and capital amounts below are invented synthetic examples; no rows from the
 * supplied dataset are embedded in this repository.
 */

export interface SearchParams {
  q: string;
  state: string;
  status: string;
  page: number;
  limit: number;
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
  match: {
    type: string;
    label: string;
    field: 'company_number' | 'name' | 'previous_name';
    score: number;
    matchedValue: string;
  };
}

export interface SearchPayload {
  data: SearchResultItem[];
  meta: {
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
    hint: 'LEGAL_SUFFIX_ONLY' | 'NO_MATCHES' | null;
    tookMs: number;
  };
}

export interface RouteResult {
  status?: number;
  body: unknown;
}

export interface MockApiOptions {
  aiEnabled?: boolean;
  searchDelayMs?: number;
  onSearch?: (params: SearchParams) => RouteResult | Promise<RouteResult>;
  onAssist?: (body: { query: string }) => RouteResult | Promise<RouteResult>;
  onCompany?: (id: number) => RouteResult | Promise<RouteResult>;
  onFilters?: () => RouteResult | Promise<RouteResult>;
}

export const JUNIPER_RESULT: SearchResultItem = {
  id: 1,
  companyNumber: 'U00000DL2016PTC000101',
  name: 'Juniper Vale Analytics Private Limited',
  previousNames: [],
  state: 'Delhi',
  status: 'Active',
  incorporated: '2016-04-18',
  paidUpCapitalInr: 2_500_000,
  match: {
    type: 'current_name_exact',
    label: 'Exact current name',
    field: 'name',
    score: 100,
    matchedValue: 'Juniper Vale Analytics Private Limited',
  },
};

export const KESTREL_RESULT: SearchResultItem = {
  id: 2,
  companyNumber: 'U00000MH2009PLC000102',
  name: 'Kestrel & Pine Textiles Limited',
  previousNames: ['Kestrel Pine Weaves Pvt Ltd'],
  state: 'Maharashtra',
  status: 'Amalgamated',
  incorporated: '2009-04-02',
  paidUpCapitalInr: 12_000_000,
  match: {
    type: 'previous_name_exact',
    label: 'Previous name',
    field: 'previous_name',
    score: 82,
    matchedValue: 'Kestrel Pine Weaves Pvt Ltd',
  },
};

export const OAKHAVEN_RESULT: SearchResultItem = {
  id: 3,
  companyNumber: 'U00000KA2020PTC000103',
  name: 'Oakhaven Spice Traders Private Limited',
  previousNames: [],
  state: 'Karnataka',
  status: 'Under Liquidation',
  incorporated: '2020-04-09',
  paidUpCapitalInr: 900_000,
  match: {
    type: 'current_name_fuzzy',
    label: 'Close spelling match',
    field: 'name',
    score: 58,
    matchedValue: 'Oakhaven Spice Traders Private Limited',
  },
};

export const FILTER_OPTIONS = {
  states: [
    { value: 'Delhi', count: 1 },
    { value: 'Maharashtra', count: 1 },
    { value: 'Karnataka', count: 1 },
  ],
  statuses: [
    { value: 'Active', count: 1 },
    { value: 'Amalgamated', count: 1 },
    { value: 'Under Liquidation', count: 1 },
  ],
  totalCompanies: 3,
  examples: [
    { label: 'Company number', query: 'U00000DL2016PTC000101', kind: 'company_number' },
    { label: 'Current name', query: 'Juniper Vale', kind: 'current_name' },
    { label: 'Previous name', query: 'Kestrel Pine Weaves Pvt Ltd', kind: 'previous_name' },
  ],
};

const ALL_RESULTS = [JUNIPER_RESULT, KESTREL_RESULT, OAKHAVEN_RESULT];

export function positiveInt(value: string | null, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function makeSearchPayload(
  items: SearchResultItem[],
  params: SearchParams,
  totalOverride?: number,
  hint: SearchPayload['meta']['hint'] = null,
): SearchPayload {
  const total = totalOverride ?? items.length;
  const totalPages = total === 0 ? 0 : Math.ceil(total / params.limit);
  return {
    data: items,
    meta: {
      query: params.q,
      normalizedQuery: params.q.toLowerCase(),
      filters: {
        state: params.state || null,
        status: params.status || null,
      },
      pagination: {
        page: params.page,
        limit: params.limit,
        total,
        totalPages,
        hasNextPage: params.page < totalPages,
        hasPreviousPage: params.page > 1,
      },
      hint: hint ?? (total === 0 ? 'NO_MATCHES' : null),
      tookMs: 6,
    },
  };
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchesQuery(item: SearchResultItem, rawQuery: string): boolean {
  const query = normalize(rawQuery);
  if (!query) return false;
  const compact = query.replace(/\s+/g, '');
  if (/\d/.test(compact)) {
    return item.companyNumber.toLowerCase().includes(compact);
  }
  const haystack = normalize([item.name, ...item.previousNames].join(' '));
  return query.split(' ').every((token) => haystack.includes(token));
}

export function defaultSearch(params: SearchParams): SearchPayload {
  const filtered = ALL_RESULTS.filter((item) => {
    if (params.state && item.state !== params.state) return false;
    if (params.status && item.status !== params.status) return false;
    return matchesQuery(item, params.q);
  });
  const total = filtered.length;
  const start = (params.page - 1) * params.limit;
  const pageItems = filtered.slice(start, start + params.limit);
  return makeSearchPayload(pageItems, params, total);
}

export function defaultDetail(id: number): unknown {
  const item = ALL_RESULTS.find((result) => result.id === id) ?? JUNIPER_RESULT;
  return {
    id: item.id,
    companyNumber: item.companyNumber,
    name: item.name,
    nameNormalized: item.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    nameCanonical: item.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    state: item.state,
    status: item.status,
    incorporated: item.incorporated,
    paidUpCapitalInr: item.paidUpCapitalInr,
    sourceRowNumber: item.id === 1 ? 9 : 14,
    sourceRaw: {
      company_number: item.companyNumber,
      name: item.name,
      old_name: item.previousNames[0] ?? '',
      state: item.state,
      incorporated: item.incorporated,
      status: item.status,
      paid_up_capital_inr: String(item.paidUpCapitalInr),
    },
    aliases: item.previousNames.map((name) => ({ name, type: 'former_name' })),
  };
}

function json(route: Route, result: RouteResult): Promise<void> {
  return route.fulfill({
    status: result.status ?? 200,
    contentType: 'application/json',
    headers: { 'cache-control': 'no-store' },
    body: JSON.stringify(result.body),
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface MockApiController {
  getSearchCalls: () => number;
  getSearchQueries: () => string[];
  getAssistCalls: () => number;
  getAssistQueries: () => string[];
}

export async function setupApi(page: Page, options: MockApiOptions = {}): Promise<MockApiController> {
  const aiEnabled = options.aiEnabled ?? false;
  let searchCalls = 0;
  let assistCalls = 0;
  const searchQueries: string[] = [];
  const assistQueries: string[] = [];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const pathname = url.pathname;

    if (pathname === '/api/ai/status' && request.method() === 'GET') {
      await json(route, {
        body: { data: { enabled: aiEnabled, provider: aiEnabled ? 'cerebras' : null } },
      });
      return;
    }

    if (pathname === '/api/companies/filters' && request.method() === 'GET') {
      const result = options.onFilters ? await options.onFilters() : { body: { data: FILTER_OPTIONS } };
      await json(route, result);
      return;
    }

    if (pathname === '/api/companies/search' && request.method() === 'GET') {
      searchCalls += 1;
      const params: SearchParams = {
        q: url.searchParams.get('q') ?? '',
        state: url.searchParams.get('state') ?? '',
        status: url.searchParams.get('status') ?? '',
        page: positiveInt(url.searchParams.get('page'), 1),
        limit: positiveInt(url.searchParams.get('limit'), 10),
      };
      searchQueries.push(params.q);
      if (options.searchDelayMs) await delay(options.searchDelayMs);
      const result = options.onSearch
        ? await options.onSearch(params)
        : { body: defaultSearch(params) };
      await json(route, result);
      return;
    }

    const detailMatch = /^\/api\/companies\/(\d+)$/.exec(pathname);
    if (detailMatch && request.method() === 'GET') {
      const id = Number(detailMatch[1]);
      const result = options.onCompany
        ? await options.onCompany(id)
        : { body: { data: defaultDetail(id) } };
      await json(route, result);
      return;
    }

    if (pathname === '/api/ai/search-assist' && request.method() === 'POST') {
      assistCalls += 1;
      const raw = (request.postDataJSON() ?? {}) as { query?: unknown };
      const query = typeof raw.query === 'string' ? raw.query : '';
      assistQueries.push(query);

      if (!aiEnabled) {
        await json(route, {
          status: 503,
          body: {
            success: false,
            error: { code: 'AI_DISABLED', message: 'AI search assistance is not enabled.' },
          },
        });
        return;
      }

      const result = options.onAssist
        ? await options.onAssist({ query })
        : {
            body: {
              success: true,
              suggestions: ['Juniper Vale', 'Kestrel & Pine'],
              message: 'Try a shorter version of the name.',
            },
          };
      await json(route, result);
      return;
    }

    await json(route, {
      status: 404,
      body: { success: false, error: { code: 'NOT_FOUND', message: 'Route not found.' } },
    });
  });

  return {
    getSearchCalls: () => searchCalls,
    getSearchQueries: () => [...searchQueries],
    getAssistCalls: () => assistCalls,
    getAssistQueries: () => [...assistQueries],
  };
}
