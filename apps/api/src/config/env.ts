import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load local environment files from the API workspace first, then the repository
// root, so both `apps/api/.env` and a root `.env` work during local development.
dotenv.config({
  path: [
    path.resolve(process.cwd(), '.env.local'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env'),
  ],
  quiet: true,
});

const booleanFromString = (defaultValue: boolean) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((value) => {
      if (typeof value === 'boolean') return value;
      if (value === undefined || value.trim() === '') return defaultValue;
      return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
    });

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value ? value : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: optionalString,
  DB_SSL: booleanFromString(false),
  DB_SSL_CA: optionalString,
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).optional(),
  FRONTEND_ORIGIN: z.string().default('http://localhost:5173,http://localhost:4173'),
  CEREBRAS_API_KEY: optionalString,
  CEREBRAS_MODEL: z.string().trim().min(1).default('qwen-3.8-27b'),
  CEREBRAS_ENABLED: booleanFromString(false),
  CEREBRAS_TIMEOUT_MS: z.coerce.number().int().min(1000).max(20000).default(8000),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string | null;
  dbSsl: boolean;
  dbSslCaPath: string | null;
  dbPoolSize: number;
  trustProxyHops: number;
  frontendOrigins: string[];
  cerebrasApiKey: string | null;
  cerebrasModel: string;
  cerebrasEnabled: boolean;
  cerebrasTimeoutMs: number;
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.parse(source);
  const databaseUrl = parsed.DATABASE_URL ?? null;
  const cerebrasApiKey = parsed.CEREBRAS_API_KEY ?? null;
  const frontendOrigins = parsed.FRONTEND_ORIGIN.split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);

  return {
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    databaseUrl,
    dbSsl: parsed.DB_SSL,
    dbSslCaPath: parsed.DB_SSL_CA ?? null,
    dbPoolSize: parsed.DB_POOL_SIZE,
    trustProxyHops:
      parsed.TRUST_PROXY_HOPS ?? (parsed.NODE_ENV === 'production' ? 1 : 0),
    frontendOrigins,
    cerebrasApiKey,
    cerebrasModel: parsed.CEREBRAS_MODEL,
    // A missing key always disables the assistant, regardless of the flag.
    cerebrasEnabled: parsed.CEREBRAS_ENABLED && Boolean(cerebrasApiKey),
    cerebrasTimeoutMs: parsed.CEREBRAS_TIMEOUT_MS,
  };
}
