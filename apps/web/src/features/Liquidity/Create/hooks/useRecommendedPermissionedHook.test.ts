import { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { ZERO_ADDRESS } from 'constants/misc'
import {
  findDeepestHookedPool,
  getPermissionedV4HooksAddress,
} from 'features/Liquidity/Create/hooks/useRecommendedPermissionedHook'

describe('findDeepestHookedPool', () => {
  it('should return undefined when there is no data', () => {
    expect(findDeepestHookedPool(undefined)).toBeUndefined()
  })

  it('should ignore pools without a hook or with the zero address', () => {
    const data = ListPoolsResponse.fromJson({
      pools: [
        { hooks: { address: ZERO_ADDRESS }, totalLiquidityUsd: '100', liquidity: '1' },
        { hooks: {}, totalLiquidityUsd: '200', liquidity: '2' },
      ],
    })
    expect(findDeepestHookedPool(data)).toBeUndefined()
  })

  it('should prefer the hooked pool with the highest TVL', () => {
    const low = '0x1111111111111111111111111111111111111111'
    const high = '0x2222222222222222222222222222222222222222'
    const data = ListPoolsResponse.fromJson({
      pools: [
        { hooks: { address: low }, totalLiquidityUsd: '10', liquidity: '999' },
        { hooks: { address: high }, totalLiquidityUsd: '50', liquidity: '1' },
      ],
    })
    expect(findDeepestHookedPool(data)?.toLowerCase()).toBe(high)
  })

  it('should break TVL ties with raw liquidity', () => {
    const shallow = '0x1111111111111111111111111111111111111111'
    const deep = '0x2222222222222222222222222222222222222222'
    const data = ListPoolsResponse.fromJson({
      pools: [
        { hooks: { address: shallow }, totalLiquidityUsd: '10', liquidity: '1' },
        { hooks: { address: deep }, totalLiquidityUsd: '10', liquidity: '9' },
      ],
    })
    expect(findDeepestHookedPool(data)?.toLowerCase()).toBe(deep)
  })
})

describe('getPermissionedV4HooksAddress', () => {
  it('should return the official mainnet PermissionedHooks address', () => {
    expect(getPermissionedV4HooksAddress(1)?.toLowerCase()).toBe(
      '0x499a724ab630549f14c995ec41a8e04fa3fd28c0',
    )
  })

  it('should return the official sepolia PermissionedHooks address', () => {
    expect(getPermissionedV4HooksAddress(11155111)?.toLowerCase()).toBe(
      '0x51247e2291d290d17c08813a175ac86465ede8c0',
    )
  })

  it('should return undefined when sdk-core has no canonical permissioned hook', () => {
    expect(getPermissionedV4HooksAddress(8453)).toBeUndefined()
  })
})
