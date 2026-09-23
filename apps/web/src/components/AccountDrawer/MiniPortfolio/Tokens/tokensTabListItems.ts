import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'

export type TokensTabListItem =
  | { kind: 'token'; tokenBalance: PortfolioBalance; key: string }
  | { kind: 'hiddenHeader'; numItems: number; key: 'hidden-header' }

/**
 * Flatten visible balances + optional hidden Expando header/rows for a single virtual list.
 * Hidden token rows are only included when the Expando is expanded (matches prior ExpandoRow UX).
 */
export function buildTokensTabListItems({
  visibleBalances,
  hiddenBalances,
  showHiddenTokens,
}: {
  visibleBalances: PortfolioBalance[]
  hiddenBalances: PortfolioBalance[]
  showHiddenTokens: boolean
}): TokensTabListItem[] {
  const items: TokensTabListItem[] = visibleBalances.map((tokenBalance) => ({
    kind: 'token',
    tokenBalance,
    key: tokenBalance.id,
  }))

  if (hiddenBalances.length === 0) {
    return items
  }

  items.push({
    kind: 'hiddenHeader',
    numItems: hiddenBalances.length,
    key: 'hidden-header',
  })

  if (showHiddenTokens) {
    for (const tokenBalance of hiddenBalances) {
      items.push({
        kind: 'token',
        tokenBalance,
        key: tokenBalance.id,
      })
    }
  }

  return items
}
