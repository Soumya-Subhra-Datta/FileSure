# Deployment guide

Target topology:

| Piece | Platform | Config in repo |
|---|---|---|
| Web app (React/Vite static build) | Vercel | `vercel.json` |
| API (Express/TypeScript) | Render Web Service (Node) | `render.yaml` |
| Database (MySQL-compatible, TLS) | TiDB Cloud | `apps/api/migrations/*.sql` |
| Optional AI refinements | Cerebras Cloud (server-side only, disabled by default) | `apps/api/src/services/cerebras.service.ts` |
| CI | GitHub Actions | `.github/workflows/ci.yml` |

> **Secret handling:** never commit `.env` files or paste secret values into chat, issues, docs or shell history. Set `DATABASE_URL`, `FRONTEND_ORIGIN` and `CEREBRAS_API_KEY` directly in your local environment file or the Render dashboard. `.gitignore` excludes `.env*` (except `*.example`).
>
> **Approval gates:** ask the repository owner before writing to the production database (`db:migrate`, `import:csv --apply`) and before enabling or running any live Cerebras smoke test.

> **Current live deployment (2026-12-27):** web https://filesure-five.vercel.app · API https://filesure-api.onrender.com · TiDB Cloud Starter (AWS Singapore, database `filesure`) with 3 migrations applied and 600 companies + 90 aliases imported. The walkthrough below remains the reproducible runbook for fresh deployments.

---

## 1. Prerequisites

- Node.js ≥ 20.19 and npm 10+ (developed on Node 22, npm 10).
- A TiDB Cloud cluster (Serverless is sufficient) and its connection details.
- The supplied `companies.csv` placed locally at `data/source/companies.csv` (gitignored). Verify its checksum against [`data-audit.md`](data-audit.md) before importing.
- A GitHub repository containing this project (pushed by the owner or by an agent with repository access).
- Accounts on Render and Vercel connected to that GitHub repository.
- Optional: a Cerebras API key, configured only in the Render dashboard when AI is approved.

---

## 2. TiDB Cloud setup

1. Create a cluster in TiDB Cloud (the free Serverless tier is enough for 600 rows).
2. Create the application database, for example in the TiDB Cloud SQL editor or with a MySQL client:

```sql
CREATE DATABASE IF NOT EXISTS filesure
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_bin;
```

3. In **Connect**, copy the MySQL-compatible connection details. Build the URL:

```text
mysql://<username>:<password>@<host>:<port>/<database>?ssl=true
```

- Percent-encode special characters in the username or password (`@` → `%40`, `#` → `%23`, `:` → `%3A`, `/` → `%2F`, etc.). The API decodes them with `decodeURIComponent`.
- Port is typically `4000` for TiDB Cloud; use the exact host/port shown in the console.
- TiDB Cloud requires TLS. Keep `DB_SSL=true`; the API connects with TLS 1.2+ and certificate verification (`rejectUnauthorized: true`). TiDB Cloud Serverless uses publicly trusted certificates, so `DB_SSL_CA` is normally empty. If your cluster uses a private CA, set `DB_SSL_CA` to a PEM file path available to the process.

---

## 3. Run migrations and import (operator machine)

Do this locally against TiDB Cloud before or right after the API is deployed. Render's free service has no interactive shell, so migrations/imports are run from a trusted machine over TLS.

### 3.1 Configure local environment

Copy the API example and fill in real values (never commit the copy):

```bash
cp apps/api/.env.example apps/api/.env
```

```dotenv
DATABASE_URL=mysql://<user>:<encoded-password>@<host>:4000/filesure?ssl=true
DB_SSL=true
FRONTEND_ORIGIN=http://localhost:5173,http://localhost:4173
CEREBRAS_ENABLED=false
```

A root `.env` also works; `apps/api/src/config/env.ts` loads `apps/api/.env.local`, `apps/api/.env` and then the repository-root `.env`. Existing process environment variables take precedence over `.env` values.

### 3.2 Apply schema migrations

```bash
npm ci
npm run db:migrate
```

- Applied migrations are recorded in `schema_migrations` with SHA-256 checksums; re-running skips ones already applied and fails if a previously applied migration file was edited.
- Creates `companies`, `company_aliases`, `import_runs` and `schema_migrations` from `apps/api/migrations/001`–`003`.

### 3.3 Dry-run the CSV import

```bash
npm run import:csv -- --file data/source/companies.csv --dry-run
```

Expected for the supplied CSV on an empty database:

