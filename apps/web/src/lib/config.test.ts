import { describe, expect, it } from 'vitest';
import { AI_SUGGESTION_NOTICE, MAX_QUERY_LENGTH, PAGE_SIZE, readWebConfig } from './config';

describe('readWebConfig', () => {
  it('uses sensible defaults when environment values are absent', () => {
    expect(readWebConfig({})).toEqual({
      apiBaseUrl: '',
      debounceMs: 300,
      searchTimeoutMs: 12_000,
      aiTimeoutMs: 15_000,
    });
  });

  it('trims and normalises configured values', () => {
    expect(
      readWebConfig({
        VITE_API_BASE_URL: ' https://api.example.test/// ',
        VITE_SEARCH_DEBOUNCE_MS: '450',
        VITE_SEARCH_TIMEOUT_MS: '9000',
        VITE_AI_TIMEOUT_MS: '20000',
      }),
    ).toEqual({
      apiBaseUrl: 'https://api.example.test',
      debounceMs: 450,
      searchTimeoutMs: 9000,
      aiTimeoutMs: 20_000,
    });
  });

  it('ignores out-of-range and non-integer numeric settings', () => {
    expect(
      readWebConfig({
        VITE_SEARCH_DEBOUNCE_MS: '99999',
        VITE_SEARCH_TIMEOUT_MS: '250',
        VITE_AI_TIMEOUT_MS: 'abc',
      }),
    ).toEqual({
      apiBaseUrl: '',
      debounceMs: 300,
      searchTimeoutMs: 12_000,
      aiTimeoutMs: 15_000,
    });
  });
});

describe('web constants', () => {
  it('keeps the exact AI notice required by the product brief', () => {
    expect(AI_SUGGESTION_NOTICE).toBe(
      'AI suggestions help refine your search. Company information is retrieved from our company database.',
    );
  });

  it('uses a 10-result page and a 200 character query limit', () => {
    expect(PAGE_SIZE).toBe(10);
    expect(MAX_QUERY_LENGTH).toBe(200);
  });
});
