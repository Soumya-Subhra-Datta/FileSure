import { describe, expect, it } from 'vitest';
import {
  canonicalizeName,
  compactCompanyNumber,
  damerauLevenshtein,
  getNameCore,
  getQueryCoreTokens,
  isCompanyNumberFormat,
  isDistinctiveClose,
  looksLikeCompanyNumber,
  normalizeText,
  tokenSimilarity,
} from '../src/modules/companies/normalize.js';

describe('normalizeText', () => {
  it('lowercases, strips accents and normalises punctuation and whitespace', () => {
    expect(normalizeText('  Élan & Co. (India)  ')).toBe('elan and co india');
    expect(normalizeText('O’Brien’s  Trading\tCompany')).toBe('obriens trading company');
    expect(normalizeText('ACME---Solutions')).toBe('acme solutions');
  });

  it('returns an empty string for punctuation-only input', () => {
    expect(normalizeText('   --- / ()  ')).toBe('');
  });
});

describe('canonicalizeName', () => {
  it.each([
    ['Aster Technologies Pvt Ltd', 'aster technologies private limited'],
    ['Aster Technologies Pvt. Ltd.', 'aster technologies private limited'],
    ['Aster Technologies Pvt Limited', 'aster technologies private limited'],
    ['Aster Technologies Private Ltd', 'aster technologies private limited'],
    ['Aster Technologies Private Limited', 'aster technologies private limited'],
    ['Aster Technologies Ltd', 'aster technologies limited'],
    ['Aster Technologies Limited', 'aster technologies limited'],
  ])('canonicalises %s', (input, expected) => {
    expect(canonicalizeName(input)).toBe(expected);
  });

  it('only changes trailing legal suffixes', () => {
    expect(canonicalizeName('Pvt Labs Analytics Private Limited')).toBe(
      'pvt labs analytics private limited',
    );
    expect(canonicalizeName('Aster Technologies')).toBe('aster technologies');
    expect(canonicalizeName('')).toBe('');
  });
});

describe('getNameCore', () => {
  it.each([
    ['aster technologies private limited', 'aster technologies'],
    ['aster technologies limited', 'aster technologies'],
    ['aster technologies llp', 'aster technologies'],
    ['aster technologies limited liability partnership', 'aster technologies'],
  ])('removes the legal suffix from %s', (input, expected) => {
    expect(getNameCore(input)).toBe(expected);
  });
});

describe('getQueryCoreTokens', () => {
  it('strips standard legal suffixes', () => {
    expect(getQueryCoreTokens('aster technologies private limited')).toEqual([
      'aster',
      'technologies',
    ]);
    expect(getQueryCoreTokens('aster technologies pvt ltd')).toEqual(['aster', 'technologies']);
    expect(getQueryCoreTokens('aster technologies limited')).toEqual(['aster', 'technologies']);
  });

  it('strips common misspellings of legal suffixes', () => {
    expect(getQueryCoreTokens('astr technolgies pvt lmt')).toEqual(['astr', 'technolgies']);
    expect(getQueryCoreTokens('aster technologies privat limited')).toEqual([
      'aster',
      'technologies',
    ]);
    expect(getQueryCoreTokens('aster technologies pvt')).toEqual(['aster', 'technologies']);
  });

  it('recognises queries made only of legal suffix words', () => {
    expect(getQueryCoreTokens('private limited')).toEqual([]);
    expect(getQueryCoreTokens('limited')).toEqual([]);
    expect(getQueryCoreTokens('pvt ltd')).toEqual([]);
    expect(getQueryCoreTokens('private')).toEqual([]);
  });

  it('keeps meaningful short queries intact', () => {
    expect(getQueryCoreTokens('as')).toEqual(['as']);
    expect(getQueryCoreTokens('ced')).toEqual(['ced']);
    expect(getQueryCoreTokens('pet')).toEqual(['pet']);
    expect(getQueryCoreTokens('pvt labs')).toEqual(['pvt', 'labs']);
  });
});

describe('string distance helpers', () => {
  it('calculates Damerau-Levenshtein distance including transpositions', () => {
    expect(damerauLevenshtein('aster', 'aster')).toBe(0);
    expect(damerauLevenshtein('astr', 'aster')).toBe(1);
    expect(damerauLevenshtein('technolgies', 'technologies')).toBe(1);
    expect(damerauLevenshtein('ab', 'ba')).toBe(1);
    expect(damerauLevenshtein('', 'abc')).toBe(3);
  });

  it('returns bounded token similarity', () => {
    expect(tokenSimilarity('aster', 'aster')).toBe(1);
    expect(tokenSimilarity('aster', 'astr')).toBeCloseTo(0.8);
    expect(tokenSimilarity('', '')).toBe(1);
  });

  it('guards fuzzy token comparisons', () => {
    expect(isDistinctiveClose('astr', 'aster')).toBe(true);
    expect(isDistinctiveClose('tech', 'technologies')).toBe(true);
    expect(isDistinctiveClose('technologies', 'tech')).toBe(true);
    expect(isDistinctiveClose('aster', 'zenith')).toBe(false);
    expect(isDistinctiveClose('ab', 'cd')).toBe(false);
  });
});

describe('company number helpers', () => {
  it('compacts separators and lower case', () => {
    expect(compactCompanyNumber(' u11111-ka-2015-ptc-100001 ')).toBe('U11111KA2015PTC100001');
  });

  it('detects company-number style queries', () => {
    expect(looksLikeCompanyNumber('U11111KA2015PTC100001')).toBe(true);
    expect(looksLikeCompanyNumber('100001')).toBe(true);
    expect(looksLikeCompanyNumber('PTC100001')).toBe(true);
    expect(looksLikeCompanyNumber('U12')).toBe(true);
    expect(looksLikeCompanyNumber('3M India')).toBe(false);
    expect(looksLikeCompanyNumber('Aster Technologies')).toBe(false);
  });

  it('validates the complete company number format', () => {
    expect(isCompanyNumberFormat('U11111KA2015PTC100001')).toBe(true);
    expect(isCompanyNumberFormat('U11111KA2015PLC100001')).toBe(true);
    expect(isCompanyNumberFormat('U11111KA2015XYZ100001')).toBe(false);
    expect(isCompanyNumberFormat('u11111ka2015ptc100001')).toBe(false);
  });
});
