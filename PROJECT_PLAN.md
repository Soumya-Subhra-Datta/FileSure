# Project plan — Filesure Company Search

_Last updated: 2026-12-27_

## 1. Objective

Build and ship a production-quality company-search platform for the supplied Filesure.in dataset:

- A typo-tolerant search workspace over **current name, previous name and company number** with state/status filters, clear match reasons and complete loading/empty/error states.
- A secure, tested Node/TypeScript API backed by **TiDB Cloud**, with audited, idempotent ingestion from the supplied `companies.csv`.
- An optional **Cerebras-powered “Improve my search with AI”** assistant that only suggests search refinements. TiDB and the existing search API remain the sole authority for company records.
- Automated tests, docs, CI, public GitHub repository and live deployment on Vercel + Render.

## 2. Status at a glance

| Phase | Status | Evidence |
|---|---|---|
| 1. Dataset audit | ✅ Complete | [`docs/data-audit.md`](docs/data-audit.md); checksum and counts verified on the supplied CSV. |
| 2. Monorepo scaffold & tooling | ✅ Complete | npm workspaces, TypeScript, ESLint, Git ignore rules, env examples, lockfile. |
| 3. Database schema & importer | ✅ Complete (live) | Migrations `001`–`003`; importer CLI with dry-run/apply, transaction and audit log; 49 tests across `csv.test.ts` and `import.service.test.ts`. Remote TiDB migration applied 3 migrations; dry-run planned 600 inserts and 90 aliases; first apply inserted 600 companies + 90 aliases; second apply reported 600 unchanged / 90 aliases unchanged (SHA-256 `fad7d590…a572e09`). |
| 4. Core API | ✅ Complete | Express app, search service, ranking, filters, details, `/api/live` liveness and `/api/health` readiness with safe error diagnostics, security/CORS/rate limits, structured errors; 274 API tests total. |
| 5. Core web workspace | ✅ Complete | React/Vite/Tailwind UI with search, filters, pagination, URL sync, details dialog, validation, loading/no-results/error states, responsive design. |
| 6. Optional Cerebras assistant | ✅ Complete (code/tests) | Server-side SDK wrapper, `POST /api/ai/search-assist`, `GET /api/ai/status`, guarded UI flow, strict notice; mocked tests cover success and every failure type. Live smoke pending key + approval. |
| 7. Browser E2E | ✅ Complete | 19 Playwright Chromium tests passing against synthetic mocked API. |
| 8. Docs, CI, hosting configs | ✅ Complete | README, architecture, API, deployment, testing docs; `render.yaml`, `vercel.json`, `.github/workflows/ci.yml`. |
| 9. Git history | ✅ Pushed to GitHub | Base platform (`10fb700`), Cerebras assistant (`23f20e9`) and deployment fixes through `81ffea9`; pushed to `main` at https://github.com/Soumya-Subhra-Datta/FileSure. |
| 10. Cloud deployment | ✅ Complete | Web https://filesure-five.vercel.app · API https://filesure-api.onrender.com · TiDB Cloud Starter (AWS Singapore) migrated and imported. `/api/live` and `/api/health` return 200, filters show 600 companies, CORS allows the Vercel origin, and a live browser search for “Chandika Textiles Private Limited” returned ranked matches with no console errors. See [`docs/deployment.md`](docs/deployment.md). |
| 11. Live Cerebras smoke | ⏳ Pending key + explicit approval | Procedure in [`docs/testing.md`](docs/testing.md#6-manual-and-live-checks). |
| 12. AI chat transcripts | ⏳ Pending user exports | Policy and placeholders in [`ai-chats/README.md`](ai-chats/README.md). |

## 3. Scope and deliverables

### Base platform

- [x] Audit supplied CSV (no fabricated fields/statistics); document checksum, schema, duplicates and quality observations.
- [x] Copy CSV locally to `data/source/companies.csv` (gitignored); keep original untouched.
- [x] Create SQL migrations for `companies`, `company_aliases`, `import_runs`, `schema_migrations`.
- [x] Implement strict CSV parser: BOM, quoted fields, header check, type/date/integer validation, exact duplicate skip, conflicting company-number failure.
- [x] Implement idempotent importer CLI (`--dry-run` default, `--apply`) with transaction, compare-before-write and `import_runs` audit.
- [x] Implement `GET /api/companies/search`, `/filters`, `/:id` and `/api/health` with structured error envelopes.
- [x] Implement ranking: exact number → partial number; exact current name → exact previous name → canonical current/previous name → core/partial name → guarded fuzzy; dedupe per company; rank before pagination.
- [x] Legal-suffix normalization/canonicalization and guarded typo stripping in queries.
- [x] Build responsive, accessible search workspace with official Filesure branding, idle examples/features, filters, result cards, match badges, status badges, copyable company number, pagination, details dialog, footer disclaimer.
- [x] Cover all UI states: initial/idle, loading skeletons, empty/no results, legal-suffix-only tip, validation (short/overlong/symbol/control), API errors with retry, filter/examples errors, stale response protection, timeouts, long input.
- [x] URL sync for shareable `q`, `state`, `status`, `page` and recovery from invalid deep links.

### Optional Cerebras assistant

- [x] Use official `@cerebras/cerebras_cloud_sdk` server-side only; default model `qwen-3.8-27b`, env `CEREBRAS_API_KEY`, `CEREBRAS_MODEL`, `CEREBRAS_ENABLED`.
- [x] `POST /api/ai/search-assist` returning only validated, sanitized suggestion phrases; `GET /api/ai/status`.
- [x] Controlled system prompt; send only user query + prompt; no database rows/credentials/internal IDs.
- [x] Strict JSON schema output, Zod validation, sanitizer (max 5, length/pattern/digit/CIN/URL/markup/control-character filters, dedupe, exclude original).
- [x] Never invent or display company records from AI output; suggestions must be applied and submitted to the search API before records appear.
- [x] UI: secondary “Improve my search with AI” action near search/no-results, explicit click only (no per-keystroke calls), compact loading, separate amber suggestions panel with the exact notice.
- [x] Cost/safety controls: 6 requests/min/IP, 8 s server timeout (0 retries), 15 s client timeout, 200-char input cap, 220 completion tokens, disabled-by-default, graceful 401/429/outage/timeout/invalid/disabled handling.
- [x] Core search fully functional without Cerebras; `.env.example`, `.gitignore`, README, architecture/deployment/testing docs updated; tests mock Cerebras.
- [ ] Live smoke test after owner configures key and explicitly approves.

### Quality deliverables

- [x] API tests: 274 passing / 10 files (Vitest + Supertest).
- [x] Web unit/component tests: 105 passing / 8 files (Vitest + RTL).
- [x] Playwright E2E: 19 passing (Chromium; mocked synthetic API).
- [x] Lint, typecheck and production builds pass across workspaces.
- [x] CI workflow (GitHub Actions) runs lint, typecheck, tests, build and Playwright E2E with no secrets.
- [x] Render Blueprint + Vercel config + deployment runbook.
- [x] Public GitHub repository push: https://github.com/Soumya-Subhra-Datta/FileSure (`main`).
- [x] Live deployment on Render + Vercel with TiDB migrations/import and end-to-end verification (https://filesure-five.vercel.app · https://filesure-api.onrender.com).
- [ ] User-exported AI chat transcripts added under `ai-chats/`.

## 4. Key architecture decisions

| Decision | Rationale / consequence |
|---|---|
| npm workspaces monorepo (`apps/api`, `apps/web`) | Shared tooling and lockfile; independent deploy commands for Render and Vercel; root convenience scripts. Node ≥ 20.19, `"type": "module"`. |
| TiDB Cloud via `mysql2/promise` with TLS 1.2+ | Managed MySQL-compatible database; connection URL drives host/port/user/password/database; `DB_SSL_CA` supports private CAs. |
| `companies` + `company_aliases` + `import_runs` + `schema_migrations` | Company number is the stable unique key; previous names are aliases; raw CSV row preserved as JSON for audit; import history retained. |
| Compare-before-write importer in a single transaction | Dry-run and apply share logic; exact reruns are no-ops; failed rows abort before DB writes. |
| Search ranking in API over filtered candidates | At 600 rows this is deterministic, simple and avoids approximate SQL matching; ranking happens before pagination; repository boundary allows future DB-side prefiltering/search index. |
| Ranking tiers + fuzzy guard | Exact number and exact current name rank first; previous-name matches are distinguishable; guarded Damerau-Levenshtein/Fuse matching avoids noisy typo hits; current fuzzy always outranks previous fuzzy. |
| Legal-suffix handling in shared `normalize.ts` | Import and query time use the same rules; typo stripping for suffixes is guarded so ordinary words like `ced`/`pet` survive. |
| Server-rendered metadata for match reasons | Each result carries `match.type`, `label`, `field`, `score`, `matchedValue`; the UI explains why every card matched. |
| Frontend owns q/filters/page and syncs URL with `replaceState` | Shareable/reload-safe state without a router dependency; obsolete requests aborted and stale state hidden by request key. |
| AI as an optional, isolated subsystem | Server-side SDK wrapper + query validation + strict JSON schema + Zod/sanitize; AI endpoint has zero database access; UI only applies suggestions through the search API. Disabled by default. |
| AI panel always shows exact notice | Satisfies transparency requirement regardless of provider message/empty results: “AI suggestions help refine your search. Company information is retrieved from our company database.” |
| Separate amber AI surface; dedicated `AiAssistPanel` | Makes unverified suggestions visually distinct from authoritative white result cards. |
| Render Blueprint + Vercel `vercel.json` + GitHub Actions | Reproducible deploys and zero-secret CI. Migrations/imports are deliberate operator steps, not automatic deploys. |
| Raw CSV and secrets excluded from Git | Dataset redistribution permission unverified; `.gitignore` blocks `.env*` (except examples), keys, CSV, build/test artifacts. |

## 5. Requirement traceability

| Requirement | Implementation | Verification |
|---|---|---|
| Search by current name, previous name, company number, typo-tolerant | `apps/api/src/modules/companies/{normalize,rank,companies.service}.ts` | `rank.test.ts` (24), `normalize.test.ts` (24), `companies.service.test.ts` (18), API service search flows |
| State/status filters, ranked before pagination | `companies.repository.ts`, `companies.service.ts`, `FilterBar.tsx`, `Pagination.tsx` | `companies.service.test.ts`, `App.test.tsx`, `search.spec.ts` |
| CSV audit and docs | `docs/data-audit.md` | Read-only audit; no-database CLI dry-run on the real CSV (600 valid rows, 90 aliases expected, 0 issues) |
| Migrations and idempotent dry-run/apply importer | `apps/api/migrations/*.sql`, `src/db/migrate.ts`, `src/modules/companies/{csv,import.service}.ts`, `scripts/import-csv.ts` | `csv.test.ts` (38), `import.service.test.ts` (11); live TiDB dry-run, apply (600 companies + 90 aliases) and idempotent second apply verified |
| Responsive/accessible UI; loading/empty/error/timeout/long-input states | `apps/web/src/App.tsx`, `components/*`, `hooks/*`, `index.css`, `tailwind.config.ts` | `App.test.tsx` (28), `App.ai.test.tsx` (16), E2E `search.spec.ts` (11, incl. mobile) |
| Vitest/RTL/Supertest/Playwright, lint/typecheck/build | Workspace configs, `tests/`, `src/**/*.test.ts(x)`, `e2e/*`, scripts | `npm run check` and `npm run test:e2e` all green (recorded below) |
| Cerebras via official SDK, env + endpoint | `src/services/cerebras.service.ts`, `src/routes/ai.routes.ts`, `src/config/env.ts` | `cerebras.service.test.ts` (46), `ai.routes.test.ts` (31), `config.test.ts` |
| AI never invents/overrides company records; suggestions unverified and require search API | Prompt, schema, sanitizer, suggestion-only response; `App.tsx` apply flow triggers `/api/companies/search` | `cerebras.service.test.ts`, `ai.routes.test.ts`, `App.ai.test.tsx`, `ai-assist.spec.ts` (8) |
| Send only query + controlled system prompt; no DB dump/secrets | `suggest()` message construction; AI route has no repository dependency | `cerebras.service.test.ts` request-construction tests; `ai.routes.test.ts` asserts repo not called |
| Secondary AI action near search/no-result; compact loading; distinct panel; exact notice | `SearchForm.tsx`, `NoResultsState.tsx`, `AiAssistButton.tsx`, `AiAssistPanel.tsx`, dedupe logic in `App.tsx` | `App.ai.test.tsx`, `ai-assist.spec.ts` |
| No per-keystroke AI; timeouts; limits; rate limiting; graceful failures; works without AI | `useAiAssist.ts`, `rateLimits.ts`, `cerebras.service.ts`, `AiAssistPanel.tsx`, disabled states | `App.ai.test.tsx`, `ai-assist.spec.ts`, `ai.routes.test.ts`, `cerebras.service.test.ts` |
| Tests mock Cerebras; live smoke only after approval | Fake `CerebrasClientLike`; E2E `page.route`; manual live checklist | Test files; [`testing.md`](docs/testing.md#6-manual-and-live-checks) |
| Update env examples, `.gitignore`, README, docs, plan; separate AI commit | `.env.example` files, `.gitignore`, `README.md`, `docs/*`, this file, Git history | `git log` (feature commits plus deployment fixes, pushed to GitHub); docs review |
| Never ask for secrets in chat; approval before destructive/production-credential actions | No secrets committed or requested; docs direct secrets to local `.env`/Render dashboard; approval gates documented | This file, README, [`deployment.md`](docs/deployment.md) |
| AI chat transcripts exported by user, never fabricated | `ai-chats/README.md` explicitly reserves folder; placeholders only | Folder contents |

## 6. Verification record

Run locally on 2026-12-26 (Windows, Node v22.22.2, npm 10.9.7):

| Command | Result |
|---|---|
| `npm run lint` | Pass (API + web, `--max-warnings=0`) |
| `npm run typecheck` | Pass (API + web) |
| `npm run test` | Pass — API 274/274 tests (10 files); web 105/105 tests (8 files) |
| `npm run build` | Pass — API `tsup` bundles; web Vite build (1,774 modules; JS 290.62 kB / gzip 88.24 kB; CSS 41.39 kB / gzip 10.48 kB) |
| `npm run test:e2e` | Pass — 19/19 Chromium tests |
| `npm run import:csv -- --file data/source/companies.csv --dry-run` | Pass (no DB configured) — 600 valid rows, `wouldImportRows: 600`, 0 failed/skipped, `dbCompared: false`, SHA-256 `fad7d590…a572e09`; 90 aliases expected once run with a database |

Live deployment verification (2026-12-27):

| Check | Result |
|---|---|
| Remote TiDB migrations | `Migrations complete. Applied: 3, already applied: 0.` |
| Remote dry-run | `validRows: 600`, `wouldImportRows: 600`, aliases inserted 90, 0 issues, `dbCompared: true`, SHA-256 `fad7d590…a572e09` |
| First `--apply` | `insertedRows: 600`, aliases inserted 90, 0 failed |
| Second `--apply` | `unchangedRows: 600`, aliases unchanged 90, `insertedRows: 0`, `updatedRows: 0` |
| Render `/api/live` / `/api/health` | `200 {"status":"ok"}` / `200 {"status":"ok","database":"up"}` |
| Render `/api/companies/filters` | `200`, `totalCompanies: 600`, 10 states, 4 statuses |
| Render `/api/ai/status` | `200 {"data":{"enabled":false,"provider":null}}` |
| Search API checks | Exact current name “Chandika Textiles Private Limited” → 5 matches; previous name “Everline Foods Pvt Ltd” → Quillon Agro India Private Limited; company number `U63241UP2023PTC100000` → exact match; typo “Chandika Textls” → fuzzy matches |
| CORS | `OPTIONS` and `GET` from `https://filesure-five.vercel.app` allowed (`204` / `200` with `access-control-allow-origin`) |
| Live browser smoke | Headless Chromium on https://filesure-five.vercel.app: filters populated (600 companies), search returned ranked exact-name results and company number with no console errors or failed requests |

Not yet executed (require owner credentials/approval):

- Live Cerebras call and smoke test.

Repository pushed to https://github.com/Soumya-Subhra-Datta/FileSure (`main`, latest deployment config commit `81ffea9`).

## 7. Remaining tasks and ownership

| Task | Status | Owner | Notes |
|---|---|---|---|
| Provision TiDB Cloud and run migrations/import | ✅ Done | Owner + agent | 3 migrations applied; 600 companies + 90 aliases imported; idempotent second apply unchanged. |
| Deploy API to Render | ✅ Done | Owner + agent | https://filesure-api.onrender.com live; `/api/live` and `/api/health` return 200; `FRONTEND_ORIGIN` set to the Vercel origin in `render.yaml`. |
| Deploy web to Vercel | ✅ Done | Owner + agent | https://filesure-five.vercel.app live with `VITE_API_BASE_URL=https://filesure-api.onrender.com`; live browser search verified. |
| Live Cerebras smoke test | ⏳ Pending | Owner + agent | Key configured in Render only + explicit approval; follow [`testing.md`](docs/testing.md#6-manual-and-live-checks). |
| Export AI chat transcripts | ⏳ Pending | Owner | Add real unedited exports to `ai-chats/` with share links; review for secrets before publishing. |
| Update README with live URLs and status | ✅ Done | Agent | Live URLs, deployment status and verification record updated on 2026-12-27. |

## 8. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Raw CSV licensing/redistribution | Public repo could violate Filesure disclaimer | CSV gitignored; synthetic fixtures only; README and `data/source/README.md` explain why and how to supply it locally. |
| Secrets exposed in repo/chat/logs | Credential compromise / cost | No secrets requested in chat; `.env*` ignored except examples; server-only env; error mapper returns safe messages; AI key never in responses; docs say rotate if exposed. |
| Hallucinated AI “companies” shown as real | User trust/accuracy | AI endpoint has no DB access; structured output limited to short phrase suggestions; sanitizer strips numbers/URLs/etc.; suggestions are visually separate/unverified and must be applied through the search API; tests assert no records before apply and no repo calls from AI route. |
| AI cost spikes or abuse | Unexpected billing/outage of AI UX | Disabled by default; click-only; 6/min/IP rate limit; 200-char input; 220-token completion cap; 8 s timeout; zero retries; graceful errors; easy kill switch via `CEREBRAS_ENABLED=false`. |
| AI provider outage / bad key | Feature unavailable | Core search independent; `AI_UNAVAILABLE`/`AI_TIMEOUT`/`AI_RATE_LIMITED` panel errors with retry/dismiss; `AI_DISABLED` hides AI. |
| Free-tier cold starts / in-memory rate limits | First request slower; limits per instance | Documented in README/deployment; upgrade or shared store is a scaling follow-up. |
| Dataset growth beyond in-memory ranking | Ranking latency grows | Repository/service boundary; move prefiltering into SQL or search index if dataset expands significantly. |
| Windows `ComSpec` environment bug | Root npm scripts fail locally | Playwright config self-heals; documented PowerShell fix; CI on Ubuntu unaffected. |
| TiDB connectivity issues (TLS/encoding) | API 503 / failed migration | `/api/health` degraded signal; strict env validation; docs cover percent-encoding, TLS CA and troubleshooting. |

## 9. Out of scope / future enhancements

- Multi-user accounts, saved searches and admin UI for imports (not in the brief).
- Server-side rendering or an SEO landing-page system (single-page workspace with shareable query params is sufficient).
- Multi-value previous names (the supplied `old_name` column holds a single value; schema supports multiple aliases for future data).
- Shared distributed rate-limit store (single Render instance).
- Live monitoring/analytics (no tracking scripts included; provider dashboards/logs cover operations).

## 10. Working agreements

- Never paste API keys, database passwords or access tokens into chat, code, docs or commits. Configure them in local `.env` files or platform dashboards.
- Ask for explicit approval before destructive actions (dropping data, forcing pushes) or operations using production credentials (remote migration/import, deployment, live Cerebras calls).
- AI chat transcripts are supplied by the user from real exports; the repository never fabricates or reconstructs them.
