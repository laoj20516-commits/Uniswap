/**
 * useUSDPrice / useCurrencyAmountFiatValue：真实 SDK `CurrencyAmount`、`nativeOnChain`、GraphQL 文档与类型；
 * Provider 树见 {@link test-utils/render}（Redux、Apollo MockedProvider、Web3、Statsig 等）。
 * Apollo：使用 {@link test-utils/apolloMockResponse}，保证 `request.variables` 与运行时一致（见 `MockLink` 先对 `variables ?? {}` 做 equal）。
 * `setupTests.core`：`useGetQuoteQuery` / `useGetQuoteQueryState` 与短 TTL quote 缓存清理，避免 Jest 里路由长期 LOADING。
 */
import { waitFor } from '@testing-library/react'
import { CurrencyAmount } from '@uniswap/sdk-core'
import { useCurrencyAmountFiatValue, useUSDPrice } from 'hooks/useUSDPrice'
import { apolloMockedResponse } from 'test-utils/apolloMockResponse'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import {
  Chain,
  TokenSpotPriceDocument,
  type TokenSpotPriceQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { toGraphQLChain, toSupportedChainId } from 'uniswap/src/features/chains/utils'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getNativeTokenDBAddress } from 'utils/nativeTokens'

/** 显式控制可见性（与路由单测一致）；生产侧已用 `useIsWindowVisible` 初始同步 `visibilityState`。 */
function setDocumentVisibility(visible: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    writable: true,
    value: visible ? 'visible' : 'hidden',
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

function createTokenSpotPriceMock(ethUsd: number) {
  const gqlChain = toGraphQLChain(UniverseChainId.Mainnet)
  const address = getNativeTokenDBAddress(gqlChain)

  const data: TokenSpotPriceQuery = {
    token: {
      __typename: 'Token',
      id: '1:eth-spot-test',
      address: '0x0000000000000000000000000000000000000000',
      chain: Chain.Ethereum,
      name: 'Ether',
      symbol: 'ETH',
      project: {
        __typename: 'TokenProject',
        id: 'eth-project-test',
        markets: [
          {
            __typename: 'TokenProjectMarket',
            id: 'eth-usd-market',
            price: { __typename: 'Amount', id: 'eth-usd', value: ethUsd },
          },
        ],
      },
    },
  }
  return apolloMockedResponse<TokenSpotPriceQuery>({
    query: TokenSpotPriceDocument,
    variables: {
      chain: gqlChain,
      address: address ?? null,
    },
    result: { data },
  })
}

describe('useUSDPrice / useCurrencyAmountFiatValue', () => {
  beforeEach(() => {
    setDocumentVisibility(true)
  })

  it('sanity: mainnet native backend address resolves for GraphQL chain', () => {
    expect(getNativeTokenDBAddress(Chain.Ethereum)).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(getNativeTokenDBAddress(toGraphQLChain(UniverseChainId.Mainnet))).toBe(DEFAULT_NATIVE_ADDRESS)
    const oneEth = CurrencyAmount.fromRawAmount(nativeOnChain(UniverseChainId.Mainnet), '1')
    expect(oneEth.currency.wrapped.equals(nativeOnChain(UniverseChainId.Mainnet).wrapped)).toBe(true)
    expect(toSupportedChainId(oneEth.currency.chainId)).toBe(UniverseChainId.Mainnet)
    expect(oneEth.currency.equals(nativeOnChain(UniverseChainId.Mainnet))).toBe(true)
  })

  it('should expose useUSDPrice as a thin wrapper over useCurrencyAmountFiatValue', async () => {
    const oneEth = CurrencyAmount.fromRawAmount(nativeOnChain(UniverseChainId.Mainnet), '1000000000000000000')
    const apolloMocks = [createTokenSpotPriceMock(3200)]

    const { result } = await renderHookAndFlush(
      () => {
        const usd = useUSDPrice(oneEth)
        const fiat = useCurrencyAmountFiatValue(oneEth)
        return { usd, fiat }
      },
      { apolloMocks },
    )

    await waitFor(() => {
      expect(result.current.usd.isLoading).toBe(false)
      expect(result.current.fiat.isLoading).toBe(false)
      expect(result.current.usd.data).toBeCloseTo(3200, 5)
      expect(result.current.fiat.data).toBeCloseTo(3200, 5)
    })
  })

  it('should return undefined data and not loading when currency amount is missing', async () => {
    const { result } = await renderHookAndFlush(() => useCurrencyAmountFiatValue(undefined), {})

    expect(result.current).toEqual({ data: undefined, isLoading: false })
  })

  it('should compute native ETH fiat from TokenSpotPrice ETH/USD and 1:1 ETH basis', async () => {
    const ethUsd = 2750.25
    const amount = CurrencyAmount.fromRawAmount(nativeOnChain(UniverseChainId.Mainnet), '2000000000000000000')
    const apolloMocks = [createTokenSpotPriceMock(ethUsd)]

    const { result } = await renderHookAndFlush(() => useCurrencyAmountFiatValue(amount), { apolloMocks })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
      expect(result.current.data).toBeCloseTo(ethUsd * 2, 5)
    })
  })
})
