import 'test-utils/tokens/mocks'

import type { PartialMessage } from '@bufbuild/protobuf'
import type { TokenStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { act, fireEvent, screen } from '@testing-library/react'
import { withQueryTokenLogoUrl, createQueryTokenLogoTokenStat } from 'components/Logo/queryTokenLogoTestFixtures'
import { Table } from 'components/Table'
import {
  TokenSortMethod,
  sortAscendingAtom,
  sortMethodAtom,
} from 'components/Tokens/state'
import { TopTokensTable, TokenTable } from 'components/Tokens/TokenTable'
import { TimePeriod } from 'graphql/data/util'
import useSimplePagination from 'hooks/useSimplePagination'
import { Provider as JotaiProvider, createStore } from 'jotai'
import type { ComponentProps, ReactElement } from 'react'
import { TABLE_PAGE_SIZE } from 'state/explore'
import {
  createExploreAmount,
  createSampleTokenStats,
} from 'state/explore/exploreStatsTestFixtures'
import { convertTokenStatsToTokenStat } from 'state/explore/tokenTimePeriodPipeline'
import { useTopTokens } from 'state/explore/topTokens'
import type { TokenStat } from 'state/explore/types'
import { mocked } from 'test-utils/mocked'
import { createMockMediaState } from 'test-utils/mockMediaSize'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { useMedia } from 'ui/src/tamagui/useMedia'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TestID, tokenExploreTableRowTestId } from 'uniswap/src/test/fixtures/testIDs'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { buildCurrencyId } from 'uniswap/src/utils/currencyId'

jest.mock('state/explore/topTokens', () => ({
  ...jest.requireActual<typeof import('state/explore/topTokens')>('state/explore/topTokens'),
  useTopTokens: jest.fn(),
}))

jest.mock('hooks/useSimplePagination', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

jest.mock('components/Charts/SparklineChart', () => ({
  __esModule: true,
  default: function MockSparklineChart() {
    return <div data-testid="sparkline-chart" />
  },
}))

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const SAMPLE_LOGO_URL = 'https://example.com/usdc.png'

type CapturedTokenTableRow = {
  linkState?: { preloadedLogoSrc?: string }
  testId?: string
  link?: string
}

let lastTableProps: (Omit<ComponentProps<typeof Table>, 'data'> & { data?: CapturedTokenTableRow[] }) | undefined

jest.mock('components/Table', () => {
  const actual = jest.requireActual<typeof import('components/Table')>('components/Table')
  return {
    ...actual,
    Table: (props: ComponentProps<typeof actual.Table>) => {
      lastTableProps = {
        ...props,
        data: props.data as CapturedTokenTableRow[],
      }
      return actual.Table(props)
    },
  }
})

function createTokenTableExploreStat(overrides: PartialMessage<TokenStats> = {}): TokenStat {
  const proto = createSampleTokenStats({
    chain: 'ETHEREUM',
    address: USDC_MAINNET,
    symbol: 'USDC',
    name: 'USD Coin',
    price: createExploreAmount(1),
    fullyDilutedValuation: createExploreAmount(5_000_000_000),
    volume1Day: createExploreAmount(25_000_000),
    pricePercentChange1Hour: createExploreAmount(0.02),
    pricePercentChange1Day: createExploreAmount(-0.01),
    project: { name: 'USD Coin', logo: { url: SAMPLE_LOGO_URL } },
    ...overrides,
  })
  return convertTokenStatsToTokenStat(proto, TimePeriod.DAY)
}

function tokenSortRankFor(tokens: TokenStat[]): Record<string, number> {
  return tokens.reduce<Record<string, number>>((acc, token, index) => {
    const currencyId = buildCurrencyId(
      fromGraphQLChain(token.chain) ?? UniverseChainId.Mainnet,
      token.address,
    )
    acc[currencyId] = index + 1
    return acc
  }, {})
}

function renderTokenTable(
  props: Partial<ComponentProps<typeof TokenTable>> & {
    tokens?: readonly TokenStat[]
    tokenSortRank?: Record<string, number>
  } = {},
) {
  const tokens = props.tokens ?? [createTokenTableExploreStat()]
  const tokenSortRank = props.tokenSortRank ?? tokenSortRankFor([...tokens])
  const { tokens: _tokens, tokenSortRank: _rank, ...rest } = props

  return renderAndFlush(
    <TokenTable
      tokens={tokens}
      tokenSortRank={tokenSortRank}
      sparklines={props.sparklines ?? {}}
      loading={false}
      {...rest}
    />,
    { memoryRouterInitialEntries: ['/explore/tokens'] },
  )
}

function renderTokenTableWithJotai(ui: ReactElement, store = createStore()) {
  return renderAndFlush(
    <JotaiProvider store={store}>{ui}</JotaiProvider>,
    { memoryRouterInitialEntries: ['/explore/tokens'] },
  )
}

describe('TopTokensTable', () => {
  const loadMore = jest.fn()

  beforeEach(() => {
    lastTableProps = undefined
    mocked(useSimplePagination).mockReturnValue({ page: 1, loadMore })
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: true, xl: true }))
  })

  it('renders loading skeleton rows', async () => {
    mocked(useTopTokens).mockReturnValue({
      topTokens: undefined,
      tokenSortRank: {},
      sparklines: {},
      isLoading: true,
      isError: false,
    })

    await renderAndFlush(<TopTokensTable />)

    expect(screen.getByTestId(TestID.ExploreTokensTable)).toBeInTheDocument()
    expect(screen.getAllByTestId('cell-loading-bubble').length).toBeGreaterThan(0)
  }, 30_000)

  it('renders error modal when explore stats fail', async () => {
    mocked(useTopTokens).mockReturnValue({
      topTokens: undefined,
      tokenSortRank: {},
      sparklines: {},
      isLoading: false,
      isError: true,
    })

    await renderAndFlush(<TopTokensTable />)

    expect(screen.getByTestId(TestID.TableErrorModal)).toBeInTheDocument()
  })

  it('renders token rows with name, symbol, logos, and sparkline', async () => {
    const token = createTokenTableExploreStat()
    mocked(useTopTokens).mockReturnValue({
      topTokens: [token],
      tokenSortRank: tokenSortRankFor([token]),
      sparklines: {},
      isLoading: false,
      isError: false,
    })

    await renderAndFlush(<TopTokensTable />)

    expect(screen.getByTestId(TestID.ExploreTokensTable)).toBeInTheDocument()
    expect(screen.getByTestId('token-name')).toHaveTextContent('USD Coin')
    expect(screen.getByText('USDC')).toBeInTheDocument()
    expect(screen.getByTestId(tokenExploreTableRowTestId(USDC_MAINNET))).toBeInTheDocument()
    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
    expect(screen.getByTestId(TestID.NetworkLogo)).toBeInTheDocument()
    expect(screen.getByTestId('sparkline-chart')).toBeInTheDocument()
  })

  it('slices tokens to the current pagination page', async () => {
    const tokens = Array.from({ length: TABLE_PAGE_SIZE + 5 }, (_, i) =>
      createTokenTableExploreStat({
        address: `0x${String(i + 1).padStart(40, '0')}`,
        symbol: `T${i}`,
        name: `Token ${i}`,
      }),
    )
    mocked(useTopTokens).mockReturnValue({
      topTokens: tokens,
      tokenSortRank: tokenSortRankFor(tokens),
      sparklines: {},
      isLoading: false,
      isError: false,
    })
    mocked(useSimplePagination).mockReturnValue({ page: 1, loadMore })

    await renderAndFlush(<TopTokensTable />)

    expect(lastTableProps?.data).toHaveLength(TABLE_PAGE_SIZE)
  })
})

