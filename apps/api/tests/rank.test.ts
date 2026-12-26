import { describe, expect, it } from 'vitest';
import { rankCandidates } from '../src/modules/companies/rank.js';
import { makeCandidate } from './helpers/fixtures.js';
import { SYNTHETIC_CANDIDATES } from './helpers/fixtures.js';

const candidates = SYNTHETIC_CANDIDATES.map(makeCandidate);
const ids = (query: string) => rankCandidates(query, candidates).map((r) => r.company.id);

describe('rankCandidates — company numbers', () => {
  it('ranks an exact company number first, after compacting separators and case', () => {
    const ranked = rankCandidates(' u11111-ka-2015-ptc-100001 ', candidates);
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.company.id).toBe(1);
    expect(ranked[0]!.match).toMatchObject({
      type: 'company_number_exact',
      field: 'company_number',
      label: 'Exact company number',
      score: 1000,
    });
  });

  it('returns every exact match for a company number (current names are not assumed unique)', () => {
    const duplicated = [
      makeCandidate({ id: 101, companyNumber: 'U12345DL2020PTC999999', name: 'One Private Limited', state: 'Delhi' }),
      makeCandidate({ id: 102, companyNumber: 'U12345DL2020PTC999999', name: 'Two Private Limited', state: 'Delhi' }),
    ];
    const ranked = rankCandidates('U12345DL2020PTC999999', duplicated);
    expect(ranked.map((r) => r.company.id)).toEqual([101, 102]);
  });

  it('supports partial company-number fragments', () => {
    const ranked = rankCandidates('PLC100003', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([3]);
    expect(ranked[0]!.match.type).toBe('company_number_partial');

    const prefix = rankCandidates('U6000', candidates);
    expect(prefix.map((r) => r.company.id)).toEqual([5, 6, 7]);
    expect(prefix.every((r) => r.match.type === 'company_number_partial')).toBe(true);
  });

  it('returns nothing for very short partial company-number fragments that do not match exactly', () => {
    expect(rankCandidates('U1', candidates)).toEqual([]);
  });
});

