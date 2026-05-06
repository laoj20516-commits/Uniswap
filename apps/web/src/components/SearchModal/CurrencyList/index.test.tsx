/**
 * CurrencyRow integration-style tests: `renderAndFlushWithMswGraphql` → `RealApolloHttpAppTestProviders`（`HttpLink` + MSW，无 `MockedProvider`）。
 * GraphQL 由 `currencyListGraphqlMswServer` 响应；可选 `JEST_MS_GRAPHQL_PASSTHROUGH=1` + `JEST_MS_GRAPHQL_URL` 走真实后端（需 `nock.enableNetConnect` 等）。
 * No `jest.mock` of `useAccount`, `useTokenBalances`, or `CurrencyRow` deps.
 * Token list data for `TokenTags` is seeded via the real `webTestQueryClient` + `TokenListProvider` query key.
 */
import type { TokenList as UniswapTokenListSchema } from '@uniswap/token-lists'
import type { ReactNode } from 'react'
import { CurrencyRow } from 'components/SearchModal/CurrencyList'
import { TOKEN_LIST_FETCH_URLS } from 'constants/lists'
import { currencyListGraphqlMswServer } from 'test-utils/msw/currencyListGraphqlMswServer'
import { screen } from 'test-utils/render'
import { renderAndFlushWithMswGraphql } from 'test-utils/renderMswGraphql'
import { webTestQueryClient } from 'test-utils/webTestQueryClient'
import { TokenFromList } from 'state/lists/tokenFromList'
import { TokenListProvider } from 'state/lists/TokenListProvider'
import userEvent from '@testing-library/user-event'
import { USDC } from 'uniswap/src/constants/tokens'
import { ProtectionResult } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { buildCurrencyInfo } from 'uniswap/src/features/dataApi/utils'
import { TokenList } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { shortenAddress } from 'utilities/src/addresses'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { currencyKey } from 'utils/currencyKey'

const defaultListUrl = TOKEN_LIST_FETCH_URLS[0] ?? ''

function seedDefaultTokenList(list: UniswapTokenListSchema): void {
  webTestQueryClient.setQueryData([ReactQueryCacheKey.TokenList, defaultListUrl], list)
}

function TestTree({ children }: { children: ReactNode }): JSX.Element {
  return <TokenListProvider>{children}</TokenListProvider>
}

function usdcCurrencyInfo(overrides?: Partial<Parameters<typeof buildCurrencyInfo>[0]>): ReturnType<typeof buildCurrencyInfo> {
  return buildCurrencyInfo({
    currency: USDC,
    currencyId: currencyId(USDC),
    logoUrl: 'https://example.com/usdc.png',
    safetyInfo: {
      tokenList: TokenList.Default,
      protectionResult: ProtectionResult.Benign,
    },
    isSpam: false,
    ...overrides,
  })
}

describe('SearchModal CurrencyList / CurrencyRow', () => {
  beforeAll(() => {
    currencyListGraphqlMswServer.listen({ onUnhandledRequest: 'error' })
  })

  afterEach(() => {
    currencyListGraphqlMswServer.resetHandlers()
  })

  afterAll(() => {
    currencyListGraphqlMswServer.close()
  })

  it('should render currency name, symbol, and token row class from real currencyKey', async () => {
    const info = usdcCurrencyInfo()
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={info}
          onSelect={jest.fn()}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
        />
      </TestTree>,
    )

    expect(screen.getByText('USD Coin')).toBeInTheDocument()
    expect(screen.getByText('USDC')).toBeInTheDocument()
    const rowHost = screen.getByText('USD Coin').closest('[class*="token-item"]')
    expect(rowHost).toBeTruthy()
    expect(rowHost?.getAttribute('class')).toContain(`token-item-${currencyKey(USDC)}`)
  })

  it('should render additionalSubtitle after symbol when provided', async () => {
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={usdcCurrencyInfo()}
          onSelect={jest.fn()}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
          additionalSubtitle="Ethereum"
        />
      </TestTree>,
    )

    expect(screen.getByText(/· Ethereum/)).toBeInTheDocument()
  })

  it('should render shortened address when showAddress is true for an ERC-20', async () => {
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={usdcCurrencyInfo()}
          onSelect={jest.fn()}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
          showAddress
        />
      </TestTree>,
    )

    expect(screen.getByText(shortenAddress(USDC.address))).toBeInTheDocument()
  })

  it('should invoke onSelect with true when user clicks and token has no blocking warning', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={usdcCurrencyInfo()}
          onSelect={onSelect}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
        />
      </TestTree>,
    )

    await user.click(screen.getByText('USD Coin'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith(true)
  })

  it('should invoke onSelect with false when token is blocked', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()
    const info = usdcCurrencyInfo({
      safetyInfo: {
        tokenList: TokenList.Blocked,
        protectionResult: ProtectionResult.Benign,
      },
    })

    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={info}
          onSelect={onSelect}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
        />
      </TestTree>,
    )

    await user.click(screen.getByText('USD Coin'))
    expect(onSelect).toHaveBeenCalledWith(false)
  })

  it('should invoke onSelect from keyboard Enter when focused', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={usdcCurrencyInfo()}
          onSelect={onSelect}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
        />
      </TestTree>,
    )

    const row = screen.getByText('USD Coin').closest('[tabindex="0"]') as HTMLElement
    expect(row).toBeTruthy()
    row.focus()
    await user.keyboard('{Enter}')
    expect(onSelect).toHaveBeenCalledWith(true)
  })

  it('should render row tooltip text when tooltip is provided', async () => {
    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={usdcCurrencyInfo()}
          onSelect={jest.fn()}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
          tooltip="Test row tooltip"
        />
      </TestTree>,
    )

    expect(screen.getByText('Test row tooltip')).toBeInTheDocument()
  })

  it('should show Default tag for TokenFromList when default list query returns matching token (real TokenListProvider + cache)', async () => {
    const list: UniswapTokenListSchema = {
      name: 'Test List',
      timestamp: '2024-01-01T00:00:00.000Z',
      version: { major: 1, minor: 0, patch: 0 },
      tokens: [
        {
          chainId: UniverseChainId.Mainnet,
          address: USDC.address,
          decimals: USDC.decimals,
          symbol: 'USDC',
          name: 'USD Coin',
          logoURI: '',
        },
      ],
      keywords: [],
      tags: {},
      logoURI: '',
    }
    seedDefaultTokenList(list)

    const fromList = new TokenFromList(list.tokens[0], list)
    const info = buildCurrencyInfo({
      currency: fromList,
      currencyId: currencyId(fromList),
      logoUrl: null,
      safetyInfo: {
        tokenList: TokenList.Default,
        protectionResult: ProtectionResult.Benign,
      },
      isSpam: false,
    })

    await renderAndFlushWithMswGraphql(
      <TestTree>
        <CurrencyRow
          currencyInfo={info}
          onSelect={jest.fn()}
          isSelected={false}
          otherSelected={false}
          eventProperties={{}}
        />
      </TestTree>,
    )

    expect(screen.getByText('Default')).toBeInTheDocument()
  })
})
