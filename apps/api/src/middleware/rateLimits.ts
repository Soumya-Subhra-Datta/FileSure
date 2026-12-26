import { rateLimit } from 'express-rate-limit';
import type { RequestHandler } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  limit: number;
}

export const DEFAULT_API_RATE_LIMIT: RateLimitOptions = { windowMs: 15 * 60_000, limit: 600 };

export function createApiRateLimiter(
  options: RateLimitOptions = DEFAULT_API_RATE_LIMIT,
): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please slow down and try again shortly.',
        },
      });
    },
  });
}
