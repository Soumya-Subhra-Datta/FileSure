import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { DatabaseUnavailableError } from '../src/errors.js';
import { CompanyService } from '../src/modules/companies/companies.service.js';
import { DisabledSearchAssistant } from '../src/services/search-assistant.service.js';
import { InMemoryCompanyRepository, SYNTHETIC_FILTER_OPTIONS } from './helpers/fixtures.js';

function makeApp(options: {
  repo?: InMemoryCompanyRepository;
  rateLimits?: { enabled?: boolean; api?: { windowMs: number; limit: number }; ai?: { windowMs: number; limit: number } };
  frontendOrigin?: string;
} = {}) {
  const repo = options.repo ?? new InMemoryCompanyRepository();
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const config = loadConfig({
    NODE_ENV: 'test',
    FRONTEND_ORIGIN: options.frontendOrigin ?? 'https://web.example, http://localhost:5173/',
  });
  const app = createApp({
    config,
    companyService: new CompanyService(repo),
    assistant: new DisabledSearchAssistant(),
    rateLimits: options.rateLimits ?? { enabled: false },
    logger,
  });
  return { app, repo, logger, config };
}

describe('health and security middleware', () => {
  it('reports a healthy database', async () => {
    const { app, repo } = makeApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'up' });
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    expect(repo.pingCalls).toBe(1);
  });

  it('returns 503 when the database health check fails', async () => {
    const repo = new InMemoryCompanyRepository();
    repo.failPing = true;
    const { app, logger } = makeApp({ repo });
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'degraded', database: 'down' });
    expect(logger.warn).toHaveBeenCalledWith('Database readiness check failed: UNKNOWN_ERROR.');
  });

  it('reports liveness without touching the database even when it is down', async () => {
    const repo = new InMemoryCompanyRepository();
    repo.failPing = true;
    const { app } = makeApp({ repo });
    const res = await request(app).get('/api/live');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
    expect(Number.isNaN(Date.parse(res.body.timestamp))).toBe(false);
    expect(repo.pingCalls).toBe(0);
  });

  it('sets security headers and hides x-powered-by', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });
});

describe('CORS', () => {
  it('allows configured origins and reflects the origin header', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/health')
      .set('Origin', 'https://web.example');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://web.example');
    expect(res.headers.vary).toContain('Origin');
  });

  it('allows non-browser requests without an Origin header', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('handles preflight requests for allowed origins', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .options('/api/companies/search')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-methods']).toContain('GET');
  });

  it('rejects requests from origins that are not configured', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/companies/filters')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'CORS_ORIGIN_DENIED', message: 'This origin is not allowed to access the API.' },
    });
  });
});

