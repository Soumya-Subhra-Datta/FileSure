import type { Pool } from 'mysql2/promise';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseCompaniesCsv, type ParsedCompanyRow } from '../src/modules/companies/csv.js';
import { importCompanies } from '../src/modules/companies/import.service.js';

interface FakeCompanyRow {
  id: number;
  company_number: string;
  name: string;
  name_normalized: string;
  name_canonical: string;
  state: string;
  status: string;
  incorporated: string;
  paid_up_capital_inr: number;
  source_row_number: number;
  source_raw: string;
}

interface FakeAliasRow {
  id: number;
  company_id: number;
  alias_name: string;
  alias_normalized: string;
  alias_canonical: string;
  alias_type: string;
  source_row_number: number;
}

interface FakeImportRun {
  source_filename: string;
  source_sha256: string;
  mode: string;
  total_rows: number;
  inserted_rows: number;
  updated_rows: number;
  unchanged_rows: number;
  skipped_rows: number;
  failed_rows: number;
  status: string;
  report_json: string;
}

interface Snapshot {
  companies: FakeCompanyRow[];
  aliases: FakeAliasRow[];
  importRuns: FakeImportRun[];
  nextCompanyId: number;
  nextAliasId: number;
}

const asString = (value: unknown): string => String(value);
const asNumber = (value: unknown): number => Number(value);

/**
 * A tiny in-memory stand-in for the mysql2 pool that understands only the SQL
 * used by the importer. It snapshots state on beginTransaction so rollbacks
 * genuinely undo writes.
 */
class FakeDatabase {
  companies: FakeCompanyRow[] = [];
  aliases: FakeAliasRow[] = [];
  importRuns: FakeImportRun[] = [];
  nextCompanyId = 1;
  nextAliasId = 1;
  beginCalls = 0;
  commitCalls = 0;
  rollbackCalls = 0;
  releasedConnections = 0;
  failOnSql: string | null = null;
  private snapshot: Snapshot | null = null;

  snapshotState(): Snapshot {
    return {
      companies: this.companies.map((row) => ({ ...row })),
      aliases: this.aliases.map((row) => ({ ...row })),
      importRuns: this.importRuns.map((row) => ({ ...row })),
      nextCompanyId: this.nextCompanyId,
      nextAliasId: this.nextAliasId,
    };
  }

  restore(state: Snapshot): void {
    this.companies = state.companies;
    this.aliases = state.aliases;
    this.importRuns = state.importRuns;
    this.nextCompanyId = state.nextCompanyId;
    this.nextAliasId = state.nextAliasId;
  }

