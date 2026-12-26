import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CsvFormatError,
  EXPECTED_COLUMNS,
  parseCompaniesCsv,
} from '../src/modules/companies/csv.js';

const HEADER = EXPECTED_COLUMNS.join(',');

function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function row(values: string[]): string {
  return values.map(csvField).join(',');
}

const validRow = (overrides: Partial<Record<(typeof EXPECTED_COLUMNS)[number], string>> = {}) => {
  const base = {
    company_number: 'U11111KA2015PTC100001',
    name: 'Aster Technologies Private Limited',
    old_name: '',
    state: 'Karnataka',
    incorporated: '2015-06-12',
    status: 'Active',
    paid_up_capital_inr: '1000000',
    ...overrides,
  };
  return EXPECTED_COLUMNS.map((column) => base[column]);
};

const csv = (rows: string[][]): Buffer => Buffer.from([HEADER, ...rows.map((r) => r.join(','))].join('\n') + '\n', 'utf8');

describe('parseCompaniesCsv — valid input', () => {
  it('parses valid rows, preserves raw values and derives normalised/canonical names', () => {
    const result = parseCompaniesCsv(
      csv([
        validRow(),
        validRow({
          company_number: 'U22222MH2018PLC100002',
          name: 'Meridian Foods Limited',
          old_name: 'Bluebird Snacks Pvt Ltd',
          state: 'Maharashtra',
          incorporated: '2018-01-31',
          status: 'Amalgamated',
          paid_up_capital_inr: '25000000',
        }),
        validRow({
          company_number: 'U33333GJ2010PLC100003',
          name: 'Zenith Steel Works Limited',
          state: 'Gujarat',
          incorporated: '2010-12-01',
          status: 'Strike Off',
          paid_up_capital_inr: '49900000',
        }),
      ]),
    );

    expect(result.totalRows).toBe(3);
    expect(result.rows).toHaveLength(3);
    expect(result.failedRows).toBe(0);
    expect(result.skippedRows).toBe(0);
    expect(result.issues).toEqual([]);

    expect(result.rows[0]).toMatchObject({
      rowNumber: 2,
      companyNumber: 'U11111KA2015PTC100001',
      name: 'Aster Technologies Private Limited',
      nameNormalized: 'aster technologies private limited',
      nameCanonical: 'aster technologies private limited',
      oldName: null,
      oldNameNormalized: null,
      oldNameCanonical: null,
      state: 'Karnataka',
      status: 'Active',
      incorporated: '2015-06-12',
      paidUpCapitalInr: 1000000,
    });
    expect(result.rows[0]!.raw).toEqual({
      company_number: 'U11111KA2015PTC100001',
      name: 'Aster Technologies Private Limited',
      old_name: '',
      state: 'Karnataka',
      incorporated: '2015-06-12',
      status: 'Active',
      paid_up_capital_inr: '1000000',
    });

    expect(result.rows[1]).toMatchObject({
      rowNumber: 3,
      oldName: 'Bluebird Snacks Pvt Ltd',
      oldNameNormalized: 'bluebird snacks pvt ltd',
      oldNameCanonical: 'bluebird snacks private limited',
    });
    expect(result.rows[2]!.oldName).toBeNull();
  });

  it('supports a UTF-8 BOM, CRLF line endings, quoted fields with commas and escaped quotes', () => {
    const name = 'Aster, "Bright" Technologies Private Limited';
    const oldName = 'Nimbus, Labs Private Limited';
    const content =
      '\uFEFF' +
      [
        HEADER,
        row(validRow({ name, old_name: oldName })),
        row(
          validRow({
            company_number: 'U22222MH2018PLC100002',
            name: 'Meridian Foods Limited',
            state: 'Maharashtra',
          }),
        ),
      ].join('\r\n') +
      '\r\n';

    const result = parseCompaniesCsv(Buffer.from(content, 'utf8'));
    expect(result.rows).toHaveLength(2);
    expect(result.failedRows).toBe(0);
    expect(result.rows[0]!.name).toBe(name);
    expect(result.rows[0]!.oldName).toBe(oldName);
    expect(result.rows[0]!.raw.name).toBe(name);
  });

  it('supports a header-only file with zero data rows', () => {
    const result = parseCompaniesCsv(Buffer.from(`${HEADER}\n`, 'utf8'));
    expect(result.totalRows).toBe(0);
    expect(result.rows).toEqual([]);
    expect(result.issues).toEqual([]);
  });

  it('accepts a large safe integer paid-up capital', () => {
    const result = parseCompaniesCsv(csv([validRow({ paid_up_capital_inr: '9007199254740991' })]));
    expect(result.failedRows).toBe(0);
    expect(result.rows[0]!.paidUpCapitalInr).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('parseCompaniesCsv — structural errors', () => {
  it('rejects an empty file', () => {
    expect(() => parseCompaniesCsv(Buffer.from('', 'utf8'))).toThrow(CsvFormatError);
  });

  it('rejects a file with the wrong header', () => {
    const wrongHeader = Buffer.from('company_number,name,state\n', 'utf8');
    expect(() => parseCompaniesCsv(wrongHeader)).toThrow(/Unexpected CSV header/);
  });

  it('rejects a header with columns in the wrong order', () => {
    const swapped = EXPECTED_COLUMNS.map((c) => (c === 'name' ? 'state' : c === 'state' ? 'name' : c));
    const content = Buffer.from(`${swapped.join(',')}\n`, 'utf8');
    expect(() => parseCompaniesCsv(content)).toThrow(CsvFormatError);
  });

  it('skips fully blank rows and reports them without failing valid rows', () => {
    const content = [HEADER, row(validRow()), ',,,,,,', '', row(validRow({ company_number: 'U22222MH2018PLC100002', name: 'Meridian Foods Limited', state: 'Maharashtra' }))].join('\n') + '\n';
    const result = parseCompaniesCsv(Buffer.from(content, 'utf8'));
    expect(result.totalRows).toBe(4);
    expect(result.rows).toHaveLength(2);
    expect(result.skippedRows).toBe(2);
    expect(result.failedRows).toBe(0);
    expect(result.issues).toEqual([
      expect.objectContaining({ rowNumber: 3, severity: 'skipped', reason: 'blank_row' }),
      expect.objectContaining({ rowNumber: 4, severity: 'skipped', reason: 'blank_row' }),
    ]);
  });

  it('fails rows with the wrong number of columns', () => {
    const content = `${HEADER}\n${row(validRow())}\nonly,three,columns\n`;
    const result = parseCompaniesCsv(Buffer.from(content, 'utf8'));
    expect(result.rows).toHaveLength(1);
    expect(result.failedRows).toBe(1);
    expect(result.issues[0]).toMatchObject({
      rowNumber: 3,
      severity: 'failed',
      reason: 'invalid_column_count',
    });
  });
});

describe('parseCompaniesCsv — field validation', () => {
  it('reports every invalid field with a clear reason', () => {
    const result = parseCompaniesCsv(
      csv([
        validRow({
          company_number: 'BAD123',
          name: '',
          old_name: 'x'.repeat(256),
          state: '',
          incorporated: '2023-02-30',
          status: '',
          paid_up_capital_inr: '0',
        }),
      ]),
    );
    expect(result.rows).toEqual([]);
    expect(result.failedRows).toBe(1);
    const reason = result.issues[0]!.reason;
    for (const expected of [
      'invalid_company_number',
      'missing_name',
      'old_name_too_long',
      'missing_state',
      'invalid_incorporated_date',
      'missing_status',
      'invalid_paid_up_capital',
    ]) {
      expect(reason).toContain(expected);
    }
  });

  it.each(['0', '-100', '12.5', 'abc', '1e6', '0x10', '9007199254740992', ''])(
    'rejects invalid paid-up capital %j',
    (capital) => {
      const result = parseCompaniesCsv(csv([validRow({ paid_up_capital_inr: capital })]));
      expect(result.rows).toEqual([]);
      expect(result.failedRows).toBe(1);
      expect(result.issues[0]!.reason).toContain('invalid_paid_up_capital');
    },
  );

  it.each(['2023-02-30', '2023-13-01', '2023-00-10', '2023-1-1', '12/01/2023', '0000-01-01', ''])(
    'rejects invalid incorporation date %j',
    (date) => {
      const result = parseCompaniesCsv(csv([validRow({ incorporated: date })]));
      expect(result.rows).toEqual([]);
      expect(result.failedRows).toBe(1);
      expect(result.issues[0]!.reason).toContain('invalid_incorporated_date');
    },
  );

  it('accepts leap-day dates', () => {
    const result = parseCompaniesCsv(csv([validRow({ incorporated: '2024-02-29' })]));
    expect(result.failedRows).toBe(0);
    expect(result.rows[0]!.incorporated).toBe('2024-02-29');
  });

  it.each([
    'u11111ka2015ptc100001',
    'U1111KA2015PTC100001',
    'U11111KA2015XYZ100001',
    'U11111KA2015PTC100001X',
    'U11111KA2015PTC10000A',
    '',
  ])('rejects invalid company number %j', (number) => {
    const result = parseCompaniesCsv(csv([validRow({ company_number: number })]));
    expect(result.rows).toEqual([]);
    expect(result.issues[0]!.reason).toMatch(/missing_company_number|invalid_company_number/);
  });

  it('rejects overlong state and status values', () => {
    const result = parseCompaniesCsv(
      csv([validRow({ state: 'S'.repeat(101), status: 'T'.repeat(101) })]),
    );
    expect(result.issues[0]!.reason).toContain('state_too_long');
    expect(result.issues[0]!.reason).toContain('status_too_long');
  });

  it('trims surrounding whitespace for validation while preserving raw audit values', () => {
    const result = parseCompaniesCsv(
      csv([validRow({ company_number: ' U11111KA2015PTC100001 ', name: ' Aster Technologies Private Limited ', state: ' Karnataka ' })]),
    );
    expect(result.failedRows).toBe(0);
    expect(result.rows[0]!.companyNumber).toBe('U11111KA2015PTC100001');
    expect(result.rows[0]!.name).toBe('Aster Technologies Private Limited');
    expect(result.rows[0]!.raw.company_number).toBe(' U11111KA2015PTC100001 ');
  });
});

describe('parseCompaniesCsv — duplicates and conflicts', () => {
  it('skips an exact duplicate row and reports it', () => {
    const result = parseCompaniesCsv(csv([validRow(), validRow()]));
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.rowNumber).toBe(2);
    expect(result.skippedRows).toBe(1);
    expect(result.failedRows).toBe(0);
    expect(result.issues).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        severity: 'skipped',
        reason: 'duplicate_row',
        companyNumber: 'U11111KA2015PTC100001',
      }),
    ]);
  });

  it('fails the import when the same company number has conflicting data', () => {
    const result = parseCompaniesCsv(
      csv([validRow(), validRow({ name: 'Different Name Private Limited' })]),
    );
    expect(result.rows).toHaveLength(1);
    expect(result.failedRows).toBe(1);
    expect(result.skippedRows).toBe(0);
    expect(result.issues).toEqual([
      expect.objectContaining({
        rowNumber: 3,
        severity: 'failed',
        reason: 'conflicting_company_number',
        companyNumber: 'U11111KA2015PTC100001',
      }),
    ]);
  });

  it('treats a row as an exact duplicate only when every data field matches', () => {
    for (const field of EXPECTED_COLUMNS) {
      const changed = validRow({
        company_number: 'U22222MH2018PLC100002',
        name: 'Meridian Foods Limited',
        old_name: 'Old Meridian Ltd',
        state: 'Maharashtra',
        incorporated: '2018-01-31',
        status: 'Active',
        paid_up_capital_inr: '2000000',
      });
      const base = [...changed];
      const changedIndex = EXPECTED_COLUMNS.indexOf(field);
      changed[changedIndex] = `${changed[changedIndex]}X`;
      // Keep the company number valid when testing conflicts on other fields.
      if (field === 'company_number') {
        changed[changedIndex] = 'U22222MH2018PLC100003';
      }
      const result = parseCompaniesCsv(csv([base, changed]));
      expect(result.rows.length).toBe(field === 'company_number' ? 2 : 1);
      expect(result.failedRows).toBe(field === 'company_number' ? 0 : 1);
    }
  });
});

