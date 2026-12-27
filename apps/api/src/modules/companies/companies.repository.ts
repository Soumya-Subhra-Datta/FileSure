import type { Pool, RowDataPacket } from 'mysql2/promise';
import { DatabaseUnavailableError } from '../../errors.js';
import type {
  CompanyAlias,
  CompanyDetail,
  CompanyRecord,
  FilterOptions,
  FilterOption,
  SearchCandidate,
  SearchExample,
  SearchFilters,
} from './types.js';

export interface CompanyRepository {
  ping(): Promise<void>;
  getFilterValues(): Promise<{ states: string[]; statuses: string[] }>;
  getFilterOptions(): Promise<FilterOptions>;
  getCandidates(filters: SearchFilters): Promise<SearchCandidate[]>;
  getById(id: number): Promise<CompanyDetail | null>;
}

type DbRow = RowDataPacket & Record<string, unknown>;

const asString = (value: unknown): string => (value === null || value === undefined ? '' : String(value));
const asNumber = (value: unknown): number => Number(value ?? 0);

function parseSourceRaw(value: unknown): Record<string, string> {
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
      // Fall through to an empty object; the raw row is audit data only.
    }
  }
  return {};
}

function mapCompany(row: DbRow): CompanyRecord {
  return {
    id: asNumber(row.id),
    companyNumber: asString(row.company_number),
    name: asString(row.name),
    nameNormalized: asString(row.name_normalized),
    nameCanonical: asString(row.name_canonical),
    state: asString(row.state),
    status: asString(row.status),
    incorporated: asString(row.incorporated),
    paidUpCapitalInr: asNumber(row.paid_up_capital_inr),
    sourceRowNumber: asNumber(row.source_row_number),
  };
}

const COMPANY_COLUMNS = `
  c.id, c.company_number, c.name, c.name_normalized, c.name_canonical,
  c.state, c.status, c.incorporated, c.paid_up_capital_inr, c.source_row_number
`;

export class MySqlCompanyRepository implements CompanyRepository {
  constructor(private readonly pool: Pool) {}

  async ping(): Promise<void> {
    try {
      await this.pool.query('SELECT 1 AS ok');
    } catch (error) {
      // Preserve the underlying driver error so readiness checks can log its
      // safe error code without exposing credentials or connection details.
      throw new DatabaseUnavailableError(undefined, { cause: error });
    }
  }

  async getFilterValues(): Promise<{ states: string[]; statuses: string[] }> {
    try {
      const [stateRows] = await this.pool.query<DbRow[]>(
        'SELECT DISTINCT state FROM companies ORDER BY state ASC',
      );
      const [statusRows] = await this.pool.query<DbRow[]>(
        'SELECT DISTINCT status FROM companies ORDER BY status ASC',
      );
      return {
        states: stateRows.map((row) => asString(row.state)),
        statuses: statusRows.map((row) => asString(row.status)),
      };
    } catch {
      throw new DatabaseUnavailableError();
    }
  }

