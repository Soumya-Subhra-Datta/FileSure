import { Router } from 'express';
import { z } from 'zod';
import { ValidationError } from '../errors.js';
import type { CompanyService } from '../modules/companies/companies.service.js';

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const searchQuerySchema = z.object({
  q: z.string({ required_error: 'q is required' }).describe('Search query'),
  state: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  status: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  page: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(100_000).default(1)),
  limit: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(50).default(10)),
});

function zodDetails(error: z.ZodError): Array<{ path: string; message: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || '(root)',
    message: issue.message,
  }));
}

export function createCompaniesRouter(service: CompanyService): Router {
  const router = Router();

  router.get('/search', async (req, res) => {
    const parsed = searchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new ValidationError('Invalid search parameters.', zodDetails(parsed.error));
    }
    const result = await service.search(parsed.data);
    res.json(result);
  });

  router.get('/filters', async (_req, res) => {
    const result = await service.getFilterOptions();
    res.json(result);
  });

  router.get('/:id', async (req, res) => {
    const idParam = req.params.id ?? '';
    if (!/^[1-9]\d*$/.test(idParam)) {
      throw new ValidationError('Company id must be a positive integer.', undefined, 'INVALID_COMPANY_ID');
    }
    const id = Number(idParam);
    if (!Number.isSafeInteger(id)) {
      throw new ValidationError('Company id is out of range.', undefined, 'INVALID_COMPANY_ID');
    }
    const result = await service.getById(id);
    res.json(result);
  });

  return router;
}
