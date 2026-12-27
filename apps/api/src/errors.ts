export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown, code = 'VALIDATION_ERROR') {
    super(400, code, message, details);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Company not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class DatabaseUnavailableError extends AppError {
  constructor(
    message = 'The company database is temporarily unavailable.',
    options: { cause?: unknown } = {},
  ) {
    super(503, 'DATABASE_UNAVAILABLE', message);
    if (options.cause !== undefined) {
      this.cause = options.cause;
    }
  }
}

export class AiError extends AppError {
  constructor(
    statusCode: number,
    code: 'AI_DISABLED' | 'AI_UNAVAILABLE' | 'AI_TIMEOUT' | 'AI_RATE_LIMITED' | 'AI_INVALID_RESPONSE',
    message: string,
  ) {
    super(statusCode, code, message);
  }
}
