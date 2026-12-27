# Architecture overview

Filesure Company Search is an npm-workspaces monorepo with two deployable apps:

```text
┌─────────────────────────────┐        ┌───────────────────────────────────────┐
│  apps/web — React + Vite    │  HTTPS │  apps/api — Express 5 + TypeScript    │
│  Vercel static hosting      │ ─────▶ │  Render web service                   │
│                             │  /api  │                                       │
│  - search workspace UI      │        │  /api/companies/* ──▶ CompanyService  │
│  - debounce, abort, guards  │        │  /api/ai/* ─────────▶ SearchAssistant │
│  - optional AI panel        │        │  rate limits, Helmet, CORS, errors    │
└─────────────────────────────┘        └───────────────┬───────────┬───────────┘
                                                       │           │
                                         mysql2 + TLS  │           │ HTTPS (AI only)
                                                       ▼           ▼
                                             ┌─────────────────┐  ┌─────────────────┐
                                             │ TiDB Cloud      │  │ Cerebras Cloud  │
                                             │ (MySQL compat.) │  │ optional        │
                                             └─────────────────┘  └─────────────────┘
```

- **TiDB Cloud** is the sole source of company records. Nothing returned by Cerebras is ever stored or rendered as a company card.
- **Cerebras** is optional. When `CEREBRAS_ENABLED` is false (the default) or no API key is set, the assistant is disabled, `/api/ai/status` reports `enabled: false`, the UI hides the AI action, and the core search path is unchanged.
- The **browser never holds provider or database credentials**. Only `VITE_*` values are inlined into the frontend bundle; they contain no secrets.

---

## 1. Repository layout

```text
.
├── apps/
│   ├── api/
│   │   ├── migrations/            SQL schema migrations (001–003)
│   │   ├── scripts/import-csv.ts  Idempotent CSV importer CLI
│   │   ├── src/
│   │   │   ├── app.ts             createApp() composition root (injectable deps)
│   │   │   ├── server.ts          Process entry: config, DB pool, assistant, listen
│   │   │   ├── config/env.ts      Zod-validated environment loading
│   │   │   ├── db/                pool + migration runner
│   │   │   ├── middleware/        JSON error mapping, rate limiters
│   │   │   ├── modules/companies/ CSV parse, normalise, rank, repository, service, importer
│   │   │   ├── routes/            /api/companies, /api/ai routers
│   │   │   └── services/          Cerebras client wrapper + search-assistant orchestration
│   │   └── tests/                 Vitest + Supertest suites (Cerebras mocked)
│   └── web/
│       ├── e2e/                   Playwright specs with synthetic API mocks
│       ├── public/brand/          Filesure wordmark and mark (official PNGs)
│       └── src/
│           ├── App.tsx            Page state machine and URL sync
│           ├── components/        Search form, results, filters, dialogs, AI panel…
│           ├── hooks/             Debounce, search, filters, AI availability/assist, copy
│           ├── lib/               API client, validation, formatting, match helpers, config
│           └── test/              RTL helpers and synthetic fixtures
├── docs/                          Audit, architecture, API, deployment, testing
├── data/source/README.md          How to place the gitignored CSV locally
├── ai-chats/                      User-exported conversation transcripts (not fabricated)
├── render.yaml                    Render Blueprint for the API
├── vercel.json                    Vercel build config for the web app
└── .github/workflows/ci.yml       Lint, typecheck, tests, build and Playwright E2E
```

---

## 2. Data layer

### 2.1 Schema

| Table | Purpose | Keys and constraints |
|---|---|---|
| `companies` | One row per unique company. | `PRIMARY KEY (id)`; `UNIQUE (company_number)`; indexes on `(state, status)`, `name_normalized`, `name_canonical`. Stores original `name`, normalized/canonical forms, `state`, `status`, `incorporated` (DATE), `paid_up_capital_inr` (BIGINT UNSIGNED), `source_row_number`, and the complete original CSV row as JSON in `source_raw`. |
| `company_aliases` | Previous names (a company may have zero or more). | `PRIMARY KEY (id)`; `UNIQUE (company_id, alias_type, alias_normalized)`; indexes on `alias_normalized`, `alias_canonical`; FK to `companies(id) ON DELETE CASCADE`. |
| `import_runs` | Audit log of every `--apply` import. | Stores source filename/checksum, mode, row counts, `report_json`, status and timing. |
| `schema_migrations` | Migration tracking. | `version` (filename) primary key and SHA-256 `checksum`; the runner refuses to continue if an applied migration file was changed. |

