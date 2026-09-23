/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  not: { toBe: (expected: any) => void }
}

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { areAddressesEqual } from '../../test/helpers/addresses.js'
import { Chain, TokenStandard } from '../../types/graphql.js'
import { batchQueryTokens } from './tokenBatchService.js'
import { queryTokenProjects } from './tokenProjectsService.js'

const MAINNET_WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

function withUpstreamDisabled(run: () => void | Promise<void>): void | Promise<void> {
  const previous = process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
  process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = 'false'
  const restore = (): void => {
    if (previous === undefined) {
      delete process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED
    } else {
      process.env.TOKEN_PROJECTS_UPSTREAM_ENABLED = previous
    }
  }
  const result = run()
  if (result instanceof Promise) {
    return result.finally(restore)
  }
  restore()
  return undefined
}

describe('tokenProjects gas asset local data (mainnet ETH vs WETH)', () => {
  it('batchQueryTokens: native placeholder is ETH, not WETH', async () => {
    const [nativeResult] = await batchQueryTokens(
      [{ chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS }],
      { enableCache: false },
    )
    expect(nativeResult?.token != null).toBe(true)
    expect(nativeResult?.token?.symbol).toBe('ETH')
    expect(nativeResult?.token?.address).toBe(TokenStandard.Native)
  })

  it('batchQueryTokens: wrapped native stays WETH with contract address', async () => {
    const [wethResult] = await batchQueryTokens(
      [{ chain: Chain.Ethereum, address: MAINNET_WETH }],
      { enableCache: false },
    )
    expect(wethResult?.token != null).toBe(true)
    expect(wethResult?.token?.symbol).toBe('WETH')
    expect(areAddressesEqual(wethResult?.token?.address, MAINNET_WETH)).toBe(true)
  })

  it('queryTokenProjects: native and wrapped are separate projects with correct symbols', async () => {
    await withUpstreamDisabled(async () => {
      const projects = await queryTokenProjects(
        [
          { chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS },
          { chain: Chain.Ethereum, address: MAINNET_WETH },
        ],
        { enableCache: false },
      )

      const mainnetTokens = projects
        .flatMap((p) => p?.tokens ?? [])
        .filter((t) => t?.chain === Chain.Ethereum)

      const symbols = mainnetTokens.map((t) => t?.symbol).filter(Boolean)
      expect(symbols.includes('ETH')).toBe(true)
      expect(symbols.includes('WETH')).toBe(true)
      expect(symbols.filter((s) => s === 'WETH').length).toBe(1)
    })
  })
})