  async query(sql: string, params: unknown[] = []): Promise<[unknown]> {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    if (this.failOnSql && normalized.includes(this.failOnSql)) {
      throw new Error(`Simulated database failure on: ${this.failOnSql}`);
    }

    if (normalized.startsWith('SELECT id, company_number')) {
      return [this.companies.map((row) => ({ ...row }))];
    }
    if (normalized.startsWith('SELECT id, company_id')) {
      return [this.aliases.map((row) => ({ ...row }))];
    }
    if (normalized.startsWith('INSERT INTO companies')) {
      const id = this.nextCompanyId++;
      this.companies.push({
        id,
        company_number: asString(params[0]),
        name: asString(params[1]),
        name_normalized: asString(params[2]),
        name_canonical: asString(params[3]),
        state: asString(params[4]),
        status: asString(params[5]),
        incorporated: asString(params[6]),
        paid_up_capital_inr: asNumber(params[7]),
        source_row_number: asNumber(params[8]),
        source_raw: asString(params[9]),
      });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (normalized.startsWith('INSERT INTO company_aliases')) {
      const id = this.nextAliasId++;
      this.aliases.push({
        id,
        company_id: asNumber(params[0]),
        alias_name: asString(params[1]),
        alias_normalized: asString(params[2]),
        alias_canonical: asString(params[3]),
        alias_type: 'previous_name',
        source_row_number: asNumber(params[4]),
      });
      return [{ insertId: id, affectedRows: 1 }];
    }
    if (normalized.startsWith('UPDATE companies')) {
      const id = asNumber(params[9]);
      const target = this.companies.find((row) => row.id === id);
      if (!target) throw new Error(`Company id ${id} not found in fake database`);
      target.name = asString(params[0]);
      target.name_normalized = asString(params[1]);
      target.name_canonical = asString(params[2]);
      target.state = asString(params[3]);
      target.status = asString(params[4]);
      target.incorporated = asString(params[5]);
      target.paid_up_capital_inr = asNumber(params[6]);
      target.source_row_number = asNumber(params[7]);
      target.source_raw = asString(params[8]);
      return [{ affectedRows: 1 }];
    }
    if (normalized.startsWith('DELETE FROM company_aliases WHERE company_id')) {
      const companyId = asNumber(params[0]);
      const before = this.aliases.length;
      this.aliases = this.aliases.filter((row) => row.company_id !== companyId);
      return [{ affectedRows: before - this.aliases.length }];
    }
    if (normalized.startsWith('INSERT INTO import_runs')) {
      this.importRuns.push({
        source_filename: asString(params[0]),
        source_sha256: asString(params[1]),
        mode: asString(params[2]),
        total_rows: asNumber(params[3]),
        inserted_rows: asNumber(params[4]),
        updated_rows: asNumber(params[5]),
        unchanged_rows: asNumber(params[6]),
        skipped_rows: asNumber(params[7]),
        failed_rows: asNumber(params[8]),
        status: 'completed',
        report_json: asString(params[9]),
      });
      return [{ insertId: this.importRuns.length, affectedRows: 1 }];
    }
    throw new Error(`Unsupported SQL in fake database: ${normalized}`);
  }

  asPool(): Pool {
    const connection = {
      beginTransaction: async () => {
        this.beginCalls += 1;
        this.snapshot = this.snapshotState();
      },
      commit: async () => {
        this.commitCalls += 1;
        this.snapshot = null;
      },
      rollback: async () => {
        this.rollbackCalls += 1;
        if (this.snapshot) {
          this.restore(this.snapshot);
          this.snapshot = null;
        }
      },
      release: () => {
        this.releasedConnections += 1;
      },
      query: (sql: string, params?: unknown[]) => this.query(sql, params),
    };
    return {
      getConnection: async () => connection,
    } as unknown as Pool;
  }
}

const HEADER = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';

interface SeedRow {
  company_number: string;
  name: string;
  old_name: string;
  state: string;
  incorporated: string;
  status: string;
  paid_up_capital_inr: string;
}

const BASE_ROWS: SeedRow[] = [
  {
    company_number: 'U11111KA2015PTC100001',
    name: 'Aster Technologies Private Limited',
    old_name: '',
    state: 'Karnataka',
    incorporated: '2015-06-12',
    status: 'Active',
    paid_up_capital_inr: '1000000',
  },
  {
    company_number: 'U22222MH2018PLC100002',
    name: 'Meridian Foods Limited',
    old_name: 'Bluebird Snacks Pvt Ltd',
    state: 'Maharashtra',
    incorporated: '2018-01-31',
    status: 'Active',
    paid_up_capital_inr: '2000000',
  },
  {
    company_number: 'U33333GJ2010PLC100003',
    name: 'Zenith Steel Works Limited',
    old_name: 'Zenith Steel Pvt Ltd',
    state: 'Gujarat',
    incorporated: '2010-12-01',
    status: 'Strike Off',
    paid_up_capital_inr: '5000000',
  },
];

function parseRows(rows: SeedRow[]): { rows: ParsedCompanyRow[]; totalRows: number } {
  const lines = rows.map((r) =>
    [r.company_number, r.name, r.old_name, r.state, r.incorporated, r.status, r.paid_up_capital_inr].join(','),
  );
  const parsed = parseCompaniesCsv(Buffer.from(`${HEADER}\n${lines.join('\n')}\n`, 'utf8'));
  expect(parsed.failedRows).toBe(0);
  return { rows: parsed.rows, totalRows: parsed.totalRows };
}

const SHA = 'a'.repeat(64);

async function run(
  pool: Pool | null,
  rows: ParsedCompanyRow[],
  mode: 'dry-run' | 'apply',
  totalRows = rows.length,
) {
  return importCompanies({
    rows,
    issues: [],
    totalRows,
    skippedRows: 0,
    failedRows: 0,
    mode,
    sourceFile: 'synthetic.csv',
    sourceSha256: SHA,
    pool,
  });
}

let db: FakeDatabase;

beforeEach(() => {
  db = new FakeDatabase();
});

describe('importCompanies — dry run and apply', () => {
  it('supports a dry run without a database connection', async () => {
    const { rows } = parseRows(BASE_ROWS);
    const report = await run(null, rows, 'dry-run');
    expect(report).toMatchObject({
      mode: 'dry-run',
      dbCompared: false,
      totalRows: 3,
      validRows: 3,
      insertedRows: 0,
      updatedRows: 0,
      unchangedRows: 0,
      wouldImportRows: 3,
      failedRows: 0,
      skippedRows: 0,
      aliases: { inserted: 0, updated: 0, unchanged: 0, removed: 0 },
    });
  });

  it('plans inserts during a database-backed dry run and rolls everything back', async () => {
    const { rows } = parseRows(BASE_ROWS);
    const pool = db.asPool();
    const report = await run(pool, rows, 'dry-run');

    expect(report).toMatchObject({
      mode: 'dry-run',
      dbCompared: true,
      insertedRows: 3,
      updatedRows: 0,
      unchangedRows: 0,
      wouldImportRows: 3,
      aliases: { inserted: 2, updated: 0, unchanged: 0, removed: 0 },
    });
    expect(db.beginCalls).toBe(1);
    expect(db.commitCalls).toBe(0);
    expect(db.rollbackCalls).toBe(1);
    expect(db.companies).toHaveLength(0);
    expect(db.aliases).toHaveLength(0);
    expect(db.importRuns).toHaveLength(0);
    expect(db.releasedConnections).toBe(1);
  });

  it('applies the import once and reports inserted companies and aliases', async () => {
    const { rows } = parseRows(BASE_ROWS);
    const report = await run(db.asPool(), rows, 'apply');

    expect(report).toMatchObject({
      mode: 'apply',
      dbCompared: true,
      totalRows: 3,
      validRows: 3,
      insertedRows: 3,
      updatedRows: 0,
      unchangedRows: 0,
      wouldImportRows: 3,
      aliases: { inserted: 2, updated: 0, unchanged: 0, removed: 0 },
    });
    expect(db.companies).toHaveLength(3);
    expect(db.aliases).toHaveLength(2);
    expect(db.importRuns).toHaveLength(1);
    expect(db.importRuns[0]).toMatchObject({
      source_filename: 'synthetic.csv',
      source_sha256: SHA,
      mode: 'apply',
      total_rows: 3,
      inserted_rows: 3,
      unchanged_rows: 0,
      status: 'completed',
    });
    expect(db.commitCalls).toBe(1);
    expect(db.rollbackCalls).toBe(0);
    expect(db.releasedConnections).toBe(1);

    const meridian = db.companies.find((c) => c.company_number === 'U22222MH2018PLC100002');
    expect(meridian).toMatchObject({
      name: 'Meridian Foods Limited',
      source_row_number: 3,
      paid_up_capital_inr: 2000000,
    });
    expect(JSON.parse(meridian!.source_raw)).toMatchObject({
      old_name: 'Bluebird Snacks Pvt Ltd',
      company_number: 'U22222MH2018PLC100002',
    });
  });

  it('is idempotent: a second apply reports every company and alias unchanged', async () => {
    const { rows } = parseRows(BASE_ROWS);
    const pool = db.asPool();

    await run(pool, rows, 'apply');
    const second = await run(pool, rows, 'apply');

    expect(second).toMatchObject({
      insertedRows: 0,
      updatedRows: 0,
      unchangedRows: 3,
      wouldImportRows: 0,
      aliases: { inserted: 0, updated: 0, unchanged: 2, removed: 0 },
    });
    expect(db.companies).toHaveLength(3);
    expect(db.aliases).toHaveLength(2);
    expect(db.importRuns).toHaveLength(2);

    const dryRun = await run(pool, rows, 'dry-run');
    expect(dryRun).toMatchObject({
      insertedRows: 0,
      updatedRows: 0,
      unchangedRows: 3,
      wouldImportRows: 0,
      aliases: { inserted: 0, updated: 0, unchanged: 2, removed: 0 },
    });
    expect(db.companies).toHaveLength(3);
    expect(db.importRuns).toHaveLength(2);
  });

  it('updates changed companies and replaces changed aliases', async () => {
    const pool = db.asPool();
    await run(pool, parseRows(BASE_ROWS).rows, 'apply');

    const changed = BASE_ROWS.map((row) =>
      row.company_number === 'U22222MH2018PLC100002'
        ? {
            ...row,
            name: 'Meridian Foods & Snacks Limited',
            status: 'Amalgamated',
            old_name: 'Bluebird Snacks Private Limited',
          }
        : row,
    );
    const report = await run(pool, parseRows(changed).rows, 'apply');

    expect(report).toMatchObject({
      insertedRows: 0,
      updatedRows: 1,
      unchangedRows: 2,
      wouldImportRows: 1,
      aliases: { inserted: 0, updated: 1, unchanged: 1, removed: 1 },
    });
    const meridian = db.companies.find((c) => c.company_number === 'U22222MH2018PLC100002')!;
    expect(meridian.name).toBe('Meridian Foods & Snacks Limited');
    expect(meridian.status).toBe('Amalgamated');
    expect(meridian.name_canonical).toBe('meridian foods and snacks limited');
    const meridianAliases = db.aliases.filter((a) => a.company_id === meridian.id);
    expect(meridianAliases).toHaveLength(1);
    expect(meridianAliases[0]!.alias_name).toBe('Bluebird Snacks Private Limited');

    const after = await run(pool, parseRows(changed).rows, 'apply');
    expect(after).toMatchObject({
      updatedRows: 0,
      unchangedRows: 3,
      aliases: { inserted: 0, updated: 0, unchanged: 2, removed: 0 },
    });
  });

  it('adds an alias to a company that previously had none', async () => {
    const pool = db.asPool();
    await run(pool, parseRows(BASE_ROWS).rows, 'apply');

    const changed = BASE_ROWS.map((row) =>
      row.company_number === 'U11111KA2015PTC100001'
        ? { ...row, old_name: 'Aster Softech Private Limited' }
        : row,
    );
    const report = await run(pool, parseRows(changed).rows, 'apply');
    expect(report).toMatchObject({
      insertedRows: 0,
      updatedRows: 1,
      unchangedRows: 2,
      aliases: { inserted: 1, updated: 0, unchanged: 2, removed: 0 },
    });
    expect(db.aliases.some((a) => a.alias_name === 'Aster Softech Private Limited')).toBe(true);
  });

  it('removes an alias when the source row no longer has an old name', async () => {
    const pool = db.asPool();
    await run(pool, parseRows(BASE_ROWS).rows, 'apply');

    const changed = BASE_ROWS.map((row) =>
      row.company_number === 'U22222MH2018PLC100002' ? { ...row, old_name: '' } : row,
    );
    const report = await run(pool, parseRows(changed).rows, 'apply');
    expect(report).toMatchObject({
      insertedRows: 0,
      updatedRows: 1,
      unchangedRows: 2,
      aliases: { inserted: 0, updated: 0, unchanged: 1, removed: 1 },
    });
    const meridian = db.companies.find((c) => c.company_number === 'U22222MH2018PLC100002')!;
    expect(db.aliases.filter((a) => a.company_id === meridian.id)).toHaveLength(0);
  });
});

describe('importCompanies — safety and failures', () => {
  it('rolls back the whole transaction if any write fails', async () => {
    const { rows } = parseRows(BASE_ROWS);
    db.failOnSql = 'INSERT INTO company_aliases';

    await expect(run(db.asPool(), rows, 'apply')).rejects.toThrow(/Simulated database failure/);
    expect(db.commitCalls).toBe(0);
    expect(db.rollbackCalls).toBe(1);
    expect(db.companies).toHaveLength(0);
    expect(db.aliases).toHaveLength(0);
    expect(db.importRuns).toHaveLength(0);
    expect(db.releasedConnections).toBe(1);
  });

  it('aborts before opening a transaction when the parsed CSV has failed rows', async () => {
    await expect(
      importCompanies({
        rows: [],
        issues: [
          {
            rowNumber: 2,
            severity: 'failed',
            reason: 'invalid_company_number',
            message: 'Invalid row.',
          },
        ],
        totalRows: 1,
        skippedRows: 0,
        failedRows: 1,
        mode: 'apply',
        sourceFile: 'bad.csv',
        sourceSha256: SHA,
        pool: db.asPool(),
      }),
    ).rejects.toThrow(/failed rows/);
    expect(db.beginCalls).toBe(0);
    expect(db.companies).toHaveLength(0);
  });

  it('requires a database for --apply', async () => {
    const { rows } = parseRows(BASE_ROWS);
    await expect(run(null, rows, 'apply')).rejects.toThrow(/DATABASE_URL is required/);
  });

  it('restores the connection and leaves no partial import run after a failed second apply', async () => {
    const pool = db.asPool();
    await run(pool, parseRows(BASE_ROWS).rows, 'apply');
    const before = db.snapshotState();

    const changed = BASE_ROWS.map((row) =>
      row.company_number === 'U11111KA2015PTC100001' ? { ...row, status: 'Amalgamated' } : row,
    );
    db.failOnSql = 'INSERT INTO import_runs';
    await expect(run(pool, parseRows(changed).rows, 'apply')).rejects.toThrow(/import_runs/);

    expect(db.snapshotState()).toEqual(before);
    expect(db.releasedConnections).toBe(2);
  });
});
