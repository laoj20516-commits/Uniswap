/**
 * Token.project logo synthesis — ensures coingecko_uris.json feeds GraphQL when batch has no row.
 *
 * Run: yarn workspace backend test --testPathPattern=tokenProjectLogoFields
 */
import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { resolveLogoUrlFromJson } from '../../utils/tokenLogoResolver.js'
import {
  enrichTokenProjectWithResolvedLogo,
  resolveTokenProjectLogoFields,
  synthesizeTokenProjectWithResolvedLogo,
} from './tokenProjectLogoFields.js'

const WHITE = '0x5f0e628b693018f639d10e4a4f59bd4d8b2b6b44'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

describe('tokenProjectLogoFields', () => {
  it('synthesizes USDC project logo from local token-logos or assets pipeline', () => {
    const project = synthesizeTokenProjectWithResolvedLogo({
      chain: Chain.Ethereum,
      address: USDC,
      baseProjectId: `ETHEREUM:${USDC}`,
      symbol: 'USDC',
    })
    expect(project).toBeDefined()
    expect(project?.logo?.url).toBeTruthy()
  })

  it('resolves WHITE logo from coingecko_uris.json when present on disk', () => {
    const fromJson = resolveLogoUrlFromJson(1, WHITE)
    if (!fromJson) {
      return
    }
    const { logoUrl } = resolveTokenProjectLogoFields({ chainId: 1, address: WHITE })
    expect(logoUrl).toBeTruthy()
    expect(logoUrl).toMatch(/coingecko/i)
    expect(logoUrl).not.toMatch(/raw\.githubusercontent\.com\/Uniswap\/assets.*\/logo\.png$/i)
  })

  it('synthesizes minimal TokenProject with logo for WHITE', () => {
    if (!resolveLogoUrlFromJson(1, WHITE)) {
      return
    }
    const project = synthesizeTokenProjectWithResolvedLogo({
      chain: Chain.Ethereum,
      address: WHITE,
      baseProjectId: `ETHEREUM:${WHITE}`,
      name: 'Whiteheart',
      symbol: 'WHITE',
    })
    expect(project).toBeDefined()
    expect(project?.logo?.url).toMatch(/coingecko/i)
    expect(project?.id).toBe(`ETHEREUM:${WHITE}`)
    expect(project?.tokens).toEqual([])
  })

  it('ignores bare symbol rawLogoUrl and resolves native ETH logo from assets pipeline', () => {
    const { logoUrl } = resolveTokenProjectLogoFields({
      chainId: 1,
      address: '0x0000000000000000000000000000000000000000',
      rawLogoUrl: 'ETH',
    })
    expect(logoUrl).toBeTruthy()
    expect(logoUrl).not.toBe('ETH')
    expect(logoUrl).toMatch(/^https:\/\/|\/web\//)
  })

  it('enriches parent-shaped TokenProject stub without logo (Query.token upstream path)', () => {
    if (!resolveLogoUrlFromJson(1, WHITE)) {
      return
    }
    const enriched = enrichTokenProjectWithResolvedLogo(
      {
        id: `ETHEREUM:${WHITE}`,
        name: 'Whiteheart',
        tokens: [],
        __typename: 'TokenProject',
      } as ReturnType<typeof synthesizeTokenProjectWithResolvedLogo>,
      { chain: Chain.Ethereum, address: WHITE },
    )
    expect(enriched?.logo?.url).toMatch(/coingecko/i)
  })
})
