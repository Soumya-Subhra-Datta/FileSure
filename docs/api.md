# API reference

The API is an Express 5 / TypeScript service in [`apps/api`](../apps/api). In local development it listens on `http://localhost:4000`; the Vite dev server proxies `/api/*` to it. In production Render supplies `PORT` at runtime.

All responses are JSON. Company records come from TiDB Cloud (MySQL-compatible) and nothing else. The optional AI endpoint returns **search-query suggestions only** and never returns company records.

## Conventions

- **Company endpoints** return either `{ "data": ... }` (or `{ "data": [...], "meta": ... }`) on success.
- **AI endpoints** return `{ "data": ... }` for status and `{ "success": true, ... }` for suggestions.
- **Errors** share one envelope:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable explanation.",
    "details": {}
  }
}
```

`details` is optional. Request bodies are limited to **8 KB** of valid JSON (`Content-Type: application/json`). Unknown routes return `404 NOT_FOUND`.

---

## `GET /api/live`

Liveness probe used by Render as the deploy health check. It does not touch the database, so a database outage or a bad `DATABASE_URL` cannot block the service from starting.

- **200 OK**

```json
{
  "status": "ok",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

---

## `GET /api/health`

Database readiness probe. Returns 503 when the database is unreachable; search endpoints return `503 DATABASE_UNAVAILABLE` in the same situation.

- **200 OK** when `SELECT 1` succeeds:

```json
{
  "status": "ok",
  "database": "up",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

- **503 Service Unavailable** when the database cannot be reached:

```json
{
  "status": "degraded",
  "database": "down",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

---

## `GET /api/ai/status`

Tells the web client whether the optional AI assistant is enabled. It never exposes the API key or model credentials.

**200 OK**

```json
{
  "data": {
    "enabled": false,
    "provider": null
  }
}
```

When `CEREBRAS_ENABLED=true` **and** a non-empty `CEREBRAS_API_KEY` is configured:

```json
{
  "data": {
    "enabled": true,
    "provider": "cerebras"
  }
}
```

If AI is disabled or this request fails, the frontend hides the AI action and keeps core search fully usable.

---

## `POST /api/ai/search-assist`

Returns unverified search-refinement ideas for the query the user explicitly submitted. **No company search is performed by this endpoint.** Suggestions must be applied in the UI and submitted to `GET /api/companies/search` before any company records are shown.

### Request

```json
{
  "query": "harbourly electric"
}
```

- Body must be a JSON object with exactly one property, `query`, a string.
- `query` is trimmed and must be 2–200 characters with at least 2 letters or digits and no control characters.
- Only this query string and the controlled system prompt are sent to Cerebras. No database rows, credentials, internal IDs or other user data leave the API.

### Success — 200 OK (suggestions)

```json
{
  "success": true,
  "suggestions": ["Harbourly Electricals", "Harbourly Electricals Private Limited"],
  "message": "AI suggestions help refine your search. Company information is retrieved from our company database."
}
```

### Success — 200 OK (no useful refinements)

```json
{
  "success": true,
  "suggestions": [],
  "message": "Your current search may already be precise enough to use directly. You can also try a shorter company name or check the company number."
}
```

The exact notice `AI suggestions help refine your search. Company information is retrieved from our company database.` is always shown by the frontend suggestion panel regardless of the `message` returned.

### Guardrails

1. **Controlled prompt:** a fixed system prompt instructs the model to return only refinement ideas, never company facts, numbers, statuses, addresses or explanations, and to treat the query as untrusted data.
2. **Minimal input:** the user message contains only the JSON-encoded raw query marked as data, not instructions. No database context is included.
3. **Structured output:** Cerebras is called with a strict JSON schema `{ "suggestions": string[] }`, `reasoning_effort: "none"`, `temperature: 0.2`, `max_completion_tokens: 220`, `stream: false`, `maxRetries: 0`.
4. **Post-validation:** Zod checks the output shape; then suggestions are trimmed, deduplicated, limited to 5, and dropped if they are shorter than 2 or longer than 100 characters, contain URLs/emails/markup/unsafe control or bidi characters, contain digit runs of 3+ digits or CIN-like patterns, or merely repeat the original query.
5. **Never authoritative:** suggestions are rendered in a separate panel labelled as unverified ideas. Clicking a suggestion fills the search box and runs the normal search API; only database results can appear as company cards.

### Errors

| HTTP | `error.code` | When |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | Body is not a JSON object containing only a string `query` (for example a missing, non-string or extra property). |
| 400 | `INVALID_AI_QUERY` | Query is empty or contains control characters. |
| 400 | `AI_QUERY_TOO_SHORT` | Fewer than 2 letters or digits. |
| 400 | `AI_QUERY_TOO_LONG` | Query exceeds 200 characters. |
| 429 | `AI_RATE_LIMITED` | More than 6 AI assist requests per minute from one IP, or Cerebras itself reported provider rate limiting (provider 429). |
| 502 | `AI_INVALID_RESPONSE` | Cerebras returned empty, non-JSON or schema-invalid content. |
| 503 | `AI_DISABLED` | Assistant disabled (`CEREBRAS_ENABLED` not true or no API key). |
| 503 | `AI_UNAVAILABLE` | Provider 401/403, provider outage/5xx, network error or other provider failure. Stored key/config issues are never leaked to the client. |
| 504 | `AI_TIMEOUT` | Provider request exceeded `CEREBRAS_TIMEOUT_MS` (default 8 s). |

Rate-limit responses from this route use the `AI_RATE_LIMITED` code for both the local limiter and provider throttling.

---

## `GET /api/companies/search`

Typo-tolerant search across current company name, previous name(s) and company number. Ranking happens on the server **before** pagination.

### Query parameters

| Parameter | Type | Rules |
|---|---|---|
| `q` | string | **Required.** Trimmed query. After normalization it must be 2–200 characters, contain no control characters, and be non-empty. |
| `state` | string | Optional. Must be one of the states returned by `/api/companies/filters` (`INVALID_FILTER` otherwise). |
| `status` | string | Optional. Must be one of the statuses returned by `/api/companies/filters` (`INVALID_FILTER` otherwise). |
| `page` | integer | Optional, 1–100000, default `1`. |
| `limit` | integer | Optional, 1–50, default `10`. The web app requests `10` per page. |

### Success — 200 OK

```json
{
  "data": [
    {
      "id": 42,
      "companyNumber": "U12345MH2010PTC123456",
      "name": "Example Company Private Limited",
      "previousNames": ["Example Ventures Private Limited"],
      "state": "Maharashtra",
      "status": "Active",
      "incorporated": "2010-04-01",
      "paidUpCapitalInr": 1000000,
      "match": {
        "type": "current_name_exact",
        "label": "Exact current name",
        "field": "name",
        "score": 900,
        "matchedValue": "Example Company Private Limited"
      }
    }
  ],
  "meta": {
    "query": "Example Company Private Limited",
    "normalizedQuery": "example company private limited",
    "filters": { "state": null, "status": null },
    "pagination": {
      "page": 1,
      "limit": 10,
      "total": 1,
      "totalPages": 1,
      "hasNextPage": false,
      "hasPreviousPage": false
    },
    "hint": null,
    "tookMs": 3
  }
}
```

The example record above is illustrative, not a row from the supplied dataset.

### Response fields

- `previousNames`: every alias with `alias_type = 'previous_name'` (at most one for the supplied dataset, but the shape supports more).
- `match`: why this company matched. `field` is one of `company_number`, `name`, `previous_name`. Higher `score` wins; ties break by match stage, company name and company number.
- `meta.hint`:
  - `null` when there are results.
  - `NO_MATCHES` when the search ran and nothing matched.
  - `LEGAL_SUFFIX_ONLY` when the core query contains only legal-suffix words (for example `private limited`); no name ranking is attempted and `data` is empty.
- An empty filtered set, a page beyond the last page, or a legal-suffix-only query all return **200** with the pagination block describing the state.

### Match types and ranking

The query is first classified as **company-number mode** (three or more digits, or a `U` followed by at least two digits after compaction) or **name mode**. Only the matching mode runs, so number and name scores are never compared against each other. Within a mode, results sort by score descending, then by stage priority, then company name, then company number.

| Stage | `match.type` | Score | Meaning |
|---:|---|---:|---|
| 1 | `company_number_exact` | 1000 | Full company number matches after removing spaces/hyphens and upper-casing. |
| 2 | `company_number_partial` | 850 or 870 | 3+ character compact fragment appears inside a company number (prefix match adds 20). |
| 3 | `current_name_exact` | 900 | Normalized full query equals normalized current name (case/punctuation-insensitive). |
| 4 | `previous_name_exact` | 800 | Normalized full query equals normalized previous name. |
| 5 | `current_name_normalized` | 760 | Canonical legal suffix equals current name (for example `Pvt Ltd` → `Private Limited`). |
| 6 | `previous_name_normalized` | 700 | Canonical suffix match on a previous name. |
| 7 | `current_name_partial` | 640–680 | Query core equals the current-name core (`680`) or every query core token prefixes a distinct target token (`640` + coverage bonus up to 30). |
| 8 | `previous_name_partial` | 580–620 | Same as above for a previous-name core (`620` for equality, `580`–`610` for prefix coverage). |
| 9 | `current_name_fuzzy` | 520–589 | Guarded Fuse.js close match on current-name core (higher is better). |
| 10 | `previous_name_fuzzy` | 470–519 | Guarded Fuse.js close match on previous-name core (higher is better). |

Because the current-fuzzy floor (520) is above the previous-fuzzy ceiling (519), a current-name fuzzy match always outranks a previous-name fuzzy match. Fuzzy matches additionally require every distinctive query token (4+ characters) to be genuinely close to a target token, which suppresses loose false positives. Each company appears at most once, with its best-scoring match reason.

### Search errors

| HTTP | `error.code` | When |
|---:|---|---|
| 400 | `VALIDATION_ERROR` | `q` missing, or `state`/`status`/`page`/`limit` invalid. `details` lists field issues. |
| 400 | `INVALID_QUERY` | Query is empty after normalization or contains control characters. |
| 400 | `QUERY_TOO_SHORT` | Normalized query is shorter than 2 characters. |
| 400 | `QUERY_TOO_LONG` | Query exceeds 200 characters (`details.maxLength = 200`). |
| 400 | `INVALID_FILTER` | Unknown state or status value (`details` includes allowed values). |
| 429 | `RATE_LIMITED` | More than 600 requests per 15 minutes from one IP across `/api/companies/*`. |
| 503 | `DATABASE_UNAVAILABLE` | TiDB Cloud query failed or timed out. |

---

## `GET /api/companies/filters`

Returns filter choices with counts, total company count, and example searches built live from database records.

**200 OK**

```json
{
  "data": {
    "states": [
      { "value": "Uttar Pradesh", "count": 70 },
      { "value": "Delhi", "count": 70 }
    ],
    "statuses": [
      { "value": "Active", "count": 339 },
      { "value": "Amalgamated", "count": 91 },
      { "value": "Strike Off", "count": 85 },
      { "value": "Under Liquidation", "count": 85 }
    ],
    "totalCompanies": 600,
    "examples": [
      { "label": "Company number", "query": "<first company number by id>", "kind": "company_number" },
      { "label": "Current name (5 companies)", "query": "<most duplicated current name>", "kind": "current_name" },
      { "label": "Previous name", "query": "<first alias name by id>", "kind": "previous_name" }
    ]
  }
}
```

- `states` and `statuses` are ordered by count descending, then value ascending.
- `examples` are generated from the first database row, the most frequently duplicated current name (or the first name when no duplicates exist), and the first previous-name alias. Values above are illustrative of the verified dataset counts in [`data-audit.md`](data-audit.md).

Errors: `503 DATABASE_UNAVAILABLE`, `429 RATE_LIMITED`.

---

## `GET /api/companies/:id`

Returns one company by internal numeric id, including its raw source row and aliases. Used by the details dialog.

**200 OK**

```json
{
  "data": {
    "id": 42,
    "companyNumber": "U12345MH2010PTC123456",
    "name": "Example Company Private Limited",
    "nameNormalized": "example company private limited",
    "nameCanonical": "example company private limited",
    "state": "Maharashtra",
    "status": "Active",
    "incorporated": "2010-04-01",
    "paidUpCapitalInr": 1000000,
    "sourceRowNumber": 43,
    "sourceRaw": {
      "company_number": "U12345MH2010PTC123456",
      "name": "Example Company Private Limited",
      "old_name": "Example Ventures Private Limited",
      "state": "Maharashtra",
      "incorporated": "2010-04-01",
      "status": "Active",
      "paid_up_capital_inr": "1000000"
    },
    "aliases": [{ "name": "Example Ventures Private Limited", "type": "previous_name" }]
  }
}
```

Errors: `400 INVALID_COMPANY_ID` (not a positive integer in safe range), `404 NOT_FOUND`, `503 DATABASE_UNAVAILABLE`, `429 RATE_LIMITED`.

---

## Cross-cutting error codes

| HTTP | Code | Notes |
|---:|---|---|
| 400 | `INVALID_JSON` | Malformed JSON body. |
| 400 | `VALIDATION_ERROR` | Generic request validation failure with optional `details`. |
| 403 | `CORS_ORIGIN_DENIED` | Browser `Origin` is not listed in `FRONTEND_ORIGIN`. Requests without an `Origin` header (curl, health checks) are allowed. |
| 404 | `NOT_FOUND` | Unknown route or company id. |
| 413 | `PAYLOAD_TOO_LARGE` | JSON body larger than 8 KB. |
| 429 | `RATE_LIMITED` / `AI_RATE_LIMITED` | Company API or AI limiter. |
| 500 | `INTERNAL_ERROR` | Unhandled server error; details are logged server-side only. |
| 503 | `DATABASE_UNAVAILABLE` | Database error. |

## Rate limits

| Scope | Default | Key | Headers |
|---|---|---|---|
| `GET /api/companies/*` | 600 requests / 15 minutes | Client IP | `RateLimit-*` draft-8, `Retry-After` on 429 |
| `POST /api/ai/search-assist` | 6 requests / 1 minute | Client IP | `RateLimit-*` draft-8, `Retry-After` on 429 |

- `TRUST_PROXY_HOPS` controls Express `trust proxy` so client IPs are read correctly behind Render's proxy (default `1` when `NODE_ENV=production`, else `0`).
- Counters use the default in-memory store and are per API instance; they reset on restart. They are deliberately configurable/disableable in tests via `createApp({ rateLimits })`.
- `/api/live`, `/api/health` and `/api/ai/status` are not rate-limited by these limiters.

## CORS

Allowed origins are configured with the comma-separated `FRONTEND_ORIGIN` variable. Trailing slashes are stripped; `*` allows all origins. The API allows `GET`, `POST`, `OPTIONS` with `Content-Type` and `Accept` headers. See [`deployment.md`](deployment.md) for production origin setup.
