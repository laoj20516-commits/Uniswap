/**
 * Local tokenProjects response must match the frontend TokenProjects query contract
 * (packages/uniswap/.../queries.graphql). Run compare-tokenProjects-official-vs-local.mjs
 * on a machine with gateway access to diff against live official data.
 */
import { describe, expect, it } from '@jest/globals'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv.js'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { areAddressesEqual } from '../../test/helpers/addresses.js'
import { Chain, TokenStandard } from '../../types/graphql.js'
import { queryTokenProjects, type TokenProjectList } from './tokenProjectsService.js'

const MAINNET_CONTRACTS = [
  { chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS },
  { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
  { chain: Chain.Ethereum, address: '0xdac17f958d2ee523a2206206994597c13d831ec7' },
  { chain: Chain.Ethereum, address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599' },
  { chain: Chain.Ethereum, address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
]

type TokenProjectRow = NonNullable<TokenProjectList[number]>
type TokenRow = TokenProjectRow['tokens'][number]

function assertTokenProjectsShape(projects: TokenProjectRow[]): void {
  expect(projects.length).toBeGreaterThan(0)
  for (const p of projects) {
    expect(typeof p.id).toBe('string')
    expect(Array.isArray(p.tokens)).toBe(true)
    expect(p.tokens.length).toBeGreaterThan(0)
    if (p.logo != null) {
      expect(typeof p.logo.id).toBe('string')
      expect(typeof p.logo.url).toBe('string')
    }
    for (const t of p.tokens) {
      expect(typeof t.id).toBe('string')
      expect(typeof t.chain).toBe('string')
      expect(t.address === undefined || typeof t.address === 'string' || t.address === null).toBe(
        true,
      )
      expect(t.feeData === undefined || typeof t.feeData === 'object').toBe(true)
      if (t.protectionInfo != null) {
        expect(Array.isArray(t.protectionInfo.attackTypes)).toBe(true)
        if (t.protectionInfo.blockaidFees != null) {
          const f = t.protectionInfo.blockaidFees
          expect(f.buy === undefined || typeof f.buy === 'number').toBe(true)
          expect(f.sell === undefined || typeof f.sell === 'number').toBe(true)
        }
      }
    }
  }
}

function findMainnetToken(
  projects: TokenProjectRow[],
  match: (t: TokenRow) => boolean,
): TokenRow | undefined {
  for (const p of projects) {
    const t = p.tokens.find((tok) => tok.chain === 'ETHEREUM' && match(tok))
    if (t) {
      return t
    }
  }
  return undefined
}

describe('tokenProjects response shape (local service)', () => {
  it('should match TokenProjects query contract and official mainnet quick-row semantics', async () => {
    const previousUpstream = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'
    let raw: TokenProjectList
    try {
      raw = await queryTokenProjects(MAINNET_CONTRACTS, { enableCache: false })
    } finally {
      if (previousUpstream === undefined) {
        delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
      } else {
        process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previousUpstream
      }
    }
    const projects = raw.filter(
      (p): p is TokenProjectRow => p != null && Array.isArray(p.tokens) && p.tokens.length > 0,
    )
    assertTokenProjectsShape(projects)

    const eth = findMainnetToken(projects, (t) => t.standard === 'NATIVE' || t.address == null)
    const weth = findMainnetToken(projects, (t) => t.symbol === 'WETH')
    const usdc = findMainnetToken(projects, (t) => t.symbol === 'USDC')
    const usdt = findMainnetToken(projects, (t) => t.symbol === 'USDT')
    const wbtc = findMainnetToken(projects, (t) => t.symbol === 'WBTC')

    expect(eth).toBeDefined()
    expect(eth?.symbol).toBe('ETH')
    expect(eth?.standard).toBe('NATIVE')
    const ethAddr = eth?.address?.toLowerCase() ?? null
    expect(
      ethAddr == null ||
        ethAddr === 'native' ||
        ethAddr === TokenStandard.Native.toLowerCase() ||
        ethAddr === DEFAULT_NATIVE_ADDRESS.toLowerCase(),
    ).toBe(true)

    expect(weth).toBeDefined()
    expect(weth?.symbol).toBe('WETH')
    expect(weth?.standard).toBe('ERC20')
    expect(areAddressesEqual(weth?.address, '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')).toBe(
      true,
    )

    expect(usdc?.standard).toBe('ERC20')
    expect(usdt?.standard).toBe('ERC20')
    expect(wbtc?.standard).toBe('ERC20')
    expect(usdc?.decimals).toBe(6)
    expect(wbtc?.decimals).toBe(8)
    expect(usdc?.name).toBe('USD Coin')
    expect(weth?.name).toBe('Wrapped Ether')

    const preferLocal = isLocalTokenLogosPreferred()
    if (!preferLocal) {
      const usdcProject = projects.find((p) => p.tokens.some((t) => t.symbol === 'USDC'))
      const wethProject = projects.find((p) => p.tokens.some((t) => t.symbol === 'WETH'))
      expect(usdcProject?.logo?.url).toBeDefined()
      expect(wethProject?.logo?.url).toBeDefined()
      expect(usdcProject?.logo?.url?.includes('coingecko.com')).toBe(true)
      expect(wethProject?.logo?.url?.startsWith('https://')).toBe(true)
      expect(
        wethProject?.logo?.url?.includes('Uniswap/assets') ||
          wethProject?.logo?.url?.includes('coingecko.com'),
      ).toBe(true)
      expect(usdcProject?.logo?.url?.includes('trustwallet')).toBe(false)
      expect(wethProject?.logo?.url?.includes('trustwallet')).toBe(false)
    }
  })
})
