import { describe, expect, it } from 'vitest';
import { DatabaseUnavailableError, NotFoundError, ValidationError } from '../src/errors.js';
import { CompanyService, MAX_QUERY_LENGTH } from '../src/modules/companies/companies.service.js';
import { SYNTHETIC_FILTER_OPTIONS, InMemoryCompanyRepository } from './helpers/fixtures.js';

const makeService = () => {
  const repository = new InMemoryCompanyRepository();
  let now = 1_000_000;
  const service = new CompanyService(repository, {
    filterCacheTtlMs: 60_000,
    now: () => now,
  });
  return {
    repository,
    service,
    advance: (ms: number) => {
      now += ms;
    },
  };
};

const expectValidation = async (promise: Promise<unknown>, code: string) => {
  await expect(promise).rejects.toBeInstanceOf(ValidationError);
  await expect(promise).rejects.toMatchObject({ code, statusCode: 400 });
};

describe('CompanyService.search — ranking and pagination', () => {
  it('returns ranked results with match explanations', async () => {
    const { service } = makeService();
    const result = await service.search({ q: 'Bluebird Snacks Private Limited', page: 1, limit: 10 });

    expect(result.data.map((item) => item.id)).toEqual([4, 3]);
    expect(result.data[0]).toMatchObject({
      companyNumber: 'U44444GJ2014PTC100004',
      name: 'Bluebird Snacks Private Limited',
      previousNames: [],
      match: { type: 'current_name_exact', label: 'Exact current name' },
    });
    expect(result.data[1]).toMatchObject({
      name: 'Meridian Foods Limited',
      previousNames: ['Bluebird Snacks Private Limited'],
      match: {
        type: 'previous_name_exact',
        field: 'previous_name',
        label: 'Previous name',
      },
    });
    expect(result.meta).toMatchObject({
      query: 'Bluebird Snacks Private Limited',
      normalizedQuery: 'bluebird snacks private limited',
      hint: null,
      filters: { state: null, status: null },
      pagination: { page: 1, limit: 10, total: 2, totalPages: 1, hasNextPage: false, hasPreviousPage: false },
    });
    expect(result.meta.tookMs).toBeGreaterThanOrEqual(0);
  });

  it('trims the query and applies state and status filters before ranking', async () => {
    const { service, repository } = makeService();
    const result = await service.search({
      q: '  Cedar Grove Foods  ',
      state: 'Karnataka',
      status: 'Active',
      page: 1,
      limit: 10,
    });

    expect(repository.candidateCalls).toEqual([{ state: 'Karnataka', status: 'Active' }]);
    expect(result.data.map((item) => item.id)).toEqual([5]);
    expect(result.meta.query).toBe('Cedar Grove Foods');
    expect(result.meta.filters).toEqual({ state: 'Karnataka', status: 'Active' });
    expect(result.data[0]!.match.type).toBe('current_name_partial');
  });

  it('ranks before paginating and reports page flags correctly', async () => {
    const { service } = makeService();
    const query = 'Cedar Grove Foods Private Limited';

    const page1 = await service.search({ q: query, page: 1, limit: 2 });
    expect(page1.data.map((item) => item.id)).toEqual([5, 6]);
    expect(page1.meta.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const page2 = await service.search({ q: query, page: 2, limit: 2 });
    expect(page2.data.map((item) => item.id)).toEqual([7]);
    expect(page2.meta.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    const beyond = await service.search({ q: query, page: 5, limit: 2 });
    expect(beyond.data).toEqual([]);
    expect(beyond.meta.pagination).toMatchObject({
      page: 5,
      total: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('returns a NO_MATCHES hint with zeroed pagination', async () => {
    const { service } = makeService();
    const result = await service.search({ q: 'Quantum Spaceship', page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(result.meta.hint).toBe('NO_MATCHES');
    expect(result.meta.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it('short-circuits queries made only of legal suffix words without touching the database', async () => {
    const { service, repository } = makeService();
    const result = await service.search({ q: 'Private Limited', page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(result.meta.hint).toBe('LEGAL_SUFFIX_ONLY');
    expect(repository.candidateCalls).toEqual([]);
  });

  it('works with an empty database and valid synthetic filters', async () => {
    const repository = new InMemoryCompanyRepository([]);
    const service = new CompanyService(repository);
    const result = await service.search({ q: 'anything', page: 1, limit: 10 });
    expect(result.data).toEqual([]);
    expect(result.meta.hint).toBe('NO_MATCHES');
  });
});

describe('CompanyService.search — validation and filters', () => {
  it('rejects an empty or punctuation-only query', async () => {
    const { service, repository } = makeService();
    await expectValidation(service.search({ q: '   ', page: 1, limit: 10 }), 'INVALID_QUERY');
    await expectValidation(service.search({ q: '---', page: 1, limit: 10 }), 'INVALID_QUERY');
    expect(repository.candidateCalls).toEqual([]);
  });

  it('rejects queries shorter than two normalised characters', async () => {
    const { service } = makeService();
    await expectValidation(service.search({ q: 'a', page: 1, limit: 10 }), 'QUERY_TOO_SHORT');
    await expectValidation(service.search({ q: ' a! ', page: 1, limit: 10 }), 'QUERY_TOO_SHORT');
  });

  it('rejects queries longer than the maximum length', async () => {
    const { service } = makeService();
    const tooLong = 'a'.repeat(MAX_QUERY_LENGTH + 1);
    await expectValidation(service.search({ q: tooLong, page: 1, limit: 10 }), 'QUERY_TOO_LONG');
  });

  it('accepts a query at exactly the maximum length', async () => {
    const { service } = makeService();
    const result = await service.search({
      q: 'a'.repeat(MAX_QUERY_LENGTH),
      page: 1,
      limit: 10,
    });
    expect(result.meta.pagination.total).toBe(0);
  });

  it('rejects control characters in the query', async () => {
    const { service } = makeService();
    await expectValidation(service.search({ q: 'aster\u0000tech', page: 1, limit: 10 }), 'INVALID_QUERY');
    await expectValidation(service.search({ q: 'aster\ntech', page: 1, limit: 10 }), 'INVALID_QUERY');
  });

  it('rejects unknown state and status filters with allowed values', async () => {
    const { service, repository } = makeService();
    await expect(service.search({ q: 'aster', state: 'Atlantis', page: 1, limit: 10 })).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_FILTER',
      details: { allowedStates: expect.arrayContaining(['Karnataka', 'Delhi']) },
    });
    await expect(service.search({ q: 'aster', status: 'Unknown', page: 1, limit: 10 })).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_FILTER',
      details: { allowedStatuses: expect.arrayContaining(['Active', 'Strike Off']) },
    });
    expect(repository.candidateCalls).toEqual([]);
  });

  it('caches allowed filter values for the configured TTL', async () => {
    const { service, repository, advance } = makeService();
    await service.search({ q: 'aster', state: 'Karnataka', page: 1, limit: 10 });
    await service.search({ q: 'aster', status: 'Active', page: 1, limit: 10 });
    expect(repository.filterCalls).toBe(1);

    advance(60_001);
    await service.search({ q: 'aster', state: 'Karnataka', page: 1, limit: 10 });
    expect(repository.filterCalls).toBe(2);
  });

  it('propagates database availability errors', async () => {
    const { service, repository } = makeService();
    repository.failCandidates = new DatabaseUnavailableError();
    await expect(service.search({ q: 'aster', page: 1, limit: 10 })).rejects.toMatchObject({
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
    });
  });
});

describe('CompanyService — filters, details and health', () => {
  it('returns filter options and counts unchanged', async () => {
    const { service } = makeService();
    await expect(service.getFilterOptions()).resolves.toEqual({ data: SYNTHETIC_FILTER_OPTIONS });
  });

  it('returns a company detail by id', async () => {
    const { service } = makeService();
    const result = await service.getById(3);
    expect(result.data).toMatchObject({
      id: 3,
      name: 'Meridian Foods Limited',
      companyNumber: 'U33333GJ2010PLC100003',
      aliases: [{ name: 'Bluebird Snacks Private Limited', type: 'previous_name' }],
    });
    expect(result.data.sourceRaw.old_name).toBe('Bluebird Snacks Private Limited');
  });

  it('throws NotFoundError for an unknown company id', async () => {
    const { service } = makeService();
    await expect(service.getById(9999)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('delegates health checks to the repository', async () => {
    const { service, repository } = makeService();
    await service.ping();
    expect(repository.pingCalls).toBe(1);
    repository.failPing = true;
    await expect(service.ping()).rejects.toThrow('database is down');
  });
});
