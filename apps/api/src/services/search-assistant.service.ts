import { AiError, ValidationError } from '../errors.js';
import { hasControlCharacters } from '../modules/companies/normalize.js';
import {
  MAX_ASSIST_QUERY_LENGTH,
  type SearchAssistant,
  type SearchAssistantResult,
} from './cerebras.service.js';

export function validateAssistantQuery(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) {
    throw new ValidationError('Enter a search query to improve with AI.', undefined, 'INVALID_AI_QUERY');
  }
  if (trimmed.length > MAX_ASSIST_QUERY_LENGTH) {
    throw new ValidationError(
      `AI search assistance accepts queries up to ${MAX_ASSIST_QUERY_LENGTH} characters.`,
      { maxLength: MAX_ASSIST_QUERY_LENGTH },
      'AI_QUERY_TOO_LONG',
    );
  }
  if (hasControlCharacters(trimmed)) {
    throw new ValidationError('Search query contains invalid control characters.', undefined, 'INVALID_AI_QUERY');
  }
  if (trimmed.replace(/[^\p{L}\p{N}]/gu, '').length < 2) {
    throw new ValidationError(
      'Enter at least 2 letters or digits for AI search assistance.',
      undefined,
      'AI_QUERY_TOO_SHORT',
    );
  }
  return trimmed;
}

export class DisabledSearchAssistant implements SearchAssistant {
  isEnabled(): boolean {
    return false;
  }

  async suggest(): Promise<SearchAssistantResult> {
    throw new AiError(503, 'AI_DISABLED', 'AI search assistance is not enabled.');
  }
}

export async function requestSearchAssistance(
  assistant: SearchAssistant,
  rawQuery: string,
): Promise<SearchAssistantResult> {
  if (!assistant.isEnabled()) {
    throw new AiError(503, 'AI_DISABLED', 'AI search assistance is not enabled.');
  }
  const query = validateAssistantQuery(rawQuery);
  return assistant.suggest(query);
}
