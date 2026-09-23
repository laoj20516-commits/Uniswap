import { afterEach, describe, expect, it } from '@jest/globals'
import {
  buildFeeOnTransferValidateData,
  buildMulticallAggregate3BalanceOfData,
  buildMulticallGetEthBalanceData,
  buildPermit2AllowanceAggregate3Data,
  buildWagmiConnectStyleAggregate3Data,
  clearE2eAnvilConnectRpcRefreshForTests,
  ENS_RESOLVER_SELECTOR,
  ENS_HAYDEN_REVERSE_RESOLVER_SELECTOR,
  ENS_HAYDEN_ETH_FORWARD_RESOLVER_SELECTOR,
  scheduleE2eAnvilConnectRpcRefresh,
  USE_BEST_TOKEN_MAINNET,
} from './anvilConnectRpcWarmupOnStartup.js'

describe('anvilConnectRpcWarmupOnStartup builders', () => {
  afterEach(() => {
    clearE2eAnvilConnectRpcRefreshForTests()
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
  })

  it('should encode Multicall3.aggregate3 balanceOf for the useBestToken mainnet set', () => {
    const data = buildMulticallAggregate3BalanceOfData()
    expect(data.startsWith('0x82ad56cb')).toBe(true)
    for (const token of USE_BEST_TOKEN_MAINNET) {
      expect(data.toLowerCase()).toContain(token.slice(2).toLowerCase())
    }
  })

  it('should encode Multicall3.getEthBalance for the E2E wallet', () => {
    const data = buildMulticallGetEthBalanceData()
    expect(data.startsWith('0x4d2301cc')).toBe(true)
    expect(data.toLowerCase()).toContain('23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f')
  })

  it('should encode Permit2 allowance aggregate3 covering useBestToken targets', () => {
    const data = buildPermit2AllowanceAggregate3Data()
    expect(data.startsWith('0x82ad56cb')).toBe(true)
    expect(data.toLowerCase()).toContain('000000000022d473030f116ddee9f6b43ac78ba3')
  })

  it('should encode FE FeeOnTransferDetector.validate for USDC/WETH', () => {
    const data = buildFeeOnTransferValidateData()
    expect(data.startsWith('0xaa3ad4e4')).toBe(true)
    expect(data.toLowerCase()).toContain('a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(data.toLowerCase()).toContain('c02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')
  })

  it('should build ENS Registry resolver selectors for E2E wallet reverse and Hayden ENS', () => {
    for (const selector of [
      ENS_RESOLVER_SELECTOR,
      ENS_HAYDEN_REVERSE_RESOLVER_SELECTOR,
      ENS_HAYDEN_ETH_FORWARD_RESOLVER_SELECTOR,
    ]) {
      expect(selector.startsWith('0x0178b8bf')).toBe(true)
      expect(selector.length).toBe(2 + 8 + 64)
    }
    expect(ENS_HAYDEN_REVERSE_RESOLVER_SELECTOR).not.toBe(ENS_RESOLVER_SELECTOR)
    expect(ENS_HAYDEN_ETH_FORWARD_RESOLVER_SELECTOR).not.toBe(ENS_RESOLVER_SELECTOR)
  })

  it('should encode wagmi-style connect aggregate3 with getEthBalance + balanceOf + decimals', () => {
    const data = buildWagmiConnectStyleAggregate3Data()
    expect(data.startsWith('0x82ad56cb')).toBe(true)
    expect(data.toLowerCase()).toContain('4d2301cc') // getEthBalance selector
    for (const token of USE_BEST_TOKEN_MAINNET) {
      expect(data.toLowerCase()).toContain(token.slice(2).toLowerCase())
    }
  })

  it('should no-op connect RPC refresh schedule outside E2E env', () => {
    scheduleE2eAnvilConnectRpcRefresh()
    // Second call still safe; clear must not throw when never armed.
    clearE2eAnvilConnectRpcRefreshForTests()
  })

  it('should arm connect RPC refresh once when PLAYWRIGHT_E2E=1', () => {
    process.env.PLAYWRIGHT_E2E = '1'
    scheduleE2eAnvilConnectRpcRefresh()
    scheduleE2eAnvilConnectRpcRefresh()
    clearE2eAnvilConnectRpcRefreshForTests()
  })
})
