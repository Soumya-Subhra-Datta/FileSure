# Source dataset

The assignment dataset is not committed to this repository.

Filesure's public disclaimer states that its data may not be redistributed without explicit permission. No written redistribution permission was available when this repository was prepared, so the raw CSV is excluded from Git by `.gitignore`.

## Local placement

Place the supplied `companies.csv` at:

```text
data/source/companies.csv
```

The original file is supplied separately in the project root (named `companies` or `companies.csv`). Do not edit or overwrite it. A local copy is used only by the importer.

## Verified source checksum

The dataset used for development and the audit in [`docs/data-audit.md`](../docs/data-audit.md):

- Size: 61,117 bytes
- SHA-256: `FAD7D590EC092E0FD3C67A2CD499B39F7E7A84906CFC5357FDE6277B1A572E09`
- Encoding: UTF-8, no BOM
- Records: 600 companies, 7 columns

Verify with:

```powershell
Get-FileHash data/source/companies.csv -Algorithm SHA256
```

```bash
sha256sum data/source/companies.csv
```

## Importing

```bash
npm run db:migrate
npm run import:csv -- --file data/source/companies.csv --dry-run
npm run import:csv -- --file data/source/companies.csv --apply
```

The importer validates every row, reports failures and skips, and is idempotent.
