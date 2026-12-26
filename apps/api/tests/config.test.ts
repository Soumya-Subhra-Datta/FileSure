import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { buildSslOptions, parseDatabaseUrl } from '../src/db/pool.js';

describe('loadConfig', () => {
  it('uses safe defaults when no environment variables are provided', () => {
    const config = loadConfig({});
    expect(config).toEqual({
      nodeEnv: 'development',
      port: 4000,
      databaseUrl: null,
      dbSsl: false,
      dbSslCaPath: null,
      dbPoolSize: 10,
      trustProxyHops: 0,
      frontendOrigins: ['http://localhost:5173', 'http://localhost:4173'],
      cerebrasApiKey: null,
      cerebrasModel: 'qwen-3.8-27b',
      cerebrasEnabled: false,
      cerebrasTimeoutMs: 8000,
    });
  });

  it('parses and normalises frontend origins', () => {
    const config = loadConfig({
      FRONTEND_ORIGIN: ' https://app.example/ , http://localhost:5173 ,, https://preview.example/ ',
    });
    expect(config.frontendOrigins).toEqual([
      'https://app.example',
      'http://localhost:5173',
      'https://preview.example',
    ]);
  });

  it('defaults trust proxy hops to one in production and allows overrides', () => {
    expect(loadConfig({ NODE_ENV: 'production' }).trustProxyHops).toBe(1);
    expect(loadConfig({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '0' }).trustProxyHops).toBe(0);
    expect(loadConfig({ NODE_ENV: 'production', TRUST_PROXY_HOPS: '2' }).trustProxyHops).toBe(2);
    expect(loadConfig({ NODE_ENV: 'development' }).trustProxyHops).toBe(0);
  });

  it.each(['true', 'TRUE', '1', 'yes', 'on'])('enables the assistant when flag=%s and a key exists', (flag) => {
    const config = loadConfig({
      CEREBRAS_ENABLED: flag,
      CEREBRAS_API_KEY: '  test-key  ',
    });
    expect(config.cerebrasEnabled).toBe(true);
    expect(config.cerebrasApiKey).toBe('test-key');
  });

  it.each(['false', '0', 'no', 'off', ''])('keeps the assistant disabled when flag=%j', (flag) => {
    const config = loadConfig({ CEREBRAS_ENABLED: flag, CEREBRAS_API_KEY: 'test-key' });
    expect(config.cerebrasEnabled).toBe(false);
  });

  it('forces the assistant off when no API key is present', () => {
    expect(loadConfig({ CEREBRAS_ENABLED: 'true' }).cerebrasEnabled).toBe(false);
    expect(loadConfig({ CEREBRAS_ENABLED: 'true', CEREBRAS_API_KEY: '   ' }).cerebrasEnabled).toBe(false);
  });

  it('supports database SSL, custom CA path, pool size and assistant timeout overrides', () => {
    const config = loadConfig({
      DATABASE_URL: 'mysql://user:pass@host:4000/db',
      DB_SSL: 'true',
      DB_SSL_CA: ' /etc/ssl/certs/ca.pem ',
      DB_POOL_SIZE: '15',
      CEREBRAS_MODEL: 'custom-model',
      CEREBRAS_TIMEOUT_MS: '12000',
    });
    expect(config).toMatchObject({
      databaseUrl: 'mysql://user:pass@host:4000/db',
      dbSsl: true,
      dbSslCaPath: '/etc/ssl/certs/ca.pem',
      dbPoolSize: 15,
      cerebrasModel: 'custom-model',
      cerebrasTimeoutMs: 12000,
    });
  });

  it.each([
    [{ PORT: '0' }],
    [{ PORT: '70000' }],
    [{ PORT: 'abc' }],
    [{ DB_POOL_SIZE: '0' }],
    [{ CEREBRAS_TIMEOUT_MS: '500' }],
    [{ CEREBRAS_TIMEOUT_MS: '60000' }],
    [{ TRUST_PROXY_HOPS: '20' }],
    [{ NODE_ENV: 'staging' }],
    [{ CEREBRAS_MODEL: '   ' }],
  ])('rejects invalid environment configuration %j', (source) => {
    expect(() => loadConfig(source)).toThrow();
  });
});

describe('parseDatabaseUrl', () => {
  it('parses host, port, decoded credentials and database name', () => {
    expect(parseDatabaseUrl('mysql://us%40er:p%3Ass@db.example.com:4000/company%20db', false)).toEqual({
      host: 'db.example.com',
      port: 4000,
      user: 'us@er',
      password: 'p:ss',
      database: 'company db',
      ssl: false,
    });
  });

  it('defaults to port 3306 and accepts mariadb URLs', () => {
    expect(parseDatabaseUrl('mariadb://user:pass@localhost/app', false)).toMatchObject({
      host: 'localhost',
      port: 3306,
      database: 'app',
      ssl: false,
    });
  });

  it.each(['mysql://user:pass@host:4000/db?ssl=true', 'mysql://user:pass@host:4000/db?ssl=1', 'mysql://user:pass@host:4000/db?ssl=required'])(
    'enables SSL from the URL query (%s)',
    (url) => {
      expect(parseDatabaseUrl(url, false).ssl).toBe(true);
    },
  );

  it('forces SSL when configured', () => {
    expect(parseDatabaseUrl('mysql://user:pass@host/db', true).ssl).toBe(true);
  });

  it.each([
    'postgres://user:pass@host:5432/db',
    'mysql://host:4000/db',
    'mysql://:pass@host:4000/db',
    'mysql://user:pass@:4000/db',
    'not-a-url',
  ])('rejects invalid DATABASE_URL %j', (url) => {
    expect(() => parseDatabaseUrl(url, false)).toThrow();
  });
});

describe('buildSslOptions', () => {
  it('returns undefined when SSL is disabled', () => {
    expect(buildSslOptions({ ssl: false }, null)).toBeUndefined();
  });

  it('enables strict TLS 1.2 verification without a custom CA', () => {
    expect(buildSslOptions({ ssl: true }, null)).toEqual({
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true,
    });
  });

  it('loads a custom CA bundle when a path is provided', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'filesure-ca-'));
    try {
      const caPath = path.join(dir, 'ca.pem');
      writeFileSync(caPath, '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n', 'utf8');
      expect(buildSslOptions({ ssl: true }, caPath)).toEqual({
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        ca: '-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----\n',
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
