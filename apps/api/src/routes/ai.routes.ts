import { Router } from 'express';
import { z } from 'zod';
import { ValidationError } from '../errors.js';
import type { SearchAssistant } from '../services/cerebras.service.js';
import { requestSearchAssistance } from '../services/search-assistant.service.js';

const assistBodySchema = z
  .object({
    query: z.string({ required_error: 'query is required', invalid_type_error: 'query must be a string' }),
  })
  .strict();

export function createAiRouter(assistant: SearchAssistant): Router {
  const router = Router();

  router.get('/status', (_req, res) => {
    res.json({
      data: {
        enabled: assistant.isEnabled(),
        provider: assistant.isEnabled() ? 'cerebras' : null,
      },
    });
  });

  router.post('/search-assist', async (req, res) => {
    const parsed = assistBodySchema.safeParse(req.body);
    if (!parsed.success) {
      throw new ValidationError(
        'Request body must be a JSON object containing a string "query".',
        parsed.error.issues.map((issue) => ({
          path: issue.path.join('.') || '(root)',
          message: issue.message,
        })),
      );
    }
    const result = await requestSearchAssistance(assistant, parsed.data.query);
    res.json({
      success: true,
      suggestions: result.suggestions,
      message: result.message,
    });
  });

  return router;
}
