import type { Pool, PoolConnection, RowDataPacket } from 'mysql2/promise';
import { EXPECTED_COLUMNS, type CsvIssue, type ParsedCompanyRow, type RawCsvRow } from './csv.js';

export type ImportMode = 'dry-run' | 'apply';

export interface ImportReport {
  mode: ImportMode;
  sourceFile: string;
  sourceSha256: string;
  totalRows: number;
  validRows: number;
  insertedRows: number;
  updatedRows: number;
  unchangedRows: number;
  skippedRows: number;
  failedRows: number;
  wouldImportRows: number;
  aliases: {
    inserted: number;
    updated: number;
    unchanged: number;
    removed: number;
  };
  dbCompared: boolean;
  issues: CsvIssue[];
  startedAt: string;
  finishedAt: string;
  durationMs: number;
}

type DbRow = RowDataPacket & Record<string, unknown>;

interface ExistingAlias {
  id: number;
  aliasName: string;
  aliasNormalized: string;
  aliasCanonical: string;
  aliasType: string;
  sourceRowNumber: number;
}

interface ExistingCompany {
  id: number;
  companyNumber: string;
  name: string;
  nameNormalized: string;
  nameCanonical: string;
  state: string;
  status: string;
  incorporated: string;
  paidUpCapitalInr: number;
  sourceRowNumber: number;
  sourceRaw: Record<string, string>;
  aliases: ExistingAlias[];
}

const asString = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
const asNumber = (value: unknown): number => Number(value ?? 0);

function parseRaw(value: unknown): Record<string, string> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, string>;
  }
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, string>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function rawRowsEqual(source: RawCsvRow, stored: Record<string, string>): boolean {
  return EXPECTED_COLUMNS.every((column) => String(stored[column] ?? '') === source[column]);
}

async function loadExisting(
  connection: PoolConnection,
  forUpdate: boolean,
): Promise<Map<string, ExistingCompany>> {
  const lock = forUpdate ? ' FOR UPDATE' : '';
  const [companyRows] = await connection.query<DbRow[]>(
    `SELECT id, company_number, name, name_normalized, name_canonical, state, status,
            incorporated, paid_up_capital_inr, source_row_number, source_raw
     FROM companies${lock}`,
  );
  const [aliasRows] = await connection.query<DbRow[]>(
    `SELECT id, company_id, alias_name, alias_normalized, alias_canonical, alias_type, source_row_number
     FROM company_aliases${lock}`,
  );

  const byId = new Map<number, ExistingCompany>();
  for (const row of companyRows) {
    const id = asNumber(row.id);
    byId.set(id, {
      id,
      companyNumber: asString(row.company_number),
      name: asString(row.name),
      nameNormalized: asString(row.name_normalized),
      nameCanonical: asString(row.name_canonical),
      state: asString(row.state),
      status: asString(row.status),
      incorporated: asString(row.incorporated),
      paidUpCapitalInr: asNumber(row.paid_up_capital_inr),
      sourceRowNumber: asNumber(row.source_row_number),
      sourceRaw: parseRaw(row.source_raw),
      aliases: [],
    });
  }

  for (const row of aliasRows) {
    const company = byId.get(asNumber(row.company_id));
    if (!company) continue;
    company.aliases.push({
      id: asNumber(row.id),
      aliasName: asString(row.alias_name),
      aliasNormalized: asString(row.alias_normalized),
      aliasCanonical: asString(row.alias_canonical),
      aliasType: asString(row.alias_type),
      sourceRowNumber: asNumber(row.source_row_number),
    });
  }

  return new Map([...byId.values()].map((company) => [company.companyNumber, company]));
}

function aliasMatches(row: ParsedCompanyRow, existing: ExistingCompany): boolean {
  if (!row.oldName) return existing.aliases.length === 0;
  if (existing.aliases.length !== 1) return false;
  const alias = existing.aliases[0]!;
  return (
    alias.aliasName === row.oldName &&
    alias.aliasNormalized === row.oldNameNormalized &&
    alias.aliasCanonical === row.oldNameCanonical &&
    alias.aliasType === 'previous_name' &&
    alias.sourceRowNumber === row.rowNumber
  );
}

