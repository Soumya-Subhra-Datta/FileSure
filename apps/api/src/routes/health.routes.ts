import { Router } from 'express';
import type { CompanyService } from '../modules/companies/companies.service.js';

/**
 * Liveness and readiness probes.
 *
 * `/api/live` only proves the Node process is accepting HTTP requests. Render
 * uses it as the deploy health check so a database outage or a bad
 * `DATABASE_URL` cannot trap the service in a failed deploy loop.
 *
 * `/api/health` checks database connectivity and returns 503 when the database
 * is unreachable.
 */
export function createHealthRouter(companyService: CompanyService): Router {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  router.get('/health', async (_req, res) => {
    try {
      await companyService.ping();
      res.json({ status: 'ok', database: 'up', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'down', timestamp: new Date().toISOString() });
    }
  });

  return router;
}
