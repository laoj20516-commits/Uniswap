import { renderHook } from '@testing-library/react-native'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useCurrencyInfos } from 'uniswap/src/features/tokens/useCurrencyInfo'
import { daiToken, ethToken } from 'uniswap/src/test/fixtures'
import { DAI } from 'uniswap/src/test/fixtures/lib'
import { buildCurrencyId, buildNativeCurrencyId } from 'uniswap/src/utils/currencyId'

const mockUseTokensQuery = jest.fn()

type GeneratedHooksModule =
  typeof import('uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks')

jest.mock(
  'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks',
  (): GeneratedHooksModule => {
    const actual = jest.requireActual<GeneratedHooksModule>(
      'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks',
    )
    return {
      ...actual,
      useTokensQuery: ((...args: unknown[]) =>
        mockUseTokensQuery(...args)) as GeneratedHooksModule['useTokensQuery'],
    }
  },
)

describe('useCurrencyInfos', () => {
  beforeEach(() => {
    mockUseTokensQuery.mockReturnValue({ data: undefined, loading: true, error: undefined })
  })

  it('should return results in the same order as requested currencyIds (not GraphQL array order)', () => {
    const ethId = buildNativeCurrencyId(UniverseChainId.Mainnet)
    const daiId = buildCurrencyId(UniverseChainId.Mainnet, DAI.address)
    const ethGql = ethToken()
    const daiGql = daiToken()

    mockUseTokensQuery.mockReturnValue({
      data: { tokens: [daiGql, ethGql] },
      loading: false,
      error: undefined,
    })

    const { result } = renderHook(() => useCurrencyInfos([ethId, daiId]))

    expect(result.current).toHaveLength(2)
    expect(result.current[0]?.currencyId.toLowerCase()).toBe(ethId.toLowerCase())
    expect(result.current[1]?.currencyId.toLowerCase()).toBe(daiId.toLowerCase())
  })

  it('should emit undefined slots per requested id while data is still loading', () => {
    const ethId = buildNativeCurrencyId(UniverseChainId.Mainnet)
    const daiId = buildCurrencyId(UniverseChainId.Mainnet, DAI.address)

    mockUseTokensQuery.mockReturnValue({
      data: undefined,
      loading: true,
      error: undefined,
    })

    const { result } = renderHook(() => useCurrencyInfos([ethId, daiId]))

    expect(result.current).toEqual([undefined, undefined])
  })

  it('should return [] when skip is true', () => {
    mockUseTokensQuery.mockReturnValue({
      data: { tokens: [ethToken()] },
      loading: false,
      error: undefined,
    })

    const { result } = renderHook(() =>
      useCurrencyInfos([buildNativeCurrencyId(UniverseChainId.Mainnet)], { skip: true }),
    )

    expect(result.current).toEqual([])
  })
})
