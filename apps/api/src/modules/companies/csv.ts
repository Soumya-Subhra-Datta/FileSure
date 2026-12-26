import { parse } from 'csv-parse/sync';
import { canonicalizeName, normalizeText } from './normalize.js';

export const EXPECTED_COLUMNS = [
  'company_number',
  'name',
  'old_name',
  'state',
  'incorporated',
  'status',
  'paid_up_capital_inr',
] as const;

export type CsvColumn = (typeof EXPECTED_COLUMNS)[number];
export type RawCsvRow = Record<CsvColumn, string>;

export interface ParsedCompanyRow {
  rowNumber: number;
  companyNumber: string;
  name: string;
  nameNormalized: string;
  nameCanonical: string;
  oldName: string | null;
  oldNameNormalized: string | null;
  oldNameCanonical: string | null;
  state: string;
  status: string;
  incorporated: string;
  paidUpCapitalInr: number;
  raw: RawCsvRow;
}

export interface CsvIssue {
  rowNumber: number;
  severity: 'skipped' | 'failed';
  reason: string;
  message: string;
  companyNumber?: string;
}

export interface ParsedCsvResult {
  rows: ParsedCompanyRow[];
  issues: CsvIssue[];
  totalRows: number;
  skippedRows: number;
  failedRows: number;
}

export class CsvFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CsvFormatError';
  }
}

const COMPANY_NUMBER_RE = /^U\d{5}[A-Z]{2}\d{4}(PTC|PLC)\d{6}$/;

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function uniqueList(values: string[]): string[] {
  return [...new Set(values)];
}

export function parseCompaniesCsv(buffer: Buffer): ParsedCsvResult {
  let records: string[][];
  try {
    records = parse(buffer, {
      bom: true,
      columns: false,
      relax_column_count: true,
      skip_empty_lines: false,
      trim: false,
      encoding: 'utf8',
    }) as string[][];
  } catch (error) {
    throw new CsvFormatError(
      `CSV could not be parsed: ${error instanceof Error ? error.message : 'unknown format error'}`,
    );
  }

  if (records.length === 0) {
    throw new CsvFormatError('CSV file is empty.');
  }

  const header = records[0]!;
  const headerMismatch =
    header.length !== EXPECTED_COLUMNS.length ||
    EXPECTED_COLUMNS.some((column, index) => header[index] !== column);
  if (headerMismatch) {
    throw new CsvFormatError(
      `Unexpected CSV header. Expected: ${EXPECTED_COLUMNS.join(', ')}. Received: ${header.join(', ')}.`,
    );
  }

  const dataRecords = records.slice(1);
  const issues: CsvIssue[] = [];
  const validRows: ParsedCompanyRow[] = [];
  let skippedRows = 0;
  let failedRows = 0;

  const addIssue = (issue: CsvIssue) => {
    issues.push(issue);
    if (issue.severity === 'skipped') skippedRows += 1;
    else failedRows += 1;
  };

  dataRecords.forEach((record, index) => {
    const rowNumber = index + 2;

    if (record.every((value) => value.trim() === '')) {
      addIssue({
        rowNumber,
        severity: 'skipped',
        reason: 'blank_row',
        message: 'Blank row skipped.',
      });
      return;
    }

    if (record.length !== EXPECTED_COLUMNS.length) {
      addIssue({
        rowNumber,
        severity: 'failed',
        reason: 'invalid_column_count',
        message: `Expected ${EXPECTED_COLUMNS.length} columns, found ${record.length}.`,
      });
      return;
    }

    const raw = Object.fromEntries(
      EXPECTED_COLUMNS.map((column, columnIndex) => [column, record[columnIndex] ?? '']),
    ) as RawCsvRow;

    const companyNumber = raw.company_number.trim();
    const name = raw.name.trim();
    const oldName = raw.old_name.trim();
    const state = raw.state.trim();
    const status = raw.status.trim();
    const incorporated = raw.incorporated.trim();
    const capitalText = raw.paid_up_capital_inr.trim();

    const reasons: string[] = [];
    if (!companyNumber) reasons.push('missing_company_number');
    else if (!COMPANY_NUMBER_RE.test(companyNumber)) reasons.push('invalid_company_number');

    if (!name) reasons.push('missing_name');
    else if (name.length > 255) reasons.push('name_too_long');

    if (oldName.length > 255) reasons.push('old_name_too_long');

    if (!state) reasons.push('missing_state');
    else if (state.length > 100) reasons.push('state_too_long');

    if (!status) reasons.push('missing_status');
    else if (status.length > 100) reasons.push('status_too_long');

    if (!isValidIsoDate(incorporated)) reasons.push('invalid_incorporated_date');

    let paidUpCapitalInr = 0;
    if (!/^\d+$/.test(capitalText)) {
      reasons.push('invalid_paid_up_capital');
    } else {
      const capitalBigInt = BigInt(capitalText);
      if (capitalBigInt <= 0n || capitalBigInt > BigInt(Number.MAX_SAFE_INTEGER)) {
        reasons.push('invalid_paid_up_capital');
      } else {
        paidUpCapitalInr = Number(capitalBigInt);
      }
    }

    if (reasons.length > 0) {
      addIssue({
        rowNumber,
        severity: 'failed',
        reason: uniqueList(reasons).join(','),
        message: `Invalid row: ${uniqueList(reasons).join(', ')}.`,
        companyNumber: companyNumber || undefined,
      });
      return;
    }

    const nameNormalized = normalizeText(name);
    const oldNameNormalized = oldName ? normalizeText(oldName) : null;

    validRows.push({
      rowNumber,
      companyNumber,
      name,
      nameNormalized,
      nameCanonical: canonicalizeName(name),
      oldName: oldName || null,
      oldNameNormalized,
      oldNameCanonical: oldName ? canonicalizeName(oldName) : null,
      state,
      status,
      incorporated,
      paidUpCapitalInr,
      raw,
    });
  });

  // Duplicate handling is explicit: exact duplicate company rows are skipped
  // and reported; conflicting rows for the same company number fail the import.
  const rows: ParsedCompanyRow[] = [];
  const seen = new Map<string, ParsedCompanyRow>();
  for (const row of validRows) {
    const first = seen.get(row.companyNumber);
    if (!first) {
      seen.set(row.companyNumber, row);
      rows.push(row);
      continue;
    }

    const samePayload =
      first.name === row.name &&
      first.oldName === row.oldName &&
      first.state === row.state &&
      first.status === row.status &&
      first.incorporated === row.incorporated &&
      first.paidUpCapitalInr === row.paidUpCapitalInr;

    if (samePayload) {
      addIssue({
        rowNumber: row.rowNumber,
        severity: 'skipped',
        reason: 'duplicate_row',
        message: `Exact duplicate of row ${first.rowNumber} for company number ${row.companyNumber}; skipped.`,
        companyNumber: row.companyNumber,
      });
    } else {
      addIssue({
        rowNumber: row.rowNumber,
        severity: 'failed',
        reason: 'conflicting_company_number',
        message: `Conflicting data for company number ${row.companyNumber} (first seen on row ${first.rowNumber}).`,
        companyNumber: row.companyNumber,
      });
    }
  }

  return {
    rows,
    issues,
    totalRows: dataRecords.length,
    skippedRows,
    failedRows,
  };
}
