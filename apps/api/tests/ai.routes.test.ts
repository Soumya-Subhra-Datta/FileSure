import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { CompanyService } from '../src/modules/companies/companies.service.js';
import {
  AI_SUGGESTION_NOTICE,
  CerebrasSearchAssistant,
  type CerebrasClientLike,
} from '../src/services/cerebras.service.js';
import { InMemoryCompanyRepository } from './helpers/fixtures.js';

type CreateMock = ReturnType<typeof vi.fn>;

function mockClient(completion: { content?: string | null } | Error): {
  client: CerebrasClientLike;
  create: CreateMock;
} {
  const create = vi.fn();
  if (completion instanceof Error) create.mockRejectedValue(completion);
  else
    create.mockResolvedValue({
      choices: [{ message: { content: completion.content ?? null } }],
    });
  return {
    client: { chat: { completions: { create } } },
    create,
  };
}

function setup(options: {
  completion?: { content?: string | null } | Error;
  enabled?: boolean;
  apiKey?: string | null;
  rateLimits?: { enabled?: boolean; ai?: { windowMs: number; limit: number }; api?: { windowMs: number; limit: number } };
} = {}) {
  const enabled = options.enabled ?? true;
  const apiKey = options.apiKey === undefined ? 'test-cerebras-key-not-real' : options.apiKey;
  const repo = new InMemoryCompanyRepository();
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const config = loadConfig({
    NODE_ENV: 'test',
    FRONTEND_ORIGIN: 'https://web.example',
    CEREBRAS_ENABLED: enabled ? 'true' : 'false',
    ...(apiKey === null ? {} : { CEREBRAS_API_KEY: apiKey }),
    CEREBRAS_MODEL: 'qwen-3.8-27b',
    CEREBRAS_TIMEOUT_MS: '8000',
  });
  const { client, create } = mockClient(options.completion ?? { content: '{"suggestions":[]}' });
  const assistant = new CerebrasSearchAssistant(
    {
      cerebrasEnabled: config.cerebrasEnabled,
      cerebrasApiKey: config.cerebrasApiKey,
      cerebrasModel: config.cerebrasModel,
      cerebrasTimeoutMs: config.cerebrasTimeoutMs,
    },
    client,
  );
  const app = createApp({
    config,
    companyService: new CompanyService(repo),
    assistant,
    rateLimits: options.rateLimits ?? { enabled: false },
    logger,
  });
  return { app, repo, create, config, assistant };
}

