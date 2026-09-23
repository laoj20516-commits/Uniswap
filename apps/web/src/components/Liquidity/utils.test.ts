import { ProtocolVersion, Pool as RestPool } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { Token } from '@uniswap/sdk-core'
import { FeeAmount, TICK_SPACINGS, TickMath } from '@laotl5342/v3-sdk'
import {
  HookFlag,
  getFlagsFromContractAddress,
  getPoolFromRest,
  parseRestPosition,
  resolveTickSpacingFromFeeAmount,
} from 'components/Liquidity/utils'

const TOKEN0 = new Token(1, '0x0000000000000000000000000000000000000001', 18, 'T0')
const TOKEN1 = new Token(1, '0x0000000000000000000000000000000000000002', 18, 'T1')

describe('getPoolFromRest', () => {
  // Upstream: pass REST tick/sqrt through to SDK Pool (backend must emit matching fields).
  it('should construct V4 pool when REST tick matches sqrtPriceX96', () => {
    const tick = 100
    const sqrtPriceX96 = TickMath.getSqrtRatioAtTick(tick).toString()
    const pool = new RestPool({
      fee: FeeAmount.MEDIUM,
      sqrtPriceX96,
      liquidity: '0',
      tick,
      tickSpacing: TICK_SPACINGS[FeeAmount.MEDIUM],
    })

    const sdkPool = getPoolFromRest({
      pool,
      token0: TOKEN0,
      token1: TOKEN1,
      protocolVersion: ProtocolVersion.V4,
      hooks: '0x0000000000000000000000000000000000000000',
    })

    expect(sdkPool).toBeDefined()
    expect(sdkPool?.tickCurrent).toBe(tick)
  })

  it('should return undefined when pool or tokens are missing', () => {
    expect(
      getPoolFromRest({
        pool: undefined,
        token0: TOKEN0,
        token1: TOKEN1,
        protocolVersion: ProtocolVersion.V4,
        hooks: '0x0000000000000000000000000000000000000000',
      }),
    ).toBeUndefined()
  })
})

describe('resolveTickSpacingFromFeeAmount', () => {
  it('should prefer valid pool tickSpacing from API', () => {
    expect(resolveTickSpacingFromFeeAmount(FeeAmount.MEDIUM, 60)).toBe(60)
    expect(resolveTickSpacingFromFeeAmount(FeeAmount.MEDIUM, 12)).toBe(12)
  })

  it('should use TICK_SPACINGS when pool spacing is missing or invalid', () => {
    expect(resolveTickSpacingFromFeeAmount(FeeAmount.MEDIUM, 0)).toBe(TICK_SPACINGS[FeeAmount.MEDIUM])
    expect(resolveTickSpacingFromFeeAmount(FeeAmount.MEDIUM, null)).toBe(TICK_SPACINGS[FeeAmount.MEDIUM])
    expect(resolveTickSpacingFromFeeAmount(FeeAmount.LOWEST, undefined)).toBe(
      TICK_SPACINGS[FeeAmount.LOWEST],
    )
  })

  it('should use fee heuristic for non-standard fee amounts', () => {
    expect(resolveTickSpacingFromFeeAmount(1000)).toBe(20)
  })
})

describe('parseRestPosition', () => {
  it('should return undefined when nested position payload is missing', () => {
    expect(parseRestPosition({ status: 'OPEN' } as any)).toBeUndefined()
  })
})

describe('getFlagsFromContractAddress', () => {
  it('should return an empty array for an address with no flags', () => {
    const address = '0x1234567890123456789012345678901234560000'
    expect(getFlagsFromContractAddress(address)).toEqual([])
  })

  it('should correctly identify a single flag', () => {
    const address = '0x1234567890123456789012345678901234560200'
    expect(getFlagsFromContractAddress(address)).toEqual([HookFlag.BeforeRemoveLiquidity])
  })

  it('should correctly identify multiple flags', () => {
    const address = '0x1234567890123456789012345678901234567FFF'
    expect(getFlagsFromContractAddress(address)).toEqual([
      HookFlag.BeforeRemoveLiquidity,
      HookFlag.AfterRemoveLiquidity,
      HookFlag.BeforeAddLiquidity,
      HookFlag.AfterAddLiquidity,
      HookFlag.BeforeSwap,
      HookFlag.AfterSwap,
      HookFlag.BeforeDonate,
      HookFlag.AfterDonate,
      HookFlag.BeforeSwapReturnsDelta,
      HookFlag.AfterSwapReturnsDelta,
      HookFlag.AfterAddLiquidityReturnsDelta,
      HookFlag.AfterRemoveLiquidityReturnsDelta,
    ])
  })

  it('should correctly identify a mix of flags (case 1)', () => {
    const address = '0x123456789012345678901234567890123456789A'
    expect(getFlagsFromContractAddress(address)).toEqual([
      HookFlag.BeforeAddLiquidity,
      HookFlag.BeforeSwap,
      HookFlag.AfterDonate,
      HookFlag.BeforeSwapReturnsDelta,
      HookFlag.AfterAddLiquidityReturnsDelta,
    ])
  })

  it('should correctly identify a mix of flags (case 2)', () => {
    const address = '0x12345678901234567890123456789012345678C0'
    expect(getFlagsFromContractAddress(address)).toEqual([
      HookFlag.BeforeAddLiquidity,
      HookFlag.BeforeSwap,
      HookFlag.AfterSwap,
    ])
  })

  it('should correctly identify a mix of flags (case 3)', () => {
    const address = '0x123456789012345678901234567890123456780B'
    expect(getFlagsFromContractAddress(address)).toEqual([
      HookFlag.BeforeAddLiquidity,
      HookFlag.BeforeSwapReturnsDelta,
      HookFlag.AfterAddLiquidityReturnsDelta,
      HookFlag.AfterRemoveLiquidityReturnsDelta,
    ])
  })

  it('should correctly identify a mix of flags (case 4)', () => {
    const address = '0x0000000000000000000000000000000000002400'
    expect(getFlagsFromContractAddress(address)).toEqual([HookFlag.AfterAddLiquidity])
  })
})
