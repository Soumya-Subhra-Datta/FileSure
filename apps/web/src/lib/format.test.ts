import { describe, expect, it } from 'vitest';
import {
  formatCount,
  formatIncorporatedDate,
  formatPaidUpCapital,
  formatResultRange,
} from './format';

describe('formatPaidUpCapital', () => {
  it('formats whole rupee amounts with Indian digit grouping and no decimals', () => {
    expect(formatPaidUpCapital(1_500_000)).toBe('₹15,00,000');
    expect(formatPaidUpCapital(25_000_000)).toBe('₹2,50,00,000');
    expect(formatPaidUpCapital(0)).toBe('₹0');
  });
});

describe('formatIncorporatedDate', () => {
  it('formats ISO calendar dates as a readable day, month and year', () => {
    expect(formatIncorporatedDate('2001-04-12')).toBe('12 Apr 2001');
    expect(formatIncorporatedDate('2019-11-05')).toBe('5 Nov 2019');
  });

  it('returns unrecognised or impossible dates unchanged', () => {
    expect(formatIncorporatedDate('not-a-date')).toBe('not-a-date');
    expect(formatIncorporatedDate('2001-02-30')).toBe('2001-02-30');
    expect(formatIncorporatedDate('2001-13-01')).toBe('2001-13-01');
  });
});

describe('formatCount', () => {
  it('groups thousands for readability', () => {
    expect(formatCount(600)).toBe('600');
    expect(formatCount(1_500)).toBe('1,500');
    expect(formatCount(100_000)).toBe('1,00,000');
  });
});

describe('formatResultRange', () => {
  it('describes a single page range with the right plural', () => {
    expect(formatResultRange(1, 10, 25)).toBe('Showing 1–10 of 25 companies');
    expect(formatResultRange(11, 20, 25)).toBe('Showing 11–20 of 25 companies');
    expect(formatResultRange(1, 1, 1)).toBe('Showing 1–1 of 1 company');
  });

  it('handles an empty result set', () => {
    expect(formatResultRange(0, 0, 0)).toBe('0 companies');
  });
});