All tables use `utf8mb4` with `utf8mb4_bin` collation so comparisons are deterministic and case-sensitive at the database layer; normalization is done explicitly in TypeScript. Migrations are plain SQL files in `apps/api/migrations` and are applied in filename order by `npm run db:migrate`.

### 2.2 CSV pipeline (`csv.ts`)

The parser uses `csv-parse/sync` with `bom: true` so a UTF-8 BOM, quoted fields, embedded commas and embedded newlines are handled. It enforces:

- Exact header: `company_number,name,old_name,state,incorporated,status,paid_up_capital_inr`.
- Blank rows are **skipped** and reported in `issues`; wrong column counts or invalid values are **failed** and abort the import before any database write.
- `company_number` must match `^U\d{5}[A-Z]{2}\d{4}(PTC|PLC)\d{6}$` and is kept as a string.
- `incorporated` must be a real calendar date in `YYYY-MM-DD`.
- `paid_up_capital_inr` must be a positive integer within JS safe-integer range.
- `name`, `state`, `status` are required with length limits; `old_name` is optional.

Every valid row carries both its raw field values and derived `nameNormalized`, `nameCanonical`, and (when `old_name` is present) alias normalized/canonical values.

### 2.3 Normalization (`normalize.ts`)

- `normalizeText`: NFKD decomposition, strip combining marks, lowercase, remove apostrophes, convert `&` to `and`, replace non-alphanumeric runs with spaces, collapse whitespace.
- `canonicalizeName`: applies legal-suffix canonicalization to the trailing tokens only (`pvt ltd`, `pvt limited`, `private ltd` → `private limited`; trailing `ltd` → `limited`).
- `getNameCore`: removes a trailing canonical suffix (`private limited`, `limited`, `limited liability partnership`, `llp`) for partial/fuzzy comparisons.
- `getQueryCoreTokens`: strips trailing legal-suffix tokens from a query, including common misspellings (`privat limited`, `pvt lmt`, `lted`, `ldt`, and similar). Guards on leading letters and a small explicit typo set prevent ordinary words such as `ced` or `pet` from being stripped.
- `damerauLevenshtein` / `tokenSimilarity` / `isDistinctiveClose`: edit-distance helpers used by the fuzzy guard and typo suffix handling.
- `looksLikeCompanyNumber` / `compactCompanyNumber`: classify numeric/CIN-like queries and remove spaces or punctuation.

These functions are shared by the importer and the search service, so stored normalized values and query-time normalization cannot drift apart.

### 2.4 Idempotent importer (`import.service.ts`, `scripts/import-csv.ts`)

```bash
npm run import:csv -- --file data/source/companies.csv --dry-run
npm run import:csv -- --file data/source/companies.csv --apply
```

- `--dry-run` is the default. With a database connection it opens a transaction, compares against existing rows and **rolls back**; without `DATABASE_URL` it still validates the CSV and reports what would be imported (`dbCompared: false`).
- `--apply` requires `DATABASE_URL`, runs in one transaction, locks existing rows, upserts by `company_number` (comparing every stored field including `source_raw`), replaces aliases only when they changed, writes an `import_runs` audit row, and commits. Any error rolls back.
- Path resolution accepts paths relative to either the workspace directory or the directory where `npm` was invoked (`INIT_CWD`), so documented commands work from the repository root.
- Expected result for the supplied dataset: 600 valid rows, 90 aliases, 0 skipped, 0 failed; a second apply reports 600 unchanged and 0 inserted/updated. Verified dataset facts are in [`data-audit.md`](data-audit.md).

---

## 3. Search architecture

### 3.1 Request path