describe('GET /api/ai/status', () => {
  it('reports enabled state and provider without exposing credentials', async () => {
    const { app } = setup({ enabled: true });
    const res = await request(app).get('/api/ai/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { enabled: true, provider: 'cerebras' } });
    expect(JSON.stringify(res.body)).not.toContain('test-cerebras-key-not-real');
  });

  it('reports disabled when the flag is off', async () => {
    const { app } = setup({ enabled: false });
    const res = await request(app).get('/api/ai/status');
    expect(res.body).toEqual({ data: { enabled: false, provider: null } });
  });

  it('reports disabled when the API key is missing even if enabled is requested', async () => {
    const { app } = setup({ enabled: true, apiKey: null });
    const res = await request(app).get('/api/ai/status');
    expect(res.body).toEqual({ data: { enabled: false, provider: null } });
  });
});

describe('POST /api/ai/search-assist — success', () => {
  it('returns only validated suggestions and the fixed notice, never company records', async () => {
    const { app, repo, create } = setup({
      completion: { content: '{"suggestions":["Aster Tech Labs","Aster Technologies"]}' },
    });

    const res = await request(app).post('/api/ai/search-assist').send({ query: '  astr tecnologies  ' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      suggestions: ['Aster Tech Labs', 'Aster Technologies'],
      message: AI_SUGGESTION_NOTICE,
    });
    expect(Object.keys(res.body).sort()).toEqual(['message', 'success', 'suggestions']);
    expect(res.body).not.toHaveProperty('data');
    expect(res.body).not.toHaveProperty('records');
    // The AI endpoint must not query the company database at all.
    expect(repo.candidateCalls).toEqual([]);
    expect(repo.pingCalls).toBe(0);

    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0]![0] as {
      messages: Array<{ role: string; content: string }>;
      model: string;
    };
    expect(payload.model).toBe('qwen-3.8-27b');
    expect(payload.messages[1]!.content).toContain('"astr tecnologies"');
  });

  it('sanitises model suggestions before returning them', async () => {
    const { app } = setup({
      completion: {
        content: JSON.stringify({
          suggestions: [
            'Aster Tech Labs',
            'Aster Tech Labs',
            'U12345DL2020PTC123456',
            'https://evil.example',
            'contact@example.com',
            'Aster Technologies Pvt Ltd',
            'Alpha Beta',
            'Gamma Delta',
            'Epsilon Zeta',
            'Eta Theta',
            'Iota Kappa',
          ],
        }),
      },
    });

    const res = await request(app).post('/api/ai/search-assist').send({ query: 'Aster Technologies Pvt Ltd' });
    expect(res.status).toBe(200);
    expect(res.body.suggestions).toEqual([
      'Aster Tech Labs',
      'Alpha Beta',
      'Gamma Delta',
      'Epsilon Zeta',
      'Eta Theta',
    ]);
    expect(res.body.message).toBe(AI_SUGGESTION_NOTICE);
  });

  it('returns an empty suggestion list with a direct-search hint when the model has no ideas', async () => {
    const { app } = setup({ completion: { content: '{"suggestions":[]}' } });
    const res = await request(app)
      .post('/api/ai/search-assist')
      .send({ query: 'Aster Technologies Private Limited' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.suggestions).toEqual([]);
    expect(res.body.message).toContain('already be precise enough');
  });
});

describe('POST /api/ai/search-assist — disabled and validation', () => {
  it('returns 503 AI_DISABLED when disabled by flag and never calls the provider', async () => {
    const { app, create } = setup({ enabled: false });
    const res = await request(app).post('/api/ai/search-assist').send({ query: 'astr tecnologies' });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'AI_DISABLED', message: 'AI search assistance is not enabled.' },
    });
    expect(create).not.toHaveBeenCalled();
  });

  it('returns 503 AI_DISABLED when the API key is missing', async () => {
    const { app, create } = setup({ enabled: true, apiKey: null });
    const res = await request(app).post('/api/ai/search-assist').send({ query: 'astr tecnologies' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_DISABLED');
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['missing body', undefined, 'VALIDATION_ERROR'],
    ['missing query', {}, 'VALIDATION_ERROR'],
    ['non-string query', { query: 123 }, 'VALIDATION_ERROR'],
    ['extra field', { query: 'aster', filters: { state: 'Delhi' } }, 'VALIDATION_ERROR'],
    ['null query', { query: null }, 'VALIDATION_ERROR'],
    ['empty query', { query: '   ' }, 'INVALID_AI_QUERY'],
    ['single character', { query: 'a' }, 'AI_QUERY_TOO_SHORT'],
    ['punctuation only', { query: '---' }, 'AI_QUERY_TOO_SHORT'],
    ['control character', { query: 'aster\u0000tech' }, 'INVALID_AI_QUERY'],
    ['newline', { query: 'aster\ntech' }, 'INVALID_AI_QUERY'],
    ['query too long', { query: 'x'.repeat(201) }, 'AI_QUERY_TOO_LONG'],
  ])('returns 400 for %s', async (_label, body, code) => {
    const { app, create } = setup();
    const req = request(app).post('/api/ai/search-assist');
    const res = body === undefined ? await req : await req.send(body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe(code);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /api/ai/search-assist — provider and response failures', () => {
  it.each([
    [
      '401 authentication failure',
      Object.assign(new Error('Invalid API key test-cerebras-key-not-real'), { status: 401 }),
      503,
      'AI_UNAVAILABLE',
    ],
    [
      '403 authorisation failure',
      Object.assign(new Error('model forbidden'), { status: 403 }),
      503,
      'AI_UNAVAILABLE',
    ],
    [
      '429 provider rate limit',
      Object.assign(new Error('rate limit exceeded'), { status: 429 }),
      429,
      'AI_RATE_LIMITED',
    ],
    [
      '500 provider outage',
      Object.assign(new Error('internal stack trace'), { status: 500 }),
      503,
      'AI_UNAVAILABLE',
    ],
    ['timeout', Object.assign(new Error('Request timed out'), { name: 'APITimeoutError' }), 504, 'AI_TIMEOUT'],
    ['network failure', new TypeError('fetch failed'), 503, 'AI_UNAVAILABLE'],
  ])('maps %s to a safe API error', async (_label, thrown, status, code) => {
    const { app } = setup({ completion: thrown });
    const res = await request(app).post('/api/ai/search-assist').send({ query: 'astr tecnologies' });
    expect(res.status).toBe(status);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe(code);
    expect(res.body.error.message).toContain('search normally');
    expect(JSON.stringify(res.body)).not.toContain('test-cerebras-key-not-real');
    expect(JSON.stringify(res.body)).not.toContain('stack trace');
    expect(JSON.stringify(res.body)).not.toContain('model forbidden');
  });

  it.each([
    ['malformed JSON', 'this is not json'],
    ['wrong schema', '{"suggestions":"Aster Tech"}'],
    ['extra field', '{"suggestions":["Aster Tech"],"companies":[]}'],
    ['missing content', undefined],
  ])('maps %s to 502 AI_INVALID_RESPONSE', async (_label, content) => {
    const { app } = setup({ completion: { content } });
    const res = await request(app).post('/api/ai/search-assist').send({ query: 'astr tecnologies' });
    expect(res.status).toBe(502);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('AI_INVALID_RESPONSE');
    expect(res.body.error.message).toContain('search normally');
  });

  it('keeps normal company search working when the AI provider fails', async () => {
    const { app } = setup({ completion: Object.assign(new Error('down'), { status: 503 }) });

    const aiRes = await request(app).post('/api/ai/search-assist').send({ query: 'astr tecnologies' });
    expect(aiRes.status).toBe(503);

    const searchRes = await request(app)
      .get('/api/companies/search')
      .query({ q: 'Bluebird Snacks Private Limited' });
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.map((item: { id: number }) => item.id)).toEqual([4, 3]);
  });
});

describe('POST /api/ai/search-assist — rate limiting', () => {
  it('limits requests per IP, returns AI_RATE_LIMITED, and leaves status and search available', async () => {
    const { app, create } = setup({
      completion: { content: '{"suggestions":["Aster Tech Labs"]}' },
      rateLimits: {
        enabled: true,
        ai: { windowMs: 60_000, limit: 2 },
        api: { windowMs: 60_000, limit: 50 },
      },
    });

    expect((await request(app).post('/api/ai/search-assist').send({ query: 'astr tech' })).status).toBe(200);
    expect((await request(app).post('/api/ai/search-assist').send({ query: 'astr tech' })).status).toBe(200);

    const limited = await request(app).post('/api/ai/search-assist').send({ query: 'astr tech' });
    expect(limited.status).toBe(429);
    expect(limited.body).toMatchObject({
      success: false,
      error: { code: 'AI_RATE_LIMITED' },
    });
    expect(limited.body.error.message).toContain('continue with a normal search');
    expect(create).toHaveBeenCalledTimes(2);
    expect(limited.headers['ratelimit-policy'] ?? limited.headers.ratelimit).toBeDefined();

    // Status checks are not rate limited and do not consume AI quota.
    expect((await request(app).get('/api/ai/status')).status).toBe(200);
    // Normal company search still works and uses its own limiter bucket.
    const search = await request(app).get('/api/companies/search').query({ q: 'Bluebird Snacks' });
    expect(search.status).toBe(200);
    expect(search.body.data.length).toBeGreaterThan(0);
  });
});