describe('GET /api/companies/search', () => {
  it('returns ranked results with match reasons and metadata', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/companies/search')
      .query({ q: 'Bluebird Snacks Private Limited' })
      .set('Origin', 'https://web.example');

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://web.example');
    expect(res.body.data.map((item: { id: number }) => item.id)).toEqual([4, 3]);
    expect(res.body.data[0]).toMatchObject({
      id: 4,
      name: 'Bluebird Snacks Private Limited',
      companyNumber: 'U44444GJ2014PTC100004',
      previousNames: [],
      state: 'Gujarat',
      status: 'Active',
      match: { type: 'current_name_exact', label: 'Exact current name' },
    });
    expect(res.body.data[1]).toMatchObject({
      id: 3,
      name: 'Meridian Foods Limited',
      previousNames: ['Bluebird Snacks Private Limited'],
      match: { type: 'previous_name_exact', label: 'Previous name' },
    });
    expect(res.body.meta).toMatchObject({
      query: 'Bluebird Snacks Private Limited',
      normalizedQuery: 'bluebird snacks private limited',
      hint: null,
      filters: { state: null, status: null },
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });
  });

  it('applies state and status filters and pagination parameters', async () => {
    const { app, repo } = makeApp();
    const res = await request(app)
      .get('/api/companies/search')
      .query({ q: 'Cedar Grove Foods', status: 'Active', page: '1', limit: '1' });

    expect(res.status).toBe(200);
    expect(res.body.data.map((item: { id: number }) => item.id)).toEqual([5]);
    expect(res.body.meta.filters).toEqual({ state: null, status: 'Active' });
    expect(res.body.meta.pagination).toMatchObject({ page: 1, limit: 1, total: 2, totalPages: 2, hasNextPage: true });
    expect(repo.candidateCalls).toEqual([{ status: 'Active' }]);

    const narrow = await request(app)
      .get('/api/companies/search')
      .query({ q: 'Cedar Grove Foods', state: 'Karnataka', status: 'Active' });
    expect(narrow.body.data.map((item: { id: number }) => item.id)).toEqual([5]);
    expect(narrow.body.meta.pagination).toMatchObject({ total: 1, totalPages: 1, hasNextPage: false });
  });

  it('supports typo-tolerant search through the full route', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/companies/search')
      .query({ q: 'kestrel renewble enrgy pvt lmt' });

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]).toMatchObject({
      id: 11,
      name: 'Kestrel Renewable Energy Private Limited',
      match: { type: 'current_name_fuzzy', label: 'Close spelling match' },
    });
  });

  it('returns a legal-suffix-only hint with no results', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/companies/search').query({ q: 'Private Limited' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.hint).toBe('LEGAL_SUFFIX_ONLY');
  });

  it('returns a NO_MATCHES hint when nothing is found', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/companies/search').query({ q: 'Quantum Spaceship' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta.hint).toBe('NO_MATCHES');
  });

  it('treats empty state/status query params as absent', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .get('/api/companies/search')
      .query({ q: 'Cedar Grove', state: '', status: '  ' });
    expect(res.status).toBe(200);
    expect(res.body.meta.filters).toEqual({ state: null, status: null });
    expect(res.body.meta.pagination.total).toBe(3);
  });

  it.each([
    ['missing q', {}, 'VALIDATION_ERROR'],
    ['empty q', { q: '' }, 'INVALID_QUERY'],
    ['one character q', { q: 'a' }, 'QUERY_TOO_SHORT'],
    ['punctuation q', { q: '---' }, 'INVALID_QUERY'],
    ['too-long q', { q: 'a'.repeat(201) }, 'QUERY_TOO_LONG'],
    ['limit above maximum', { q: 'aster', limit: '51' }, 'VALIDATION_ERROR'],
    ['limit zero', { q: 'aster', limit: '0' }, 'VALIDATION_ERROR'],
    ['non-numeric page', { q: 'aster', page: 'abc' }, 'VALIDATION_ERROR'],
    ['page zero', { q: 'aster', page: '0' }, 'VALIDATION_ERROR'],
    ['unknown state', { q: 'aster', state: 'Atlantis' }, 'INVALID_FILTER'],
    ['unknown status', { q: 'aster', status: 'Dormant' }, 'INVALID_FILTER'],
  ])('returns 400 for %s', async (_label, query, code) => {
    const { app } = makeApp();
    const res = await request(app).get('/api/companies/search').query(query);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe(code);
    expect(typeof res.body.error.message).toBe('string');
  });

  it('returns a safe 503 when the database is unavailable', async () => {
    const repo = new InMemoryCompanyRepository();
    repo.failCandidates = new DatabaseUnavailableError();
    const { app } = makeApp({ repo });
    const res = await request(app).get('/api/companies/search').query({ q: 'aster' });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'The company database is temporarily unavailable.',
      },
    });
  });

  it('wraps unexpected errors in a generic 500 response without leaking details', async () => {
    const repo = new InMemoryCompanyRepository();
    repo.failCandidates = new Error('internal connection string: super-secret');
    const { app, logger } = makeApp({ repo });
    const res = await request(app).get('/api/companies/search').query({ q: 'aster' });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
      },
    });
    expect(JSON.stringify(res.body)).not.toContain('super-secret');
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/companies/filters and /api/companies/:id', () => {
  it('returns filter options, counts and examples', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/companies/filters');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: SYNTHETIC_FILTER_OPTIONS });
  });

  it('wraps filter-option database failures safely', async () => {
    const repo = new InMemoryCompanyRepository();
    repo.failFilterOptions = new DatabaseUnavailableError();
    const { app } = makeApp({ repo });
    const res = await request(app).get('/api/companies/filters');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('returns a company detail by numeric id', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/companies/3');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: 3,
      name: 'Meridian Foods Limited',
      companyNumber: 'U33333GJ2010PLC100003',
      aliases: [{ name: 'Bluebird Snacks Private Limited', type: 'previous_name' }],
    });
    expect(res.body.data.sourceRaw.name).toBe('Meridian Foods Limited');
  });

  it.each([
    ['abc', 400, 'INVALID_COMPANY_ID'],
    ['0', 400, 'INVALID_COMPANY_ID'],
    ['-1', 400, 'INVALID_COMPANY_ID'],
    ['1.5', 400, 'INVALID_COMPANY_ID'],
    ['99999999999999999999999', 400, 'INVALID_COMPANY_ID'],
    ['9999', 404, 'NOT_FOUND'],
  ])('handles GET /api/companies/%s with %i %s', async (id, status, code) => {
    const { app } = makeApp();
    const res = await request(app).get(`/api/companies/${id}`);
    expect(res.status).toBe(status);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe(code);
  });
});

describe('routing, parsing and rate limits', () => {
  it('returns a structured 404 for unknown routes', async () => {
    const { app } = makeApp();
    const res = await request(app).get('/api/unknown');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found: GET /api/unknown' },
    });
  });

  it('returns INVALID_JSON for malformed JSON bodies', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .post('/api/ai/search-assist')
      .set('Content-Type', 'application/json')
      .send('{"query":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects JSON bodies larger than 8 KB', async () => {
    const { app } = makeApp();
    const res = await request(app)
      .post('/api/ai/search-assist')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ query: 'a'.repeat(9000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large. The maximum size is 8 KB.' },
    });
  });

  it('rate limits the companies API when enabled but leaves health checks open', async () => {
    const { app } = makeApp({
      rateLimits: { enabled: true, api: { windowMs: 60_000, limit: 2 }, ai: { windowMs: 60_000, limit: 50 } },
    });
    expect((await request(app).get('/api/companies/filters')).status).toBe(200);
    expect((await request(app).get('/api/companies/filters')).status).toBe(200);
    const limited = await request(app).get('/api/companies/filters');
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({ success: false, error: { code: 'RATE_LIMITED' } });
    expect((await request(app).get('/api/health')).status).toBe(200);
    expect((await request(app).get('/api/live')).status).toBe(200);
  });
});
