import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { loadConfig } from '../config/env.js';
import { buildSslOptions, parseDatabaseUrl } from './pool.js';

function resolveMigrationsDir(): string {
  const candidates = [
    process.env.MIGRATIONS_DIR,
    path.resolve(process.cwd(), 'migrations'),
    path.resolve(process.cwd(), 'apps/api/migrations'),
    fileURLToPath(new URL('../../migrations', import.meta.url)),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`Migrations directory not found. Tried: ${candidates.join(', ')}`);
}

export async function runMigrations(options: { databaseUrl?: string; migrationsDir?: string } = {}): Promise<{
  applied: string[];
  skipped: string[];
}> {
  const config = loadConfig();
  const databaseUrl = options.databaseUrl ?? config.databaseUrl;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run migrations.');
  }
  const parsed = parseDatabaseUrl(databaseUrl, config.dbSsl);
  const ssl = buildSslOptions(parsed, config.dbSslCaPath);
  const migrationsDir = options.migrationsDir ?? resolveMigrationsDir();

  const connection = await mysql.createConnection({
    host: parsed.host,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    database: parsed.database,
    dateStrings: true,
    ssl,
  });

  try {
    await connection.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
        version VARCHAR(255) NOT NULL,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (version)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`,
    );

    const files = readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    const applied: string[] = [];
    const skipped: string[] = [];

    for (const file of files) {
      const sql = readFileSync(path.join(migrationsDir, file), 'utf8').trim();
      if (!sql) continue;
      const checksum = createHash('sha256').update(sql).digest('hex');
      const [rows] = await connection.query<mysql.RowDataPacket[]>(
        'SELECT checksum FROM schema_migrations WHERE version = ?',
        [file],
      );
      const existing = rows[0];
      if (existing) {
        if (existing.checksum !== checksum) {
          throw new Error(
            `Migration ${file} was modified after being applied. Create a new migration instead.`,
          );
        }
        skipped.push(file);
        continue;
      }

      await connection.query(sql);
      await connection.query(
        'INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)',
        [file, checksum],
      );
      applied.push(file);
    }

    return { applied, skipped };
  } finally {
    await connection.end();
  }
}

const isDirectRun = process.argv[1]
  ? path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase()
  : false;

if (isDirectRun) {
  runMigrations()
    .then((result) => {
      console.log(
        `Migrations complete. Applied: ${result.applied.length}, already applied: ${result.skipped.length}.`,
      );
      for (const file of result.applied) console.log(`  + ${file}`);
      for (const file of result.skipped) console.log(`  = ${file}`);
    })
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
