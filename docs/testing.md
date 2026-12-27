# Testing guide

The repository has three automated test layers. None of them needs a database, a Cerebras key or network access: API tests inject fakes/mocks, web unit tests stub `fetch`, and Playwright answers every `/api/**` request with synthetic data.

## 1. Commands

Run from the repository root (Node ≥ 20.19):

| Command | What it runs |
|---|---|
| `npm run lint` | ESLint across both workspaces, zero warnings allowed. |
| `npm run typecheck` | `tsc --noEmit` for API and web (web includes `e2e`). |
| `npm run test` | API Vitest (274 tests, 10 files) + web Vitest (105 tests, 8 files). |
| `npm run test:api` / `npm run test:web` | One workspace's Vitest suite. |
| `npm run build` | API `tsup` bundle (`dist/server.js`, `dist/migrate.js`, `dist/import-csv.js`) + web `tsc --noEmit && vite build`. |
| `npm run check` | `lint` → `typecheck` → `test` → `build` (the same gate as CI, without Playwright). |
| `npm run test:e2e` | Builds the web app and runs Playwright Chromium against `vite preview` on port 4173. |
| `npm run test:e2e -- --list` | Lists the Playwright tests without running them. |

First-time browser setup on a new machine:

```bash
npx playwright install chromium
# Linux CI additionally needs system libraries:
npx playwright install --with-deps chromium
```

### Windows note — `ComSpec`

Playwright starts the Vite preview server through the platform shell. On Windows, Node uses the `ComSpec` environment variable for that. If `ComSpec` is missing or points to a directory instead of `cmd.exe`, nested npm scripts can exit silently or crash. `apps/web/playwright.config.ts` repairs this for the Playwright process itself, but nested `npm run ...` scripts spawn their own shell first. If root scripts fail silently or exit with `-1073740791` on Windows, run once in the current PowerShell session:

```powershell
$env:ComSpec = 'C:\Windows\System32\cmd.exe'
npm run check
npm run test:e2e
```

CI (`ubuntu-latest`) is not affected.

---

## 2. API suite — 274 tests / 10 files

Location: `apps/api/tests`. Runner: Vitest with Supertest against `createApp(...)` using an in-memory fake `CompanyService` or fake repository and a fake `SearchAssistant`; rate limits are disabled or customised through `createApp({ rateLimits })`.

| File | Tests | Coverage highlights |
|---|---:|---|
| `config.test.ts` | 38 | Zod env parsing, defaults, boolean parsing, `CEREBRAS_ENABLED` requiring a non-empty key, origin splitting, production `trust proxy` default, invalid values rejected. |
| `normalize.test.ts` | 24 | Unicode/apostrophe/ampersand normalization, canonical legal suffixes, core extraction, legal-suffix typo stripping guards (`ced`, `pet` remain), Damerau-Levenshtein, company-number detection. |
| `csv.test.ts` | 38 | Header validation, BOM/quoted fields, row field count, company-number format, real dates, capital validation, blank-row skip vs failed row, duplicate and conflicting company numbers, alias normalization, raw row preservation. |
| `import.service.test.ts` | 11 | Dry-run without a DB and database-backed dry-run rollback with zero writes, apply inserts companies and aliases, idempotent second apply reports everything unchanged, updates, alias add/replace/remove, failed-row abort, `import_runs` audit row, transaction rollback on error. Uses an in-memory fake `mysql2` pool. |
| `rank.test.ts` | 24 | Stage ordering: exact/partial company number, exact current vs previous name, canonical suffix forms, partial/prefix token matching, fuzzy typo matches, fuzzy guards rejecting weak matches, current fuzzy outranking previous fuzzy, dedupe per company, deterministic ties. |
| `companies.service.test.ts` | 18 | Query validation (empty, short, >200, control characters), legal-suffix-only hint, state/status filter validation and cache, ranking before pagination, page/limit slicing, out-of-range pages, details lookup and not-found, `tookMs`. |
| `app.test.ts` | 40 | Liveness up with DB down, health up/down with safe diagnostic log, Helmet/CORS allow/deny and no-Origin requests, 8 KB body limit, invalid JSON, not-found and error envelopes, rate limit headers/429s, AI status shape, route validation. |
| `diagnostics.test.ts` | 4 | Safe database error-code extraction: direct code, nested `cause` chain, rejection of message-like/credential-like codes, missing/primitive/cyclic errors. |
| `ai.routes.test.ts` | 31 | `POST /api/ai/search-assist` body validation, query-length/character rules, disabled assistant, success shape, provider errors mapped to safe codes, rate limiting, no records in responses. |
| `cerebras.service.test.ts` | 46 | SDK wrapper with a mock client: model/messages/parameters never include DB or secrets, exact system prompt, JSON schema and `max_completion_tokens`/`max_retries` settings, `sanitizeSuggestions` (CIN-like numbers, digit runs, URLs/markup, control/bidi chars, duplicates, original query, length limits, max 5), error mapping for 401/403/429/5xx/timeouts/network/empty/invalid JSON. |

No test contacts TiDB Cloud or Cerebras. The real `@cerebras/cerebras_cloud_sdk` package is only instantiated when the API process has a real key and `CEREBRAS_ENABLED=true`.

---

## 3. Web unit and component tests — 105 tests / 8 files

