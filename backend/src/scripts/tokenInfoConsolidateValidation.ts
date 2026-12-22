/**
 * TokenInfo symbol/name rules used by consolidateDataSource (aligned with @laotl5342/token-lists
 * TokenInfo constraints enforced in the interface pipeline).
 */

export const TOKEN_INFO_NAME_MAX_LEN = 40
export const TOKEN_INFO_SYMBOL_MAX_LEN = 20

/** Same pattern as consolidateDataSource.classifyTokenReject */
export const TOKEN_INFO_NAME_REGEX = /^[ \w.'+\-%/À-ÖØ-öø-ÿ:&[\]()]+$/
export const TOKEN_INFO_SYMBOL_REGEX = /^[a-zA-Z0-9+\-%/$.]+$/

export type TokenInfoFieldReject = 'invalid_name' | 'invalid_symbol'

export function classifyTokenInfoFieldReject(
  name: unknown,
  symbol: unknown,
): TokenInfoFieldReject | null {
  if (
    !name ||
    typeof name !== 'string' ||
    name.length < 1 ||
    name.length > TOKEN_INFO_NAME_MAX_LEN ||
    !TOKEN_INFO_NAME_REGEX.test(name)
  ) {
    return 'invalid_name'
  }
  if (
    !symbol ||
    typeof symbol !== 'string' ||
    symbol.length < 1 ||
    symbol.length > TOKEN_INFO_SYMBOL_MAX_LEN ||
    !TOKEN_INFO_SYMBOL_REGEX.test(symbol)
  ) {
    return 'invalid_symbol'
  }
  return null
}

/** Phishing / airdrop bait metadata that must not be kept in local token lists. */
export function isSpamLikeTokenMetadata(symbol: string, name: string): boolean {
  const sym = symbol.trim()
  const nameStr = name.trim()
  if (!sym && !nameStr) {
    return false
  }
  if (/https?:\/\//i.test(sym) || /https?:\/\//i.test(nameStr)) {
    return true
  }
  if (/\bwww\./i.test(sym) || /\.(com|win|finance|cash|supply)\b/i.test(sym)) {
    return true
  }
  if (/^claim\b/i.test(sym) || /\bclaim\b.*https?/i.test(sym)) {
    return true
  }
  if (nameStr === '!' || /^!\s/.test(nameStr)) {
    return true
  }
  if (/me-qr\.com/i.test(sym)) {
    return true
  }
  if (/\s/.test(sym)) {
    return true
  }
  if (/[\u0400-\u04FF]/.test(sym)) {
    return true
  }
  if (/[\u4e00-\u9fff]/.test(sym) || /[\u4e00-\u9fff]/.test(nameStr)) {
    return true
  }
  return false
}

function normalizeUnicodeApostrophes(value: string): string {
  return value.replace(/[\u2018\u2019\u201B\u2032]/g, "'")
}

/**
 * Best-effort normalization to TokenInfo consolidate rules (colon, underscore, #, curly quotes).
 * Returns null when fields cannot be brought into compliance.
 */
export function normalizeTokenInfoFields(
  symbol: string,
  name: string,
): { symbol: string; name: string } | null {
  let sym = symbol.trim()
  let nm = normalizeUnicodeApostrophes(name.trim())

  sym = sym
    .replace(/:/g, '-')
    .replace(/_/g, '')
    .replace(/#/g, '')
    .replace(/[^a-zA-Z0-9+\-%/$.]/g, '')

  nm = nm
    .replace(/#/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TOKEN_INFO_NAME_MAX_LEN)

  sym = sym.slice(0, TOKEN_INFO_SYMBOL_MAX_LEN)

  if (!sym || !nm) {
    return null
  }
  if (classifyTokenInfoFieldReject(nm, sym) !== null) {
    return null
  }
  return { symbol: sym, name: nm }
}

export type SanitizeNonCompliantTokenResult =
  | { action: 'keep' }
  | { action: 'resolve_official'; symbol: string; name: string }
  | { action: 'normalize'; symbol: string; name: string }
  | { action: 'remove'; reason: string }
  | { action: 'mark_spam'; reason: string }

export function resolveNonCompliantTokenMetadata(
  symbol: unknown,
  name: unknown,
  options?: {
    markSpam?: boolean
    officialMetadata?: { symbol: string; name: string } | null
  },
): SanitizeNonCompliantTokenResult {
  const sym = typeof symbol === 'string' ? symbol : String(symbol ?? '')
  const nm = typeof name === 'string' ? name : String(name ?? '')
  const markSpam = options?.markSpam === true

  if (classifyTokenInfoFieldReject(nm, sym) === null) {
    return { action: 'keep' }
  }

  const official = options?.officialMetadata
  if (
    official &&
    classifyTokenInfoFieldReject(official.name, official.symbol) === null
  ) {
    return {
      action: 'resolve_official',
      symbol: official.symbol,
      name: official.name,
    }
  }

  if (isSpamLikeTokenMetadata(sym, nm)) {
    return markSpam
      ? { action: 'mark_spam', reason: 'spam_metadata' }
      : { action: 'remove', reason: 'spam_metadata' }
  }

  const normalized = normalizeTokenInfoFields(sym, nm)
  if (normalized) {
    return { action: 'normalize', symbol: normalized.symbol, name: normalized.name }
  }

  return markSpam
    ? { action: 'mark_spam', reason: 'unfixable_metadata' }
    : { action: 'remove', reason: 'unfixable_metadata' }
}
