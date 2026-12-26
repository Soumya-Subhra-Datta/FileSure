import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import type { AppConfig } from '../config/env.js';

export interface ParsedDatabaseUrl {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl: boolean;
}

export function parseDatabaseUrl(databaseUrl: string, forceSsl: boolean): ParsedDatabaseUrl {
  const url = new URL(databaseUrl);
  if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
    throw new Error('DATABASE_URL must use the mysql:// or mariadb:// protocol.');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!url.hostname || !url.username || !database) {
    throw new Error('DATABASE_URL must include host, user and database name.');
  }
  const sslParam = url.searchParams.get('ssl');
  const ssl = forceSsl || sslParam === 'true' || sslParam === '1' || sslParam === 'required';
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    ssl,
  };
}

export interface TlsOptions {
  minVersion: 'TLSv1.2';
  rejectUnauthorized: true;
  ca?: string;
}

/**
 * Build mysql2 TLS options. TiDB Cloud Serverless uses publicly trusted
 * certificates; DB_SSL_CA can supply a custom CA bundle when required.
 */
export function buildSslOptions(
  parsed: Pick<ParsedDatabaseUrl, 'ssl'>,
  caPath: string | null,
): TlsOptions | undefined {
  if (!parsed.ssl) return undefined;
  const options: TlsOptions = { minVersion: 'TLSv1.2', rejectUnauthorized: true };
  if (caPath) {
    options.ca = readFileSync(caPath, 'utf8');
  }
  return options;
}

export function createPoolFromConfig(config: AppConfig): mysql.Pool | null {
  if (!config.databaseUrl) return null;
  const parsed = parseDatabaseUrl(config.databaseUrl, config.dbSsl);
  const ssl = buildSslOptions(parsed, config.dbSslCaPath);

  return mysql.createPool({
    host: parsed.host,
    port: parsed.port,
    user: parsed.user,
    password: parsed.password,
    database: parsed.database,
    waitForConnections: true,
    connectionLimit: config.dbPoolSize,
    queueLimit: 0,
    connectTimeout: 10_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: false,
    ssl,
  });
}
