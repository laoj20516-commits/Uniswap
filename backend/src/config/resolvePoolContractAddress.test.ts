import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../graphql/services/localDataService.js', () => ({
  getPoolIdToAddressMap: jest.fn(() => ({})),
}))

import { getPoolIdToAddressMap } from '../graphql/services/localDataService.js'
import {
  isBytes32LeftPaddedAddressPoolId,
  normalizePoolId64,
  resolveV2V3PoolContractAddress,
} from './resolvePoolContractAddress.js'

const mockedGetPoolIdToAddressMap = jest.mocked(getPoolIdToAddressMap)

describe('resolvePoolContractAddress', () => {
  beforeEach(() => {
    mockedGetPoolIdToAddressMap.mockReturnValue({})
  })

  it('normalizePoolId64 should pad 62-char ids to 66-char', () => {
    const id62 = `0x${'a'.repeat(62)}`
    expect(normalizePoolId64(id62)).toBe(`0x00${'a'.repeat(62)}`)
  })

  it('should return 42-char address directly from pool ref', () => {
    const addr = `0x${'b'.repeat(40)}`
    expect(resolveV2V3PoolContractAddress(1, `1:${addr}`)).toBe(addr)
  })

  it('should resolve bytes32-padded pool id via poolIdToAddress map', () => {
    const addr42 = '0xbb2b8038a1640196fbe3e38816f3e67cba72d940'
    const bytes32 = `0x${'0'.repeat(24)}${addr42.slice(2)}`
    mockedGetPoolIdToAddressMap.mockReturnValue({ [bytes32]: addr42 })
    expect(resolveV2V3PoolContractAddress(1, bytes32)).toBe(addr42)
  })

  it('should not treat V4 pool manager ids as V2/V3 contract addresses', () => {
    const v4PoolId = '0xdce6394339af00981949f5f3baf27e3610c76326a700af57e4b3e3ae4977f7'
    expect(isBytes32LeftPaddedAddressPoolId(v4PoolId)).toBe(false)
    expect(resolveV2V3PoolContractAddress(1, v4PoolId)).toBeNull()
  })
})
