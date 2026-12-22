import { describe, expect, it } from '@jest/globals'
import {
  decodeAcrossRevert,
  parseAcrossSwapCalldata,
  resolveSpokePoolAddress,
  SPOKE_POOL_INTERFACE,
  validateAcrossSwapTransaction,
} from './contractEncoding.js'

describe('across-contracts contractEncoding', () => {
  it('resolveSpokePoolAddress should return mainnet SpokePool for chain 1', () => {
    expect(resolveSpokePoolAddress(1)).toBe('0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5')
  })

  it('resolveSpokePoolAddress should return Optimism SpokePool for chain 10', () => {
    expect(resolveSpokePoolAddress(10)).toBe('0x6f26Bf09B1C792e3228e5467807a900A503c0281')
  })

  it('parseAcrossSwapCalldata should decode depositV3 calldata', () => {
    const calldata = SPOKE_POOL_INTERFACE.encodeFunctionData('depositV3', [
      '0x0000000000000000000000000000000000000002',
      '0x0000000000000000000000000000000000000003',
      '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      '1000000000000000000',
      '990000000',
      42161,
      '0x0000000000000000000000000000000000000000',
      1700000000,
      1700003600,
      0,
      '0x',
    ])
    const parsed = parseAcrossSwapCalldata(calldata)
    expect(parsed?.functionName).toBe('depositV3')
    expect(parsed?.signature).toBe('depositV3(address,address,address,address,uint256,uint256,uint256,address,uint32,uint32,uint32,bytes)')
  })

  it('validateAcrossSwapTransaction should accept known SpokePool target on origin chain', () => {
    const spokePool = resolveSpokePoolAddress(42161)!
    const calldata = SPOKE_POOL_INTERFACE.encodeFunctionData('depositV3', [
      '0x0000000000000000000000000000000000000002',
      '0x0000000000000000000000000000000000000003',
      '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      '1000000',
      '990000',
      1,
      '0x0000000000000000000000000000000000000000',
      1700000000,
      1700003600,
      0,
      '0x',
    ])
    const result = validateAcrossSwapTransaction(42161, { to: spokePool, data: calldata })
    expect(result.isKnownTarget).toBe(true)
    expect(result.parsed?.functionName).toBe('depositV3')
  })

  it('decodeAcrossRevert should decode DisabledRoute custom error', () => {
    const encoded = SPOKE_POOL_INTERFACE.encodeErrorResult('DisabledRoute', [])
    const decoded = decodeAcrossRevert(encoded)
    expect(decoded?.name).toBe('DisabledRoute')
  })
})
