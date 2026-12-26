import { describe, expect, it } from 'vitest';
import {
  canAssistQuery,
  hasControlCharacters,
  normalizeForValidation,
  validateSearchQuery,
} from './search-query';

describe('normalizeForValidation', () => {
  it('mirrors the server normalisation for client-side checks', () => {
    expect(normalizeForValidation('  Aster & Birch  ')).toBe('aster and birch');
    expect(normalizeForValidation('Café O’Neil’s')).toBe('cafe oneils');
    expect(normalizeForValidation('A-B/C')).toBe('a b c');
    expect(normalizeForValidation('   ')).toBe('');
  });
});

describe('hasControlCharacters', () => {
  it('detects C0 control characters and DEL', () => {
    expect(hasControlCharacters('abc\u0000def')).toBe(true);
    expect(hasControlCharacters('abc\tdef')).toBe(true);
    expect(hasControlCharacters('abc\ndef')).toBe(true);
    expect(hasControlCharacters('abc\u007fdef')).toBe(true);
  });

  it('allows ordinary text, accents and punctuation', () => {
    expect(hasControlCharacters('Aster & Birch (India) Pvt. Ltd.')).toBe(false);
    expect(hasControlCharacters('Café ₹')).toBe(false);
  });
});

describe('validateSearchQuery', () => {
  it('treats blank input as empty so the idle screen stays visible', () => {
    expect(validateSearchQuery('')).toEqual({ status: 'empty' });
    expect(validateSearchQuery('   \t  ')).toEqual({ status: 'empty' });
  });

  it('accepts a trimmed query and preserves its original casing and punctuation', () => {
    expect(validateSearchQuery('  Aster & Birch  ')).toEqual({
      status: 'valid',
      query: 'Aster & Birch',
    });
    expect(validateSearchQuery('U00000DL2001PTC000001')).toEqual({
      status: 'valid',
      query: 'U00000DL2001PTC000001',
    });
  });

  it('accepts a query that is exactly 200 characters', () => {
    const query = 'a'.repeat(200);
    expect(validateSearchQuery(query)).toEqual({ status: 'valid', query });
  });

  it('rejects queries longer than 200 characters with a specific code', () => {
    const result = validateSearchQuery(`  ${'a'.repeat(201)}  `);
    expect(result.status).toBe('invalid');
    if (result.status === 'invalid') {
      expect(result.code).toBe('QUERY_TOO_LONG');
      expect(result.title).toBe('That search is a little too long');
      expect(result.message).toContain('200 characters');
    }
  });

  it('rejects queries with fewer than two letters or digits', () => {
    for (const query of ['a', '7', 'a!', '  x  ', '!!!a']) {
      const result = validateSearchQuery(query);
      expect(result.status).toBe('invalid');
      if (result.status === 'invalid') {
        expect(result.code).toBe('QUERY_TOO_SHORT');
        expect(result.title).toBe('Keep typing to search');
      }
    }
  });

  it('rejects queries with no letters or digits after normalisation', () => {
    for (const query of ['!!!', '---', '()']) {
      const result = validateSearchQuery(query);
      expect(result.status).toBe('invalid');
      if (result.status === 'invalid') {
        expect(result.code).toBe('INVALID_QUERY');
        expect(result.title).toBe('Add a company name or number');
      }
    }
  });

  it('rejects control characters even when the rest of the query looks valid', () => {
    const result = validateSearchQuery('Aster\u0000Birch');
    expect(result.status).toBe('invalid');
    if (result.status === 'invalid') {
      expect(result.code).toBe('INVALID_QUERY');
      expect(result.title).toBe('That search contains unsupported characters');
    }
  });
});

describe('canAssistQuery', () => {
  it('requires two letters or digits and no control characters', () => {
    expect(canAssistQuery('')).toBe(false);
    expect(canAssistQuery('a')).toBe(false);
    expect(canAssistQuery('a!')).toBe(false);
    expect(canAssistQuery('!!!')).toBe(false);
    expect(canAssistQuery('ab')).toBe(true);
    expect(canAssistQuery('  Aster & Birch  ')).toBe(true);
    expect(canAssistQuery('Aster\u0000Birch')).toBe(false);
  });

  it('rejects queries over the 200 character limit', () => {
    expect(canAssistQuery('a'.repeat(200))).toBe(true);
    expect(canAssistQuery('a'.repeat(201))).toBe(false);
  });
});
