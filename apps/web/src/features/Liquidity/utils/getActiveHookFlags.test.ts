import { HookFlags } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/types_pb'
import { getActiveHookFlags } from 'features/Liquidity/utils/getActiveHookFlags'

describe('getActiveHookFlags', () => {
  it('should return an empty array when flags are undefined', () => {
    expect(getActiveHookFlags(undefined)).toEqual([])
  })

  it('should return only truthy flag keys', () => {
    const flags = new HookFlags({ beforeSwap: true, afterSwap: false, beforeDonate: true })
    expect(getActiveHookFlags(flags)).toEqual(['beforeSwap', 'beforeDonate'])
  })
})
