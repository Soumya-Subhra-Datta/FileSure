import { describe, expect, it } from 'vitest';
import { describeDatabaseError } from '../src/db/diagnostics.js';
import { DatabaseUnavailableError } from '../src/errors.js';

describe('describeDatabaseError', () => {
  it('returns the driver error code', () => {
    expect(describeDatabaseError(Object.assign(new Error('denied'), { code: 'ER_ACCESS_DENIED_ERROR' }))).toBe(
      'ER_ACCESS_DENIED_ERROR',
    );
  });

  it('walks nested causes to find a safe code', () => {
    const driverError = Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' });
    const wrapped = new DatabaseUnavailableError(undefined, { cause: driverError });
    expect(describeDatabaseError(wrapped)).toBe('ETIMEDOUT');
  });

  it('rejects codes that look like messages or connection strings', () => {
    const unsafe = Object.assign(new Error('x'), {
      code: 'mysql://user:secret@host/db',
    });
    expect(describeDatabaseError(unsafe)).toBe('UNKNOWN_ERROR');
  });

  it('handles missing, primitive and cyclic errors', () => {
    expect(describeDatabaseError(undefined)).toBe('UNKNOWN_ERROR');
    expect(describeDatabaseError('boom')).toBe('UNKNOWN_ERROR');
    const cyclic: { cause?: unknown } = {};
    cyclic.cause = cyclic;
    expect(describeDatabaseError(cyclic)).toBe('UNKNOWN_ERROR');
  });
});
