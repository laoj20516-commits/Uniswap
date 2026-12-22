declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toHaveLength: (n: number) => void
}

import { Chain } from '../../types/chain.js'
import type { PortfolioTokenBalance } from '../../types/dataSource.types.js'
import { TokenStandard } from '../../types/graphql.js'
import { normalizePortfolioTokenBalancesForGraphQL } from './portfolioTokenBalanceNormalize.js'

describe('normalizePortfolioTokenBalancesForGraphQL', () => {
  it('fixes ERC20 + missing address when row is native by chain+empty address', () => {
    const row: PortfolioTokenBalance = {
      id: 'tb1',
      token: {
        id: '1:0x0000000000000000000000000000000000000000',
        chain: Chain.Ethereum,
        address: null,
        standard: TokenStandard.Erc20,
      },
      quantity: '1',
      denominatedValue: { id: 'a1', value: 1 },
    }
    const [out] = normalizePortfolioTokenBalancesForGraphQL([row])
    expect(out.token.standard).toBe(TokenStandard.Native)
    expect(out.token.address).toBe(TokenStandard.Native)
  })

  it('keeps explicit NATIVE rows when id has no colon (local portfolio opaque id)', () => {
    const row: PortfolioTokenBalance = {
      id: 'tb_native_opaque',
      token: {
        id: 'opaque-portfolio-token-id',
        chain: Chain.Base,
        address: null,
        standard: TokenStandard.Native,
      },
      quantity: '1',
      denominatedValue: { id: 'a1', value: 1 },
    }
    const [out] = normalizePortfolioTokenBalancesForGraphQL([row])
    expect(out.token.standard).toBe(TokenStandard.Native)
    expect(out.token.address).toBe(TokenStandard.Native)
  })

  it('drops non-native rows with no resolvable contract address', () => {
    const row: PortfolioTokenBalance = {
      id: 'tb_bad',
      token: {
        id: 'bad-id-without-colon',
        chain: Chain.Ethereum,
        address: null,
        standard: TokenStandard.Erc20,
      },
      quantity: '1',
      denominatedValue: { id: 'a1', value: 1 },
    }
    expect(normalizePortfolioTokenBalancesForGraphQL([row])).toHaveLength(0)
  })

  it('drops ETHEREUM:null ERC20 rows with no resolvable contract address', () => {
    const row: PortfolioTokenBalance = {
      id: 'tb_null_id',
      token: {
        id: 'ETHEREUM:null',
        chain: Chain.Ethereum,
        address: null,
        standard: TokenStandard.Erc20,
      },
      quantity: '1',
      denominatedValue: { id: 'a1', value: 1 },
    }
    expect(normalizePortfolioTokenBalancesForGraphQL([row])).toHaveLength(0)
  })

  it('keeps ERC20 rows with a contract address', () => {
    const row: PortfolioTokenBalance = {
      id: 'tb_usdc',
      token: {
        id: '1:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        chain: Chain.Ethereum,
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        standard: TokenStandard.Erc20,
      },
      quantity: '1',
      denominatedValue: { id: 'a1', value: 1 },
    }
    const out = normalizePortfolioTokenBalancesForGraphQL([row])
    expect(out).toHaveLength(1)
    expect(out[0].token.standard).toBe(TokenStandard.Erc20)
  })
})