- `totalRows: 600`, `validRows: 600`, `skippedRows: 0`, `failedRows: 0`, `issues: []`
- `sourceSha256: "fad7d590ec092e0fd3c67a2cd499b39f7e7a84906cfc5357fde6277b1a572e09"` (case-insensitive)
- `dbCompared: true`, `insertedRows: 600`, `updatedRows: 0`, `unchangedRows: 0`, `wouldImportRows: 600`
- `aliases.inserted: 90`

The dry run uses a transaction and rolls back, so it writes nothing. Any validation failure in the CSV aborts before the database is touched.

### 3.4 Apply the import

> Requires owner approval because it writes to the production database.

```bash
npm run import:csv -- --file data/source/companies.csv --apply
```

Expected on the first apply: `insertedRows: 600`, `aliases.inserted: 90`, `failedRows: 0`.

Idempotency check — run the same command a second time:

```bash
npm run import:csv -- --file data/source/companies.csv --apply
```

Expected on the second apply: `insertedRows: 0`, `updatedRows: 0`, `unchangedRows: 600`, `aliases.inserted: 0`, `aliases.updated: 0`, `aliases.unchanged: 90`, `failedRows: 0`. Each apply also inserts a row into `import_runs` with the report JSON.

### 3.5 Verify the database

```sql
SELECT COUNT(*) AS companies FROM companies;            -- 600
SELECT COUNT(*) AS aliases FROM company_aliases;        -- 90
SELECT state, COUNT(*) FROM companies GROUP BY state ORDER BY state;
SELECT status, COUNT(*) FROM companies GROUP BY status ORDER BY status;
-- Expected statuses: Active 339, Amalgamated 91, Strike Off 85, Under Liquidation 85
```

---

## 4. Deploy the API on Render

1. Push the repository to GitHub (the `render.yaml` file must be at the repository root).
2. In Render: **New → Blueprint**, select the repository, and apply the Blueprint. It defines one Node web service, `filesure-api`:

| Setting | Value |
|---|---|
| Build command | `npm ci --include=dev && npm run build -w @filesure/api` |
| Start command | `npm run start -w @filesure/api` (runs `node dist/server.js`) |
| Health check path | `/api/live` (DB-independent liveness; `/api/health` remains the database readiness probe) |
| Plan / region | `free` / `singapore` (change to match your users if desired) |
| Auto-deploy | On commit to the connected branch |

3. Fill the environment variables marked `sync: false` in `render.yaml`:

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | `mysql://…?ssl=true` | Required. Secret. |
| `FRONTEND_ORIGIN` | Vercel URL(s), comma-separated | Set in `render.yaml` to the production Vercel origin (`https://filesure-five.vercel.app`); update it if your Vercel domain changes. See step 5.3 below. |
| `CEREBRAS_API_KEY` | empty (initially) | Leave blank until AI is approved; keep secret. |

The Blueprint also sets `NODE_ENV=production`, `DB_SSL=true`, `DB_POOL_SIZE=10`, `TRUST_PROXY_HOPS=1`, `CEREBRAS_ENABLED=false`, `CEREBRAS_MODEL=qwen-3.8-27b`, `CEREBRAS_TIMEOUT_MS=8000`, `NODE_VERSION=22`. Render injects `PORT`; the API listens on it automatically.

4. Wait for the deploy to finish and verify:

```bash
curl -sS https://<your-render-service>.onrender.com/api/live
# {"status":"ok","timestamp":"..."}
curl -sS https://<your-render-service>.onrender.com/api/health
# {"status":"ok","database":"up","timestamp":"..."}
```

Render gates deploys on `/api/live`, so the service can start and be inspected even if the database is temporarily unreachable. If `/api/live` returns 200 but `/api/health` returns 503 `degraded`, check `DATABASE_URL`, `DB_SSL=true`, and TiDB networking — search endpoints will return `503 DATABASE_UNAVAILABLE` until connectivity is restored.

If the Render service name is taken, Render will assign a suffix; use the actual URL shown in the dashboard. If you prefer a manual Web Service instead of the Blueprint, configure the same build/start/health-check commands and environment variables.

> Render free instances spin down after inactivity; the next request may take several seconds to wake the service. In-memory rate-limit counters reset when the instance restarts. Upgrading the instance avoids cold starts.

---

## 5. Deploy the web app on Vercel

### 5.1 Import the project

1. In Vercel: **Add New → Project**, import the same GitHub repository.
2. Root directory: repository root (`./`). `vercel.json` supplies:

```json
{
  "framework": "vite",
  "installCommand": "npm ci --include=dev",
  "buildCommand": "npm run build -w @filesure/web",
  "outputDirectory": "apps/web/dist"
}
```

3. Add environment variables (Production, and Preview if you want previews to use the API):

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_BASE_URL` | `https://<your-render-service>.onrender.com` | Required for the deployed frontend. No trailing slash needed. Vite inlines this at build time, so redeploy after changing it. |

