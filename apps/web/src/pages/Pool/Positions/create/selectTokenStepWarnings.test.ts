import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import {
  getWrappedNativeWarning,
  selectTokensStepHasBlockingError,
} from 'pages/Pool/Positions/create/selectTokenStepWarnings'
import {
  V4_CREATE_POOL_CURRENCIES,
  V4_WRAPPED_NATIVE_CURRENCIES,
} from 'pages/Pool/Positions/create/testing/createPositionTestFixtures'

describe('selectTokenStepWarnings', () => {
  it('should return wrapped native warning when V4 pair includes WETH', () => {
    const warning = getWrappedNativeWarning(
      ProtocolVersion.V4,
      V4_WRAPPED_NATIVE_CURRENCIES[0],
      V4_WRAPPED_NATIVE_CURRENCIES[1],
    )

    expect(warning).toBeDefined()
    expect(warning?.wrappedToken.symbol).toBe('WETH')
    expect(warning?.swapUrlParams.length).toBeGreaterThan(0)
  })

  it('should not return wrapped native warning for standard V4 create pool pair', () => {
    expect(
      getWrappedNativeWarning(
        ProtocolVersion.V4,
        V4_CREATE_POOL_CURRENCIES[0],
        V4_CREATE_POOL_CURRENCIES[1],
      ),
    ).toBeUndefined()
  })

  it('should not block step for non-wrapped V4 pair', () => {
    expect(
      selectTokensStepHasBlockingError({
        protocolVersion: ProtocolVersion.V4,
        token0: V4_CREATE_POOL_CURRENCIES[0],
        token1: V4_CREATE_POOL_CURRENCIES[1],
        isV4UnsupportedTokenSelected: false,
        fotErrorToken: undefined,
      }),
    ).toBe(false)
  })

  it('should block step when wrapped native is selected on V4', () => {
    expect(
      selectTokensStepHasBlockingError({
        protocolVersion: ProtocolVersion.V4,
        token0: V4_WRAPPED_NATIVE_CURRENCIES[0],
        token1: V4_WRAPPED_NATIVE_CURRENCIES[1],
        isV4UnsupportedTokenSelected: false,
        fotErrorToken: undefined,
      }),
    ).toBe(true)
  })
})
