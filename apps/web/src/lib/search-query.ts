import { MAX_QUERY_LENGTH } from './config';

const APOSTROPHES = /[\u2018\u2019\u02BC'`]/g;
const COMBINING_MARKS = /[\u0300-\u036f]/g;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;

/** Mirrors the server's text normalisation for client-side query checks. */
export function normalizeForValidation(input: string): string {
  return input
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/&/g, ' and ')
    .replace(NON_ALPHANUMERIC, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hasControlCharacters(input: string): boolean {
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export type QueryValidation =
  | { status: 'empty' }
  | {
      status: 'invalid';
      code: 'INVALID_QUERY' | 'QUERY_TOO_SHORT' | 'QUERY_TOO_LONG';
      title: string;
      message: string;
    }
  | { status: 'valid'; query: string };

/**
 * Client-side mirror of the search API's query rules. Valid queries are then
 * always submitted to the search API; results never come from this function.
 */
export function validateSearchQuery(rawQuery: string): QueryValidation {
  const trimmed = rawQuery.trim();
  if (trimmed === '') return { status: 'empty' };

  if (trimmed.length > MAX_QUERY_LENGTH) {
    return {
      status: 'invalid',
      code: 'QUERY_TOO_LONG',
      title: 'That search is a little too long',
      message: `Search queries can be up to ${MAX_QUERY_LENGTH} characters. Try a shorter company name or just the distinctive part of it.`,
    };
  }

  if (hasControlCharacters(trimmed)) {
    return {
      status: 'invalid',
      code: 'INVALID_QUERY',
      title: 'That search contains unsupported characters',
      message: 'Enter a company name, previous name or company number using ordinary text.',
    };
  }

  const normalized = normalizeForValidation(trimmed);
  if (normalized === '') {
    return {
      status: 'invalid',
      code: 'INVALID_QUERY',
      title: 'Add a company name or number',
      message: 'Enter a company name, previous name or company number to search.',
    };
  }

  if (normalized.length < 2) {
    return {
      status: 'invalid',
      code: 'QUERY_TOO_SHORT',
      title: 'Keep typing to search',
      message: 'Enter at least 2 letters or digits — for example, part of a company name or a company number.',
    };
  }

  return { status: 'valid', query: trimmed };
}

/** Whether the query meets the AI assistant's input rules (2+ letters/digits, max 200 chars). */
export function canAssistQuery(rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (trimmed === '' || trimmed.length > MAX_QUERY_LENGTH) return false;
  if (hasControlCharacters(trimmed)) return false;
  return trimmed.replace(/[^\p{L}\p{N}]/gu, '').length >= 2;
}