1. `GET /api/companies/search` validates query params with Zod.
2. `CompanyService.search` validates query length/characters and normalized length (2–200), validates `state`/`status` against current distinct database values (cached for 60 s), then checks whether the query is legal-suffix-only.
3. The repository loads state/status-filtered candidates with aliases in one joined query (`getCandidates`).
4. `rankCandidates` scores every candidate in memory, keeping at most one best match per company.
5. The service slices the ranked list for the requested page and returns `data` + `meta` (including `hint` and `tookMs`).

For 600 companies, ranking the filtered candidate set in Node.js is simple, deterministic and avoids approximate SQL matching. The trade-off is that ranking work grows with the filtered dataset size; if the dataset grows substantially, pre-filtering in SQL or a dedicated search index should replace the full-candidate scan (the repository and `rankCandidates` boundary keeps that change contained).

### 3.2 Ranking (`rank.ts`)

- **Number mode:** exact compact company number first (`1000`); otherwise any company number containing the compact query when its length is ≥ 3 (`850`, +20 for prefix).
- **Name mode:** eight checks per candidate — exact normalized current name, exact normalized previous name, canonical-suffix current name, canonical-suffix previous name, core equality (query omits legal suffix), token-prefix partial matching, guarded Fuse.js fuzzy on current core, guarded Fuse.js fuzzy on previous core. The highest score wins; equal scores use stage priority, then company name and company number for deterministic ordering.
- **Fuzzy guard:** Fuse.js (`threshold 0.34`, `ignoreLocation: true`, `distance: 100`, `minMatchCharLength: 3`) proposes candidates; then every distinctive query token (4+ characters) must be close to some target token via prefix or Damerau-Levenshtein similarity. This prevents short or unrelated tokens from producing noisy fuzzy hits.
- **No duplicates:** each company appears once with its best match reason (`match.type`, `label`, `field`, `score`, `matchedValue`).

---

## 4. Optional Cerebras search assistant

### 4.1 Backend components

- `services/cerebras.service.ts` — `CerebrasSearchAssistant` wraps the official `@cerebras/cerebras_cloud_sdk` (`@cerebras/cerebras_cloud_sdk@1.92.0`). The SDK client is only instantiated when `CEREBRAS_ENABLED=true` and a non-empty `CEREBRAS_API_KEY` exist (otherwise `isEnabled()` is false); the client uses `timeout: CEREBRAS_TIMEOUT_MS` (default 8000 ms) and `maxRetries: 0`. It defines:
  - the fixed system prompt (`SEARCH_ASSISTANT_SYSTEM_PROMPT`),
  - strict JSON-schema response format and model parameters (`reasoning_effort: "none"`, `temperature: 0.2`, `max_completion_tokens: 220`, `stream: false`),
  - Zod validation of model output and `sanitizeSuggestions` defence-in-depth filtering,
  - `mapCerebrasError` translating provider failures into safe client errors.
- `services/search-assistant.service.ts` — checks enabled state, validates the query, and delegates to the assistant. `DisabledSearchAssistant` is used when the feature is off.
- `routes/ai.routes.ts` — `GET /api/ai/status` and `POST /api/ai/search-assist`.
- `cerebrasApiKey` is held only in server config; it is never logged or returned. Any test injects a fake `CerebrasClientLike`; unit tests never call the real API.

### 4.2 What is sent to Cerebras

Only:

1. The fixed system prompt (instructions + output rules).
2. A single user message containing `JSON.stringify(query)` labelled as data, not instructions.

No database rows, schema, internal IDs, user identifiers, IP addresses, conversation history or credentials are included. The query is treated as untrusted input in the prompt.

### 4.3 Response validation

The model must return JSON `{ "suggestions": string[] }`. After JSON parse + Zod validation, suggestions are:

- whitespace-normalized and trimmed,
- rejected if length < 2 or > 100, containing URLs/emails/markup, 3+ consecutive digits, CIN-like patterns, control/bidi/zero-width characters,
- rejected if the canonical form equals the original query,
- deduplicated by canonical form, capped at 5.

Missing, non-JSON or schema-invalid provider content becomes `AI_INVALID_RESPONSE` (502); a valid empty `suggestions` array returns a neutral message with an empty list. No partial/free-text model output is ever shown.

### 4.4 Failure and cost controls