Location: `apps/web/src`. Runner: Vitest + jsdom + Testing Library (`@testing-library/react`, `user-event`, `jest-dom`).

| File | Tests | Coverage highlights |
|---|---:|---|
| `lib/config.test.ts` | 5 | API base URL normalization, integer bounds/fallbacks for debounce and timeouts. |
| `lib/format.test.ts` | 6 | INR formatting (Indian digit grouping), date formatting, result-range labels. |
| `lib/match.test.ts` | 15 | Match-type metadata/labels/badges and tone mapping. |
| `lib/pagination.test.ts` | 6 | Page list with ellipses, boundary pages, disabled previous/next logic. |
| `lib/search-query.test.ts` | 12 | Mirrored query validation (empty/invalid/short/long/valid), control characters, AI eligibility (`canAssistQuery`). |
| `lib/api.test.ts` | 17 | URL building, timeout/abort handling, error envelope parsing, network/unexpected errors, AI and company endpoint wrappers. |
| `App.test.tsx` | 28 | Idle workspace/examples, debounced search, filter options and reset, pagination, URL sync and deep links, details dialog fetch/focus trap/Escape/overlay/close, validation panels, no-results and legal-suffix tips, loading skeletons, search error + retry, clear behavior, long input. |
| `App.ai.test.tsx` | 16 | AI status hidden on failure/disabled, action eligibility rules, no AI calls while typing, explicit request → suggestions panel with exact notice → apply runs search API before records, empty suggestions, panel reset on edit, dismiss focus, rate-limit (no retry), timeout, provider unavailable + retry, invalid response, `AI_DISABLED` fallback, same-query suggestion re-search. |

Fixtures in `src/test/fixtures.ts` and `src/test/app-helpers.ts` are hand-written synthetic companies and API spies; no rows from the supplied CSV are embedded in tests.

---

## 4. End-to-end tests — 19 tests (Chromium)

Location: `apps/web/e2e`. Runner: Playwright (`@playwright/test`), configured in `apps/web/playwright.config.ts` (Chromium desktop project, `vite preview` on port 4173, HTML report + list reporter, retries only in CI).

`e2e/helpers.ts` installs `page.route('**/api/**', ...)` handlers for status, filters, search and AI assist using synthetic companies (**Juniper Vale**, **Kestrel & Pine**, **Oakhaven Spice**, **Larkspur Works**). The controller records search and AI request queries so tests can prove when calls happen and when they do not.

| Spec | Tests | Coverage |
|---|---:|---|
| `search.spec.ts` | 11 | Idle workspace with examples/features/disclaimer and zero API calls beyond initial options/status; example search + copy company number + details dialog; filter retry on options failure; debounce coalescing; previous-name and partial-number search; fuzzy badge; pagination/filter reset/URL restore; local validation of short, overlong and symbol-only input; no-results and suffix-only tips + focus return; loading skeletons → error → retry; mobile viewport without horizontal overflow and usable dialog. |
| `ai-assist.spec.ts` | 8 | AI hidden when disabled; single secondary action and zero AI calls while typing; full apply flow with exact notice, no records before apply, search call after apply, focus on results; empty suggestions neutral note; editing query clears panel without new AI call; 429 handling without retry and focus return on dismiss; provider failure + Try again; `AI_DISABLED` switches AI off and manual search keeps working. |

Playwright tests do not require any environment variables or secrets. They run against the built static app; Vite's preview proxy is never hit because all `/api/**` routes are intercepted in the browser.

---

## 5. CI

`.github/workflows/ci.yml` runs on pushes to `main` and pull requests on `ubuntu-latest`:

1. `npm ci` (Node 22, npm cache)
2. `npm run lint`
3. `npm run typecheck`
4. `npm run test`
5. `npm run build`
6. `npx playwright install --with-deps chromium`
7. `npm run test:e2e`
8. Uploads `apps/web/playwright-report/` as an artifact on failure.

No secrets are referenced by CI. Deployments are handled separately by Render (Blueprint from `render.yaml`) and Vercel (from `vercel.json`); see [`deployment.md`](deployment.md).

---

## 6. Manual and live checks

These are deliberately **not** part of automated tests and require explicit approval/credentials:

- **Database migration and import against TiDB Cloud:** run by the operator following [`deployment.md`](deployment.md), verifying dry-run/apply counts and a second apply reporting 600 unchanged rows.
- **Live Cerebras smoke test:** only after the repository owner configures `CEREBRAS_API_KEY` in Render and explicitly approves a live call. Suggested controlled check:
  1. `GET /api/ai/status` returns `enabled: true, provider: "cerebras"`.
  2. From the deployed UI, search for a misspelled or partial synthetic-style query that yields no results, click **Improve my search with AI** once, confirm the panel shows the exact notice and at most 5 short phrase suggestions (no company numbers, statuses or records).
  3. Click one suggestion and confirm the resulting company cards come from `GET /api/companies/search` (browser network tab) and are real database matches.
  4. Check Render logs show no API key values; verify no database data is sent to Cerebras.
  5. Temporarily disable AI (`CEREBRAS_ENABLED=false`) and confirm search still works and the AI action disappears.
- **Post-deployment HTTP checks** (health, CORS, search, filters, AI disabled/enabled) are listed in [`deployment.md`](deployment.md).
