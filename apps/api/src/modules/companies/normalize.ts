/**
 * Text normalisation and legal-suffix handling shared by the importer and the
 * search engine. Functions are pure and deterministic.
 */

const APOSTROPHES = /[\u2018\u2019\u02BC'`]/g;
const COMBINING_MARKS = /[\u0300-\u036f]/g;
const NON_ALPHANUMERIC = /[^\p{L}\p{N}]+/gu;

export function normalizeText(input: string): string {
  return input
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/&/g, ' and ')
    .replace(NON_ALPHANUMERIC, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SUFFIX_REPLACEMENTS: Record<string, string> = {
  'pvt ltd': 'private limited',
  'pvt limited': 'private limited',
  'private ltd': 'private limited',
  'private limited': 'private limited',
};

/**
 * Normalise a company name and canonicalise common Indian legal-suffix
 * spellings. Only the trailing suffix is changed.
 */
export function canonicalizeName(input: string): string {
  const normalized = normalizeText(input);
  if (!normalized) return '';

  const tokens = normalized.split(' ');
  const lastTwo = tokens.slice(-2).join(' ');
  const replacement = SUFFIX_REPLACEMENTS[lastTwo];
  if (replacement) {
    return [...tokens.slice(0, -2), ...replacement.split(' ')].join(' ');
  }

  if (tokens[tokens.length - 1] === 'ltd') {
    tokens[tokens.length - 1] = 'limited';
  }
  return tokens.join(' ');
}

/** Remove a trailing canonical legal suffix, returning the distinctive core. */
export function getNameCore(canonicalName: string): string {
  return canonicalName
    .replace(/ private limited$/, '')
    .replace(/ limited$/, '')
    .replace(/ limited liability partnership$/, '')
    .replace(/ llp$/, '')
    .trim();
}

export function damerauLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(0));

  for (let i = 0; i < rows; i += 1) dp[i]![0] = i;
  for (let j = 0; j < cols; j += 1) dp[0]![j] = j;

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(
        dp[i - 1]![j]! + 1, // deletion
        dp[i]![j - 1]! + 1, // insertion
        dp[i - 1]![j - 1]! + cost, // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1); // transposition
      }
      dp[i]![j] = best;
    }
  }

  return dp[a.length]![b.length]!;
}

export function tokenSimilarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - damerauLevenshtein(a, b) / maxLen;
}

const LEGAL_FIRST = new Set(['private', 'pvt']);
const LEGAL_SECOND = new Set(['limited', 'ltd', 'llp']);
const LEGAL_SECOND_SHORT_TYPOS = new Set(['lmt', 'lmtd', 'lted', 'ldt']);

function isCloseLegalSecond(token: string): boolean {
  if (LEGAL_SECOND.has(token) || LEGAL_SECOND_SHORT_TYPOS.has(token)) return true;
  // Only consider plausible misspellings of "limited" / "ltd". Without the
  // leading-letter guard, short ordinary words such as "ced" are within two
  // edits of "ltd" and would be stripped from the query.
  if (token.length < 3 || !token.startsWith('l')) return false;
  if (token.length >= 6) return damerauLevenshtein(token, 'limited') <= 2;
  return damerauLevenshtein(token, 'ltd') <= 1;
}

function isCloseLegalFirst(token: string): boolean {
  if (LEGAL_FIRST.has(token)) return true;
  if (token.length < 3 || !token.startsWith('p')) return false;
  if (token.length >= 6) return damerauLevenshtein(token, 'private') <= 2;
  // Short forms must keep the distinctive "v" of "pvt" so ordinary words such
  // as "pet" are not treated as legal-suffix fragments.
  return token.includes('v') && damerauLevenshtein(token, 'pvt') <= 1;
}

/**
 * Extract the distinctive query tokens. Trailing legal suffixes are removed,
 * including common misspellings such as "pvt lmt" or "privat limited".
 * This is intentionally used only for partial/fuzzy query comparisons; exact
 * normalized matching still compares the complete normalized string.
 */
export function getQueryCoreTokens(normalizedQuery: string): string[] {
  const tokens = normalizedQuery.split(' ').filter(Boolean);
  let end = tokens.length;

  if (end > 0 && isCloseLegalSecond(tokens[end - 1]!)) {
    end -= 1;
    if (end > 0 && isCloseLegalFirst(tokens[end - 1]!)) {
      end -= 1;
    }
  }
  // A trailing "pvt" / "private" by itself is also a legal suffix fragment.
  if (end > 0 && isCloseLegalFirst(tokens[end - 1]!)) {
    end -= 1;
  }

  return tokens.slice(0, end);
}

export function isDistinctiveClose(queryToken: string, targetToken: string): boolean {
  if (queryToken === targetToken) return true;
  if (queryToken.length >= 3 && targetToken.startsWith(queryToken)) return true;
  if (queryToken.length >= 3 && queryToken.startsWith(targetToken) && targetToken.length >= 3) return true;

  const maxLen = Math.max(queryToken.length, targetToken.length);
  const threshold = Math.max(1, Math.floor(maxLen * 0.3));
  return damerauLevenshtein(queryToken, targetToken) <= threshold;
}

/** Reject ASCII control characters (C0 and DEL) in user-supplied text. */
export function hasControlCharacters(input: string): boolean {
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function compactCompanyNumber(input: string): string {
  return input
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Company-number mode is used for numeric queries and CIN-like fragments.
 * Names such as "3M India" (one digit) still use name mode.
 */
export function looksLikeCompanyNumber(input: string): boolean {
  const compact = compactCompanyNumber(input);
  const digits = (compact.match(/\d/g) ?? []).length;
  if (digits >= 3) return true;
  return /^U\d{2,}/.test(compact);
}

export function isCompanyNumberFormat(compact: string): boolean {
  return /^U\d{5}[A-Z]{2}\d{4}(PTC|PLC)\d{6}$/.test(compact);
}