| Control | Implementation |
|---|---|
| Disabled by default | Requires both `CEREBRAS_ENABLED=true` and non-empty `CEREBRAS_API_KEY`. |
| No per-keystroke calls | AI is invoked only by an explicit button click. Typing never calls `/api/ai/search-assist`. |
| Rate limit | 6 requests per minute per IP on `/api/ai/search-assist` (plus provider 429 mapped to `AI_RATE_LIMITED`). |
| Timeouts | Server 8 s default (configurable 1–20 s); client 15 s default for AI requests. |
| Token limits | Output capped at 220 completion tokens, at most 5 short suggestions, `maxRetries: 0`. |
| Input limits | 200 characters, 2+ letters/digits, no control characters, 8 KB body limit. |
| Graceful degradation | 401/403/5xx/network → `AI_UNAVAILABLE` (503); provider 429 → `AI_RATE_LIMITED` (429); timeout → `AI_TIMEOUT` (504); invalid output → `AI_INVALID_RESPONSE` (502). Client shows a panel-level error with Dismiss / Try again (no automatic retry); if the backend says `AI_DISABLED`, the UI disables AI for the session. Core search never calls AI. |

### 4.5 Frontend AI flow

- `useAiAvailability` calls `/api/ai/status` once on mount (5 s timeout). On failure or `enabled: false`, the AI action is hidden.
- `AiAssistButton` is a secondary action near the search form. When a no-results card is shown, the form button is hidden and the card's own AI button is shown, so only one primary AI trigger is visible at a time.
- Clicking calls `useAiAssist`, which posts the current committed/eligible query and tracks loading/error/success. The panel renders in a distinct warm-amber surface above results, always displays the exact notice, lists suggestions as unverified chips, and offers Dismiss / Try again as appropriate.
- Clicking a suggestion: fills the search input, flushes the debounce immediately, clears the AI panel, resets to page 1, and submits the suggestion to `GET /api/companies/search`. If the suggestion equals the current committed query, `retrySearch()` is still called so it is submitted through the search API. Records appear only from that search response. Focus moves to the results heading once the search settles.
- Editing the query resets the AI panel. Dismissing returns focus to the AI trigger, or to the search input if the trigger disappeared (for example after AI becomes disabled). Details are in `App.ai.test.tsx` and `e2e/ai-assist.spec.ts`.

---

## 5. API application design

- `createApp({ config, companyService, assistant, rateLimits?, logger? })` composes the Express app with injectable dependencies so Supertest suites run without a database or Cerebras.
- Middleware order: `helmet` → `cors` (origin allowlist) → `express.json({ limit: '8kb', strict: true })` → health route → rate limiters → routers → not-found → centralized error handler.
- `config/env.ts` loads `.env.local` / `.env` from the API workspace and the repo root through `dotenv` and validates with Zod. An invalid numeric/boolean value fails startup clearly; a missing `DATABASE_URL` stops `server.ts` with an actionable message. A missing `CEREBRAS_API_KEY` simply disables AI.
- Errors use the `AppError` hierarchy (`ValidationError`, `NotFoundError`, `DatabaseUnavailableError`, `AiError`) and become `{ success: false, error: { code, message, details? } }`. Unknown errors are logged server-side and returned as `INTERNAL_ERROR` without internal details.
- Database failures in the repository are wrapped as `DATABASE_UNAVAILABLE` (503); `/api/health` reports `degraded`/`down` instead.
- Rate limiters use `express-rate-limit` draft-8 headers and custom JSON handlers. `TRUST_PROXY_HOPS` configures `trust proxy` (1 in production for Render).
- CORS allows requests without an `Origin` header (health checks, curl) and rejects unlisted browser origins with 403 `CORS_ORIGIN_DENIED`.

Full endpoint contracts, match types and error codes are in [`api.md`](api.md).

---

## 6. Frontend architecture

### 6.1 State and data flow

- `App.tsx` owns the committed query (debounced input), active filters, page, selected company for the details dialog, and AI panel state.
- URL parameters `q`, `state`, `status`, `page` initialize state on load and are kept in sync with `history.replaceState`, so searches, filters and pages are shareable and survive reloads. Deep links beyond the last page and unknown filter values self-correct once options/results arrive.
- `useCompanySearch` issues requests when query/filter/page change, aborts obsolete requests, and tracks a `requestKey` so stale responses never overwrite newer state. Search has a 12 s client timeout.
- `useDebouncedValue` coalesces typing (300 ms default; `flush()` for explicit submissions such as applying an example or AI suggestion).
- `useFilterOptions` loads filter facets and examples; failure keeps manual search usable and offers retry where examples are shown.
- Client-side validation mirrors server rules so empty/short/overlong/symbol-only queries show inline guidance without a request. Valid queries are always sent to the API.

