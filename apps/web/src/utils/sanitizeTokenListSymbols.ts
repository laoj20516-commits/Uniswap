import type { TokenInfo, TokenList } from '@uniswap/token-lists'

function sanitizeTokenSymbol(token: TokenInfo): TokenInfo {
  if (typeof token.symbol !== 'string') {
    return token
  }
  // Uniswap token list schema: `symbol` is `""` or matches `^\S+$` (max 20).
  // Upstream mirrors (e.g. CoinGecko `uniswap/all.json`) occasionally include whitespace.
  const compact = token.symbol.replace(/\s+/g, '')
  const symbol = compact.length <= 20 ? compact : compact.slice(0, 20)
  return symbol === token.symbol ? token : { ...token, symbol }
}

/**
 * Normalizes `symbol` on every entry so `validateTokenList` can accept common upstream data issues
 * without changing the JSON on disk (see `constants/lists.ts` — `LOCAL_WEB_TOKEN_LIST_PATHS[1]`).
 */
export function sanitizeTokenListSymbolsForSchemaCompliance(list: TokenList): TokenList {
  const tokens = list.tokens.map(sanitizeTokenSymbol)

  const tokenMap = list.tokenMap
  if (!tokenMap || typeof tokenMap !== 'object') {
    return { ...list, tokens }
  }

  const nextMap: Record<string, TokenInfo> = {}
  for (const [key, value] of Object.entries(tokenMap)) {
    nextMap[key] = sanitizeTokenSymbol(value)
  }
  return { ...list, tokens, tokenMap: nextMap }
}