The optional tuning variables from `apps/web/.env.example` (`VITE_SEARCH_DEBOUNCE_MS`, `VITE_SEARCH_TIMEOUT_MS`, `VITE_AI_TIMEOUT_MS`) can be added if defaults need changing. Never place secrets in `VITE_*` variables.

4. Deploy. Vercel runs the build from the repository root, installs workspaces with `npm ci --include=dev`, builds `@filesure/web`, and publishes `apps/web/dist` (including `/brand/*` assets and bundled fonts).

### 5.2 Get the Vercel domain

Note the production domain (for example `https://<project>.vercel.app`) and any preview domains you want to allow. Vercel serves the app at `/`; search state is stored in query parameters (`?q=...&state=...&status=...&page=2`), so no server-side routes are required.

### 5.3 Configure Render CORS and restart

`FRONTEND_ORIGIN` is set in `render.yaml` to the production Vercel origin (currently `https://filesure-five.vercel.app`). The value must be the exact browser origin(s), comma-separated, with no trailing slash:

```text
https://filesure-five.vercel.app
```

If your Vercel production domain differs, update the value in `render.yaml` and push, or edit `FRONTEND_ORIGIN` directly in the Render dashboard (the service restarts). Add custom domains and any Vercel preview origins you use, for example:

```text
https://filesure-five.vercel.app,https://filesure-git-main-<team>.vercel.app
```

Wildcard `*` is supported by the API but not recommended for production. A browser request from an origin not listed receives `403 CORS_ORIGIN_DENIED`.

---

## 6. Post-deployment verification

Replace `<api>` and `<web>` with the deployed origins.

```bash
# 1. API liveness and database connectivity
curl -sS https://<api>/api/live
curl -sS https://<api>/api/health

# 2. Filter facets and dataset counts (expect totalCompanies 600, 10 states, 4 statuses)
curl -sS https://<api>/api/companies/filters

# 3. Search by a full company number from your local dataset (choose one from companies.csv)
curl -sS "https://<api>/api/companies/search?q=<COMPANY_NUMBER>&limit=5"

# 4. AI must be disabled by default
curl -sS https://<api>/api/ai/status
# {"data":{"enabled":false,"provider":null}}

# 5. CORS preflight for the Vercel origin (expect 204 and Access-Control-Allow-Origin)
curl -i -X OPTIONS "https://<api>/api/companies/search" \
  -H "Origin: https://<web>" \
  -H "Access-Control-Request-Method: GET"
```

Browser checks on `https://<web>`:

- Idle page shows brand, live examples (company number, duplicate current name, previous name), features and disclaimer; no company cards until a search runs.
- Search an example or type a misspelled name; loading skeletons appear, then ranked result cards with match badges. Try a previous-name query and a partial company number.
- Apply state/status filters, change page, copy the URL and open it in a new tab or reload — state is restored (the app updates the current history entry with `replaceState`).
- Open company details: focus moves into the dialog, Escape/overlay/Close work, focus returns to the trigger.
- Check loading, no-results, validation and API-error states. Core search must work with AI disabled; if the API is unreachable the frontend shows a search error with Retry instead of crashing.
- Mobile viewport (~375 px): no horizontal overflow; search, results and dialog remain usable.
- Browser devtools network: `/api/ai/search-assist` is never called while typing or when AI is disabled; if enabled, it is called only on the button click.
- Confirm no secrets appear in the built JS bundle or network responses.

---

## 7. Enabling the Cerebras assistant (approval required)

Prerequisites: the repository owner has created a Cerebras API key, placed it in the Render dashboard, and explicitly approved a live smoke test. Do not send the key through chat or commit it.

1. In Render → `filesure-api` → Environment:
   - `CEREBRAS_API_KEY` = your key (secret; mark as secret if offered).
   - `CEREBRAS_ENABLED` = `true` (edit in the dashboard, or change the value in `render.yaml` from `"false"` to `"true"` and push; the Blueprint value is managed in Git).
   - `CEREBRAS_MODEL` = `qwen-3.8-27b` (default).
   - `CEREBRAS_TIMEOUT_MS` = `8000` (default; 1000–20000).
