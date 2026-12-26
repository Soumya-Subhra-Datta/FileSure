import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { vi } from 'vitest';
import { App } from '../App';
import { ApiError, api, type RequestControl, type SearchCompaniesParams } from '../lib/api';
import type {
  AiAssistResponse,
  CompanyDetail,
  FilterOptions,
  SearchResponse,
} from '../types/api';
import { ASTER_RESULT, SYNTHETIC_FILTERS, makeCompanyDetail, makeSearchResponse } from './fixtures';

export type SearchMock = (
  params: SearchCompaniesParams,
  control?: RequestControl,
) => Promise<SearchResponse>;

export type AssistMock = (query: string, control?: RequestControl) => Promise<AiAssistResponse>;

export type DetailMock = (id: number, control?: RequestControl) => Promise<CompanyDetail>;

export interface ApiMockOptions {
  aiEnabled?: boolean;
  aiStatusError?: boolean;
  filters?: FilterOptions;
  filtersError?: boolean;
  search?: SearchMock;
  assist?: AssistMock;
  detail?: DetailMock;
}

/** Spies on every method of the web API client with deterministic defaults. */
export function setupApi(options: ApiMockOptions = {}) {
  const filtersSpy = vi.spyOn(api, 'getFilterOptions');
  if (options.filtersError) {
    filtersSpy.mockRejectedValue(
      new ApiError('DATABASE_UNAVAILABLE', 'The company database is temporarily unavailable.'),
    );
  } else {
    filtersSpy.mockResolvedValue(options.filters ?? SYNTHETIC_FILTERS);
  }

  const aiEnabled = options.aiEnabled ?? false;
  const statusSpy = vi.spyOn(api, 'getAiStatus');
  if (options.aiStatusError) {
    statusSpy.mockRejectedValue(new ApiError('NETWORK_ERROR', 'Network unavailable.'));
  } else {
    statusSpy.mockResolvedValue({ enabled: aiEnabled, provider: aiEnabled ? 'cerebras' : null });
  }

  const searchSpy = vi.spyOn(api, 'searchCompanies');
  searchSpy.mockImplementation(
    options.search ??
      (async (params) =>
        makeSearchResponse([ASTER_RESULT], {
          query: params.q,
          state: params.state ?? null,
          status: params.status ?? null,
          page: params.page,
          limit: params.limit,
        })),
  );

  const assistSpy = vi.spyOn(api, 'assistSearch');
  assistSpy.mockImplementation(
    options.assist ??
      (async () => ({
        success: true as const,
        suggestions: [],
        message: 'No alternative search phrases were suggested.',
      })),
  );

  const detailSpy = vi.spyOn(api, 'getCompany');
  detailSpy.mockImplementation(options.detail ?? (async () => makeCompanyDetail()));

  return { filtersSpy, statusSpy, searchSpy, assistSpy, detailSpy };
}

export function renderApp(options: { debounceMs?: number; url?: string } = {}) {
  if (options.url) window.history.replaceState(null, '', options.url);
  return render(createElement(App, { debounceMs: options.debounceMs ?? 0 }));
}

export function getSearchInput(): HTMLInputElement {
  return screen.getByRole('searchbox', {
    name: /Search companies by current name/i,
  }) as HTMLInputElement;
}

export function setQuery(value: string): void {
  fireEvent.change(getSearchInput(), { target: { value } });
}

/** Changes the query and immediately submits the search form. */
export function submitQuery(value: string): void {
  setQuery(value);
  const form = getSearchInput().closest('form');
  if (!form) throw new Error('Search form was not found.');
  fireEvent.submit(form);
}

export function getAiPanel(): HTMLElement {
  return screen.getByRole('region', { name: 'AI search suggestions' });
}
