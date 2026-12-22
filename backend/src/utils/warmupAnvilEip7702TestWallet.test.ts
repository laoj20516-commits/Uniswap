import { describe, expect, it } from '@jest/globals'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from '../../../packages/uniswap/src/constants/caliburDeployments.js'
import { buildEip7702DelegationBytecode, parseEip7702DelegateFromCode } from './eip7702Bytecode.js'
import { PLAYWRIGHT_ANVIL_TEST_WALLET } from './warmupAnvilEip7702TestWallet.js'

describe('warmupAnvilEip7702TestWallet helpers', () => {
  it('should align designator format with backend eip7702Bytecode', () => {
    const impl = OFFICIAL_CALIBUR_DELEGATION_ADDRESS
    const designator = buildEip7702DelegationBytecode(impl)
    expect(parseEip7702DelegateFromCode(designator)?.toLowerCase()).toBe(impl.toLowerCase())
  })

  it('should use the shared Playwright test wallet address', () => {
    expect(PLAYWRIGHT_ANVIL_TEST_WALLET.toLowerCase()).toBe(
      '0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f',
    )
  })
})
