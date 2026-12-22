import 'test-utils/tokens/mocks'

import { PoolDetailsStats } from 'components/Pools/PoolDetails/PoolDetailsStats'
import type { PoolData } from 'graphql/data/pools/usePoolData'
import { enableNetConnect } from 'nock'
import store from 'state'
import mockMediaSize from 'test-utils/mockMediaSize'
import { createMockUsdcWethPoolData } from 'test-utils/poolDataTestDoubles'
import { validPoolDataResponse } from 'test-utils/pools/fixtures'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { dismissTokenWarning } from 'uniswap/src/features/tokens/slice/slice'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

describe('PoolDetailsStats', () => {
  const mockProps = {
    poolData: validPoolDataResponse.data,
    isReversed: false,
    chainId: 1,
  }

  beforeEach(() => {
    // Enable network connections for retrieving token logos
    enableNetConnect()
    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
        },
      }),
    )
    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
          symbol: 'WETH',
          name: 'Wrapped Ether',
          decimals: 18,
        },
      }),
    )
  })

  it('renders stats text correctly', async () => {
    mockMediaSize('xxl')

    const { asFragment } = await renderAndFlush(<PoolDetailsStats {...mockProps} />)
    expect(asFragment()).toMatchSnapshot()

    expect(screen.getByText(/Stats/i)).toBeInTheDocument()
    expect(screen.getByText('90.9M')).toBeInTheDocument()
    expect(screen.getByText('USDC')).toBeInTheDocument()
    expect(screen.getByText('82.5K')).toBeInTheDocument()
    expect(screen.getByText('ETH')).toBeInTheDocument()
    expect(screen.getByText(/TVL/i)).toBeInTheDocument()
    expect(screen.getByText('$223.2M')).toBeInTheDocument()
    expect(screen.getByTestId(TestID.PoolBalanceChart)).toBeInTheDocument()
  })

  it('pool balance chart not visible on mobile', async () => {
    mockMediaSize('xl')
    const { asFragment } = await renderAndFlush(<PoolDetailsStats {...mockProps} />)
    expect(asFragment()).toMatchSnapshot()

    expect(screen.queryByTestId(TestID.PoolBalanceChart)).toBeNull()
  })

  it('should render Stats and TVL when poolData is ready but token USD prices are missing', async () => {
    mockMediaSize('xxl')
    const poolDataWithoutUsdPrices: PoolData = createMockUsdcWethPoolData({
      token0Price: undefined,
      token1Price: undefined,
    })

    await renderAndFlush(
      <PoolDetailsStats poolData={poolDataWithoutUsdPrices} isReversed={false} chainId={1} loading={false} />,
    )

    expect(screen.getByTestId(TestID.PoolDetailsStats)).toBeInTheDocument()
    expect(screen.getByText(/Stats/i)).toBeInTheDocument()
    expect(screen.getByText(/TVL/i)).toBeInTheDocument()
    expect(screen.getByText('$223.2M')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.queryByTestId(TestID.PoolBalanceChart)).toBeNull()
  })

  it('should show quantity placeholders in Text when token TVL is zero', async () => {
    mockMediaSize('xxl')
    const poolDataWithZeroTokenTvl: PoolData = createMockUsdcWethPoolData({
      tvlToken0: 0,
      tvlToken1: 0,
    })

    await renderAndFlush(
      <PoolDetailsStats poolData={poolDataWithZeroTokenTvl} isReversed={false} chainId={1} loading={false} />,
    )

    expect(screen.getAllByText('-')).toHaveLength(2)
    expect(screen.getByText('USDC')).toBeInTheDocument()
    expect(screen.getByText('ETH')).toBeInTheDocument()
  })
})
