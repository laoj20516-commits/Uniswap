import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import {
  OFFICIAL_UPSTREAM_CBBTC_BASE_ADDRESS,
  getTokenChartWarmupTargets,
  isCuratedChartSymbol,
  mergeTokenChartWarmupTargets,
  shouldSkipOfficialUpstreamChartTarget,
} from './tokenChartWarmupCatalog.js'

describe('tokenChartWarmupCatalog', () => {
  it('isCuratedChartSymbol matches production high-traffic symbols', () => {
    expect(isCuratedChartSymbol('USDC')).toBe(true)
    expect(isCuratedChartSymbol('WETH')).toBe(true)
    expect(isCuratedChartSymbol('UNI')).toBe(true)
    expect(isCuratedChartSymbol('RANDOM')).toBe(false)
  })

  it('shouldSkipOfficialUpstreamChartTarget matches official gateway coverage gaps', () => {
    expect(shouldSkipOfficialUpstreamChartTarget(Chain.Optimism, 'UNI')).toBe(true)
    expect(shouldSkipOfficialUpstreamChartTarget(Chain.Base, 'WBTC_BASE')).toBe(true)
    expect(shouldSkipOfficialUpstreamChartTarget(Chain.Solana, 'USDC_SOLANA')).toBe(true)
    expect(shouldSkipOfficialUpstreamChartTarget(Chain.Ethereum, 'UNI')).toBe(false)
  })

  it('getTokenChartWarmupTargets includes wrapped native and USDC on Ethereum', () => {
    const targets = getTokenChartWarmupTargets(Chain.Ethereum, 50)
    expect(targets.length).toBeGreaterThan(0)
    const hasUsdc = targets.some(
      (t) => t.symbol?.includes('USDC') || t.address.includes('a0b86991'),
    )
    expect(hasUsdc).toBe(true)
  })

  it('getTokenChartWarmupTargets uses cbBTC on Base instead of legacy WBTC_BASE', () => {
    const targets = getTokenChartWarmupTargets(Chain.Base, 20)
    expect(targets.some((t) => t.symbol === 'cbBTC')).toBe(true)
    expect(targets.some((t) => t.symbol === 'WBTC_BASE')).toBe(false)
    expect(
      targets.some(
        (t) => t.address.toLowerCase() === OFFICIAL_UPSTREAM_CBBTC_BASE_ADDRESS.toLowerCase(),
      ),
    ).toBe(true)
  })

  it('getTokenChartWarmupTargets omits Optimism UNI (no official TokenPrice rows)', () => {
    const targets = getTokenChartWarmupTargets(Chain.Optimism, 20)
    expect(targets.some((t) => t.symbol === 'UNI')).toBe(false)
    expect(targets.some((t) => t.symbol === 'OP')).toBe(true)
  })

  it('getTokenChartWarmupTargets omits Solana USDC and keeps WSOL', () => {
    const targets = getTokenChartWarmupTargets(Chain.Solana, 10)
    expect(targets.some((t) => t.symbol === 'USDC_SOLANA' || t.symbol === 'USDC')).toBe(false)
    expect(targets.some((t) => t.symbol === 'WSOL')).toBe(true)
  })

  it('mergeTokenChartWarmupTargets prefers catalog entries first', () => {
    const merged = mergeTokenChartWarmupTargets(
      [{ chain: Chain.Ethereum, address: '0xaaaa', symbol: 'AAA' }],
      [{ chain: Chain.Ethereum, address: '0xbbbb' }],
      5,
    )
    expect(merged[0]?.address).toBe('0xaaaa')
    expect(merged).toHaveLength(2)
  })
})
