/**
 * Local filler enablement + schedule no-op when disabled.
 */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

describe('uniswapxLocalFiller', () => {
  const prevFill = process.env.UNISWAPX_LOCAL_FILL_ENABLED
  const prevRpc = process.env.UNISWAPX_LOCAL_FILL_RPC_URL
  const prevAnvil = process.env.ANVIL_RPC_URL

  beforeEach(() => {
    delete process.env.UNISWAPX_LOCAL_FILL_ENABLED
    delete process.env.UNISWAPX_LOCAL_FILL_RPC_URL
    delete process.env.ANVIL_RPC_URL
    jest.resetModules()
  })

  afterEach(() => {
    if (prevFill === undefined) {
      delete process.env.UNISWAPX_LOCAL_FILL_ENABLED
    } else {
      process.env.UNISWAPX_LOCAL_FILL_ENABLED = prevFill
    }
    if (prevRpc === undefined) {
      delete process.env.UNISWAPX_LOCAL_FILL_RPC_URL
    } else {
      process.env.UNISWAPX_LOCAL_FILL_RPC_URL = prevRpc
    }
    if (prevAnvil === undefined) {
      delete process.env.ANVIL_RPC_URL
    } else {
      process.env.ANVIL_RPC_URL = prevAnvil
    }
  })

  it('should report disabled when UNISWAPX_LOCAL_FILL_ENABLED is unset', async () => {
    const { isLocalUniswapXFillEnabled } = await import('./uniswapxLocalFiller.js')
    expect(isLocalUniswapXFillEnabled()).toBe(false)
  })

  it('should report enabled when flag set (defaults RPC to localhost)', async () => {
    process.env.UNISWAPX_LOCAL_FILL_ENABLED = '1'
    const { isLocalUniswapXFillEnabled } = await import('./uniswapxLocalFiller.js')
    expect(isLocalUniswapXFillEnabled()).toBe(true)
  })

  it('should no-op scheduleLocalUniswapXV2Fill when disabled', async () => {
    const { scheduleLocalUniswapXV2Fill } = await import('./uniswapxLocalFiller.js')
    expect(() => scheduleLocalUniswapXV2Fill('0xabc')).not.toThrow()
  })

  it('should sum multi-output amounts per token before approving the reactor', async () => {
    // Mirrors production DUTCH_V2 user+fee split: last approve must cover the sum, not
    // only the fee row (regression that caused TRANSFER_FROM_FAILED on Anvil execute).
    const { BigNumber } = await import('@ethersproject/bignumber')
    const { aggregateResolvedOutputAmounts } = await import('./uniswapxLocalFiller.js')
    const dai = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
    const totals = aggregateResolvedOutputAmounts([
      { token: dai, amount: BigNumber.from('1000') },
      { token: dai, amount: BigNumber.from('25') },
    ])
    expect(totals.get(dai.toLowerCase())?.toString()).toBe('1025')
  })
})
