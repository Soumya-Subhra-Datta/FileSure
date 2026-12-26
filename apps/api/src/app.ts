import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import { AppError } from './errors.js';
import { createErrorHandler, notFoundHandler, type Logger } from './middleware/errorHandler.js';
import {
  createAiRateLimiter,
  createApiRateLimiter,
  type RateLimitOptions,
} from './middleware/rateLimits.js';
import type { CompanyService } from './modules/companies/companies.service.js';
import { createAiRouter } from './routes/ai.routes.js';
import { createCompaniesRouter } from './routes/companies.routes.js';
import type { SearchAssistant } from './services/cerebras.service.js';

export interface RateLimitSettings {
  enabled?: boolean;
  ai?: RateLimitOptions;
  api?: RateLimitOptions;
}

export interface CreateAppOptions {
  config: AppConfig;
  companyService: CompanyService;
  assistant: SearchAssistant;
  rateLimits?: RateLimitSettings;
  logger?: Logger;
}

export function createCorsOriginChecker(allowedOrigins: string[]) {
  const allowAll = allowedOrigins.includes('*');
  const allowed = new Set(allowedOrigins);
  return (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void): void => {
    if (!origin) {
      // Same-origin, server-to-server, curl and health checks do not send Origin.
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/$/, '');
    if (allowAll || allowed.has(normalized)) {
      callback(null, true);
      return;
    }
    callback(new AppError(403, 'CORS_ORIGIN_DENIED', 'This origin is not allowed to access the API.'));
  };
}

export function createApp(options: CreateAppOptions): Express {
  const { config, companyService, assistant } = options;
  const logger = options.logger ?? console;
  const rateLimitsEnabled = options.rateLimits?.enabled ?? true;
  const app = express();

  app.disable('x-powered-by');
  if (config.trustProxyHops > 0) {
    app.set('trust proxy', config.trustProxyHops);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: createCorsOriginChecker(config.frontendOrigins),
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Accept'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '8kb', strict: true }));

  app.get('/api/health', async (_req, res) => {
    try {
      await companyService.ping();
      res.json({ status: 'ok', database: 'up', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down', timestamp: new Date().toISOString() });
    }
  });

  if (rateLimitsEnabled) {
    app.use('/api/ai/search-assist', createAiRateLimiter(options.rateLimits?.ai));
    app.use('/api/companies', createApiRateLimiter(options.rateLimits?.api));
  }

  app.use('/api/ai', createAiRouter(assistant));
  app.use('/api/companies', createCompaniesRouter(companyService));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
