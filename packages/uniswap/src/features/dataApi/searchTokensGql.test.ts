import { waitFor } from '@testing-library/react-native'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useSearchTokensGql } from 'uniswap/src/features/dataApi/searchTokensGql'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { gqlTokenToCurrencyInfo } from 'uniswap/src/features/dataApi/utils'
import { ethToken, removeSafetyInfo, token, usdcArbitrumToken } from 'uniswap/src/test/fixtures'
import { resetTestApolloClients } from 'uniswap/src/test/mocks/gql/provider'
import { renderHook } from 'uniswap/src/test/test-utils'
import { createArray, queryResolvers } from 'uniswap/src/test/utils'

function toSearchResultCurrencyInfos(tokens: ReturnType<typeof token>[]): CurrencyInfo[] {
  return tokens
    .map(gqlTokenToCurrencyInfo)
    .map(removeSafetyInfo)
    .filter((item): item is CurrencyInfo => item != null)
    .map((item) => ({ ...item, isFromOtherNetwork: false }))
}

describe(useSearchTokensGql, () => {
  beforeEach(async () => {
    await SharedQueryClient.cancelQueries()
    await resetTestApolloClients()
  })

  it('returns undefined when there is no data', async () => {
    const { resolvers } = queryResolvers({
      searchTokens: () => undefined,
    })
    const { result } = renderHook(() => useSearchTokensGql('', null, false), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      expect(result.current.data).toBe(undefined)
    })
  })

  it('renders without error', async () => {
    const tokens = createArray(5, token)
    const expectedData = toSearchResultCurrencyInfos(tokens)
    const { resolvers } = queryResolvers({
      searchTokens: () => tokens,
    })
    const { result } = renderHook(() => useSearchTokensGql('hi', null, false), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.data?.map(removeSafetyInfo)).toEqual(expectedData)
    })
  })

  it('searches all networks for address search with no chain filter', async () => {
    const { resolvers } = queryResolvers({
      searchTokens: () => createArray(5, token),
    })
    const { result } = renderHook(
      () => useSearchTokensGql('0x1234567890123456789012345678901234567890', null, false),
      {
        resolvers,
      },
    )

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      // All tokens should have isFromOtherNetwork: false since no chain filter is provided
      expect(result.current.data?.every((item) => item.isFromOtherNetwork === false)).toBe(true)
    })
  })

  it('separates tokens by network for address search with chain filter', async () => {
    const allTokens = [ethToken(), usdcArbitrumToken()]

    const { resolvers } = queryResolvers({
      searchTokens: () => allTokens,
    })

    const { result } = renderHook(
      () =>
        useSearchTokensGql(
          '0x1234567890123456789012345678901234567890',
          UniverseChainId.Mainnet,
          false,
        ),
      {
        resolvers,
      },
    )

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      expect(result.current.data).toBeDefined()

      if (result.current.data) {
        expect(result.current.data.length).toBe(allTokens.length)

        const ethereumResults = result.current.data.filter(
          (item) => item.currency.chainId === Number(UniverseChainId.Mainnet),
        )
        expect(ethereumResults.length).toBe(1)
        expect(ethereumResults.every((item) => item.isFromOtherNetwork === false)).toBe(true)

        const otherNetworkResults = result.current.data.filter(
          (item) => item.currency.chainId !== Number(UniverseChainId.Mainnet),
        )
        expect(otherNetworkResults.length).toBe(1)
        expect(otherNetworkResults.every((item) => item.isFromOtherNetwork === true)).toBe(true)
      }
    })
  })

  it('processes tokens for non-address searches', async () => {
    const allTokens = [ethToken(), usdcArbitrumToken()]

    const { resolvers } = queryResolvers({
      searchTokens: () => allTokens,
    })

    const { result } = renderHook(
      () => useSearchTokensGql('not an address', UniverseChainId.Mainnet, false),
      {
        resolvers,
      },
    )

    await waitFor(() => {
      expect(result.current.loading).toEqual(false)
      expect(result.current.data?.every((item) => item.isFromOtherNetwork === false)).toBe(true)
    })
  })
})