describe('rankCandidates — exact and normalised names', () => {
  it('ranks exact current-name matches above exact previous-name matches', () => {
    const ranked = rankCandidates('Bluebird Snacks Private Limited', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([4, 3]);

    expect(ranked[0]!.match).toMatchObject({
      type: 'current_name_exact',
      field: 'name',
      score: 900,
    });
    expect(ranked[1]!.match).toMatchObject({
      type: 'previous_name_exact',
      field: 'previous_name',
      score: 800,
      matchedValue: 'Bluebird Snacks Private Limited',
    });
    expect(ranked[1]!.previousNames).toEqual(['Bluebird Snacks Private Limited']);
  });

  it('finds a company by its previous name when no current name matches', () => {
    const ranked = rankCandidates('Nimbus Labs Private Limited', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([10, 1]);
    expect(ranked[0]!.match.type).toBe('current_name_exact');
    expect(ranked[1]!.match.type).toBe('previous_name_exact');
  });

  it.each([
    ['aster technologies pvt ltd', 'current_name_normalized', 1],
    ['Aster Technologies Pvt. Ltd.', 'current_name_normalized', 1],
    ['Aster Technologies Private Ltd', 'current_name_normalized', 1],
    ['aster technologies ltd', 'current_name_normalized', 2],
  ])('matches the canonical legal suffix for %s', (query, matchType, firstId) => {
    const ranked = rankCandidates(query, candidates);
    expect(ranked[0]!.company.id).toBe(firstId);
    expect(ranked[0]!.match.type).toBe(matchType);
  });

  it('separates Private Limited and Limited entities while still returning the related core name', () => {
    const ranked = rankCandidates('Aster Technologies Pvt Ltd', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([1, 2]);
    expect(ranked[0]!.match.type).toBe('current_name_normalized');
    expect(ranked[1]!.match.type).toBe('current_name_partial');

    const limited = rankCandidates('Aster Technologies Ltd', candidates);
    expect(limited.map((r) => r.company.id)).toEqual([2, 1]);
    expect(limited[0]!.match.type).toBe('current_name_normalized');
  });

  it('matches a previous name using a different legal suffix', () => {
    const ranked = rankCandidates('Verdant Insights Private Limited', candidates);
    expect(ranked[0]!.company.id).toBe(8);
    expect(ranked[0]!.match).toMatchObject({
      type: 'previous_name_normalized',
      matchedValue: 'Verdant Insights Pvt Ltd',
    });
  });

  it('finds all companies sharing a duplicate current name', () => {
    const ranked = rankCandidates('Cedar Grove Foods Private Limited', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([5, 6, 7]);
    expect(ranked.every((r) => r.match.type === 'current_name_exact')).toBe(true);
  });

  it('matches core names when the legal suffix is omitted', () => {
    expect(ids('cedar grove foods')).toEqual([5, 6, 7]);
    const aster = rankCandidates('Aster Technologies', candidates);
    expect(aster.map((r) => r.company.id).sort()).toEqual([1, 2]);
    expect(aster.every((r) => r.match.type === 'current_name_partial')).toBe(true);
  });

  it('matches by previous-name core when the suffix is omitted', () => {
    const ranked = rankCandidates('Verdant Insights', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([8]);
    expect(ranked[0]!.match).toMatchObject({
      type: 'previous_name_partial',
      field: 'previous_name',
    });
  });

  it('ignores case, accents, ampersands and punctuation', () => {
    const accented = [
      makeCandidate({
        id: 201,
        companyNumber: 'U12346DL2020PTC999998',
        name: 'Élan & Co. Private Limited',
        state: 'Delhi',
      }),
    ];
    const ranked = rankCandidates('ELAN AND CO PRIVATE LIMITED', accented);
    expect(ranked.map((r) => r.company.id)).toEqual([201]);
    expect(ranked[0]!.match.type).toBe('current_name_exact');
  });
});

describe('rankCandidates — partial and typo-tolerant matching', () => {
  it('matches token prefixes', () => {
    expect(ids('ced')).toEqual([5, 6, 7]);
    expect(ids('ast tech')).toEqual(expect.arrayContaining([1, 2]));
    expect(ids('as')).toEqual(expect.arrayContaining([1, 2]));
    expect(ids('ze st')).toEqual([9]);
  });

  it('finds a company despite typos in its current name, including misspelt legal suffixes', () => {
    const ranked = rankCandidates('kestrel renewble enrgy pvt lmt', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([11]);
    expect(ranked[0]!.match.type).toBe('current_name_fuzzy');
    expect(ranked[0]!.match.label).toBe('Close spelling match');
  });

  it('finds a company despite a typo in its previous name', () => {
    const ranked = rankCandidates('verdnt insightz pvt ltd', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([8]);
    expect(ranked[0]!.match).toMatchObject({
      type: 'previous_name_fuzzy',
      field: 'previous_name',
      matchedValue: 'Verdant Insights Pvt Ltd',
    });
  });

  it('tolerates transposed letters', () => {
    expect(ids('kestrel reneweble energy')).toEqual([11]);
  });

  it('does not return unrelated companies for a typo-laden or unrelated query', () => {
    expect(ids('quantum spaceship')).toEqual([]);
    expect(ids('zzzz qqqq xxxx')).toEqual([]);
    expect(ids('meridian typography')).toEqual([]);
  });

  it('returns nothing for a query containing only legal suffix words', () => {
    expect(ids('Private Limited')).toEqual([]);
    expect(ids('pvt ltd')).toEqual([]);
    expect(ids('')).toEqual([]);
  });

  it('deduplicates each company into a single result even when both names match', () => {
    const ranked = rankCandidates('verdant', candidates);
    expect(ranked.map((r) => r.company.id)).toEqual([8]);
    expect(new Set(ranked.map((r) => r.company.id)).size).toBe(ranked.length);
  });

  it('keeps match scores within their ranking tiers', () => {
    const ranked = rankCandidates('kestrel renewble enrgy', candidates);
    expect(ranked[0]!.match.score).toBeGreaterThanOrEqual(520);
    expect(ranked[0]!.match.score).toBeLessThanOrEqual(589);
  });
});
