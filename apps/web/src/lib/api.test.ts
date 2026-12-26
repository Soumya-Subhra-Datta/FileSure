import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASTER_RESULT,
  SYNTHETIC_FILTERS,
  makeCompanyDetail,
  makeSearchResponse,
} from '../test/fixtures';
import { ApiError, api, buildApiUrl, isAbortError, toApiError } from './api';

function mockResponse(payload: unknown, status = 200): Response {
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

function hangingFetchMock() {
  return vi.fn((_url: string, init?: RequestInit) => {
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(abortError()));
    });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('buildApiUrl', () => {
  it('joins base, path and query parameters without duplicate slashes', () => {
    expect(buildApiUrl('', '/api/companies/search', { q: 'aster', page: '1' })).toBe(
      '/api/companies/search?q=aster&page=1',
    );
    expect(buildApiUrl('https://api.example.test/', 'api/health')).toBe(
      'https://api.example.test/api/health',
    );
    expect(buildApiUrl('https://api.example.test', '/api/x?a=1', { b: '2' })).toBe(
      'https://api.example.test/api/x?a=1&b=2',
    );
  });
});

describe('api.searchCompanies', () => {
  it('sends q, page, limit and optional filters as query parameters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(makeSearchResponse([ASTER_RESULT])));
    vi.stubGlobal('fetch', fetchMock);

    const response = await api.searchCompanies({
      q: 'Aster & Birch',
      state: 'Delhi',
      status: 'Active',
      page: 2,
      limit: 10,
    });

    expect(response.data).toEqual([ASTER_RESULT]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url, 'http://localhost');
    expect(parsed.pathname).toBe('/api/companies/search');
    expect(Object.fromEntries(parsed.searchParams.entries())).toEqual({
      q: 'Aster & Birch',
      page: '2',
      limit: '10',
      state: 'Delhi',
      status: 'Active',
    });
    expect(init.method).toBe('GET');
    expect(init.headers).toEqual({ Accept: 'application/json' });
    expect(init.body).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('omits blank state and status filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(makeSearchResponse([], { query: 'xy' })));
    vi.stubGlobal('fetch', fetchMock);

    await api.searchCompanies({ q: 'xy', state: '', status: '', page: 1, limit: 10 });

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url, 'http://localhost');
    expect(parsed.searchParams.has('state')).toBe(false);
    expect(parsed.searchParams.has('status')).toBe(false);
    expect(parsed.searchParams.get('q')).toBe('xy');
  });

  it('surfaces a structured API error envelope with code, message and details', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse(
        {
          success: false,
          error: {
            code: 'INVALID_FILTER',
            message: 'Unknown state filter.',
            details: { allowedStates: ['Delhi'] },
          },
        },
        400,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      api.searchCompanies({ q: 'aster', state: 'Atlantis', page: 1, limit: 10 }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      code: 'INVALID_FILTER',
      message: 'Unknown state filter.',
      status: 400,
      details: { allowedStates: ['Delhi'] },
    });
  });

  it('maps a bare 429 response to RATE_LIMITED', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(mockResponse('Too many requests', 429)));
    await expect(
      api.searchCompanies({ q: 'aster', page: 1, limit: 10 }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED', status: 429 });
  });

  it('maps bare 5xx, 4xx and non-JSON success responses to safe errors', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce(mockResponse('Bad gateway', 502));
    await expect(api.searchCompanies({ q: 'aster', page: 1, limit: 10 })).rejects.toMatchObject({
      code: 'SERVER_ERROR',
      status: 502,
    });

    fetchMock.mockResolvedValueOnce(mockResponse('Not found', 404));
    await expect(api.searchCompanies({ q: 'aster', page: 1, limit: 10 })).rejects.toMatchObject({
      code: 'REQUEST_FAILED',
      status: 404,
    });

    fetchMock.mockResolvedValueOnce(mockResponse('<html>not json</html>', 200));
    await expect(api.searchCompanies({ q: 'aster', page: 1, limit: 10 })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 200,
    });
  });

  it('maps fetch rejections to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(api.searchCompanies({ q: 'aster', page: 1, limit: 10 })).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      status: null,
    });
  });

  it('rejects with an AbortError when the caller aborts', async () => {
    const fetchMock = hangingFetchMock();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    const promise = api.searchCompanies({ q: 'aster', page: 1, limit: 10 }, { signal: controller.signal });
    controller.abort();

    await expect(promise).rejects.toSatisfy((error: unknown) => isAbortError(error));
  });

  it('does not call fetch when the supplied signal is already aborted', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();

    await expect(
      api.searchCompanies({ q: 'aster', page: 1, limit: 10 }, { signal: controller.signal }),
    ).rejects.toSatisfy((error: unknown) => isAbortError(error));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('turns a client-side timeout into a TIMEOUT ApiError', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hangingFetchMock());

    const promise = api.searchCompanies({ q: 'aster', page: 1, limit: 10 });
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'ApiError',
      code: 'TIMEOUT',
      status: null,
    });
    await vi.advanceTimersByTimeAsync(12_000);
    await assertion;
  });
});

describe('other api helpers', () => {
  it('unwraps filter options and company details', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockResolvedValueOnce(mockResponse({ data: SYNTHETIC_FILTERS }));
    await expect(api.getFilterOptions()).resolves.toEqual(SYNTHETIC_FILTERS);

    const detail = makeCompanyDetail();
    fetchMock.mockResolvedValueOnce(mockResponse({ data: detail }));
    await expect(api.getCompany(1)).resolves.toEqual(detail);
    const [url] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe('/api/companies/1');
  });

  it('reads AI availability from /api/ai/status', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      mockResponse({ data: { enabled: true, provider: 'cerebras' } }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.getAiStatus()).resolves.toEqual({ enabled: true, provider: 'cerebras' });
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/ai/status');
  });

  it('posts only the user query to /api/ai/search-assist', async () => {
    const payload = {
      success: true as const,
      suggestions: ['Aster Birch'],
      message: 'Try a shorter search.',
    };
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.assistSearch('aster birhc')).resolves.toEqual(payload);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/ai/search-assist');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(String(init.body))).toEqual({ query: 'aster birhc' });
  });

  it('uses the configured AI timeout for assist requests', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', hangingFetchMock());

    const promise = api.assistSearch('aster birch');
    const assertion = expect(promise).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(12_000);
    let settled = false;
    void promise.catch(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(3_000);
    await assertion;
  });
});

describe('toApiError', () => {
  it('returns ApiError instances unchanged', () => {
    const original = new ApiError('INVALID_FILTER', 'Unknown filter.', 400);
    expect(toApiError(original, 'fallback')).toBe(original);
  });

  it('maps AbortError (including timeout aborts) to TIMEOUT', () => {
    const mapped = toApiError(abortError(), 'fallback');
    expect(mapped).toBeInstanceOf(ApiError);
    expect(mapped.code).toBe('TIMEOUT');
  });

  it('maps unknown thrown values to UNEXPECTED_ERROR with the fallback message', () => {
    const mapped = toApiError(new TypeError('boom'), 'Something went wrong.');
    expect(mapped.code).toBe('UNEXPECTED_ERROR');
    expect(mapped.message).toBe('Something went wrong.');
    expect(mapped.status).toBeNull();
  });
});
