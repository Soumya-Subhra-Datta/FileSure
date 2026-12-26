import { describe, expect, it } from 'vitest';
import type { MatchType } from '../types/api';
import {
  getMatchKind,
  getStatusTone,
  matchedThroughPreviousName,
  pluralize,
} from './match';

describe('getMatchKind', () => {
  it.each<[MatchType, ReturnType<typeof getMatchKind>]>([
    ['company_number_exact', 'company_number'],
    ['company_number_partial', 'company_number'],
    ['current_name_exact', 'current_name'],
    ['current_name_normalized', 'current_name'],
    ['current_name_partial', 'current_name'],
    ['current_name_fuzzy', 'fuzzy'],
    ['previous_name_exact', 'previous_name'],
    ['previous_name_normalized', 'previous_name'],
    ['previous_name_partial', 'previous_name'],
    ['previous_name_fuzzy', 'fuzzy'],
  ])('maps %s to %s', (type, expected) => {
    expect(getMatchKind(type)).toBe(expected);
  });
});

describe('matchedThroughPreviousName', () => {
  it('is true only for genuine previous-name match types', () => {
    expect(
      matchedThroughPreviousName({
        type: 'previous_name_exact',
        label: 'Previous name',
        field: 'previous_name',
        score: 80,
        matchedValue: 'Old Name Pvt Ltd',
      }),
    ).toBe(true);
    expect(
      matchedThroughPreviousName({
        type: 'previous_name_fuzzy',
        label: 'Close spelling match (previous name)',
        field: 'previous_name',
        score: 50,
        matchedValue: 'Old Name Pvt Ltd',
      }),
    ).toBe(false);
    expect(
      matchedThroughPreviousName({
        type: 'current_name_exact',
        label: 'Exact current name',
        field: 'name',
        score: 100,
        matchedValue: 'Current Name Limited',
      }),
    ).toBe(false);
  });
});

describe('getStatusTone', () => {
  it('maps the four dataset statuses to distinct tones', () => {
    expect(getStatusTone('Active')).toBe('active');
    expect(getStatusTone('Amalgamated')).toBe('amalgamated');
    expect(getStatusTone('Strike Off')).toBe('strike');
    expect(getStatusTone('Under Liquidation')).toBe('liquidation');
  });

  it('is case-insensitive and tolerates surrounding whitespace', () => {
    expect(getStatusTone('  active ')).toBe('active');
    expect(getStatusTone('STRIKE OFF')).toBe('strike');
  });

  it('falls back to a neutral tone for unknown statuses', () => {
    expect(getStatusTone('Dormant')).toBe('neutral');
    expect(getStatusTone('')).toBe('neutral');
  });
});

describe('pluralize', () => {
  it('uses singular for one and plural otherwise', () => {
    expect(pluralize(1, 'name')).toBe('name');
    expect(pluralize(0, 'name')).toBe('names');
    expect(pluralize(2, 'name')).toBe('names');
    expect(pluralize(2, 'company', 'companies')).toBe('companies');
  });
});
