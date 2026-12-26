import { canonicalizeName, normalizeText } from '../../src/modules/companies/normalize.js';
import type {
  CompanyAlias,
  CompanyDetail,
  CompanyRecord,
  FilterOptions,
  SearchCandidate,
} from '../../src/modules/companies/types.js';
import type {
  CompanyRepository,
} from '../../src/modules/companies/companies.repository.js';

export interface CandidateSeed {
  id: number;
  companyNumber: string;
  name: string;
  state: string;
  status?: string;
  incorporated?: string;
  paidUpCapitalInr?: number;
  previousNames?: string[];
}

export function makeCompany(seed: CandidateSeed): CompanyRecord {
  return {
    id: seed.id,
    companyNumber: seed.companyNumber,
    name: seed.name,
    nameNormalized: normalizeText(seed.name),
    nameCanonical: canonicalizeName(seed.name),
    state: seed.state,
    status: seed.status ?? 'Active',
    incorporated: seed.incorporated ?? '2015-06-12',
    paidUpCapitalInr: seed.paidUpCapitalInr ?? 1_000_000,
    sourceRowNumber: seed.id + 1,
  };
}

export function makeCandidate(seed: CandidateSeed): SearchCandidate {
  const company = makeCompany(seed);
  let aliasId = seed.id * 100;
  const aliases: CompanyAlias[] = (seed.previousNames ?? []).map((aliasName) => {
    aliasId += 1;
    return {
      id: aliasId,
      companyId: seed.id,
      aliasName,
      aliasNormalized: normalizeText(aliasName),
      aliasCanonical: canonicalizeName(aliasName),
      aliasType: 'previous_name',
    };
  });
  return { company, aliases };
}

export const SYNTHETIC_CANDIDATES: CandidateSeed[] = [
  {
    id: 1,
    companyNumber: 'U11111KA2015PTC100001',
    name: 'Aster Technologies Private Limited',
    state: 'Karnataka',
    status: 'Active',
    previousNames: ['Nimbus Labs Private Limited'],
  },
  {
    id: 2,
    companyNumber: 'U22222MH2018PLC100002',
    name: 'Aster Technologies Limited',
    state: 'Maharashtra',
    status: 'Active',
  },
  {
    id: 3,
    companyNumber: 'U33333GJ2010PLC100003',
    name: 'Meridian Foods Limited',
    state: 'Gujarat',
    status: 'Active',
    previousNames: ['Bluebird Snacks Private Limited'],
  },
  {
    id: 4,
    companyNumber: 'U44444GJ2014PTC100004',
    name: 'Bluebird Snacks Private Limited',
    state: 'Gujarat',
    status: 'Active',
  },
  {
    id: 5,
    companyNumber: 'U60001KA2011PTC110001',
    name: 'Cedar Grove Foods Private Limited',
    state: 'Karnataka',
    status: 'Active',
  },
  {
    id: 6,
    companyNumber: 'U60002DL2011PTC110002',
    name: 'Cedar Grove Foods Private Limited',
    state: 'Delhi',
    status: 'Strike Off',
  },
  {
    id: 7,
    companyNumber: 'U60003MH2012PTC110003',
    name: 'Cedar Grove Foods Private Limited',
    state: 'Maharashtra',
    status: 'Active',
  },
  {
    id: 8,
    companyNumber: 'U80001TN2016PTC120001',
    name: 'Verdant Analytics Private Limited',
    state: 'Tamil Nadu',
    status: 'Under Liquidation',
    previousNames: ['Verdant Insights Pvt Ltd'],
  },
  {
    id: 9,
    companyNumber: 'U90001WB2009PLC130001',
    name: 'Zenith Steel Works Limited',
    state: 'West Bengal',
    status: 'Amalgamated',
  },
  {
    id: 10,
    companyNumber: 'U11112KA2019PTC100005',
    name: 'Nimbus Labs Private Limited',
    state: 'Karnataka',
    status: 'Active',
  },
  {
    id: 11,
    companyNumber: 'U70001RJ2020PTC140001',
    name: 'Kestrel Renewable Energy Private Limited',
    state: 'Rajasthan',
    status: 'Active',
  },
];

export const SYNTHETIC_FILTER_OPTIONS: FilterOptions = {
  states: [
    { value: 'Karnataka', count: 3 },
    { value: 'Gujarat', count: 2 },
    { value: 'Maharashtra', count: 2 },
    { value: 'Delhi', count: 1 },
    { value: 'Rajasthan', count: 1 },
    { value: 'Tamil Nadu', count: 1 },
    { value: 'West Bengal', count: 1 },
  ],
  statuses: [
    { value: 'Active', count: 7 },
    { value: 'Amalgamated', count: 1 },
    { value: 'Strike Off', count: 1 },
    { value: 'Under Liquidation', count: 1 },
  ],
  totalCompanies: 11,
  examples: [
    { label: 'Company number', query: 'U11111KA2015PTC100001', kind: 'company_number' },
    { label: 'Current name (3 companies)', query: 'Cedar Grove Foods Private Limited', kind: 'current_name' },
    { label: 'Previous name', query: 'Bluebird Snacks Private Limited', kind: 'previous_name' },
  ],
};

export class InMemoryCompanyRepository implements CompanyRepository {
  candidates: SearchCandidate[];
  filterCalls = 0;
  candidateCalls: Array<{ state?: string; status?: string }> = [];
  pingCalls = 0;
  failPing = false;
  failFilterOptions: Error | null = null;
  failCandidates: Error | null = null;

  constructor(seeds: CandidateSeed[] = SYNTHETIC_CANDIDATES) {
    this.candidates = seeds.map(makeCandidate);
  }

  async ping(): Promise<void> {
    this.pingCalls += 1;
    if (this.failPing) throw new Error('database is down');
  }

  async getFilterValues(): Promise<{ states: string[]; statuses: string[] }> {
    this.filterCalls += 1;
    return {
      states: [...new Set(this.candidates.map((c) => c.company.state))].sort(),
      statuses: [...new Set(this.candidates.map((c) => c.company.status))].sort(),
    };
  }

  async getFilterOptions(): Promise<FilterOptions> {
    if (this.failFilterOptions) throw this.failFilterOptions;
    return SYNTHETIC_FILTER_OPTIONS;
  }

  async getCandidates(filters: { state?: string; status?: string }): Promise<SearchCandidate[]> {
    this.candidateCalls.push(filters);
    if (this.failCandidates) throw this.failCandidates;
    return this.candidates.filter(
      (candidate) =>
        (!filters.state || candidate.company.state === filters.state) &&
        (!filters.status || candidate.company.status === filters.status),
    );
  }

  async getById(id: number): Promise<CompanyDetail | null> {
    const found = this.candidates.find((candidate) => candidate.company.id === id);
    if (!found) return null;
    return {
      ...found.company,
      sourceRaw: {
        company_number: found.company.companyNumber,
        name: found.company.name,
        old_name: found.aliases[0]?.aliasName ?? '',
        state: found.company.state,
        incorporated: found.company.incorporated,
        status: found.company.status,
        paid_up_capital_inr: String(found.company.paidUpCapitalInr),
      },
      aliases: found.aliases.map((alias) => ({ name: alias.aliasName, type: alias.aliasType })),
    };
  }
}
