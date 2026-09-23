/**
 * bridgeContractEncoding — unified Across SpokePool encode/decode surface for Trading API.
 */
import { describe, expect, it } from '@jest/globals'
import {
  decodeBridgeCalldataRevert,
  resolveSpokePoolAddress,
  SPOKE_POOL_INTERFACE,
  validateAcrossSwapTransaction,
} from './bridgeContractEncoding.js'

describe('bridgeContractEncoding', () => {
  it('resolveSpokePoolAddress should return mainnet deployment for chain 1', () => {
    expect(resolveSpokePoolAddress(1)).toMatch(/^0x[a-fA-F0-9]{40}$/)
  })

  it('validateAcrossSwapTransaction should accept Ethereum mainnet SpokePool', () => {
    const spokePool = resolveSpokePoolAddress(1)!
    const result = validateAcrossSwapTransaction(1, { to: spokePool, data: '0x' })
    expect(result.isKnownTarget).toBe(true)
  })

  it('decodeBridgeCalldataRevert should decode Across DisabledRoute', () => {
    const encoded = SPOKE_POOL_INTERFACE.encodeErrorResult('DisabledRoute', [])
    const decoded = decodeBridgeCalldataRevert(encoded)
    expect(decoded?.errorName).toBe('DisabledRoute')
    expect(decoded?.kind).toBe('across-spoke-pool-custom-error')
  })
})
