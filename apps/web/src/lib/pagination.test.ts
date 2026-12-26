import { describe, expect, it } from 'vitest';
import { getPageItems } from './pagination';

describe('getPageItems', () => {
  it('returns no items when there are no pages', () => {
    expect(getPageItems(1, 0)).toEqual([]);
  });

  it('lists every page when there are seven or fewer', () => {
    expect(getPageItems(1, 1)).toEqual([1]);
    expect(getPageItems(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('shows the first pages at the start of a long result set', () => {
    expect(getPageItems(1, 10)).toEqual([1, 2, 3, 4, 'end-ellipsis', 10]);
    expect(getPageItems(2, 10)).toEqual([1, 2, 3, 4, 'end-ellipsis', 10]);
    expect(getPageItems(3, 10)).toEqual([1, 2, 3, 4, 'end-ellipsis', 10]);
  });

  it('keeps the current page and neighbours in the middle', () => {
    expect(getPageItems(5, 10)).toEqual([1, 'start-ellipsis', 4, 5, 6, 'end-ellipsis', 10]);
    expect(getPageItems(4, 10)).toEqual([1, 'start-ellipsis', 3, 4, 5, 'end-ellipsis', 10]);
  });

  it('shows the last pages at the end of a long result set', () => {
    expect(getPageItems(8, 10)).toEqual([1, 'start-ellipsis', 7, 8, 9, 10]);
    expect(getPageItems(9, 10)).toEqual([1, 'start-ellipsis', 7, 8, 9, 10]);
    expect(getPageItems(10, 10)).toEqual([1, 'start-ellipsis', 7, 8, 9, 10]);
  });

  it('handles eight pages without duplicate entries', () => {
    expect(getPageItems(4, 8)).toEqual([1, 'start-ellipsis', 3, 4, 5, 'end-ellipsis', 8]);
    expect(getPageItems(1, 8)).toEqual([1, 2, 3, 4, 'end-ellipsis', 8]);
  });
});
