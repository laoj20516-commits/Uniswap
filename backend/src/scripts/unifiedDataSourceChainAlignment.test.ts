declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeGreaterThanOrEqual: (expected: number) => void
}

import { ChainId } from '@laotl5342/sdk-core'
import { alignChainFieldsFromChainIdInPlace } from './unifiedDataSourceChainAlignment.js'

describe('alignChainFieldsFromChainIdInPlace', () => {
  it('should count chainId outside Universe ALL_CHAIN_IDS as unknownChainIdNodes', () => {
    const data = { chainId: ChainId.BASE_SEPOLIA, chain: 'ETHEREUM' }
    const stats = alignChainFieldsFromChainIdInPlace(data, true)
    expect(stats.unknownChainIdNodes).toBe(1)
    expect(stats.chainFieldFixes).toBeGreaterThanOrEqual(1)
  })

  it('should not increment unknownChainIdNodes for Universe chainId', () => {
    const data = { chainId: ChainId.MAINNET, chain: 'ETHEREUM' }
    const stats = alignChainFieldsFromChainIdInPlace(data, true)
    expect(stats.unknownChainIdNodes).toBe(0)
    expect(stats.chainFieldFixes).toBe(0)
  })
})
