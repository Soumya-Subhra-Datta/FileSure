import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../errors.js';

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string, ...meta: unknown[]): void;
}

interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

function getStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const candidate = error as { status?: unknown; statusCode?: unknown };
  const value = candidate.status ?? candidate.statusCode;
  return typeof value === 'number' ? value : undefined;
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: `Route not found: ${req.method} ${req.path}`,
    },
  });
};

export function createErrorHandler(logger: Logger = console): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error instanceof AppError) {
      const body: {
        success: false;
        error: { code: string; message: string; details?: unknown };
      } = {
        success: false,
        error: { code: error.code, message: error.message },
      };
      if (error.details !== undefined) body.error.details = error.details;
      res.status(error.statusCode).json(body);
      return;
    }

    const parserError = error as BodyParserError;
    if (parserError?.type === 'entity.too.large' || getStatus(error) === 413) {
      res.status(413).json({
        success: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Request body is too large. The maximum size is 8 KB.',
        },
      });
      return;
    }

    if (
      parserError?.type === 'entity.parse.failed' ||
      (error instanceof SyntaxError && getStatus(error) === 400)
    ) {
      res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      });
      return;
    }

    logger.error('Unhandled request error', {
      method: req.method,
      path: req.path,
      message: error instanceof Error ? error.message : String(error),
    });
    res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Something went wrong on our side. Please try again.',
      },
    });
  };
}
