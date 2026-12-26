import { performance } from 'node:perf_hooks';
import { NotFoundError, ValidationError } from '../../errors.js';
import { rankCandidates } from './rank.js';
import {
  getQueryCoreTokens,
  hasControlCharacters,
  looksLikeCompanyNumber,
  normalizeText,
} from './normalize.js';
import type { CompanyRepository } from './companies.repository.js';
import type {
  CompanyDetail,
  FilterOptions,
  RankedCompany,
  SearchFilters,
  SearchResultItem,
} from './types.js';

export const MAX_QUERY_LENGTH = 200;
const DEFAULT_FILTER_CACHE_TTL_MS = 60_000;

export interface SearchInput {
  q: string;
  state?: string;
  status?: string;
  page: number;
  limit: number;
}

export type SearchHint = 'LEGAL_SUFFIX_ONLY' | 'NO_MATCHES';

export interface SearchResponse {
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
    hint: SearchHint | null;
    tookMs: number;
  };
}

export interface FilterOptionsResponse {
  data: FilterOptions;
}

function toResultItem(ranked: RankedCompany): SearchResultItem {
  return {
    id: ranked.company.id,
    companyNumber: ranked.company.companyNumber,
    name: ranked.company.name,
    previousNames: ranked.previousNames,
    state: ranked.company.state,
    status: ranked.company.status,
    incorporated: ranked.company.incorporated,
    paidUpCapitalInr: ranked.company.paidUpCapitalInr,
    match: ranked.match,
  };
}

export class CompanyService {
  private filterCache: { at: number; states: Set<string>; statuses: Set<string> } | null = null;

  constructor(
    private readonly repository: CompanyRepository,
    private readonly options: { filterCacheTtlMs?: number; now?: () => number } = {},
  ) {}

  private now(): number {
    return this.options.now ? this.options.now() : Date.now();
  }

  async ping(): Promise<void> {
    await this.repository.ping();
  }

  async getFilterOptions(): Promise<FilterOptionsResponse> {
    return { data: await this.repository.getFilterOptions() };
  }

  private async getAllowedFilterValues(): Promise<{ states: Set<string>; statuses: Set<string> }> {
    const ttl = this.options.filterCacheTtlMs ?? DEFAULT_FILTER_CACHE_TTL_MS;
    if (ttl > 0 && this.filterCache && this.now() - this.filterCache.at < ttl) {
      return this.filterCache;
    }
    const values = await this.repository.getFilterValues();
    const cache = { at: this.now(), states: new Set(values.states), statuses: new Set(values.statuses) };
    if (ttl > 0) this.filterCache = cache;
    return cache;
  }

  private async validateFilterValues(filters: SearchFilters): Promise<void> {
    if (!filters.state && !filters.status) return;
    const allowed = await this.getAllowedFilterValues();
    if (filters.state && !allowed.states.has(filters.state)) {
      throw new ValidationError('Unknown state filter.', { allowedStates: [...allowed.states] }, 'INVALID_FILTER');
    }
    if (filters.status && !allowed.statuses.has(filters.status)) {
      throw new ValidationError('Unknown status filter.', { allowedStatuses: [...allowed.statuses] }, 'INVALID_FILTER');
    }
  }

  async search(input: SearchInput): Promise<SearchResponse> {
    const start = performance.now();
    const rawQuery = input.q.trim();

    if (rawQuery.length > MAX_QUERY_LENGTH) {
      throw new ValidationError(
        `Search query must be ${MAX_QUERY_LENGTH} characters or fewer.`,
        { maxLength: MAX_QUERY_LENGTH },
        'QUERY_TOO_LONG',
      );
    }
    if (hasControlCharacters(rawQuery)) {
      throw new ValidationError(
        'Search query contains invalid control characters.',
        undefined,
        'INVALID_QUERY',
      );
    }

    const normalizedQuery = normalizeText(rawQuery);
    if (!normalizedQuery) {
      throw new ValidationError(
        'Enter a company name, previous name or company number.',
        undefined,
        'INVALID_QUERY',
      );
    }
    if (normalizedQuery.length < 2) {
      throw new ValidationError('Enter at least 2 characters to search.', undefined, 'QUERY_TOO_SHORT');
    }

    const filters: SearchFilters = {};
    if (input.state) filters.state = input.state;
    if (input.status) filters.status = input.status;
    await this.validateFilterValues(filters);

    const page = input.page;
    const limit = input.limit;
    const emptyMeta = {
      query: rawQuery,
      normalizedQuery,
      filters: { state: input.state ?? null, status: input.status ?? null },
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: page > 1,
      },
      hint: null as SearchHint | null,
      tookMs: 0,
    };

    // A query made only of legal suffix words is not a meaningful name search.
    if (!looksLikeCompanyNumber(rawQuery) && getQueryCoreTokens(normalizedQuery).length === 0) {
      emptyMeta.hint = 'LEGAL_SUFFIX_ONLY';
      emptyMeta.tookMs = Math.max(0, Math.round(performance.now() - start));
      return { data: [], meta: emptyMeta };
    }

    const candidates = await this.repository.getCandidates(filters);
    const ranked = rankCandidates(rawQuery, candidates);
    const total = ranked.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
    const startIndex = (page - 1) * limit;
    const pageItems = ranked.slice(startIndex, startIndex + limit).map(toResultItem);

    return {
      data: pageItems,
      meta: {
        ...emptyMeta,
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPreviousPage: page > 1,
        },
        hint: total === 0 ? 'NO_MATCHES' : null,
        tookMs: Math.max(0, Math.round(performance.now() - start)),
      },
    };
  }

  async getById(id: number): Promise<{ data: CompanyDetail }> {
    const company = await this.repository.getById(id);
    if (!company) throw new NotFoundError();
    return { data: company };
  }
}