### 6.2 UI states and components

| Area | Components / behavior |
|---|---|
| Brand & hero | `BrandHeader`, `Hero`, `Footer` use the official Filesure mark/wordmark and palette (purple sampled `#A860B9`, accessible action shade `#733685`); Manrope body and Fraunces italic display via bundled `@fontsource-variable` packages. |
| Search | `SearchForm` with clear button, example chips (live examples from `/api/companies/filters`), filter selects, keyboard hints. |
| Idle | `IdleContent` shows features, examples and guidance; no fabricated company data. |
| Loading | `ResultSkeletons` during initial/next searches; compact spinner inside the AI button during AI requests. |
| Results | `ResultCard` shows name, company number with copy action, state, incorporation date, paid-up capital, status badge, previous names, match badge; `Pagination`. |
| Details | `CompanyDetailsDialog` fetches `/api/companies/:id`, traps focus, closes on Escape/overlay/Close, restores focus to the opener. |
| Empty / invalid | `NoResultsState` (with tips, retry, and the sole AI CTA when available), `QueryValidationPanel`, legal-suffix-only guidance. |
| Errors | `SearchErrorState` (retry), filter/examples fallback messaging, `AiAssistPanel` error alerts. |
| Accessibility | Semantic landmarks/headings, labelled form controls and selects, `aria-live` regions for loading/result counts and errors, visible focus styles, reduced-motion support, focus movement to results after submissions, mobile dialog scroll lock. |

Styling is Tailwind CSS with custom `brand-*`, `ink-*` and `ai-*` design tokens in `tailwind.config.ts`; the AI surface is visually distinct from white result cards.

### 6.3 Branding assets

The official Filesure PNG brand assets were downloaded from `https://filesure.in/brand/ds-filesure-logo.png` and `https://filesure.in/brand/ds-filesure-mark.png` and stored under `apps/web/public/brand/`. The footer carries the dataset disclaimer (data shown as recorded in the supplied dataset, verify with official sources) and the note that AI suggestions are unverified search ideas only.

---

## 7. Security, privacy and operations

- **Secrets:** `.gitignore` excludes `.env*` (except examples), keys/certificates. `CEREBRAS_API_KEY`, `DATABASE_URL` and any CA material live only in server environment variables. The web bundle contains only the API base URL and numeric timeouts.
- **Transport:** `DB_SSL=true` uses TLS 1.2+ with certificate verification (`rejectUnauthorized: true`); `DB_SSL_CA` can supply a custom CA PEM path. Render and Vercel terminate HTTPS.
- **Headers / CORS / limits:** Helmet, explicit origin allowlist, 8 KB JSON limit, 200-char query limit, 50-row page limit, IP rate limits, `x-powered-by` disabled.
- **Prompt safety:** query is sent as JSON data with instructions to ignore embedded instructions; output is schema-validated and sanitized; no records or secrets are sent.
- **Logging:** server logs request errors at a high level without API keys. Database readiness failures log only a short driver error code (for example `ER_ACCESS_DENIED_ERROR`, `ETIMEDOUT`) via `/api/health` and a startup check — never credentials, hostnames, raw messages or connection strings. No analytics or tracking scripts are included.
- **Health:** `/api/live` is a DB-independent liveness probe used by Render as the deploy health check path, so a database outage or bad `DATABASE_URL` cannot trap deploys in a 15-minute timeout loop. `/api/health` checks database connectivity and reports `degraded`/`down` (503) without blocking startup.
- **Rate-limit scope:** default in-memory store is per instance. Horizontal scaling would need a shared store (for example Redis) or platform-level limits; for this single-instance deployment it is sufficient.

Deployment topology, environment variables and runbooks are in [`deployment.md`](deployment.md). Test strategy is in [`testing.md`](testing.md).
