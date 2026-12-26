function parseIntegerSetting(
  raw: string | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum || value > maximum) return fallback;
  return value;
}

export interface WebConfig {
  apiBaseUrl: string;
  debounceMs: number;
  searchTimeoutMs: number;
}

export function readWebConfig(env: Partial<ImportMetaEnv> = import.meta.env): WebConfig {
  const baseUrl = typeof env.VITE_API_BASE_URL === 'string' ? env.VITE_API_BASE_URL.trim() : '';
  return {
    apiBaseUrl: baseUrl.replace(/\/+$/, ''),
    debounceMs: parseIntegerSetting(env.VITE_SEARCH_DEBOUNCE_MS, 300, 0, 5000),
    searchTimeoutMs: parseIntegerSetting(env.VITE_SEARCH_TIMEOUT_MS, 12_000, 1000, 60_000),
  };
}

export const WEB_CONFIG: WebConfig = readWebConfig();

export const PAGE_SIZE = 10;
export const MAX_QUERY_LENGTH = 200;