export async function importCompanies(options: {
  rows: ParsedCompanyRow[];
  issues: CsvIssue[];
  totalRows: number;
  skippedRows: number;
  failedRows: number;
  mode: ImportMode;
  sourceFile: string;
  sourceSha256: string;
  pool: Pool | null;
}): Promise<ImportReport> {
  const started = Date.now();
  const startedAt = new Date(started).toISOString();
  const { rows, issues, mode, pool } = options;

  if (options.failedRows > 0) {
    throw new Error('Import aborted: the CSV contains failed rows. Fix them before applying.');
  }
  if (mode === 'apply' && !pool) {
    throw new Error('DATABASE_URL is required for --apply.');
  }

  const aliases = { inserted: 0, updated: 0, unchanged: 0, removed: 0 };
  let insertedRows = 0;
  let updatedRows = 0;
  let unchangedRows = 0;
  let dbCompared = false;

  if (pool) {
    dbCompared = true;
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const existing = await loadExisting(connection, mode === 'apply');

      for (const row of rows) {
        const current = existing.get(row.companyNumber);
        const rawJson = JSON.stringify(row.raw);

        if (!current) {
          insertedRows += 1;
          if (row.oldName) aliases.inserted += 1;
          if (mode === 'apply') {
            const [result] = await connection.query<import('mysql2/promise').ResultSetHeader>(
              `INSERT INTO companies
                (company_number, name, name_normalized, name_canonical, state, status,
                 incorporated, paid_up_capital_inr, source_row_number, source_raw)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                row.companyNumber,
                row.name,
                row.nameNormalized,
                row.nameCanonical,
                row.state,
                row.status,
                row.incorporated,
                row.paidUpCapitalInr,
                row.rowNumber,
                rawJson,
              ],
            );
            if (row.oldName) {
              await connection.query(
                `INSERT INTO company_aliases
                  (company_id, alias_name, alias_normalized, alias_canonical, alias_type, source_row_number)
                 VALUES (?, ?, ?, ?, 'previous_name', ?)`,
                [result.insertId, row.oldName, row.oldNameNormalized, row.oldNameCanonical, row.rowNumber],
              );
            }
          }
          continue;
        }

        const companyChanged =
          current.name !== row.name ||
          current.nameNormalized !== row.nameNormalized ||
          current.nameCanonical !== row.nameCanonical ||
          current.state !== row.state ||
          current.status !== row.status ||
          current.incorporated !== row.incorporated ||
          current.paidUpCapitalInr !== row.paidUpCapitalInr ||
          current.sourceRowNumber !== row.rowNumber ||
          !rawRowsEqual(row.raw, current.sourceRaw);

        const sameAlias = aliasMatches(row, current);

        if (!companyChanged && sameAlias) {
          unchangedRows += 1;
          if (row.oldName) aliases.unchanged += 1;
          continue;
        }

        updatedRows += 1;
        const hadAliases = current.aliases.length > 0;
        if (!sameAlias) {
          if (hadAliases) aliases.removed += current.aliases.length;
          if (row.oldName) {
            if (hadAliases) aliases.updated += 1;
            else aliases.inserted += 1;
          }
        }
        if (mode === 'apply') {
          if (companyChanged) {
            await connection.query(
              `UPDATE companies
               SET name = ?, name_normalized = ?, name_canonical = ?, state = ?, status = ?,
                   incorporated = ?, paid_up_capital_inr = ?, source_row_number = ?, source_raw = ?
               WHERE id = ?`,
              [
                row.name,
                row.nameNormalized,
                row.nameCanonical,
                row.state,
                row.status,
                row.incorporated,
                row.paidUpCapitalInr,
                row.rowNumber,
                rawJson,
                current.id,
              ],
            );
          }
          if (!sameAlias) {
            await connection.query('DELETE FROM company_aliases WHERE company_id = ?', [current.id]);
            if (row.oldName) {
              await connection.query(
                `INSERT INTO company_aliases
                  (company_id, alias_name, alias_normalized, alias_canonical, alias_type, source_row_number)
                 VALUES (?, ?, ?, ?, 'previous_name', ?)`,
                [current.id, row.oldName, row.oldNameNormalized, row.oldNameCanonical, row.rowNumber],
              );
            }
          }
        }
      }

      const finished = Date.now();
      const report: ImportReport = {
        mode,
        sourceFile: options.sourceFile,
        sourceSha256: options.sourceSha256,
        totalRows: options.totalRows,
        validRows: rows.length,
        insertedRows,
        updatedRows,
        unchangedRows,
        skippedRows: options.skippedRows,
        failedRows: options.failedRows,
        wouldImportRows: insertedRows + updatedRows,
        aliases,
        dbCompared,
        issues,
        startedAt,
        finishedAt: new Date(finished).toISOString(),
        durationMs: finished - started,
      };

      if (mode === 'apply') {
        await connection.query(
          `INSERT INTO import_runs
            (source_filename, source_sha256, mode, total_rows, inserted_rows, updated_rows,
             unchanged_rows, skipped_rows, failed_rows, status, report_json, started_at, finished_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?)`,
          [
            options.sourceFile,
            options.sourceSha256,
            mode,
            report.totalRows,
            report.insertedRows,
            report.updatedRows,
            report.unchangedRows,
            report.skippedRows,
            report.failedRows,
            JSON.stringify(report),
            new Date(started),
            new Date(finished),
          ],
        );
      }

      if (mode === 'apply') await connection.commit();
      else await connection.rollback();
      return report;
    } catch (error) {
      await connection.rollback().catch(() => undefined);
      throw error;
    } finally {
      connection.release();
    }
  }

  const finished = Date.now();
  return {
    mode,
    sourceFile: options.sourceFile,
    sourceSha256: options.sourceSha256,
    totalRows: options.totalRows,
    validRows: rows.length,
    insertedRows,
    updatedRows,
    unchangedRows,
    skippedRows: options.skippedRows,
    failedRows: options.failedRows,
    wouldImportRows: rows.length,
    aliases,
    dbCompared,
    issues,
    startedAt,
    finishedAt: new Date(finished).toISOString(),
    durationMs: finished - started,
  };
}
