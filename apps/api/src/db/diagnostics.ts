const SAFE_CODE = /^[A-Za-z0-9_.-]{1,48}$/;

/**
 * Extracts a short, non-sensitive error code from a database error chain for
 * server logs (for example `ER_ACCESS_DENIED_ERROR` or `ETIMEDOUT`).
 * Raw messages, credentials, hostnames and connection strings are never
 * included.
 */
export function describeDatabaseError(error: unknown): string {
  const seen = new Set<unknown>();
  let current: unknown = error;
  let code: string | undefined;

  for (let depth = 0; depth < 5 && current && typeof current === 'object' && !seen.has(current); depth += 1) {
    seen.add(current);
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string' && SAFE_CODE.test(candidate.code)) {
      // Keep walking: wrapper errors (for example `DATABASE_UNAVAILABLE`) carry
      // their own safe code, but the deepest cause is the driver error we want.
      code = candidate.code;
    }
    current = candidate.cause;
  }

  return code ?? 'UNKNOWN_ERROR';
}
