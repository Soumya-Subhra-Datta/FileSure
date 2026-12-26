# Dataset audit — `companies.csv`

This report records the actual contents of the dataset supplied for the Filesure.in company-search assignment. No records, statistics or schema fields in this document are fabricated.

## 1. File inspected

| Property | Result |
|---|---|
| File | `companies.csv` (project root; original left untouched) |
| Local importer copy | `data/source/companies.csv` (gitignored) |
| Size | 61,117 bytes |
| SHA-256 | `FAD7D590EC092E0FD3C67A2CD499B39F7E7A84906CFC5357FDE6277B1A572E09` |
| Encoding | UTF-8, no byte-order mark |
| Line endings | LF only |
| Lines | 601 including the header; trailing newline present |
| Columns | 7 |
| Data rows | 600 |
| Exact duplicate rows | 0 |
| Blank rows | 0 |
| Malformed rows | 0 |

The file parses cleanly with a strict CSV parser. Every data row has exactly seven fields. There are no quote characters, embedded commas or embedded newlines in this particular file. The importer still supports quoted fields and a UTF-8 BOM in case the source file changes.

## 2. Data dictionary

| Column | Actual type / format | Nonblank | Distinct | Notes |
|---|---|---:|---:|---|
| `company_number` | 21-character uppercase alphanumeric string | 600 | 600 | Every value matches `U + 5 digits + 2 letters + 4 digits + PTC/PLC + 6 digits`. 506 `PTC`, 94 `PLC`. Unique. Serial range `100000`–`182063`; no leading zeroes in this file. |
| `name` | String, 20–45 characters | 600 | 424 | All end in `Private Limited` (506) or `Limited` (94). 132 names are duplicated across 308 rows. 20 rows contain parentheses around `(India)`. |
| `old_name` | Optional string, 20–37 characters | 90 | 86 | 510 rows are blank. A single value per row; no delimiter is used. 42 end `Private Limited`, 13 end `Limited`, 35 end `Pvt Ltd`. |
| `state` | String | 600 | 10 | See state frequencies below. |
| `incorporated` | ISO date `YYYY-MM-DD` | 600 | 584 | All 600 are valid calendar dates. Range `1985-01-05` to `2024-12-17`. No future dates. |
| `status` | String | 600 | 4 | See status frequencies below. |
| `paid_up_capital_inr` | Positive integer, Indian rupees | 600 | 346 | Range `200000`–`49900000`; median `23300000`. No blanks, zeroes, negatives or decimals. |

### State frequencies

| State | Count |
|---|---:|
| Uttar Pradesh | 70 |
| Delhi | 70 |
| Gujarat | 67 |
| Rajasthan | 65 |
| Karnataka | 62 |
| Maharashtra | 60 |
| West Bengal | 57 |
| Tamil Nadu | 52 |
| Kerala | 52 |
| Telangana | 45 |

### Status frequencies

| Status | Count |
|---|---:|
| Active | 339 |
| Amalgamated | 91 |
| Strike Off | 85 |
| Under Liquidation | 85 |

## 3. Company-number integrity

All 600 company numbers conform to the same structure:

- First character `U`.
- Five-digit numeric segment (distinct for all 600 values, likely an industry/activity code; the CSV does not document its meaning).
- Two-letter state code. It agrees with the `state` column for all 600 rows (`UP`, `DL`, `GJ`, `RJ`, `KA`, `MH`, `WB`, `TN`, `KL`, `TG`).
- Four-digit year. It agrees with the year in `incorporated` for all 600 rows.
- Three-letter ownership segment: `PTC` (506) or `PLC` (94). `PTC` rows all end in `Private Limited`; `PLC` rows all end `Limited`.
- Six-digit serial number, range `100000`–`182063`.

Company numbers are stored and compared as strings, never integers, to preserve their format and any future leading zeroes.

## 4. Duplicate and ambiguity analysis

### Duplicate records and numbers

- Exact duplicate rows: **0**.
- Duplicate `company_number` values: **0**.
- Therefore all 600 rows represent distinct companies, even where names repeat.

### Duplicate current names

- **132** current names are shared by more than one company.
- Those 132 names cover **308 rows** (176 rows beyond the first occurrence).
- Group sizes: 100 names appear twice, 24 appear three times, 4 appear four times, 4 appear five times.
- Of these groups: 13 have the same `state` for every company; 39 have the same `status`; **2 groups share both `state` and `status`**:
  - `Falconry Healthcare India Private Limited` — Karnataka, Active
  - `Devgiri Agro Private Limited` — Uttar Pradesh, Active

Company number, incorporation date and paid-up capital are therefore essential for telling similarly named companies apart.

### Previous names

`old_name` is a single optional string, not a list. No row contains a comma, semicolon, pipe, slash or newline inside `old_name`. Splitting it on punctuation would be incorrect.

- 90 rows have an old name; 86 names are distinct.
- Four old names are each used by two companies: `Lotusfield Healthcare Pvt Ltd`, `Indrayani Healthcare Private Limited`, `Rangoliya Steels Private Limited`, `Aarohan Foods Pvt Ltd`.
- No old name equals its own company's current name.
- **30 rows have an old name that is also some company's current name** (29 distinct old names). For example:
  - `Harbourly Electricals Private Limited` is the current name of `U78609RJ2019PTC145210` (Rajasthan, Active) and the previous name of `Manthan Logistics Private Limited` (`U16488TG1997PTC100685`, Telangana, Active).
  - `Udayan Healthcare Limited` is a current name of two companies and a previous name of `Vasundhra Packaging Limited`.

This is why exact current-name matches must rank above exact previous-name matches, and why every result must show why it matched.

## 5. Formatting and quality observations

- No leading/trailing whitespace, double spaces or tabs in any column.
- No non-ASCII characters in the source data.
- No digits inside company names or previous names.
- No punctuation in names except parentheses in 20 current-name rows (19 distinct names).
- Names are consistently title-cased.
- Legal suffix variation is the main normalization concern:
  - Current names: `Private Limited` (506) or `Limited` (94).
  - Previous names: `Private Limited` (42), `Limited` (13), `Pvt Ltd` (35).
- No malformed rows, invalid dates, negative capital values or missing required values were found.
- The unusual aspects are semantic (duplicate names, old/current name collisions, suffix variants), not structural.

## 6. Implications for the database and search design

1. **Company number is the stable unique business key.** It is unique and complete in this file.
2. **Current name is not unique.** Exact-name search can legitimately return several companies.
3. **Previous names are aliases.** The schema uses a separate `company_aliases` table, even though this file yields at most one alias per company.
4. **Canonical legal suffixes are required.** `Pvt Ltd`, `Private Limited` and `Limited` need consistent normalization for normalized-name matches.
5. **Raw source rows are preserved.** Every imported company keeps its original CSV row in `source_raw` and its row number in `source_row_number`.
6. **Server-side ranking is appropriate.** With 600 rows, the backend can fetch the state/status-filtered candidate set, rank in Node.js and paginate after ranking.
7. **Import counts must be explainable.** 600 source rows → 600 companies; 90 nonblank `old_name` values → 90 aliases; 510 companies have no alias.

## 7. Verified import expectations

| Metric | Expected |
|---|---:|
| Source data rows | 600 |
| Valid companies | 600 |
| Company aliases | 90 |
| Skipped rows | 0 |
| Failed rows | 0 |
| Duplicate company numbers | 0 |
| Second apply: unchanged companies | 600 |
| Second apply: inserted/updated | 0 / 0 |
