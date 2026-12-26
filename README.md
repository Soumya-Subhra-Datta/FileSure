# Filesure — Company Search

A company-search workspace for the supplied Filesure.in dataset. Search across current company names, previous names and company numbers with typo tolerance, state/status filters, transparent match reasons and shareable result URLs.

## Highlights

- Typo-tolerant, ranked search across current names, previous names and company numbers.
- State and status filters, pagination, URL sync, match-reason badges, copyable company numbers and an accessible company-details dialog.
- Complete UI states: idle guidance with live examples, loading skeletons, no-results tips, local query validation, API errors with retry and stale-response protection.
- Express + TypeScript API backed by TiDB Cloud (MySQL-compatible) with Helmet, CORS allowlist, rate limits and structured errors.
- Audited, idempotent CSV ingestion with migrations, transactional dry-run/apply and an `import_runs` log.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 7, Tailwind CSS 3, Lucide, Fontsource variable fonts |
| Backend | Node.js ≥ 20.19, TypeScript, Express 5, Zod, mysql2, csv-parse, Fuse.js |
| Database | TiDB Cloud over TLS |
| Tests | Vitest, Supertest, Testing Library, Playwright |

## Quick start

1. Install dependencies: `npm ci`
2. Copy `apps/api/.env.example` to `apps/api/.env` and set `DATABASE_URL`.
3. Run schema migrations and import the CSV:
   - `npm run db:migrate`
   - `npm run import:csv -- --file data/source/companies.csv --dry-run`
   - `npm run import:csv -- --file data/source/companies.csv --apply`
4. Start the API and web app in separate terminals:
   - `npm run dev:api` (http://localhost:4000)
   - `npm run dev:web` (http://localhost:5173, proxy to `/api` on port 4000)

The raw CSV is not committed; place it at `data/source/companies.csv` (see [`data/source/README.md`](data/source/README.md) and [`docs/data-audit.md`](docs/data-audit.md)).

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev:api` / `npm run dev:web` | Start API / web dev servers. |
| `npm run db:migrate` | Apply pending SQL migrations. |
| `npm run import:csv -- [--file <path>] [--dry-run\|--apply]` | Validate and import the CSV (dry-run by default). |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript checks. |
| `npm run test` | API and web Vitest suites. |
| `npm run test:e2e` | Build web and run Playwright Chromium tests with mocked APIs. |
| `npm run build` | Build API (`tsup`) and web (`vite build`). |
| `npm run check` | Lint, typecheck, tests and build. |

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Liveness and database connectivity. |
| `GET` | `/api/companies/search` | Ranked, paginated search. |
| `GET` | `/api/companies/filters` | State/status facets, total and live examples. |
| `GET` | `/api/companies/:id` | Company detail with previous names and raw source row. |

## Dataset and licensing

The raw `companies.csv` is gitignored and not committed. Filesure's public disclaimer states its data may not be redistributed without explicit permission. Test fixtures are synthetic; no raw rows are embedded in tests. Verify company details with official sources before making decisions.