describe('supplied dataset (optional local audit)', () => {
  const candidates = [
    path.resolve(process.cwd(), '../../data/source/companies.csv'),
    path.resolve(process.cwd(), 'data/source/companies.csv'),
  ];
  const datasetPath = candidates.find((candidate) => existsSync(candidate));

  it.skipIf(!datasetPath)('matches the verified local dataset checksum and import counts', () => {
    const buffer = readFileSync(datasetPath!);
    const sha256 = createHash('sha256').update(buffer).digest('hex').toUpperCase();
    expect(sha256).toBe('FAD7D590EC092E0FD3C67A2CD499B39F7E7A84906CFC5357FDE6277B1A572E09');

    const parsed = parseCompaniesCsv(buffer);
    expect(parsed.totalRows).toBe(600);
    expect(parsed.failedRows).toBe(0);
    expect(parsed.skippedRows).toBe(0);
    expect(parsed.rows).toHaveLength(600);
    expect(parsed.rows.filter((r) => r.oldName !== null)).toHaveLength(90);
    expect(new Set(parsed.rows.map((r) => r.companyNumber)).size).toBe(600);
    expect(new Set(parsed.rows.map((r) => r.state)).size).toBe(10);
    expect(new Set(parsed.rows.map((r) => r.status)).size).toBe(4);
  });
});