2. Save and wait for the service to restart. Verify `GET /api/ai/status` returns `{"data":{"enabled":true,"provider":"cerebras"}}`.
3. Run the controlled live smoke test from [`testing.md`](testing.md#6-manual-and-live-checks):
   - In the UI, run a query unlikely to match (or reach a no-results state) and click **Improve my search with AI** once.
   - Confirm the suggestion panel shows the exact notice (`AI suggestions help refine your search. Company information is retrieved from our company database.`), at most 5 short text suggestions, no company numbers/addresses/statuses/records.
   - Apply one suggestion; confirm in the network tab that `GET /api/companies/search` runs and company cards come only from that response.
   - Check Render logs for errors; ensure no key or database row content is logged.
   - Test one failure mode if practical (for example disable AI again) to confirm search remains fully usable.
4. Keep usage bounded: AI calls happen only on click, are capped at 6/min/IP, use a 220-token completion limit and an 8 s provider timeout with zero retries.

**Rollback:** set `CEREBRAS_ENABLED=false` in Render (restart). The UI hides the AI action after the status check; existing searches are unaffected. If a key is ever exposed, revoke it in Cerebras and set a new one in Render.

---

## 8. CI/CD and routine operations

- **CI:** `.github/workflows/ci.yml` runs lint, typecheck, unit/integration tests, build and Playwright E2E (mocked, no secrets) on pushes to `main` and pull requests.
- **Automatic deploys:** Render (`autoDeployTrigger: commit`) and Vercel redeploy on pushes to the connected branch. CI and platform builds are independent; check CI is green before merging/pushing to `main`.
- **Schema changes:** create a new numbered migration file in `apps/api/migrations`; never edit an already-applied migration (checksum guard). Run `npm run db:migrate` against TiDB from an operator machine.
- **Data refresh:** re-running `--apply` with an updated CSV updates changed rows by `company_number` and removes/replaces aliases when they disappear; audit results in `import_runs`. Always dry-run first.
- **Rollback:** Vercel supports instant rollback to a previous deployment; Render can redeploy a previous commit. Database changes from this app are additive/upsert-based; take a TiDB backup/export before destructive edits.
- **Cost controls:** Render free web service + TiDB Serverless free quota + Vercel static hosting + on-demand Cerebras calls with tight limits. The optional AI feature is the only metered external dependency and is off unless explicitly enabled.

---

## 9. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Render build fails with `tsup: not found` (or Vercel with `vite: not found`) | `NODE_ENV=production` makes plain `npm ci` omit devDependencies that the build needs | Build/install command must be `npm ci --include=dev` (already set in `render.yaml` and `vercel.json`). For an existing Render service, sync the Blueprint or update the build command in Settings, then redeploy. |
| Render API starts then exits with `DATABASE_URL is required` | `DATABASE_URL` not set on the service | Add it in Render Environment and restart. |
| Render deploy times out waiting for health check | Old Blueprint still checks `/api/health`, which returns 503 if the database is unreachable | `/api/live` is now the DB-independent Render health check. Sync the Blueprint (`render.yaml` → `healthCheckPath: /api/live`) and redeploy. |
| `/api/live` returns 200 but `/api/health` returns 503 `degraded` | Bad `DATABASE_URL`, DB paused/unreachable, TLS mismatch, or database not created | Deploy no longer blocks, but search needs a working DB. Render logs show a safe code such as `Startup database readiness check failed: ER_ACCESS_DENIED_ERROR` or `ETIMEDOUT`; use it to check credentials/encoding, host/port/database, `DB_SSL=true`, TiDB firewall, and cluster status. |
| `npm run db:migrate` fails with `DATABASE_URL is required` | Env file in the wrong place or variable not exported | Use `apps/api/.env` (or `.env.local`) or a root `.env`, or export `DATABASE_URL` in the shell. |
| Browser requests blocked, API log shows 403 `CORS_ORIGIN_DENIED` | Vercel origin missing from `FRONTEND_ORIGIN` | Add the exact origin (scheme + host, no trailing slash) in Render and restart. |
| Frontend still calls `localhost:4000` in production | `VITE_API_BASE_URL` missing at build time | Set it for the Vercel Production environment and redeploy (Vite inlines env at build). |
| AI button missing after enabling | `/api/ai/status` reports disabled (missing key/flag), or status request failed/timed out | Confirm both `CEREBRAS_ENABLED=true` and `CEREBRAS_API_KEY` are set on Render, check `/api/ai/status`, then reload. |
| AI returns `AI_UNAVAILABLE` | Provider 401/403 (bad key/model access), provider outage or network error | Verify the key/model in Cerebras dashboard/Render. Core search is unaffected. |
| AI returns `AI_RATE_LIMITED` | More than 6 clicks/min from one IP, or provider throttling | Wait a minute; continue normal search. |
| First request after idle is slow | Render free instance woke from sleep | Wait for cold start or upgrade the instance. |
| Root npm scripts exit silently or crash on Windows | Broken `ComSpec` environment variable | Run `$env:ComSpec = 'C:\Windows\System32\cmd.exe'` in that PowerShell session (details in [`testing.md`](testing.md#windows-note--comspec)). |
