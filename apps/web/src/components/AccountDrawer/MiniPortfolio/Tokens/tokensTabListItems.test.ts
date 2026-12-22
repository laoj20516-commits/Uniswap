import { buildTokensTabListItems } from 'components/AccountDrawer/MiniPortfolio/Tokens/tokensTabListItems'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import { portfolioBalance } from 'uniswap/src/test/fixtures'

function balance(id: string): PortfolioBalance {
  return portfolioBalance({ id })
}

describe('buildTokensTabListItems', () => {
  it('should flatten visible balances only when there are no hidden tokens', () => {
    const visible = [balance('a'), balance('b')]
    expect(
      buildTokensTabListItems({
        visibleBalances: visible,
        hiddenBalances: [],
        showHiddenTokens: false,
      }),
    ).toEqual([
      { kind: 'token', tokenBalance: visible[0], key: 'a' },
      { kind: 'token', tokenBalance: visible[1], key: 'b' },
    ])
  })

  it('should include hidden header without hidden rows when collapsed', () => {
    const visible = [balance('a')]
    const hidden = [balance('h1'), balance('h2')]
    const items = buildTokensTabListItems({
      visibleBalances: visible,
      hiddenBalances: hidden,
      showHiddenTokens: false,
    })
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ kind: 'token', key: 'a' })
    expect(items[1]).toEqual({ kind: 'hiddenHeader', numItems: 2, key: 'hidden-header' })
  })

  it('should append hidden token rows when Expando is expanded', () => {
    const visible = [balance('a')]
    const hidden = [balance('h1'), balance('h2')]
    const items = buildTokensTabListItems({
      visibleBalances: visible,
      hiddenBalances: hidden,
      showHiddenTokens: true,
    })
    expect(items.map((item) => item.key)).toEqual(['a', 'hidden-header', 'h1', 'h2'])
  })
})
