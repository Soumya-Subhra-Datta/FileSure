import Fuse from 'fuse.js';
import {
  canonicalizeName,
  compactCompanyNumber,
  getNameCore,
  getQueryCoreTokens,
  isDistinctiveClose,
  looksLikeCompanyNumber,
  normalizeText,
} from './normalize.js';
import type {
  CompanyRecord,
  MatchInfo,
  MatchType,
  RankedCompany,
  SearchCandidate,
} from './types.js';

export const MATCH_LABELS: Record<MatchType, string> = {
  company_number_exact: 'Exact company number',
  company_number_partial: 'Partial company number',
  current_name_exact: 'Exact current name',
  previous_name_exact: 'Previous name',
  current_name_normalized: 'Normalised current name',
  previous_name_normalized: 'Previous name (normalised)',
  current_name_partial: 'Partial current name',
  previous_name_partial: 'Partial previous name',
  current_name_fuzzy: 'Close spelling match',
  previous_name_fuzzy: 'Close spelling match (previous name)',
};

const STAGE_PRIORITY: Record<MatchType, number> = {
  company_number_exact: 1,
  company_number_partial: 2,
  current_name_exact: 3,
  previous_name_exact: 4,
  current_name_normalized: 5,
  previous_name_normalized: 6,
  current_name_partial: 7,
  previous_name_partial: 8,
  current_name_fuzzy: 9,
  previous_name_fuzzy: 10,
};

const FUZZY_THRESHOLD = 0.34;

interface BaseDoc {
  company: CompanyRecord;
  previousNames: string[];
  currentCore: string;
  currentCoreTokens: string[];
  aliasCore: string | null;
  aliasCoreTokens: string[];
}

interface CurrentFuseDoc {
  id: number;
  currentCore: string;
}

interface AliasFuseDoc {
  id: number;
  aliasCore: string;
}

function makeMatch(
  type: MatchType,
  score: number,
  field: MatchInfo['field'],
  matchedValue: string,
): MatchInfo {
  return { type, label: MATCH_LABELS[type], field, score, matchedValue };
}

function tokensMatchByPrefix(queryTokens: string[], targetTokens: string[]): boolean {
  if (queryTokens.length === 0 || targetTokens.length === 0) return false;
  const used = new Set<number>();

  const assign = (queryIndex: number): boolean => {
    if (queryIndex >= queryTokens.length) return true;
    const qt = queryTokens[queryIndex]!;
    for (let i = 0; i < targetTokens.length; i += 1) {
      if (used.has(i)) continue;
      const tt = targetTokens[i]!;
      if (tt === qt || (qt.length >= 2 && tt.startsWith(qt))) {
        used.add(i);
        if (assign(queryIndex + 1)) return true;
        used.delete(i);
      }
    }
    return false;
  };

  return assign(0);
}

function passesFuzzyGuard(queryTokens: string[], targetTokens: string[]): boolean {
  const distinctive = queryTokens.filter((token) => token.length >= 4);
  if (distinctive.length === 0 || targetTokens.length === 0) return false;
  return distinctive.every((qt) => targetTokens.some((tt) => isDistinctiveClose(qt, tt)));
}

function compareRanked(a: RankedCompany, b: RankedCompany): number {
  if (b.match.score !== a.match.score) return b.match.score - a.match.score;
  const stageDiff = STAGE_PRIORITY[a.match.type] - STAGE_PRIORITY[b.match.type];
  if (stageDiff !== 0) return stageDiff;
  const nameDiff = a.company.name.localeCompare(b.company.name);
  if (nameDiff !== 0) return nameDiff;
  return a.company.companyNumber.localeCompare(b.company.companyNumber);
}

function rankByNumber(compactQuery: string, candidates: SearchCandidate[]): RankedCompany[] {
  const exact = candidates.filter((c) => c.company.companyNumber === compactQuery);
  if (exact.length > 0) {
    return exact
      .map((c) => ({
        company: c.company,
        previousNames: c.aliases.map((a) => a.aliasName),
        match: makeMatch('company_number_exact', 1000, 'company_number', c.company.companyNumber),
      }))
      .sort(compareRanked);
  }

  if (compactQuery.length < 3) return [];

  return candidates
    .filter((c) => c.company.companyNumber.includes(compactQuery))
    .map((c) => {
      const prefixBonus = c.company.companyNumber.startsWith(compactQuery) ? 20 : 0;
      return {
        company: c.company,
        previousNames: c.aliases.map((a) => a.aliasName),
        match: makeMatch(
          'company_number_partial',
          850 + prefixBonus,
          'company_number',
          c.company.companyNumber,
        ),
      };
    })
    .sort(compareRanked);
}

