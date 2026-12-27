# Filesure — Company Search

A production-quality company-search workspace for the supplied Filesure.in dataset. Search across current company names, previous names and company numbers with typo tolerance, state/status filters, transparent match reasons and shareable result URLs.

The optional **“Improve my search with AI”** assistant uses Cerebras server-side to suggest search refinements only. It never invents or returns company records: every company shown in the UI comes from the TiDB Cloud database through the existing search API.

> **Core principle:** the database is the sole authority for company information. AI suggestions are unverified search ideas, must be applied by the user, and must pass through the normal search API before any records appear.

**Live:** [Web app](https://filesure-five.vercel.app) · [API](https://filesure-api.onrender.com) · [API health](https://filesure-api.onrender.com/api/health) — core search is live with 600 companies; the optional AI assistant is disabled by default.

---

## Highlights

- **Typo-tolerant search** across three fields: exact/partial company number, exact/current name, previous name, legal-suffix-normalized names, partial/prefix names, and guarded fuzzy matches. Results are deduplicated per company and ranked server-side before pagination, with a visible match reason on every card.
- **Refinements that fit the data:** normalized and canonical legal suffixes (`Pvt Ltd`, `Private Limited`, `Limited`), misspelled legal-suffix stripping (`pvt lmt`, `lted`, etc.) without stripping ordinary words, duplicate-name handling and old-name/current-name collision handling.
- **Filters and shareable state:** state and status filters, pagination, and URL sync (`q`, `state`, `status`, `page`) for reloads and shared links.
- **Complete UI states:** idle guidance with live examples drawn from the database, loading skeletons, no-results and legal-suffix-only tips, local validation for empty/short/overlong/symbol-only queries, API error with retry, stale-response protection, copy-company-number feedback and an accessible company-details dialog.
- **Responsive, accessible editorial design:** official Filesure brand mark and palette, Manrope + Fraunces variable fonts, warm-amber AI surface kept visually distinct from white result cards, semantic landmarks, live regions, keyboard support, focus management and reduced-motion handling.
- **Audited, idempotent ingestion:** strict CSV validation, normalized columns, raw source rows preserved for audit, transactional dry-run/apply importer with an `import_runs` log.
- **Optional AI search assistant:** official `@cerebras/cerebras_cloud_sdk`, controlled prompt, minimal data sent, strict JSON-schema output, Zod + sanitizer validation, rate limiting, timeouts, token caps and graceful failure handling. Core search works unchanged when AI is disabled, unconfigured or failing.
- **Security and ops:** Helmet, configurable CORS allowlist, 8 KB JSON limit, IP rate limits, TLS database connections, Zod-validated environment, `/api/live` liveness and `/api/health` database-readiness probes, Render Blueprint, Vercel config and GitHub Actions CI.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5.9, Vite 7, Tailwind CSS 3, Lucide icons, `@fontsource-variable/manrope`, `@fontsource-variable/fraunces` |
| Backend | Node.js ≥ 20.19, TypeScript, Express 5, Zod, Helmet, CORS, `express-rate-limit`, `mysql2`, `csv-parse`, Fuse.js, `tsup` |
| AI (optional) | `@cerebras/cerebras_cloud_sdk`, model `qwen-3.8-27b` (configurable via `CEREBRAS_MODEL`) |
| Database | TiDB Cloud (MySQL-compatible) over TLS |
| Tests | Vitest, Supertest, Testing Library, jsdom, Playwright (Chromium) |
| Tooling | npm workspaces, ESLint 10, TypeScript ESLint, GitHub Actions |
| Hosting | Vercel (web), Render (API), TiDB Cloud (database), Cerebras Cloud (optional AI) |

---

## Repository layout

```text
apps/
  api/                  Express API, migrations, importer CLI, tests
    migrations/         001_create_companies.sql, 002_create_company_aliases.sql,
                        003_create_import_runs.sql
    scripts/            import-csv.ts
    src/                app, server, config, db, middleware, modules, routes, services
    tests/              Vitest + Supertest suites (274 tests)
  web/                  React/Vite frontend, RTL tests, Playwright E2E
    e2e/                search.spec.ts, ai-assist.spec.ts (19 tests, mocked API)
    public/brand/       Official Filesure mark and wordmark PNGs
    src/                App, components, hooks, lib, tests (105 tests)
docs/
  data-audit.md         Verified audit of the supplied CSV (600 companies)
  architecture.md       System design, data model, search and AI architecture
  api.md                Endpoint contracts, match types, error codes
  deployment.md         TiDB Cloud → Render → Vercel runbook + AI enablement
  testing.md            Test strategy, suites, CI, manual/live checks
data/source/README.md   How to place the gitignored source CSV
ai-chats/README.md      Where user-exported, unedited AI transcripts belong
render.yaml             Render Blueprint for the API
vercel.json             Vercel build configuration for the web app
.github/workflows/ci.yml  CI pipeline
PROJECT_PLAN.md         Scope, decisions, status and remaining work
```

---

## Quick start (local)

### Prerequisites

- Node.js **≥ 20.19** (developed on Node 22) and npm 10+.
- A TiDB Cloud (or other MySQL-compatible) database for live data.
- The supplied `companies.csv` placed at `data/source/companies.csv`. It is **not committed** (see [Dataset and licensing](#dataset-and-licensing)). The importer also accepts `--file <path>`.
- Optional: a Cerebras API key for the AI assistant. Core search does not need one.

### 1. Install

```bash
npm ci
```

### 2. Configure the API

```bash
cp apps/api/.env.example apps/api/.env
```

Set at least `DATABASE_URL` in `apps/api/.env` (see [Environment variables](#environment-variables)). Never commit the resulting file.

### 3. Create schema and import data

```bash
npm run db:migrate
npm run import:csv -- --file data/source/companies.csv --dry-run
npm run import:csv -- --file data/source/companies.csv --apply
```

For the supplied dataset, validation covers 600 rows with 0 issues; against the live empty TiDB database the dry run planned 600 company inserts and 90 previous-name aliases, the first apply inserted them, and a second apply reported 600 unchanged rows / 90 unchanged aliases. Without `DATABASE_URL`, the dry run still validates the CSV (`dbCompared: false`). Details and verification SQL are in [`docs/deployment.md`](docs/deployment.md#3-run-migrations-and-import-operator-machine).

### 4. Run in development

In two terminals from the repository root:

```bash
npm run dev:api     # Express API on http://localhost:4000
npm run dev:web     # Vite dev server on http://localhost:5173 (proxies /api → :4000)
```

Open `http://localhost:5173`. The API uses `apps/api/.env` (or a root `.env`); the web app uses Vite proxy defaults so no web env file is required locally.

### 5. Verify

```bash
npm run check       # lint + typecheck + API/web tests + build
npm run test:e2e    # build + Playwright Chromium (mocked API, no secrets)
```

---

## Environment variables

Copy `apps/api/.env.example` → `apps/api/.env` and `apps/web/.env.example` → `apps/web/.env.local` as needed. Only `VITE_*` variables reach the browser bundle — never put secrets there.

### API (`apps/api`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `test` or `production`. |
| `PORT` | No | `4000` | HTTP port. Render sets `PORT` automatically. |
| `DATABASE_URL` | Yes (server runtime, migrations, `--apply`) | — | MySQL-compatible URL, e.g. `mysql://user:pass@host:4000/filesure?ssl=true`. Percent-encode credentials. |
| `DB_SSL` | No | `false` (examples/Render use `true`) | Force TLS 1.2+ with certificate verification. Recommended and required by TiDB Cloud. |
| `DB_SSL_CA` | No | — | Optional path to a custom CA PEM bundle. |
| `DB_POOL_SIZE` | No | `10` | mysql2 connection pool size (1–50). |
| `TRUST_PROXY_HOPS` | No | `1` in production, else `0` | Express `trust proxy` hops for client IPs behind Render's proxy. |
| `FRONTEND_ORIGIN` | Recommended | `http://localhost:5173,http://localhost:4173` | Comma-separated browser origins allowed by CORS. `*` allows all (not recommended in production). |
| `CEREBRAS_ENABLED` | No | `false` | Set `true` (with a key) to enable the AI assistant. |
| `CEREBRAS_API_KEY` | No | — | Cerebras API key. Server-side only; a missing/blank key forces AI off. |
| `CEREBRAS_MODEL` | No | `qwen-3.8-27b` | Cerebras model used for search refinement. |
| `CEREBRAS_TIMEOUT_MS` | No | `8000` | Server-side Cerebras request timeout (1000–20000 ms). |

`.env` loading order in the API: `apps/api/.env.local`, `apps/api/.env`, then repository-root `.env` (existing environment variables win). `DATABASE_URL` is validated when used and the server exits with a clear message if it is missing at startup.

### Web (`apps/web`)

| Variable | Default | Description |
|---|---|---|
| `VITE_API_BASE_URL` | empty (same-origin `/api`) | Deployed API origin, e.g. `https://filesure-api.onrender.com`. Inlined at build time. |
| `VITE_SEARCH_DEBOUNCE_MS` | `300` | Delay before searching after typing stops (0–5000 ms). |
| `VITE_SEARCH_TIMEOUT_MS` | `12000` | Client timeout for search/filter/detail requests (1000–60000 ms). |
| `VITE_AI_TIMEOUT_MS` | `15000` | Client timeout for optional AI requests (1000–60000 ms). `/api/ai/status` uses a 5 s timeout. |
| `VITE_DEV_API_PROXY` | `http://localhost:4000` | Dev/preview proxy target for `/api` (local only). |

Invalid or out-of-range numeric values fall back to defaults; see `apps/web/src/lib/config.ts`.

---

## Scripts

Run from the repository root:

| Script | Purpose |
|---|---|
| `npm run dev:api` | Start the API with `tsx watch` on port 4000. |
| `npm run dev:web` | Start the Vite dev server on port 5173. |
| `npm run db:migrate` | Apply pending SQL migrations to `DATABASE_URL`. |
| `npm run import:csv -- [--file <path>] [--dry-run\|--apply]` | Validate and import the CSV. `--dry-run` is the default. |
| `npm run lint` | ESLint in both workspaces with zero warnings allowed. |
| `npm run typecheck` | TypeScript checks for API and web. |
| `npm run test` / `test:api` / `test:web` | Vitest suites (274 API + 105 web tests). |
| `npm run test:e2e` | Build web and run the 19 Playwright Chromium tests. |
| `npm run build` | Build API (`tsup`) and web (`vite build`). |
| `npm run check` | `lint` → `typecheck` → `test` → `build`. |

---

## API overview

Full request/response contracts, match types and error codes: [`docs/api.md`](docs/api.md).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/live` | Process liveness (`200` while the API is accepting requests; no database call; used by Render's deploy health check). |
| `GET` | `/api/health` | Database readiness (`200` up / `503` degraded). |
| `GET` | `/api/ai/status` | `{ data: { enabled, provider } }` — never exposes credentials. |
| `POST` | `/api/ai/search-assist` | Optional refinement suggestions for an explicit user click; no company records. |
| `GET` | `/api/companies/search` | Ranked, paginated search across name, previous name and number. |
| `GET` | `/api/companies/filters` | State/status facets with counts, total companies and live examples. |
| `GET` | `/api/companies/:id` | Full company detail including previous names and raw source row. |

Errors always use `{ "success": false, "error": { "code", "message", "details?" } }`. Default limits: **600 requests / 15 min / IP** for `/api/companies/*`; **6 requests / min / IP** plus a 200-character input cap, 220 completion-token cap and 8 s timeout for AI. Request bodies are limited to 8 KB.

### Optional AI assistant

- Enable with `CEREBRAS_ENABLED=true` and `CEREBRAS_API_KEY=<key>` in the API environment. Without both, `/api/ai/status` reports `enabled: false` and the UI hides the AI action.
- Only the raw user query (JSON-encoded and marked as data) and a controlled system prompt are sent to Cerebras. No database rows, internal IDs, credentials or unrelated user data are sent.
- The model is constrained to strict JSON `{ "suggestions": string[] }` with `reasoning_effort: "none"`, `temperature: 0.2`, `max_completion_tokens: 220`, `max_retries: 0`. Output is schema-validated and sanitized: max 5 plain search phrases (2–100 chars), no URLs/emails/markup, no 3+ digit runs or CIN-like numbers, no control/bidi characters, no duplicates or the original query.
- The AI action is only called on an explicit click (never while typing). Suggestions render in a separate panel that always shows the exact notice:

  > AI suggestions help refine your search. Company information is retrieved from our company database.

- Clicking a suggestion fills the input, immediately submits it to the normal search API, clears the panel and shows records only from the database response. `AI_DISABLED`, `AI_RATE_LIMITED`, `AI_UNAVAILABLE`, `AI_TIMEOUT` and `AI_INVALID_RESPONSE` are handled in the panel without affecting search; `AI_DISABLED` hides AI for the session.
- Automated tests mock Cerebras and make no live calls. A live smoke test is performed only after the owner configures the key and explicitly approves it (see [`docs/testing.md`](docs/testing.md#6-manual-and-live-checks)).

---

## Testing

| Suite | Location | Tests | Notes |
|---|---|---:|---|
| API unit/integration | `apps/api/tests` (Vitest + Supertest) | 274 | Config, CSV parsing/validation, importer idempotency, ranking, service, routes, security/CORS/limits, liveness/readiness probes, safe database error diagnostics, Cerebras wrapper with mocks. No DB or network. |
| Web unit/components | `apps/web/src` (Vitest + RTL, 8 files) | 105 | Pure helpers, API client, full App and AI flows, validation, dialogs, focus, error handling. Synthetic fixtures only. |
| End-to-end | `apps/web/e2e` (Playwright, 2 specs) | 19 | Real Chromium against the built app with `page.route('**/api/**')` synthetic mocks; covers desktop and mobile, search, filters, URL state, AI flows and failures. |

- E2E tests embed no CSV rows; companies used in mocks are invented (Juniper Vale, Kestrel & Pine, Oakhaven Spice, Larkspur Works).
- CI runs lint, typecheck, all Vitest suites, build and Playwright E2E with no secrets (`.github/workflows/ci.yml`).
- Details, test inventories and the Windows `ComSpec` note: [`docs/testing.md`](docs/testing.md).

---

## Deployment

Configuration is ready for the target topology:

- **Database:** TiDB Cloud (MySQL-compatible, TLS). Migrations and the CSV import are run manually from a trusted operator machine; they are never committed with credentials or run automatically on deploy.
- **API:** Render Blueprint [`render.yaml`](render.yaml) — build `npm ci --include=dev && npm run build -w @filesure/api`, start `npm run start -w @filesure/api`, health check `/api/live` (DB-independent liveness; `/api/health` reports database readiness).
- **Web:** Vercel [`vercel.json`](vercel.json) — root build of `@filesure/web`, output `apps/web/dist`, with `VITE_API_BASE_URL=https://filesure-api.onrender.com`. Render's `FRONTEND_ORIGIN` allows `https://filesure-five.vercel.app`.
- **AI:** disabled by default in `render.yaml`; enable only with the key set in Render and after explicit approval for the live smoke test.

Step-by-step instructions, verification commands, enablement/rollback and troubleshooting: [`docs/deployment.md`](docs/deployment.md).

**Deployment status (2026-12-27):**

| Piece | Live URL / status |
|---|---|
| Web app (Vercel) | https://filesure-five.vercel.app |
| API (Render, Singapore) | https://filesure-api.onrender.com |
| API liveness | https://filesure-api.onrender.com/api/live → `200 {"status":"ok"}` |
| API database readiness | https://filesure-api.onrender.com/api/health → `200 {"status":"ok","database":"up"}` |
| Database (TiDB Cloud Starter, AWS Singapore) | `filesure` migrated; 600 companies and 90 aliases imported; idempotent re-apply reported 600 unchanged / 90 aliases unchanged |
| Filters check | `/api/companies/filters` → 600 companies, 10 states, 4 statuses |
| AI assistant | Disabled (`/api/ai/status` → `{"data":{"enabled":false,"provider":null}}`); live smoke pending key + explicit approval |
| Browser smoke | Headless Chromium search for “Chandika Textiles Private Limited” returned ranked exact-name matches with no console or network errors |

---

## Dataset and licensing

- The raw CSV (`companies.csv` / `data/source/companies.csv`) is **gitignored** and not committed. Filesure's public disclaimer states its data may not be redistributed without explicit permission; no written redistribution permission was available when this repository was prepared.
- The audit in [`docs/data-audit.md`](docs/data-audit.md) records verified facts only: 600 rows, 7 columns, 600 unique company numbers, 424 distinct current names, 90 previous names, 10 states, 4 statuses, SHA-256 checksum. See [`data/source/README.md`](data/source/README.md) for placement and import commands.
- Test fixtures are hand-written synthetic records; no raw rows or raw-derived fixtures are committed.
- The UI footer carries the disclaimer that company details are shown as recorded in the supplied dataset and may not reflect the latest official records; verify with official sources before making decisions.
- Filesure brand assets belong to their respective owner.

---

## AI conversation transcripts

Actual, unedited conversation exports belong in [`ai-chats/`](ai-chats/README.md). No transcripts have been fabricated or reconstructed in this repository. The repository owner exports them with a chat export extension, reviews them for secrets and adds share links in `ai-chats/README.md`.

---

## Project status and remaining steps

See [`PROJECT_PLAN.md`](PROJECT_PLAN.md) for scope, decisions, requirement traceability and remaining work. In short:

- [x] Dataset audit, monorepo scaffold, API, database schema and idempotent importer
- [x] Search UI, accessibility/responsive states, optional AI assistant
- [x] Automated verification: 274 API tests, 105 web tests, 19 Playwright E2E tests, lint, typecheck, builds
- [x] CI, Render/Vercel configs, deployment/testing/API/architecture docs
- [x] Pushed to the [public GitHub repository](https://github.com/Soumya-Subhra-Datta/FileSure) (`main`)
- [x] Provisioned TiDB Cloud, Render and Vercel; ran production migrations/import and verified live search end to end
- [ ] Enable Cerebras with the owner-configured key and run the approved live smoke test
- [ ] Add user-exported AI chat transcripts to `ai-chats/`

### Scope notes

- Search ranking currently loads the state/status-filtered candidate set into the API and ranks it in memory. That is deliberate and simple for 600 rows; a much larger dataset should move pre-filtering into SQL or a dedicated search index behind the existing repository boundary.
- Rate limits use the default in-memory store and apply per API instance.
- Render's free tier spins down when idle, so the first request can be slower.
- On Windows machines with a broken `ComSpec` environment variable, root npm scripts may fail silently or crash; set `$env:ComSpec = 'C:\Windows\System32\cmd.exe'` in that shell session (see [`docs/testing.md`](docs/testing.md#windows-note--comspec)).

---

## Documentation index

- [`docs/architecture.md`](docs/architecture.md) — components, data model, normalization, ranking, AI guardrails, frontend architecture, security.
- [`docs/api.md`](docs/api.md) — endpoints, request/response examples, match types, error codes, rate limits.
- [`docs/deployment.md`](docs/deployment.md) — TiDB Cloud, migrations/import, Render, Vercel, Cerebras enablement, post-deploy checks, troubleshooting.
- [`docs/testing.md`](docs/testing.md) — test suites, commands, CI, live smoke checklist.
- [`docs/data-audit.md`](docs/data-audit.md) — verified audit of `companies.csv`.
- [`data/source/README.md`](data/source/README.md) — dataset placement and checksum.
- [`ai-chats/README.md`](ai-chats/README.md) — transcript export policy and link table.
- [`PROJECT_PLAN.md`](PROJECT_PLAN.md) — plan, decisions, requirement traceability and open items.
