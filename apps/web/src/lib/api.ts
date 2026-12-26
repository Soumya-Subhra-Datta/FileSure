import type {
  AiAssistResponse,
  AiStatus,
  ApiErrorPayload,
  CompanyDetail,
  FilterOptions,
  SearchResponse,
} from '../types/api';
import { WEB_CONFIG } from './config';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number | null = null, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function createAbortError(): Error {
  const error = new Error('The request was aborted.');
  error.name = 'AbortError';
  return error;
}

/** Convert an unknown thrown value into an ApiError for display. */
export function toApiError(error: unknown, fallbackMessage: string): ApiError {
  if (error instanceof ApiError) return error;
  if (isAbortError(error)) {
    return new ApiError('TIMEOUT', 'The request took too long to complete. Please try again.');
  }
  return new ApiError('UNEXPECTED_ERROR', fallbackMessage);
}

export function buildApiUrl(baseUrl: string, path: string, query?: Record<string, string>): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const [pathname, existingQuery = ''] = normalizedPath.split('?', 2);
  const params = new URLSearchParams(existingQuery);
  if (query) {
    for (const [key, value] of Object.entries(query)) params.set(key, value);
  }
  const search = params.toString();
  return `${normalizedBase}${pathname}${search ? `?${search}` : ''}`;
}

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  method?: 'GET' | 'POST';
  body?: unknown;
  query?: Record<string, string>;
}

function extractErrorPayload(payload: unknown): ApiErrorPayload['error'] | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const candidate = payload as { error?: unknown };
  if (typeof candidate.error !== 'object' || candidate.error === null) return null;
  const error = candidate.error as { code?: unknown; message?: unknown; details?: unknown };
  if (typeof error.message !== 'string' || error.message.trim() === '') return null;
  return {
    code: typeof error.code === 'string' && error.code ? error.code : 'REQUEST_FAILED',
    message: error.message,
    details: error.details,
  };
}

async function requestJson<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { signal, timeoutMs = WEB_CONFIG.searchTimeoutMs, method = 'GET', body, query } = options;
  if (signal?.aborted) throw createAbortError();

  const controller = new AbortController();
  let timedOut = false;

  const handleExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', handleExternalAbort, { once: true });

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const response = await fetch(buildApiUrl(WEB_CONFIG.apiBaseUrl, path, query), {
      method,
      headers,
      signal: controller.signal,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const text = await response.text();
    let payload: unknown = null;
    if (text.trim() !== '') {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const apiError = extractErrorPayload(payload);
      if (apiError) {
        throw new ApiError(apiError.code, apiError.message, response.status, apiError.details);
      }
      if (response.status === 429) {
        throw new ApiError(
          'RATE_LIMITED',
          'Too many requests. Please wait a moment and try again.',
          response.status,
        );
      }
      if (response.status >= 500) {
        throw new ApiError(
          'SERVER_ERROR',
          'The company search service is temporarily unavailable. Please try again shortly.',
          response.status,
        );
      }
      throw new ApiError(
        'REQUEST_FAILED',
        'The request could not be completed. Please try again.',
        response.status,
      );
    }

    if (payload === null) {
      throw new ApiError(
        'INVALID_RESPONSE',
        'We received an unexpected response from the server. Please try again.',
        response.status,
      );
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) {
      throw new ApiError('TIMEOUT', 'The request took too long to complete. Please try again.');
    }
    if (signal?.aborted) throw createAbortError();
    if (isAbortError(error)) throw createAbortError();
    throw new ApiError(
      'NETWORK_ERROR',
      'We could not reach the company search service. Check your connection and try again.',
    );
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', handleExternalAbort);
  }
}

export interface SearchCompaniesParams {
  q: string;
  state?: string;
  status?: string;
  page: number;
  limit: number;
}

export interface RequestControl {
  signal?: AbortSignal;
}

export const api = {
  async getFilterOptions(control: RequestControl = {}): Promise<FilterOptions> {
    const response = await requestJson<{ data: FilterOptions }>('/api/companies/filters', {
      signal: control.signal,
    });
    return response.data;
  },

  async searchCompanies(
    params: SearchCompaniesParams,
    control: RequestControl = {},
  ): Promise<SearchResponse> {
    const query: Record<string, string> = {
      q: params.q,
      page: String(params.page),
      limit: String(params.limit),
    };
    if (params.state) query.state = params.state;
    if (params.status) query.status = params.status;
    return requestJson<SearchResponse>('/api/companies/search', {
      signal: control.signal,
      query,
    });
  },

  async getCompany(id: number, control: RequestControl = {}): Promise<CompanyDetail> {
    const response = await requestJson<{ data: CompanyDetail }>(`/api/companies/${id}`, {
      signal: control.signal,
    });
    return response.data;
  },

  async getAiStatus(control: RequestControl = {}): Promise<AiStatus> {
    const response = await requestJson<{ data: AiStatus }>('/api/ai/status', {
      signal: control.signal,
      timeoutMs: 5000,
    });
    return response.data;
  },

  async assistSearch(query: string, control: RequestControl = {}): Promise<AiAssistResponse> {
    return requestJson<AiAssistResponse>('/api/ai/search-assist', {
      method: 'POST',
      body: { query },
      signal: control.signal,
      timeoutMs: WEB_CONFIG.aiTimeoutMs,
    });
  },
};