function rankByName(query: string, candidates: SearchCandidate[]): RankedCompany[] {
  const normalizedQuery = normalizeText(query);
  const canonicalQuery = canonicalizeName(query);
  const queryCoreTokens = getQueryCoreTokens(normalizedQuery);
  if (!normalizedQuery || queryCoreTokens.length === 0) return [];

  const queryCore = queryCoreTokens.join(' ');
  const baseDocs: BaseDoc[] = candidates.map((candidate) => {
    const previousNames = candidate.aliases.map((a) => a.aliasName);
    const alias = candidate.aliases[0];
    const currentCore = getNameCore(candidate.company.nameCanonical);
    const aliasCore = alias ? getNameCore(alias.aliasCanonical) : null;
    return {
      company: candidate.company,
      previousNames,
      currentCore,
      currentCoreTokens: currentCore.split(' ').filter(Boolean),
      aliasCore,
      aliasCoreTokens: aliasCore ? aliasCore.split(' ').filter(Boolean) : [],
    };
  });

  const canFuzzy = queryCore.length >= 3 && baseDocs.length > 0;
  const currentFuseScores = new Map<number, number>();
  const aliasFuseScores = new Map<number, number>();

  if (canFuzzy) {
    const currentFuse = new Fuse<CurrentFuseDoc>(
      baseDocs.map((doc) => ({ id: doc.company.id, currentCore: doc.currentCore })),
      {
        keys: ['currentCore'],
        includeScore: true,
        threshold: FUZZY_THRESHOLD,
        distance: 100,
        ignoreLocation: true,
        minMatchCharLength: 3,
      },
    );
    for (const result of currentFuse.search(queryCore)) {
      if (result.score !== undefined && result.score <= FUZZY_THRESHOLD) {
        currentFuseScores.set(result.item.id, result.score);
      }
    }

    const aliasDocs: AliasFuseDoc[] = baseDocs
      .filter((doc) => doc.aliasCore !== null)
      .map((doc) => ({ id: doc.company.id, aliasCore: doc.aliasCore! }));
    if (aliasDocs.length > 0) {
      const aliasFuse = new Fuse<AliasFuseDoc>(aliasDocs, {
        keys: ['aliasCore'],
        includeScore: true,
        threshold: FUZZY_THRESHOLD,
        distance: 100,
        ignoreLocation: true,
        minMatchCharLength: 3,
      });
      for (const result of aliasFuse.search(queryCore)) {
        if (result.score !== undefined && result.score <= FUZZY_THRESHOLD) {
          aliasFuseScores.set(result.item.id, result.score);
        }
      }
    }
  }

  const ranked: RankedCompany[] = [];

  for (const doc of baseDocs) {
    const company = doc.company;
    const aliases = candidates.find((c) => c.company.id === company.id)?.aliases ?? [];
    const alias = aliases[0];
    let best: MatchInfo | null = null;

    const consider = (match: MatchInfo) => {
      if (!best) {
        best = match;
        return;
      }
      const scoreDiff = match.score - best.score;
      if (scoreDiff > 0) {
        best = match;
      } else if (scoreDiff === 0 && STAGE_PRIORITY[match.type] < STAGE_PRIORITY[best.type]) {
        best = match;
      }
    };

    // 1. Exact normalized current name.
    if (normalizedQuery === company.nameNormalized) {
      consider(makeMatch('current_name_exact', 900, 'name', company.name));
    }

    // 2. Exact normalized previous name.
    if (alias && normalizedQuery === alias.aliasNormalized) {
      consider(makeMatch('previous_name_exact', 800, 'previous_name', alias.aliasName));
    }

    // 3. Canonical legal-suffix match on current name.
    if (canonicalQuery === company.nameCanonical) {
      consider(makeMatch('current_name_normalized', 760, 'name', company.name));
    }

    // 4. Canonical legal-suffix match on previous name.
    if (alias && canonicalQuery === alias.aliasCanonical) {
      consider(makeMatch('previous_name_normalized', 700, 'previous_name', alias.aliasName));
    }

    // 5. Core-name equality (query omits the legal suffix).
    if (queryCore === doc.currentCore && doc.currentCore.length > 0) {
      consider(makeMatch('current_name_partial', 680, 'name', company.name));
    }
    if (doc.aliasCore !== null && queryCore === doc.aliasCore && alias) {
      consider(makeMatch('previous_name_partial', 620, 'previous_name', alias.aliasName));
    }

    // 6. Partial name: every query token prefixes a distinct target token.
    if (tokensMatchByPrefix(queryCoreTokens, doc.currentCoreTokens)) {
      const coverage = Math.min(1, queryCore.length / Math.max(doc.currentCore.length, 1));
      consider(
        makeMatch('current_name_partial', 640 + Math.round(coverage * 30), 'name', company.name),
      );
    }
    if (doc.aliasCore !== null && alias && tokensMatchByPrefix(queryCoreTokens, doc.aliasCoreTokens)) {
      const coverage = Math.min(1, queryCore.length / Math.max(doc.aliasCore!.length, 1));
      consider(
        makeMatch(
          'previous_name_partial',
          580 + Math.round(coverage * 30),
          'previous_name',
          alias.aliasName,
        ),
      );
    }

    // 7. Fuzzy current name.
    const currentFuseScore = currentFuseScores.get(company.id);
    if (
      canFuzzy &&
      currentFuseScore !== undefined &&
      passesFuzzyGuard(queryCoreTokens, doc.currentCoreTokens)
    ) {
      consider(
        makeMatch(
          'current_name_fuzzy',
          520 + Math.round((1 - currentFuseScore) * 69),
          'name',
          company.name,
        ),
      );
    }

    // 8. Fuzzy previous name.
    const aliasFuseScore = aliasFuseScores.get(company.id);
    if (
      canFuzzy &&
      alias &&
      aliasFuseScore !== undefined &&
      passesFuzzyGuard(queryCoreTokens, doc.aliasCoreTokens)
    ) {
      consider(
        makeMatch(
          'previous_name_fuzzy',
          470 + Math.round((1 - aliasFuseScore) * 49),
          'previous_name',
          alias.aliasName,
        ),
      );
    }

    if (best) {
      ranked.push({ company, previousNames: doc.previousNames, match: best });
    }
  }

  return ranked.sort(compareRanked);
}

/**
 * Rank a filtered candidate set for a query. Ranking is deterministic and
 * always runs before pagination.
 */
export function rankCandidates(query: string, candidates: SearchCandidate[]): RankedCompany[] {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (looksLikeCompanyNumber(trimmed)) {
    return rankByNumber(compactCompanyNumber(trimmed), candidates);
  }
  return rankByName(trimmed, candidates);
}