describe('TokenTable', () => {
  beforeEach(() => {
    lastTableProps = undefined
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: true, xl: true }))
  })

  it('maps project.logo.url to linkState.preloadedLogoSrc for TDP preload', async () => {
    const token = createTokenTableExploreStat({
      project: { logo: { url: SAMPLE_LOGO_URL } },
    })

    await renderTokenTable({ tokens: [token] })

    expect(lastTableProps?.data?.[0]?.linkState).toEqual({
      preloadedLogoSrc: SAMPLE_LOGO_URL,
    })
  })

  it('uses project.logo.url from QueryTokenLogo test fixtures for preloadedLogoSrc', async () => {
    const logoUrl = 'data:image/png;base64,fixture'
    const token = createQueryTokenLogoTokenStat(
      withQueryTokenLogoUrl(logoUrl, {
        address: USDC_MAINNET,
        symbol: 'USDC',
        name: 'USD Coin',
      }),
    )

    await renderTokenTable({ tokens: [token] })

    expect(lastTableProps?.data?.[0]?.linkState?.preloadedLogoSrc).toBe(logoUrl)
  })

  it('renders a dash when token price is zero (API unavailable)', async () => {
    const token = createTokenTableExploreStat({ price: createExploreAmount(0) })

    await renderTokenTable({ tokens: [token] })

    expect(screen.getByTestId('price-cell')).toHaveTextContent('-')
  })

  it('links each row to the token details page', async () => {
    const token = createTokenTableExploreStat()

    await renderTokenTable({ tokens: [token] })

    const rowLink = screen.getByTestId(tokenExploreTableRowTestId(USDC_MAINNET))
    expect(rowLink).toHaveAttribute('href', `/explore/tokens/ethereum/${USDC_MAINNET}`)
  })

  it('shows rank index column when viewport is below lg', async () => {
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: false, xl: false }))
    const token = createTokenTableExploreStat()

    await renderTokenTable({ tokens: [token], tokenSortRank: tokenSortRankFor([token]) })

    expect(screen.getByText('1')).toBeInTheDocument()
    expect(screen.getByTestId('name-cell')).toBeInTheDocument()
  })

  it('updates sortMethodAtom when a sortable header is pressed', async () => {
    const store = createStore()
    const token = createTokenTableExploreStat()

    await renderTokenTableWithJotai(
      <TokenTable
        tokens={[token]}
        tokenSortRank={tokenSortRankFor([token])}
        sparklines={{}}
        loading={false}
      />,
      store,
    )

    const priceHeaders = screen.getAllByText('Price')
    await act(async () => {
      fireEvent.click(priceHeaders[priceHeaders.length - 1]!)
    })

    expect(store.get(sortMethodAtom)).toBe(TokenSortMethod.PRICE)
    expect(store.get(sortAscendingAtom)).toBe(false)
  })

  it('toggles sortAscendingAtom when the active sort header is pressed again', async () => {
    const store = createStore()
    store.set(sortMethodAtom, TokenSortMethod.PRICE)
    store.set(sortAscendingAtom, false)
    const token = createTokenTableExploreStat()

    await renderTokenTableWithJotai(
      <TokenTable
        tokens={[token]}
        tokenSortRank={tokenSortRankFor([token])}
        sparklines={{}}
        loading={false}
      />,
      store,
    )

    const priceHeaders = screen.getAllByText('Price')
    await act(async () => {
      fireEvent.click(priceHeaders[priceHeaders.length - 1]!)
    })

    expect(store.get(sortMethodAtom)).toBe(TokenSortMethod.PRICE)
    expect(store.get(sortAscendingAtom)).toBe(true)
  })
})
