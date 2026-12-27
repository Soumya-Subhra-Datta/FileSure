import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { describeDatabaseError } from './db/diagnostics.js';
import { createPoolFromConfig } from './db/pool.js';
import { MySqlCompanyRepository } from './modules/companies/companies.repository.js';
import { CompanyService } from './modules/companies/companies.service.js';
import { CerebrasSearchAssistant } from './services/cerebras.service.js';

const config = loadConfig();
const dbPool = createPoolFromConfig(config);

if (!dbPool) {
  console.error('DATABASE_URL is required. Copy .env.example to .env and configure your database.');
  process.exit(1);
}

const pool = dbPool;
const repository = new MySqlCompanyRepository(pool);
const companyService = new CompanyService(repository);
const assistant = new CerebrasSearchAssistant(config);
const app = createApp({ config, companyService, assistant });

const server = app.listen(config.port, () => {
  console.log(
    `Filesure API listening on port ${config.port} (${config.nodeEnv}). AI search assistant: ${
      assistant.isEnabled() ? 'enabled' : 'disabled'
    }.`,
  );

  // Surface a safe diagnostic code in platform logs when the database is not
  // reachable at boot. It never logs credentials, hostnames or raw messages.
  void companyService.ping().catch((error: unknown) => {
    console.warn(
      `Startup database readiness check failed: ${describeDatabaseError(error)}. /api/health will report degraded until connectivity is restored.`,
    );
  });
});

let shuttingDown = false;

function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received. Closing server...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out; forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close((error) => {
    void pool
      .end()
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(forceExitTimer);
        if (error) {
          console.error('Error while closing the HTTP server.', error.message);
          process.exit(1);
        }
        process.exit(0);
      });
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