  async getFilterOptions(): Promise<FilterOptions> {
    try {
      const [stateRows] = await this.pool.query<DbRow[]>(
        'SELECT state AS value, COUNT(*) AS count FROM companies GROUP BY state ORDER BY count DESC, state ASC',
      );
      const [statusRows] = await this.pool.query<DbRow[]>(
        'SELECT status AS value, COUNT(*) AS count FROM companies GROUP BY status ORDER BY count DESC, status ASC',
      );
      const [[totalRow]] = await this.pool.query<DbRow[]>(
        'SELECT COUNT(*) AS total FROM companies',
      );

      const states: FilterOption[] = stateRows.map((row) => ({
        value: asString(row.value),
        count: asNumber(row.count),
      }));
      const statuses: FilterOption[] = statusRows.map((row) => ({
        value: asString(row.value),
        count: asNumber(row.count),
      }));
      const totalCompanies = asNumber(totalRow?.total);
      const examples: SearchExample[] = [];

      const [[numberRow]] = await this.pool.query<DbRow[]>(
        'SELECT company_number FROM companies ORDER BY id ASC LIMIT 1',
      );
      if (numberRow) {
        examples.push({
          label: 'Company number',
          query: asString(numberRow.company_number),
          kind: 'company_number',
        });
      }

      const [[duplicateNameRow]] = await this.pool.query<DbRow[]>(
        `SELECT name, COUNT(*) AS occurrences
         FROM companies
         GROUP BY name
         HAVING COUNT(*) > 1
         ORDER BY occurrences DESC, name ASC
         LIMIT 1`,
      );
      let anyNameRow: DbRow | undefined;
      if (!duplicateNameRow) {
        const [nameRows] = await this.pool.query<DbRow[]>(
          'SELECT name FROM companies ORDER BY id ASC LIMIT 1',
        );
        anyNameRow = nameRows[0];
      }
      const currentName = duplicateNameRow
        ? asString(duplicateNameRow.name)
        : anyNameRow
          ? asString(anyNameRow.name)
          : '';
      if (currentName) {
        const occurrences = duplicateNameRow ? asNumber(duplicateNameRow.occurrences) : 1;
        examples.push({
          label: occurrences > 1 ? `Current name (${occurrences} companies)` : 'Current name',
          query: currentName,
          kind: 'current_name',
        });
      }

      const [[aliasRow]] = await this.pool.query<DbRow[]>(
        `SELECT a.alias_name
         FROM company_aliases a
         INNER JOIN companies c ON c.id = a.company_id
         ORDER BY a.id ASC
         LIMIT 1`,
      );
      if (aliasRow) {
        examples.push({
          label: 'Previous name',
          query: asString(aliasRow.alias_name),
          kind: 'previous_name',
        });
      }

      return { states, statuses, totalCompanies, examples };
    } catch {
      throw new DatabaseUnavailableError();
    }
  }

  async getCandidates(filters: SearchFilters): Promise<SearchCandidate[]> {
    try {
      const conditions: string[] = [];
      const params: string[] = [];
      if (filters.state) {
        conditions.push('c.state = ?');
        params.push(filters.state);
      }
      if (filters.status) {
        conditions.push('c.status = ?');
        params.push(filters.status);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const [rows] = await this.pool.query<DbRow[]>(
        `SELECT ${COMPANY_COLUMNS},
                a.id AS alias_id, a.alias_name, a.alias_normalized, a.alias_canonical, a.alias_type
         FROM companies c
         LEFT JOIN company_aliases a ON a.company_id = c.id
         ${where}
         ORDER BY c.id ASC, a.id ASC`,
        params,
      );

      const byId = new Map<number, SearchCandidate>();
      for (const row of rows) {
        const company = mapCompany(row);
        let candidate = byId.get(company.id);
        if (!candidate) {
          candidate = { company, aliases: [] };
          byId.set(company.id, candidate);
        }
        if (row.alias_id !== null && row.alias_id !== undefined) {
          const alias: CompanyAlias = {
            id: asNumber(row.alias_id),
            companyId: company.id,
            aliasName: asString(row.alias_name),
            aliasNormalized: asString(row.alias_normalized),
            aliasCanonical: asString(row.alias_canonical),
            aliasType: asString(row.alias_type),
          };
          candidate.aliases.push(alias);
        }
      }
      return [...byId.values()];
    } catch {
      throw new DatabaseUnavailableError();
    }
  }

  async getById(id: number): Promise<CompanyDetail | null> {
    try {
      const [[row]] = await this.pool.query<DbRow[]>(
        `SELECT ${COMPANY_COLUMNS}, c.source_raw
         FROM companies c
         WHERE c.id = ?
         LIMIT 1`,
        [id],
      );
      if (!row) return null;

      const [aliasRows] = await this.pool.query<DbRow[]>(
        `SELECT alias_name, alias_type
         FROM company_aliases
         WHERE company_id = ?
         ORDER BY id ASC`,
        [id],
      );

      const company = mapCompany(row);
      return {
        ...company,
        sourceRaw: parseSourceRaw(row.source_raw),
        aliases: aliasRows.map((alias) => ({
          name: asString(alias.alias_name),
          type: asString(alias.alias_type),
        })),
      };
    } catch {
      throw new DatabaseUnavailableError();
    }
  }
}
